import {
  LINKEDIN_GEO_IDS,
  DEFAULT_ATS_WATCHLIST,
  parseJobAgeHours,
  formatAgeLabel,
  getFreshnessFlag,
  fetchRemotiveJobs,
  fetchJobicyJobs,
  fetchArbeitnowJobs,
  fetchTheMuseJobs,
  fetchRemoteOKJobs,
  fetchHimalayasJobs,
  fetchAdzunaJobs,
  fetchJoobleJobs,
  fetchReedUkJobs,
  fetchUsaJobs,
  fetchAtsBoard,
  deduplicateAndFilterJobs,
  buildLinkedInJobUrl,
  buildLinkedInHiringPostsUrl,
  buildAtsXrayUrls,
  scoreResumeAgainstJD,
  generateOutreachTemplates,
  jobStore
} from '../core/jobEngine.js';
import { localBridge } from '../core/localBridge.js';
import { storage } from '../core/storage.js';
import { exporter } from '../core/export.js';
import { showToast, pivotTo } from '../core/router.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function guessDomain(company, url = '') {
  try {
    if (url) {
      const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
      const boards = [
        'linkedin.com', 'indeed.com', 'naukri.com', 'glassdoor.com', 'glassdoor.co.in',
        'wellfound.com', 'instahyre.com', 'hirist.tech', 'internshala.com', 'foundit.in'
      ];
      if (!boards.some((b) => host === b || host.endsWith('.' + b))) return host;
    }
  } catch {
    // ignore
  }
  const clean = String(company || '')
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|inc|llc|corp|technologies|technology|software|solutions|india)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
  return clean ? `${clean}.com` : '';
}

function normalizeBridgeOrExtJob(j) {
  const title = String(j.title || 'Untitled Role').trim();
  const company = String(j.company || 'Unknown Company').trim();
  const url = String(j.url || '').trim();
  const postedAt = j.postedAt || null;
  const ageHours = j.ageHours !== undefined ? j.ageHours : parseJobAgeHours(postedAt);
  return {
    id: j.id || `imp_${Math.random().toString(36).slice(2, 10)}`,
    title,
    company,
    domain: j.domain || guessDomain(company, url),
    location: String(j.location || 'Unspecified').trim(),
    remote: Boolean(j.remote || /\bremote\b/i.test(`${j.location || ''} ${title}`)),
    jobType: String(j.jobType || 'Full-time').trim(),
    salary: String(j.salary || '').trim(),
    salaryMin: Number(j.salaryMin) || 0,
    postedAt,
    ageHours,
    source: j.source || 'Imported',
    url,
    description: String(j.description || '').trim(),
    tags: Array.isArray(j.tags) ? j.tags : [],
    recruiterEmail: j.recruiterEmail || ''
  };
}

export function renderJobHunter(container, params = null) {
  let activeJobs = [];
  let atsJobs = [];

  const opt = storage.getCustomVault()?.optional || {};
  const hasAdzuna = Boolean(opt.adzunaAppId && opt.adzunaAppKey);
  const hasJooble = Boolean(opt.joobleApiKey);
  const hasReed = Boolean(opt.reedApiKey);
  const hasUsaJobs = Boolean(opt.usajobsApiKey && opt.usajobsEmail);
  const savedResume = jobStore.getResume();

  container.innerHTML = `
    <div class="tabs" id="jobHunterTabs">
      <button class="tab-btn active" data-tab="aggregator"><i class="fa-solid fa-radar"></i> Live Aggregator &amp; JobSpy</button>
      <button class="tab-btn" data-tab="linkedin"><i class="fa-brands fa-linkedin"></i> LinkedIn Sniper &amp; Posts</button>
      <button class="tab-btn" data-tab="ats"><i class="fa-solid fa-building-circle-check"></i> Direct ATS &amp; X-Ray</button>
      <button class="tab-btn" data-tab="matcher"><i class="fa-solid fa-file-circle-check"></i> Resume ATS &amp; Outreach</button>
      <button class="tab-btn" data-tab="crm"><i class="fa-solid fa-table-list"></i> Application CRM (<span id="crmTabCount">${jobStore.getCRM().length}</span>)</button>
    </div>

    <!-- =========================================================
         TAB 1: MULTI-SOURCE LIVE JOB AGGREGATOR + LOCAL JOBSPY
         ========================================================= -->
    <div id="jtab-aggregator" style="display:flex; flex-direction:column; gap:16px;">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-briefcase" style="color:var(--accent-cyan);"></i> Multi-Source Live Job Aggregator</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <span id="jobBridgeBadge" class="badge badge-info">Checking Local JobSpy...</span>
            <button id="pullExtJobsTab1Btn" class="btn btn-secondary btn-sm"><i class="fa-brands fa-chrome"></i> Pull Open Job Tab</button>
            <button id="exportAggXlsxBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> XLSX</button>
            <button id="exportAggJsonBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> JSON</button>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group" style="flex:1.6;">
            <label class="form-label">Role / Skill Keywords (comma-separated = OR)</label>
            <input type="text" id="aggKeywords" class="input" placeholder="e.g., frontend, javascript, react, osint, analyst">
          </div>
          <div class="form-group" style="flex:1.1;">
            <label class="form-label">Exclude Keywords</label>
            <input type="text" id="aggExclude" class="input" placeholder="e.g., senior, staff, lead, unpaid">
          </div>
          <div class="form-group" style="flex:1.1;">
            <label class="form-label">Location Filter</label>
            <input type="text" id="aggLocation" class="input" placeholder="e.g., India, Bengaluru, Gujarat, Remote">
          </div>
          <div class="form-group" style="max-width:130px;">
            <label class="form-label">Max Age</label>
            <select id="aggMaxAge" class="select">
              <option value="0">Any Age</option>
              <option value="24">Last 24h (Hot)</option>
              <option value="72">Last 3 Days</option>
              <option value="168">Last 7 Days</option>
              <option value="336">Last 14 Days</option>
            </select>
          </div>
          <div class="form-group" style="max-width:120px;">
            <label class="form-label">Min Salary</label>
            <input type="number" id="aggMinSalary" class="input mono" placeholder="0" min="0" step="10000">
          </div>
        </div>

        <!-- Sources Selection Grid -->
        <div class="grid-3" style="margin-bottom:0;">
          <div class="card" style="background:var(--bg-input); padding:12px;">
            <span class="form-label">Zero-Key Static APIs (GitHub Pages Ready)</span>
            <div style="display:flex; flex-wrap:wrap; gap:10px; margin-top:6px; font-size:12px;">
              <label><input type="checkbox" class="agg-src" value="remotive" checked> Remotive</label>
              <label><input type="checkbox" class="agg-src" value="jobicy" checked> Jobicy</label>
              <label><input type="checkbox" class="agg-src" value="arbeitnow" checked> Arbeitnow</label>
              <label><input type="checkbox" class="agg-src" value="arbeitnow_uk"> Arbeitnow UK</label>
              <label><input type="checkbox" class="agg-src" value="themuse"> The Muse</label>
              <label><input type="checkbox" class="agg-src" value="remoteok"> RemoteOK</label>
              <label><input type="checkbox" class="agg-src" value="himalayas"> Himalayas</label>
            </div>
          </div>

          <div class="card" style="background:var(--bg-input); padding:12px;">
            <span class="form-label">Optional Free-Key APIs (Vault &amp; Settings)</span>
            <div style="display:flex; flex-wrap:wrap; gap:10px; margin-top:6px; font-size:12px;">
              <label title="Configure in Vault & Settings"><input type="checkbox" class="agg-src" value="adzuna" ${hasAdzuna ? 'checked' : ''}> Adzuna ${hasAdzuna ? '✓' : '(No Key)'}</label>
              <label title="Configure in Vault & Settings"><input type="checkbox" class="agg-src" value="jooble" ${hasJooble ? 'checked' : ''}> Jooble ${hasJooble ? '✓' : '(No Key)'}</label>
              <label title="Configure in Vault & Settings"><input type="checkbox" class="agg-src" value="reed" ${hasReed ? 'checked' : ''}> Reed UK ${hasReed ? '✓' : '(No Key)'}</label>
              <label title="Configure in Vault & Settings"><input type="checkbox" class="agg-src" value="usajobs" ${hasUsaJobs ? 'checked' : ''}> USAJOBS ${hasUsaJobs ? '✓' : '(No Key)'}</label>
            </div>
            <div style="margin-top:6px; display:flex; gap:6px; align-items:center; font-size:11.5px;">
              <span>Adzuna/JobSpy Country:</span>
              <select id="aggCountry" class="select" style="width:110px; padding:3px 6px; font-size:11.5px;">
                <option value="in" selected>India (in)</option>
                <option value="us">USA (us)</option>
                <option value="gb">UK (gb)</option>
                <option value="de">Germany (de)</option>
                <option value="sg">Singapore (sg)</option>
                <option value="ae">UAE (ae)</option>
                <option value="ca">Canada (ca)</option>
                <option value="au">Australia (au)</option>
              </select>
            </div>
          </div>

          <div class="card" style="background:var(--bg-input); padding:12px;">
            <span class="form-label">Local Python JobSpy Multi-Board Scraper</span>
            <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:6px; font-size:12px;">
              <label><input type="checkbox" class="jobspy-site" value="linkedin" checked> LinkedIn</label>
              <label><input type="checkbox" class="jobspy-site" value="naukri" checked> Naukri</label>
              <label><input type="checkbox" class="jobspy-site" value="indeed" checked> Indeed</label>
              <label><input type="checkbox" class="jobspy-site" value="glassdoor"> Glassdoor</label>
              <label><input type="checkbox" class="jobspy-site" value="google"> Google</label>
              <label><input type="checkbox" class="jobspy-site" value="bayt"> Bayt</label>
            </div>
            <div style="margin-top:6px; display:flex; gap:10px; align-items:center; font-size:11.5px;">
              <label><input type="checkbox" id="useJobSpyCheck"> Include JobSpy</label>
              <label><input type="checkbox" id="aggRemoteOnly"> Remote Only</label>
            </div>
          </div>
        </div>

        <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
          <button id="runAggSearchBtn" class="btn btn-primary"><i class="fa-solid fa-magnifying-glass"></i> Fetch &amp; Deduplicate Live Jobs</button>
          <button id="runJobSpyOnlyBtn" class="btn btn-success"><i class="fa-brands fa-python"></i> Run Local JobSpy Sweep Only</button>
          <span id="aggStatusText" class="card-desc">Ready. Pick sources above or click Fetch to pull live jobs.</span>
        </div>
      </div>

      <!-- Unified Interactive Job Feed Table -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-list-check" style="color:var(--accent-emerald);"></i> Deduplicated Live Job Feed (<span id="aggCountBadge">0</span>)</div>
          <span class="card-desc">Every row has 1-click OSINT pivots to find the Hiring Manager or verify the company.</span>
        </div>
        <div id="aggResultsContainer">
          <p class="card-desc">No jobs loaded yet. Run a Live Aggregator search, a Local JobSpy sweep, or pull jobs from an open LinkedIn/Naukri tab.</p>
        </div>
      </div>
    </div>

    <!-- =========================================================
         TAB 2: LINKEDIN SNIPER, HIRING POSTS & EXTENSION PULL
         ========================================================= -->
    <div id="jtab-linkedin" style="display:none; flex-direction:column; gap:16px;">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-brands fa-linkedin" style="color:var(--accent-primary);"></i> LinkedIn Active Power-Filter Sniper</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="pullExtJobsTab2Btn" class="btn btn-success btn-sm"><i class="fa-brands fa-chrome"></i> Pull Open LinkedIn / Naukri / Indeed Tab</button>
          </div>
        </div>
        <p class="card-desc">Build precision LinkedIn URLs with rolling seconds (<code>f_TPR</code> down to 15 mins / 1 hour), Under 10 Applicants (<code>f_EA</code>), Easy Apply (<code>f_AL</code>), Verified Jobs (<code>f_VJ</code>), and Network filters (<code>f_JIYN</code>).</p>

        <div class="form-row">
          <div class="form-group" style="flex:2;">
            <label class="form-label">Boolean Keywords (supports OR / AND / NOT)</label>
            <input type="text" id="liKeywords" class="input" placeholder='e.g., ("Frontend Developer" OR "Web Developer") AND JavaScript NOT Senior'>
          </div>
          <div class="form-group" style="flex:1.2;">
            <label class="form-label">Location Preset (geoId)</label>
            <select id="liGeoSelect" class="select">
              ${LINKEDIN_GEO_IDS.map((g) => `<option value="${g.id}">${escapeHtml(g.label)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="flex:1;">
            <label class="form-label">Custom Location (if Worldwide)</label>
            <input type="text" id="liCustomLoc" class="input" placeholder="e.g., Rajkot, Gujarat">
          </div>
          <div class="form-group" style="max-width:165px;">
            <label class="form-label">Exact Time Window (f_TPR)</label>
            <select id="liTprSelect" class="select">
              <option value="900">Last 15 Minutes (r900)</option>
              <option value="1800">Last 30 Minutes (r1800)</option>
              <option value="3600" selected>Last 1 Hour (r3600)</option>
              <option value="7200">Last 2 Hours (r7200)</option>
              <option value="14400">Last 4 Hours (r14400)</option>
              <option value="43200">Last 12 Hours (r43200)</option>
              <option value="86400">Last 24 Hours (r86400)</option>
              <option value="604800">Past Week (r604800)</option>
              <option value="">Any Time</option>
            </select>
          </div>
        </div>

        <div class="grid-3" style="margin-bottom:0;">
          <div class="card" style="background:var(--bg-input); padding:12px;">
            <span class="form-label">Active Advantage Triggers</span>
            <div style="display:flex; flex-direction:column; gap:6px; margin-top:6px; font-size:12px;">
              <label><input type="checkbox" id="liUnder10" checked> Under 10 Applicants (<code>f_EA=true</code>)</label>
              <label><input type="checkbox" id="liEasyApply"> Easy Apply Only (<code>f_AL=true</code>)</label>
              <label><input type="checkbox" id="liVerified"> Verified Job Poster (<code>f_VJ=true</code>)</label>
              <label><input type="checkbox" id="liInNetwork"> In Your Network (<code>f_JIYN=true</code>)</label>
              <label><input type="checkbox" id="liGuestClean"> Guest Clean Endpoint (exact sub-24h window)</label>
            </div>
          </div>

          <div class="card" style="background:var(--bg-input); padding:12px;">
            <span class="form-label">Work Arrangement (f_WT) &amp; Job Type (f_JT)</span>
            <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:6px; font-size:12px;">
              <label><input type="checkbox" class="li-wt" value="2"> Remote</label>
              <label><input type="checkbox" class="li-wt" value="3"> Hybrid</label>
              <label><input type="checkbox" class="li-wt" value="1"> On-site</label>
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; font-size:12px; border-top:1px solid var(--border-subtle); padding-top:8px;">
              <label><input type="checkbox" class="li-jt" value="F" checked> Full-time</label>
              <label><input type="checkbox" class="li-jt" value="C"> Contract</label>
              <label><input type="checkbox" class="li-jt" value="P"> Part-time</label>
              <label><input type="checkbox" class="li-jt" value="I"> Internship</label>
            </div>
          </div>

          <div class="card" style="background:var(--bg-input); padding:12px;">
            <span class="form-label">Experience Level (f_E) &amp; Sort</span>
            <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:6px; font-size:12px;">
              <label><input type="checkbox" class="li-exp" value="1"> Intern</label>
              <label><input type="checkbox" class="li-exp" value="2"> Entry</label>
              <label><input type="checkbox" class="li-exp" value="3"> Associate</label>
              <label><input type="checkbox" class="li-exp" value="4"> Mid-Senior</label>
              <label><input type="checkbox" class="li-exp" value="5"> Director</label>
            </div>
            <div class="form-row" style="margin-top:8px; margin-bottom:0;">
              <input type="text" id="liCompanyIds" class="input mono" placeholder="Company IDs f_C (opt)" style="font-size:11.5px; padding:6px;">
              <select id="liSortBy" class="select" style="max-width:120px; font-size:11.5px; padding:6px;">
                <option value="DD" selected>Most Recent</option>
                <option value="R">Most Relevant</option>
              </select>
            </div>
          </div>
        </div>

        <div id="liUrlPreview" class="code-box" style="font-size:11.5px; word-break:break-all;"></div>

        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button id="launchLiSniperBtn" class="btn btn-primary"><i class="fa-solid fa-arrow-up-right-from-square"></i> Launch LinkedIn Sniper</button>
          <button id="copyLiUrlBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-copy"></i> Copy URL</button>
          <button id="saveLiSearchBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-bookmark"></i> Save Daily Search</button>
        </div>
      </div>

      <!-- Hidden Active Way: Recruiter Hiring Posts Radar + Saved Searches -->
      <div class="grid-2" style="margin-bottom:0;">
        <div class="card">
          <div class="card-header">
            <div class="card-title"><i class="fa-solid fa-bullhorn" style="color:var(--accent-amber);"></i> LinkedIn "Hiring Posts" Radar (Unlisted Jobs)</div>
            <span class="badge badge-warning">Direct Recruiter Emails</span>
          </div>
          <p class="card-desc">Finds founders and hiring managers posting <em>"we are hiring — send resume / DM me"</em> in the feed before formal job listings appear. Open the results tab and click <strong>Pull Open Job Tab</strong> above to auto-extract their emails!</p>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Role / Skill</label>
              <input type="text" id="liPostRole" class="input" placeholder='e.g., "Frontend" OR "React"'>
            </div>
            <div class="form-group">
              <label class="form-label">City / Remote (Opt)</label>
              <input type="text" id="liPostExtra" class="input" placeholder="e.g., India or Remote">
            </div>
            <div class="form-group" style="max-width:135px;">
              <label class="form-label">Freshness</label>
              <select id="liPostDate" class="select">
                <option value="past-24h" selected>Past 24 Hours</option>
                <option value="past-week">Past Week</option>
                <option value="past-month">Past Month</option>
              </select>
            </div>
          </div>
          <button id="launchLiPostsBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-bolt"></i> Launch Hiring Posts Search</button>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="card-title"><i class="fa-solid fa-star" style="color:var(--accent-emerald);"></i> Saved Daily Sniper Searches</div>
          </div>
          <div id="savedSearchesList" style="display:flex; flex-direction:column; gap:8px;"></div>
        </div>
      </div>
    </div>

    <!-- =========================================================
         TAB 3: DIRECT EMPLOYER ATS WATCHLIST & CROSS-ATS X-RAY
         ========================================================= -->
    <div id="jtab-ats" style="display:none; flex-direction:column; gap:16px;">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-building-circle-check" style="color:var(--accent-emerald);"></i> Direct Employer ATS Radar (Greenhouse / Lever / Ashby)</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="resetWatchlistBtn" class="btn btn-secondary btn-sm">Reset Default Companies</button>
            <button id="sweepAllAtsBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-radar"></i> Sweep All Watchlist Boards Live</button>
          </div>
        </div>
        <p class="card-desc">Queries live official company ATS JSON APIs directly—zero ghost jobs, zero aggregator lag. Add any company using Greenhouse, Lever, or Ashby below.</p>

        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Filter Role Keywords</label>
            <input type="text" id="atsFilterKw" class="input" placeholder="e.g., engineer, security, analyst, product">
          </div>
          <div class="form-group">
            <label class="form-label">Filter Location</label>
            <input type="text" id="atsFilterLoc" class="input" placeholder="e.g., India, Bengaluru, Remote">
          </div>
          <div class="form-group" style="max-width:140px;">
            <label class="form-label">Add Company</label>
            <input type="text" id="newAtsCompany" class="input" placeholder="Name">
          </div>
          <div class="form-group" style="max-width:130px;">
            <label class="form-label">ATS Platform</label>
            <select id="newAtsPlatform" class="select">
              <option value="greenhouse">Greenhouse</option>
              <option value="lever">Lever</option>
              <option value="ashby">Ashby</option>
            </select>
          </div>
          <div class="form-group" style="max-width:155px;">
            <label class="form-label">Board Slug</label>
            <input type="text" id="newAtsSlug" class="input mono" placeholder="e.g., stripe">
          </div>
          <button id="addAtsWatchBtn" class="btn btn-secondary"><i class="fa-solid fa-plus"></i> Add</button>
        </div>

        <div id="atsWatchlistChips" style="display:flex; flex-wrap:wrap; gap:8px;"></div>
        <div id="atsStatusText" class="card-desc"></div>
        <div id="atsResultsContainer"></div>
      </div>

      <!-- Cross-ATS Google X-Ray Matrix -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-magnifying-glass-chart" style="color:var(--accent-purple);"></i> Cross-ATS &amp; Indian Portals Google X-Ray Matrix</div>
          <span class="badge badge-purple">12 Direct Portals</span>
        </div>
        <p class="card-desc">Instant time-filtered X-Ray searches across ATS portals that do not expose open APIs (Workday, Darwinbox India, Zoho Recruit, Keka, Naukri, Instahyre, Hirist, Wellfound, Internshala).</p>
        <div class="form-row">
          <div class="form-group" style="flex:1.6;">
            <label class="form-label">Target Role / Skills</label>
            <input type="text" id="xrayRoleInput" class="input" placeholder="e.g., Full Stack Developer OR Cyber Security">
          </div>
          <div class="form-group" style="flex:1;">
            <label class="form-label">City / Country / Remote</label>
            <input type="text" id="xrayLocInput" class="input" placeholder="e.g., India OR Remote">
          </div>
          <div class="form-group" style="max-width:150px;">
            <label class="form-label">Google Freshness</label>
            <select id="xrayTimeSelect" class="select">
              <option value="qdr:d" selected>Past 24 Hours</option>
              <option value="qdr:w">Past 7 Days</option>
              <option value="qdr:m">Past 30 Days</option>
              <option value="">Any Time</option>
            </select>
          </div>
          <button id="genAtsXrayBtn" class="btn btn-primary"><i class="fa-solid fa-bolt"></i> Build X-Ray Matrix</button>
        </div>
        <div id="atsXrayOutput" style="display:flex; flex-wrap:wrap; gap:8px;"></div>
      </div>
    </div>

    <!-- =========================================================
         TAB 4: RESUME ATS MATCHER & COLD OUTREACH STUDIO
         ========================================================= -->
    <div id="jtab-matcher" style="display:none; flex-direction:column; gap:16px;">
      <div class="grid-2" style="margin-bottom:0;">
        <div class="card">
          <div class="card-header">
            <div class="card-title"><i class="fa-solid fa-file-lines" style="color:var(--accent-cyan);"></i> Your Master Resume (Saved Locally)</div>
            <button id="saveResumeBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-floppy-disk"></i> Save Resume</button>
          </div>
          <div class="form-group">
            <label class="form-label">Your Name (Used in Outreach Templates)</label>
            <input type="text" id="candNameInput" class="input" value="${escapeHtml(savedResume.name || 'Gopal')}">
          </div>
          <div class="form-group">
            <label class="form-label">Paste Full Resume Text / Skills Summary</label>
            <textarea id="resumeTextInput" class="textarea" style="min-height:220px;" placeholder="Paste your resume text, skills, projects, and experience here...">${escapeHtml(savedResume.text || '')}</textarea>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="card-title"><i class="fa-solid fa-bullseye" style="color:var(--accent-amber);"></i> Target Job Description (JD)</div>
            <button id="runAtsMatchBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-calculator"></i> Score Match &amp; Draft Outreach</button>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Role Title</label>
              <input type="text" id="matchRoleInput" class="input" placeholder="e.g., Security Analyst">
            </div>
            <div class="form-group">
              <label class="form-label">Company</label>
              <input type="text" id="matchCompanyInput" class="input" placeholder="e.g., Razorpay">
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Job URL (Optional)</label>
            <input type="text" id="matchUrlInput" class="input mono" placeholder="https://...">
          </div>
          <div class="form-group">
            <label class="form-label">Job Description Text</label>
            <textarea id="matchJdInput" class="textarea" style="min-height:130px;" placeholder="Click 'Match' on any job in Tabs 1 or 3, or paste a Job Description here..."></textarea>
          </div>
        </div>
      </div>

      <div id="matcherOutputCard" class="card" style="display:none;"></div>
    </div>

    <!-- =========================================================
         TAB 5: PERSONAL JOB APPLICATION CRM PIPELINE
         ========================================================= -->
    <div id="jtab-crm" style="display:none; flex-direction:column; gap:16px;">
      <div class="grid-4" id="crmKpiRow" style="margin-bottom:0;"></div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-table-list" style="color:var(--accent-emerald);"></i> Personal Application &amp; Recruiter Outreach Pipeline</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <select id="crmFilterStatus" class="select" style="width:155px; padding:6px 10px;">
              <option value="ALL">All Statuses</option>
              <option value="Saved">Saved</option>
              <option value="Applied">Applied</option>
              <option value="Outreach Sent">Outreach Sent</option>
              <option value="Interview">Interview</option>
              <option value="Offer">Offer</option>
              <option value="Rejected">Rejected</option>
            </select>
            <button id="exportCrmXlsxBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> Export XLSX</button>
            <button id="exportCrmJsonBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> JSON</button>
          </div>
        </div>

        <!-- Quick Manual Add -->
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Role Title</label>
            <input type="text" id="crmAddTitle" class="input" placeholder="e.g., Frontend Engineer">
          </div>
          <div class="form-group">
            <label class="form-label">Company</label>
            <input type="text" id="crmAddCompany" class="input" placeholder="e.g., Zoho">
          </div>
          <div class="form-group">
            <label class="form-label">Job URL</label>
            <input type="text" id="crmAddUrl" class="input" placeholder="https://...">
          </div>
          <div class="form-group">
            <label class="form-label">Recruiter Email (Opt)</label>
            <input type="text" id="crmAddEmail" class="input" placeholder="hr@company.com">
          </div>
          <button id="crmManualAddBtn" class="btn btn-primary"><i class="fa-solid fa-plus"></i> Add</button>
        </div>

        <div id="crmTableContainer"></div>
      </div>
    </div>
  `;

  /* =========================================================
     TAB SWITCHING
     ========================================================= */
  const jPanels = {
    aggregator: container.querySelector('#jtab-aggregator'),
    linkedin: container.querySelector('#jtab-linkedin'),
    ats: container.querySelector('#jtab-ats'),
    matcher: container.querySelector('#jtab-matcher'),
    crm: container.querySelector('#jtab-crm')
  };

  function switchTab(tabId) {
    container.querySelectorAll('#jobHunterTabs .tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabId);
    });
    Object.entries(jPanels).forEach(([k, el]) => {
      el.style.display = k === tabId ? 'flex' : 'none';
    });
    if (tabId === 'crm') renderCRMTable();
    if (tabId === 'ats') renderWatchlistChips();
    if (tabId === 'linkedin') {
      updateLinkedInUrlPreview();
      renderSavedSearches();
    }
  }

  container.querySelectorAll('#jobHunterTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  function updateCrmBadge() {
    const el = container.querySelector('#crmTabCount');
    if (el) el.textContent = String(jobStore.getCRM().length);
  }

  /* =========================================================
     SHARED JOB TABLE RENDERER (WITH 1-CLICK OSINT PIVOTS)
     ========================================================= */
  function renderJobsTable(targetEl, jobsList, tablePrefix) {
    if (!jobsList.length) {
      targetEl.innerHTML = `<p class="card-desc">No jobs matched your current filters. Try broadening keywords or enabling more sources.</p>`;
      return;
    }

    targetEl.innerHTML = `
      <div class="table-wrap" style="max-height:540px; overflow-y:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Role &amp; Freshness</th>
              <th>Company &amp; Location</th>
              <th>Salary / Recruiter</th>
              <th>Source</th>
              <th style="min-width:255px;">Apply &amp; OSINT Actions</th>
            </tr>
          </thead>
          <tbody>
            ${jobsList
              .map((j, idx) => {
                const flag = getFreshnessFlag(j.ageHours);
                return `
                  <tr>
                    <td>
                      <strong>${escapeHtml(j.title)}</strong>
                      <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:4px;">
                        <span class="badge ${flag.cls}" style="font-size:10px;">${flag.label}</span>
                        <span class="mono" style="font-size:10.5px; color:var(--text-muted);">${escapeHtml(formatAgeLabel(j.ageHours))}</span>
                        ${j.remote ? '<span class="badge badge-purple" style="font-size:10px;">Remote</span>' : ''}
                      </div>
                    </td>
                    <td>
                      <strong>${escapeHtml(j.company)}</strong>
                      <div style="font-size:11.5px; color:var(--text-secondary);">${escapeHtml(j.location)}</div>
                    </td>
                    <td style="font-size:11.5px;">
                      ${j.salary ? `<div class="mono" style="color:var(--accent-emerald);">${escapeHtml(j.salary)}</div>` : '<span style="color:var(--text-muted);">—</span>'}
                      ${j.recruiterEmail ? `<div class="mono" style="color:var(--accent-amber); margin-top:2px;"><i class="fa-solid fa-envelope"></i> ${escapeHtml(j.recruiterEmail)}</div>` : ''}
                    </td>
                    <td><span class="badge badge-info" style="font-size:10.5px;">${escapeHtml(j.source)}</span></td>
                    <td>
                      <div style="display:flex; flex-wrap:wrap; gap:4px;">
                        ${j.url ? `<a href="${escapeHtml(j.url)}" target="_blank" rel="noopener" class="btn btn-primary btn-xs"><i class="fa-solid fa-arrow-up-right-from-square"></i> Apply</a>` : ''}
                        <button class="btn btn-success btn-xs" data-${tablePrefix}-track="${idx}" title="Save to Application CRM"><i class="fa-solid fa-bookmark"></i> Track</button>
                        <button class="btn btn-secondary btn-xs" data-${tablePrefix}-match="${idx}" title="Score Resume ATS & Draft Cold Email"><i class="fa-solid fa-file-circle-check"></i> Match</button>
                        <button class="pivot-chip" data-${tablePrefix}-prosp="${idx}" title="Find Hiring Manager / HR Email in Prospector"><i class="fa-solid fa-user-tie"></i> Recruiter</button>
                        <button class="pivot-chip" data-${tablePrefix}-verify="${idx}" title="Verify Company Legitimacy (Domain / Gov Intel)"><i class="fa-solid fa-shield-halved"></i> Verify Co.</button>
                      </div>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    targetEl.querySelectorAll(`[data-${tablePrefix}-track]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const job = jobsList[Number(btn.dataset[`${tablePrefix}Track`])];
        const res = jobStore.addToCRM(job);
        updateCrmBadge();
        showToast(res.added ? `Saved "${job.title}" to Application CRM!` : 'Already tracked in your CRM.', res.added ? 'success' : 'info');
      });
    });

    targetEl.querySelectorAll(`[data-${tablePrefix}-match]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const job = jobsList[Number(btn.dataset[`${tablePrefix}Match`])];
        container.querySelector('#matchRoleInput').value = job.title;
        container.querySelector('#matchCompanyInput').value = job.company;
        container.querySelector('#matchUrlInput').value = job.url || '';
        container.querySelector('#matchJdInput').value = job.description || `${job.title} at ${job.company} (${job.location}). Skills: ${(job.tags || []).join(', ')}`;
        switchTab('matcher');
        runAtsMatcher();
      });
    });

    targetEl.querySelectorAll(`[data-${tablePrefix}-prosp]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const job = jobsList[Number(btn.dataset[`${tablePrefix}Prosp`])];
        pivotTo('prospector', { domain: job.domain, company: job.company, autoRun: Boolean(job.domain) });
      });
    });

    targetEl.querySelectorAll(`[data-${tablePrefix}-verify]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const job = jobsList[Number(btn.dataset[`${tablePrefix}Verify`])];
        if (job.domain) pivotTo('domain-intel', { domain: job.domain, autoRun: true });
        else pivotTo('gov-registry', { query: job.company, autoRun: true });
      });
    });
  }

  /* =========================================================
     BRIDGE STATUS CHECK & EXTENSION TAB PULL
     ========================================================= */
  async function checkJobSpyStatus() {
    const badge = container.querySelector('#jobBridgeBadge');
    const status = await localBridge.checkPythonBridge();
    if (status.online && (status.tools || []).includes('jobspy')) {
      badge.className = 'badge badge-success';
      badge.textContent = 'Local JobSpy Ready';
      container.querySelector('#useJobSpyCheck').checked = true;
    } else if (status.online) {
      badge.className = 'badge badge-warning';
      badge.textContent = 'Bridge Online (Install JobSpy)';
    } else {
      badge.className = 'badge badge-info';
      badge.textContent = 'Static Mode (Bridge Offline)';
    }
  }
  checkJobSpyStatus();

  async function pullFromOpenJobTab() {
    try {
      const res = await localBridge.extScrapeJobTab();
      const raw = res?.jobs || [];
      if (!raw.length) {
        return showToast('No job cards found on the open portal tab. Scroll down to load listings and try again.', 'warning');
      }
      const imported = raw.map(normalizeBridgeOrExtJob);
      activeJobs = deduplicateAndFilterJobs([...imported, ...activeJobs], {});
      container.querySelector('#aggCountBadge').textContent = String(activeJobs.length);
      renderJobsTable(container.querySelector('#aggResultsContainer'), activeJobs, 'agg');
      switchTab('aggregator');
      const emailsFound = imported.filter((j) => j.recruiterEmail).length;
      storage.addHistory('Extension Job Pull', res.tabTitle || 'Open Portal', `${imported.length} jobs (${emailsFound} direct emails)`);
      showToast(`Extracted ${imported.length} job(s)/posts (${emailsFound} recruiter email(s))!`, 'success');
    } catch (err) {
      showToast(err.message, 'warning');
    }
  }

  container.querySelector('#pullExtJobsTab1Btn').addEventListener('click', pullFromOpenJobTab);
  container.querySelector('#pullExtJobsTab2Btn').addEventListener('click', pullFromOpenJobTab);

  /* =========================================================
     TAB 1: MULTI-SOURCE AGGREGATOR + JOBSPY RUNNERS
     ========================================================= */
  function readAggFilters() {
    return {
      keywords: container.querySelector('#aggKeywords').value.trim(),
      excludeKeywords: container.querySelector('#aggExclude').value.trim(),
      location: container.querySelector('#aggLocation').value.trim(),
      maxAgeHours: Number(container.querySelector('#aggMaxAge').value) || 0,
      minSalary: Number(container.querySelector('#aggMinSalary').value) || 0,
      remoteOnly: container.querySelector('#aggRemoteOnly').checked,
      country: container.querySelector('#aggCountry').value
    };
  }

  async function runJobSpySweep(filters, statusEl) {
    const sites = Array.from(container.querySelectorAll('.jobspy-site:checked')).map((c) => c.value);
    const countryMap = { in: 'India', us: 'USA', gb: 'UK', de: 'Germany', sg: 'Singapore', ae: 'UAE', ca: 'Canada', au: 'Australia' };
    if (statusEl) statusEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Running Local JobSpy across ${sites.join(', ')}...`;

    const res = await localBridge.bridgeScrapeJobs({
      sites,
      query: filters.keywords || 'software developer',
      location: filters.location || countryMap[filters.country] || 'India',
      country: countryMap[filters.country] || 'India',
      hoursOld: filters.maxAgeHours || 72,
      remoteOnly: filters.remoteOnly,
      limit: 20
    });
    return (res.jobs || []).map(normalizeBridgeOrExtJob);
  }

  container.querySelector('#runJobSpyOnlyBtn').addEventListener('click', async () => {
    const statusEl = container.querySelector('#aggStatusText');
    const btn = container.querySelector('#runJobSpyOnlyBtn');
    const filters = readAggFilters();
    btn.disabled = true;

    try {
      const scraped = await runJobSpySweep(filters, statusEl);
      activeJobs = deduplicateAndFilterJobs(scraped, {
        excludeKeywords: filters.excludeKeywords,
        minSalary: filters.minSalary
      });
      container.querySelector('#aggCountBadge').textContent = String(activeJobs.length);
      renderJobsTable(container.querySelector('#aggResultsContainer'), activeJobs, 'agg');
      statusEl.textContent = `Local JobSpy returned ${activeJobs.length} deduplicated job(s).`;
      storage.incrementStat('totalScans');
      storage.addHistory('JobSpy Sweep', filters.keywords || 'All', `${activeJobs.length} jobs`);
      showToast(`JobSpy found ${activeJobs.length} jobs!`, 'success');
    } catch (err) {
      statusEl.innerHTML = `<span style="color:var(--accent-rose);">${escapeHtml(err.message)}</span>`;
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  container.querySelector('#runAggSearchBtn').addEventListener('click', async () => {
    const btn = container.querySelector('#runAggSearchBtn');
    const statusEl = container.querySelector('#aggStatusText');
    const filters = readAggFilters();
    const selectedSources = Array.from(container.querySelectorAll('.agg-src:checked')).map((c) => c.value);
    const includeJobSpy = container.querySelector('#useJobSpyCheck').checked;

    if (!selectedSources.length && !includeJobSpy) {
      return showToast('Select at least one job source.', 'warning');
    }

    btn.disabled = true;
    statusEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Querying ${selectedSources.length + (includeJobSpy ? 1 : 0)} source(s) concurrently...`;

    const primaryKw = filters.keywords.split(/[,|]+/)[0]?.trim() || '';
    const tasks = [];

    const addTask = (name, promise) => {
      tasks.push(
        promise
          .then((rows) => ({ name, ok: true, rows: Array.isArray(rows) ? rows : [] }))
          .catch((err) => ({ name, ok: false, error: err.message, rows: [] }))
      );
    };

    if (selectedSources.includes('remotive')) addTask('Remotive', fetchRemotiveJobs(primaryKw));
    if (selectedSources.includes('jobicy')) addTask('Jobicy', fetchJobicyJobs(primaryKw));
    if (selectedSources.includes('arbeitnow')) addTask('Arbeitnow', fetchArbeitnowJobs(false));
    if (selectedSources.includes('arbeitnow_uk')) addTask('Arbeitnow UK', fetchArbeitnowJobs(true));
    if (selectedSources.includes('themuse')) addTask('The Muse', fetchTheMuseJobs(filters.location));
    if (selectedSources.includes('remoteok')) addTask('RemoteOK', fetchRemoteOKJobs());
    if (selectedSources.includes('himalayas')) addTask('Himalayas', fetchHimalayasJobs(primaryKw));
    if (selectedSources.includes('adzuna')) addTask('Adzuna', fetchAdzunaJobs(primaryKw, filters.location, filters.country));
    if (selectedSources.includes('jooble')) addTask('Jooble', fetchJoobleJobs(primaryKw, filters.location));
    if (selectedSources.includes('reed')) addTask('Reed UK', fetchReedUkJobs(primaryKw, filters.location));
    if (selectedSources.includes('usajobs')) addTask('USAJOBS', fetchUsaJobs(primaryKw, filters.location));
    if (includeJobSpy && localBridge.bridgeOnline) addTask('JobSpy', runJobSpySweep(filters));

    const results = await Promise.all(tasks);
    const combined = results.flatMap((r) => r.rows);
    const failed = results.filter((r) => !r.ok).map((r) => r.name);

    activeJobs = deduplicateAndFilterJobs(combined, filters);
    container.querySelector('#aggCountBadge').textContent = String(activeJobs.length);
    renderJobsTable(container.querySelector('#aggResultsContainer'), activeJobs, 'agg');

    statusEl.textContent = `Loaded ${activeJobs.length} deduplicated jobs from ${combined.length} raw hits.${failed.length ? ` (Skipped/Blocked: ${failed.join(', ')})` : ''}`;
    storage.incrementStat('totalScans');
    storage.addHistory('Job Aggregator', filters.keywords || 'All Roles', `${activeJobs.length} deduplicated jobs`);
    btn.disabled = false;
  });

  container.querySelector('#exportAggXlsxBtn').addEventListener('click', () => {
    if (!activeJobs.length) return showToast('No jobs to export.', 'info');
    exporter.toXLSX(
      activeJobs.map((j) => ({
        Title: j.title,
        Company: j.company,
        Location: j.location,
        Remote: j.remote ? 'Yes' : 'No',
        Salary: j.salary,
        Age: formatAgeLabel(j.ageHours),
        RecruiterEmail: j.recruiterEmail,
        Source: j.source,
        ApplyURL: j.url
      })),
      'JobsFeed',
      `jobs-feed-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  });

  container.querySelector('#exportAggJsonBtn').addEventListener('click', () => {
    if (!activeJobs.length) return showToast('No jobs to export.', 'info');
    exporter.toJSON(activeJobs, `jobs-feed-${new Date().toISOString().slice(0, 10)}.json`);
  });

  /* =========================================================
     TAB 2: LINKEDIN POWER-FILTER SNIPER & HIRING POSTS
     ========================================================= */
  function readLinkedInOpts() {
    return {
      keywords: container.querySelector('#liKeywords').value,
      geoId: container.querySelector('#liGeoSelect').value,
      locationText: container.querySelector('#liCustomLoc').value,
      tprSeconds: container.querySelector('#liTprSelect').value,
      under10Applicants: container.querySelector('#liUnder10').checked,
      easyApply: container.querySelector('#liEasyApply').checked,
      verifiedOnly: container.querySelector('#liVerified').checked,
      inYourNetwork: container.querySelector('#liInNetwork').checked,
      guestCleanMode: container.querySelector('#liGuestClean').checked,
      workTypes: Array.from(container.querySelectorAll('.li-wt:checked')).map((c) => c.value),
      expLevels: Array.from(container.querySelectorAll('.li-exp:checked')).map((c) => c.value),
      jobTypes: Array.from(container.querySelectorAll('.li-jt:checked')).map((c) => c.value),
      companyIds: container.querySelector('#liCompanyIds').value,
      sortBy: container.querySelector('#liSortBy').value
    };
  }

  function updateLinkedInUrlPreview() {
    const url = buildLinkedInJobUrl(readLinkedInOpts());
    container.querySelector('#liUrlPreview').textContent = url;
    return url;
  }

  container.querySelectorAll('#jtab-linkedin input, #jtab-linkedin select').forEach((el) => {
    el.addEventListener('input', updateLinkedInUrlPreview);
    el.addEventListener('change', updateLinkedInUrlPreview);
  });

  container.querySelector('#launchLiSniperBtn').addEventListener('click', () => {
    const url = updateLinkedInUrlPreview();
    window.open(url, '_blank', 'noopener');
    storage.incrementStat('dorksLaunched');
    storage.addHistory('LinkedIn Sniper', container.querySelector('#liKeywords').value || 'All', 'Launched power filter');
  });

  container.querySelector('#copyLiUrlBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText(updateLinkedInUrlPreview());
    showToast('LinkedIn Sniper URL copied!', 'success');
  });

  function renderSavedSearches() {
    const list = jobStore.getSavedSearches();
    const el = container.querySelector('#savedSearchesList');
    if (!list.length) {
      el.innerHTML = `<p class="card-desc">No saved searches yet. Configure your filters above and click <strong>Save Daily Search</strong> for 1-click daily hunting.</p>`;
      return;
    }
    el.innerHTML = list
      .map(
        (s, i) => `
      <div class="status-pill" style="justify-content:space-between; gap:8px;">
        <div style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          <strong>${escapeHtml(s.label)}</strong>
        </div>
        <div style="display:flex; gap:6px; flex-shrink:0;">
          <a href="${escapeHtml(s.url)}" target="_blank" rel="noopener" class="btn btn-primary btn-xs">Open</a>
          <button class="btn btn-danger btn-xs" data-del-saved="${i}"><i class="fa-solid fa-xmark"></i></button>
        </div>
      </div>`
      )
      .join('');

    el.querySelectorAll('[data-del-saved]').forEach((b) => {
      b.addEventListener('click', () => {
        const cur = jobStore.getSavedSearches();
        cur.splice(Number(b.dataset.delSaved), 1);
        jobStore.saveSavedSearches(cur);
        renderSavedSearches();
      });
    });
  }

  container.querySelector('#saveLiSearchBtn').addEventListener('click', () => {
    const url = updateLinkedInUrlPreview();
    const kw = container.querySelector('#liKeywords').value.trim() || 'LinkedIn Search';
    const geoLabel = container.querySelector('#liGeoSelect').selectedOptions[0]?.textContent || '';
    const tprLabel = container.querySelector('#liTprSelect').selectedOptions[0]?.textContent || '';
    const cur = jobStore.getSavedSearches();
    cur.unshift({ label: `${kw} • ${geoLabel} (${tprLabel})`, url, savedAt: new Date().toISOString() });
    jobStore.saveSavedSearches(cur.slice(0, 20));
    renderSavedSearches();
    showToast('Saved to Daily Sniper Searches!', 'success');
  });

  container.querySelector('#launchLiPostsBtn').addEventListener('click', () => {
    const role = container.querySelector('#liPostRole').value.trim();
    const extra = container.querySelector('#liPostExtra').value.trim();
    const date = container.querySelector('#liPostDate').value;
    const url = buildLinkedInHiringPostsUrl(role, extra, date);
    window.open(url, '_blank', 'noopener');
    storage.incrementStat('dorksLaunched');
    storage.addHistory('LinkedIn Hiring Posts', role || 'Hiring Feed', date);
  });

  /* =========================================================
     TAB 3: DIRECT EMPLOYER ATS WATCHLIST & CROSS-ATS X-RAY
     ========================================================= */
  function renderWatchlistChips() {
    const wl = jobStore.getWatchlist();
    const el = container.querySelector('#atsWatchlistChips');
    el.innerHTML = wl
      .map(
        (w, i) => `
      <span class="status-pill" style="gap:6px; font-size:12px;">
        <strong>${escapeHtml(w.company)}</strong>
        <span class="badge badge-info" style="font-size:10px;">${escapeHtml(w.ats)}</span>
        <button class="btn btn-secondary btn-xs" data-sweep-one="${i}" title="Sweep only ${escapeHtml(w.company)}" style="padding:2px 6px;"><i class="fa-solid fa-play"></i></button>
        <button class="btn btn-danger btn-xs" data-del-ats="${i}" title="Remove" style="padding:2px 6px;"><i class="fa-solid fa-xmark"></i></button>
      </span>`
      )
      .join('');

    el.querySelectorAll('[data-del-ats]').forEach((b) => {
      b.addEventListener('click', () => {
        const cur = jobStore.getWatchlist();
        cur.splice(Number(b.dataset.delAts), 1);
        jobStore.saveWatchlist(cur);
        renderWatchlistChips();
      });
    });

    el.querySelectorAll('[data-sweep-one]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = jobStore.getWatchlist()[Number(b.dataset.sweepOne)];
        if (item) runAtsSweep([item]);
      });
    });
  }

  container.querySelector('#addAtsWatchBtn').addEventListener('click', () => {
    const company = container.querySelector('#newAtsCompany').value.trim();
    const ats = container.querySelector('#newAtsPlatform').value;
    const slug = container.querySelector('#newAtsSlug').value.trim().toLowerCase();
    if (!company || !slug) return showToast('Enter both Company Name and ATS Board Slug.', 'warning');
    const cur = jobStore.getWatchlist();
    cur.unshift({ company, ats, slug, domain: `${slug}.com` });
    jobStore.saveWatchlist(cur);
    container.querySelector('#newAtsCompany').value = '';
    container.querySelector('#newAtsSlug').value = '';
    renderWatchlistChips();
    showToast(`Added ${company} (${ats}) to ATS Watchlist.`, 'success');
  });

  container.querySelector('#resetWatchlistBtn').addEventListener('click', () => {
    jobStore.saveWatchlist(DEFAULT_ATS_WATCHLIST);
    renderWatchlistChips();
    showToast('Restored default ATS company watchlist.', 'info');
  });

  async function runAtsSweep(entries) {
    const statusEl = container.querySelector('#atsStatusText');
    const outEl = container.querySelector('#atsResultsContainer');
    const kw = container.querySelector('#atsFilterKw').value.trim();
    const loc = container.querySelector('#atsFilterLoc').value.trim();

    statusEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Sweeping ${entries.length} direct employer ATS board(s)...`;
    const settled = await Promise.allSettled(entries.map((e) => fetchAtsBoard(e)));
    const allRaw = settled.filter((s) => s.status === 'fulfilled').flatMap((s) => s.value);
    const failedCount = settled.filter((s) => s.status === 'rejected').length;

    atsJobs = deduplicateAndFilterJobs(allRaw, { keywords: kw, location: loc });
    renderJobsTable(outEl, atsJobs, 'ats');
    statusEl.textContent = `Direct ATS Sweep complete: ${atsJobs.length} matching live opening(s) out of ${allRaw.length} total roles across ${entries.length - failedCount}/${entries.length} boards.`;
    storage.incrementStat('totalScans');
    storage.addHistory('Direct ATS Sweep', `${entries.length} boards`, `${atsJobs.length} matching openings`);
  }

  container.querySelector('#sweepAllAtsBtn').addEventListener('click', () => {
    runAtsSweep(jobStore.getWatchlist());
  });

  function renderAtsXrayLinks() {
    const role = container.querySelector('#xrayRoleInput').value.trim();
    const loc = container.querySelector('#xrayLocInput').value.trim();
    const timeCode = container.querySelector('#xrayTimeSelect').value;
    const links = buildAtsXrayUrls(role, loc, timeCode);
    container.querySelector('#atsXrayOutput').innerHTML = links
      .map((l) => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm"><i class="fa-brands fa-google" style="color:var(--accent-cyan);"></i> ${escapeHtml(l.name)}</a>`)
      .join('');
  }
  container.querySelector('#genAtsXrayBtn').addEventListener('click', () => {
    renderAtsXrayLinks();
    storage.incrementStat('dorksLaunched');
  });
  renderAtsXrayLinks();

  /* =========================================================
     TAB 4: RESUME ATS MATCHER & COLD OUTREACH STUDIO
     ========================================================= */
  container.querySelector('#saveResumeBtn').addEventListener('click', () => {
    jobStore.saveResume({
      name: container.querySelector('#candNameInput').value.trim() || 'Gopal',
      text: container.querySelector('#resumeTextInput').value
    });
    showToast('Master Resume saved locally in your browser.', 'success');
  });

  function runAtsMatcher() {
    const candName = container.querySelector('#candNameInput').value.trim() || 'Gopal';
    const resumeText = container.querySelector('#resumeTextInput').value.trim();
    const jdText = container.querySelector('#matchJdInput').value.trim();
    const role = container.querySelector('#matchRoleInput').value.trim();
    const company = container.querySelector('#matchCompanyInput').value.trim();
    const jobUrl = container.querySelector('#matchUrlInput').value.trim();
    const outCard = container.querySelector('#matcherOutputCard');

    if (!jdText) return showToast('Paste a Job Description (or click Match on any job row).', 'warning');

    jobStore.saveResume({ name: candName, text: resumeText });

    const result = scoreResumeAgainstJD(resumeText, jdText);
    const templates = generateOutreachTemplates({
      candidateName: candName,
      role,
      company,
      matchedSkills: result.matched,
      jobUrl
    });

    const scoreColor = result.score >= 70 ? 'var(--accent-emerald)' : result.score >= 45 ? 'var(--accent-amber)' : 'var(--accent-rose)';

    outCard.style.display = 'flex';
    outCard.innerHTML = `
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-chart-pie" style="color:var(--accent-emerald);"></i> ATS Match &amp; Direct Outreach Pack</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${company ? `<button id="matcherFindHrBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-user-tie"></i> Find ${escapeHtml(company)} Hiring Manager</button>` : ''}
        </div>
      </div>

      <div class="grid-3" style="margin-bottom:0;">
        <div class="kpi-card" style="background:var(--bg-input);">
          <span class="kpi-label">ATS Keyword Match</span>
          <span class="kpi-value" style="color:${scoreColor};">${result.score}%</span>
          <span class="kpi-sub">${result.matched.length} of ${result.matched.length + result.missing.length} top JD terms</span>
        </div>
        <div class="card" style="background:var(--bg-input); padding:12px;">
          <span class="form-label">Matched Keywords (${result.matched.length})</span>
          <div style="display:flex; flex-wrap:wrap; gap:5px; margin-top:6px;">
            ${result.matched.slice(0, 22).map((k) => `<span class="badge badge-success">${escapeHtml(k)}</span>`).join('') || '<span class="card-desc">Paste your resume text to compare</span>'}
          </div>
        </div>
        <div class="card" style="background:var(--bg-input); padding:12px;">
          <span class="form-label">Missing Keywords to Add (${result.missing.length})</span>
          <div style="display:flex; flex-wrap:wrap; gap:5px; margin-top:6px;">
            ${result.missing.slice(0, 22).map((k) => `<span class="badge badge-danger">${escapeHtml(k)}</span>`).join('') || '<span class="card-desc">Great coverage!</span>'}
          </div>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:0;">
        <div class="card" style="background:var(--bg-input);">
          <div class="card-header">
            <div class="card-title" style="font-size:13.5px;">Direct Cold Email Draft</div>
            <button id="copyColdEmailBtn" class="btn btn-secondary btn-xs"><i class="fa-solid fa-copy"></i> Copy Email</button>
          </div>
          <div class="mono" style="font-size:11.5px; color:var(--accent-cyan);">Subject: ${escapeHtml(templates.subject)}</div>
          <textarea id="coldEmailBox" class="textarea" style="min-height:175px;">${escapeHtml(templates.emailBody)}</textarea>
        </div>

        <div class="card" style="background:var(--bg-input);">
          <div class="card-header">
            <div class="card-title" style="font-size:13.5px;">LinkedIn Recruiter / Hiring Manager DM</div>
            <button id="copyLiDmBtn" class="btn btn-secondary btn-xs"><i class="fa-solid fa-copy"></i> Copy DM</button>
          </div>
          <textarea id="liDmBox" class="textarea" style="min-height:120px;">${escapeHtml(templates.linkedinDm)}</textarea>
          <p class="card-desc">Tip: Click <strong>Find Hiring Manager</strong> above to locate the recruiter's verified work email and LinkedIn profile via your Prospector.</p>
        </div>
      </div>
    `;

    outCard.querySelector('#copyColdEmailBtn')?.addEventListener('click', async () => {
      await navigator.clipboard.writeText(`Subject: ${templates.subject}\n\n${outCard.querySelector('#coldEmailBox').value}`);
      showToast('Cold email copied to clipboard!', 'success');
    });

    outCard.querySelector('#copyLiDmBtn')?.addEventListener('click', async () => {
      await navigator.clipboard.writeText(outCard.querySelector('#liDmBox').value);
      showToast('LinkedIn DM copied to clipboard!', 'success');
    });

    outCard.querySelector('#matcherFindHrBtn')?.addEventListener('click', () => {
      pivotTo('prospector', { domain: guessDomain(company, jobUrl), company });
    });
  }

  container.querySelector('#runAtsMatchBtn').addEventListener('click', runAtsMatcher);

  /* =========================================================
     TAB 5: PERSONAL JOB APPLICATION CRM PIPELINE
     ========================================================= */
  const STATUS_OPTIONS = ['Saved', 'Applied', 'Outreach Sent', 'Interview', 'Offer', 'Rejected'];

  function renderCRMTable() {
    const all = jobStore.getCRM();
    updateCrmBadge();

    const kpiRow = container.querySelector('#crmKpiRow');
    kpiRow.innerHTML = `
      <div class="kpi-card">
        <span class="kpi-label">Total Tracked</span>
        <span class="kpi-value">${all.length}</span>
        <span class="kpi-sub">Saved pipeline</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Applied / Outreach</span>
        <span class="kpi-value" style="color:var(--accent-cyan);">${all.filter((x) => x.status === 'Applied' || x.status === 'Outreach Sent').length}</span>
        <span class="kpi-sub">Active submissions</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Interviews</span>
        <span class="kpi-value" style="color:var(--accent-amber);">${all.filter((x) => x.status === 'Interview').length}</span>
        <span class="kpi-sub">In progress</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Offers</span>
        <span class="kpi-value" style="color:var(--accent-emerald);">${all.filter((x) => x.status === 'Offer').length}</span>
        <span class="kpi-sub">Closed wins</span>
      </div>
    `;

    const filter = container.querySelector('#crmFilterStatus').value;
    const rows = filter === 'ALL' ? all : all.filter((x) => x.status === filter);
    const out = container.querySelector('#crmTableContainer');

    if (!rows.length) {
      out.innerHTML = `<p class="card-desc">No applications in this status yet. Click <strong>Track</strong> on any job listing or add one above.</p>`;
      return;
    }

    out.innerHTML = `
      <div class="table-wrap" style="max-height:460px; overflow-y:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Role &amp; Company</th>
              <th>Status</th>
              <th>Recruiter Contact</th>
              <th>Follow-Up / Notes</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (item) => `
              <tr>
                <td>
                  <strong>${escapeHtml(item.title)}</strong>
                  <div style="font-size:12px; color:var(--accent-cyan);">${escapeHtml(item.company)}</div>
                  <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(item.location || item.source)}</div>
                </td>
                <td>
                  <select class="select" data-crm-status="${escapeHtml(item.id)}" style="padding:5px 8px; font-size:12px; min-width:125px;">
                    ${STATUS_OPTIONS.map((st) => `<option value="${st}" ${item.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                  </select>
                </td>
                <td>
                  <input type="text" class="input mono" data-crm-email="${escapeHtml(item.id)}" value="${escapeHtml(item.recruiterEmail || '')}" placeholder="recruiter@company.com" style="padding:5px 8px; font-size:11.5px; margin-bottom:4px;">
                  <input type="text" class="input" data-crm-recname="${escapeHtml(item.id)}" value="${escapeHtml(item.recruiterName || '')}" placeholder="Recruiter / HM Name" style="padding:5px 8px; font-size:11.5px;">
                </td>
                <td>
                  <input type="date" class="input mono" data-crm-date="${escapeHtml(item.id)}" value="${escapeHtml(item.followUpDate || '')}" style="padding:4px 8px; font-size:11.5px; margin-bottom:4px;">
                  <input type="text" class="input" data-crm-notes="${escapeHtml(item.id)}" value="${escapeHtml(item.notes || '')}" placeholder="Salary / interview notes..." style="padding:5px 8px; font-size:11.5px;">
                </td>
                <td>
                  <div style="display:flex; flex-wrap:wrap; gap:4px;">
                    ${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener" class="pivot-chip">Open</a>` : ''}
                    <button class="pivot-chip" data-crm-prosp="${escapeHtml(item.id)}" title="Find HR/Hiring Manager"><i class="fa-solid fa-user-tie"></i></button>
                    ${item.recruiterEmail ? `<button class="pivot-chip" data-crm-verify="${escapeHtml(item.recruiterEmail)}" title="Verify Recruiter Email"><i class="fa-solid fa-check"></i></button>` : ''}
                    <button class="pivot-chip" data-crm-graph="${escapeHtml(item.id)}" title="Plot in Maltego Graph"><i class="fa-solid fa-diagram-project"></i></button>
                    <button class="btn btn-danger btn-xs" data-crm-del="${escapeHtml(item.id)}" title="Remove"><i class="fa-solid fa-trash"></i></button>
                  </div>
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    out.querySelectorAll('[data-crm-status]').forEach((el) => {
      el.addEventListener('change', () => {
        jobStore.updateCRM(el.dataset.crmStatus, { status: el.value });
        renderCRMTable();
      });
    });

    out.querySelectorAll('[data-crm-email]').forEach((el) => {
      el.addEventListener('change', () => jobStore.updateCRM(el.dataset.crmEmail, { recruiterEmail: el.value.trim() }));
    });

    out.querySelectorAll('[data-crm-recname]').forEach((el) => {
      el.addEventListener('change', () => jobStore.updateCRM(el.dataset.crmRecname, { recruiterName: el.value.trim() }));
    });

    out.querySelectorAll('[data-crm-date]').forEach((el) => {
      el.addEventListener('change', () => jobStore.updateCRM(el.dataset.crmDate, { followUpDate: el.value }));
    });

    out.querySelectorAll('[data-crm-notes]').forEach((el) => {
      el.addEventListener('change', () => jobStore.updateCRM(el.dataset.crmNotes, { notes: el.value }));
    });

    out.querySelectorAll('[data-crm-prosp]').forEach((b) => {
      b.addEventListener('click', () => {
        const it = jobStore.getCRM().find((x) => x.id === b.dataset.crmProsp);
        if (it) pivotTo('prospector', { domain: it.domain || guessDomain(it.company, it.url), company: it.company });
      });
    });

    out.querySelectorAll('[data-crm-verify]').forEach((b) => {
      b.addEventListener('click', () => pivotTo('email-suite', { email: b.dataset.crmVerify, autoRun: true }));
    });

    out.querySelectorAll('[data-crm-graph]').forEach((b) => {
      b.addEventListener('click', () => {
        const it = jobStore.getCRM().find((x) => x.id === b.dataset.crmGraph);
        if (!it) return;
        const cId = it.domain || `org:${it.company}`;
        storage.addGraphEntity(cId, it.company, it.domain ? 'domain' : 'company');
        storage.addGraphEntity(it.id, `${it.title} [${it.status}]`, 'entity');
        storage.addGraphLink(cId, it.id, 'HIRING_ROLE');
        if (it.recruiterEmail) {
          storage.addGraphEntity(it.recruiterEmail, it.recruiterEmail, 'email');
          storage.addGraphLink(cId, it.recruiterEmail, 'RECRUITER');
        }
        showToast('Plotted application & recruiter in Maltego Graph!', 'success');
        pivotTo('intel-graph', { tab: 'graph' });
      });
    });

    out.querySelectorAll('[data-crm-del]').forEach((b) => {
      b.addEventListener('click', () => {
        jobStore.deleteCRM(b.dataset.crmDel);
        renderCRMTable();
        showToast('Application removed from CRM.', 'info');
      });
    });
  }

  container.querySelector('#crmFilterStatus').addEventListener('change', renderCRMTable);

  container.querySelector('#crmManualAddBtn').addEventListener('click', () => {
    const title = container.querySelector('#crmAddTitle').value.trim();
    const company = container.querySelector('#crmAddCompany').value.trim();
    const url = container.querySelector('#crmAddUrl').value.trim();
    const recruiterEmail = container.querySelector('#crmAddEmail').value.trim();
    if (!title || !company) return showToast('Enter Role Title and Company.', 'warning');
    jobStore.addToCRM({ title, company, url, recruiterEmail, domain: guessDomain(company, url), source: 'Manual' });
    container.querySelector('#crmAddTitle').value = '';
    container.querySelector('#crmAddCompany').value = '';
    container.querySelector('#crmAddUrl').value = '';
    container.querySelector('#crmAddEmail').value = '';
    renderCRMTable();
    showToast('Added to Application CRM.', 'success');
  });

  container.querySelector('#exportCrmXlsxBtn').addEventListener('click', () => {
    const list = jobStore.getCRM();
    if (!list.length) return showToast('CRM is empty.', 'info');
    exporter.toXLSX(list, 'JobApplications', `job-applications-crm-${new Date().toISOString().slice(0, 10)}.xlsx`);
  });

  container.querySelector('#exportCrmJsonBtn').addEventListener('click', () => {
    const list = jobStore.getCRM();
    if (!list.length) return showToast('CRM is empty.', 'info');
    exporter.toJSON(list, `job-applications-crm-${new Date().toISOString().slice(0, 10)}.json`);
  });

  // Initialize defaults & handle incoming pivot params
  updateLinkedInUrlPreview();
  if (params?.tab) switchTab(params.tab);
  if (params?.keywords) container.querySelector('#aggKeywords').value = params.keywords;
}