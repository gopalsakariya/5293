import { deepCrawlWebsite } from '../core/webCrawler.js';
import {
  detectEmailPattern,
  generateEmailCandidates,
  splitName,
  parseLinkedInOrSerpInput,
  getLinkedInBookmarkletCode,
  extractIntelFromPDF
} from '../core/peopleEngine.js';
import { apiManager } from '../core/apiManager.js';
import { storage } from '../core/storage.js';
import { exporter } from '../core/export.js';
import { showToast, updateSidebarKeyHealth, pivotTo } from '../core/router.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const DEPARTMENT_XRAY = [
  {
    id: 'csuite',
    label: 'Founders & C-Suite',
    icon: 'fa-crown',
    roles: '"CEO" OR "Founder" OR "Co-Founder" OR "Managing Director" OR "Owner" OR "President" OR "Chairman"'
  },
  {
    id: 'tech',
    label: 'Tech & Security',
    icon: 'fa-microchip',
    roles: '"CTO" OR "CIO" OR "CISO" OR "VP Engineering" OR "Head of Engineering" OR "IT Head"'
  },
  {
    id: 'sales',
    label: 'Sales & Growth',
    icon: 'fa-chart-line',
    roles: '"VP Sales" OR "Head of Sales" OR "Business Development" OR "CRO" OR "Marketing Head" OR "CMO"'
  },
  {
    id: 'hr',
    label: 'HR & Talent',
    icon: 'fa-users',
    roles: '"HR Manager" OR "Head of HR" OR "CHRO" OR "Talent Acquisition" OR "People Operations"'
  },
  {
    id: 'finance',
    label: 'Finance & Procurement',
    icon: 'fa-coins',
    roles: '"CFO" OR "Finance Head" OR "Procurement" OR "Purchase Manager" OR "Supply Chain"'
  },
  {
    id: 'ops',
    label: 'Operations & Legal',
    icon: 'fa-scale-balanced',
    roles: '"COO" OR "Head of Operations" OR "General Counsel" OR "Legal Head" OR "Compliance"'
  }
];

function emailStatusBadge(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'VALID' || s === 'DELIVERABLE') return '<span class="badge badge-success">VALID</span>';
  if (s === 'INVALID' || s === 'UNDELIVERABLE') return '<span class="badge badge-danger">INVALID</span>';
  if (s === 'RISKY' || s === 'ACCEPT_ALL' || s === 'FOUND') return `<span class="badge badge-warning">${escapeHtml(s)}</span>`;
  if (s) return `<span class="badge badge-info">${escapeHtml(s)}</span>`;
  return '<span style="color:var(--text-muted); font-size:11px;">Unverified</span>';
}

export function renderProspector(container, params = null) {
  const state = {
    domain: '',
    companyName: '',
    mailProvider: null,
    catchAll: null,
    patternInfo: { pattern: '{first}.{last}', confidence: 'Default', samples: 0 },
    companyMeta: { name: '', legalName: '', description: '', industry: '', country: '', city: '', foundingDate: '' },
    pagesCrawled: [],
    techStack: [],
    addresses: [],
    phones: [],
    generalEmails: [],
    socials: {
      linkedinCompany: [],
      twitter: [],
      instagram: [],
      facebook: [],
      youtube: [],
      github: [],
      telegram: [],
      whatsapp: []
    },
    gleifRecords: [],
    waybackPages: [],
    people: []
  };

  function mergePeople(incomingList) {
    let added = 0;
    (incomingList || []).forEach((item) => {
      const cleanName = String(item.name || '').trim();
      const cleanEmail = String(item.email || '').trim().toLowerCase();
      const cleanLi = String(item.linkedin || '').split('?')[0].trim();
      if (!cleanName && !cleanEmail && !cleanLi) return;

      // Match existing record by LinkedIn URL, email, or exact lowercase name
      const existing = state.people.find(
        (p) =>
          (cleanEmail && p.email && p.email.toLowerCase() === cleanEmail) ||
          (cleanLi && p.linkedin && p.linkedin.toLowerCase() === cleanLi.toLowerCase()) ||
          (cleanName && p.name && p.name.toLowerCase() === cleanName.toLowerCase())
      );

      if (existing) {
        if (!existing.title && item.title) existing.title = item.title;
        if (!existing.department && item.department) existing.department = item.department;
        if (!existing.email && cleanEmail) existing.email = cleanEmail;
        if (!existing.emailStatus && (item.verificationStatus || item.emailStatus)) {
          existing.emailStatus = item.verificationStatus || item.emailStatus;
        }
        if (!existing.phone && item.phone) existing.phone = item.phone;
        if (!existing.linkedin && cleanLi) existing.linkedin = cleanLi;
        if (item.source && !existing.source.includes(item.source)) {
          existing.source = `${existing.source}, ${item.source}`;
        }
      } else {
        state.people.push({
          id: 'P-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          name: cleanName || (cleanEmail ? cleanEmail.split('@')[0] : 'Unknown'),
          title: item.title || '',
          department: item.department || '',
          email: cleanEmail,
          emailStatus: item.verificationStatus || item.emailStatus || '',
          phone: item.phone || '',
          linkedin: cleanLi,
          source: item.source || 'Manual'
        });
        added++;
      }
    });
    return added;
  }

  const bookmarkletHref = getLinkedInBookmarkletCode();

  container.innerHTML = `
    <!-- Master Waterfall Control Bar -->
    <div class="card" style="margin-bottom:18px; border-color: rgba(6, 182, 212, 0.3);">
      <div class="card-header">
        <div class="card-title">
          <i class="fa-solid fa-user-tie" style="color:var(--accent-cyan);"></i>
          Company &amp; People Prospector — 4-Stage Waterfall Engine
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button id="prospExportXlsx" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> Export CRM XLSX</button>
          <button id="prospPushGraph" class="btn btn-secondary btn-sm"><i class="fa-solid fa-diagram-project"></i> Push to Graph</button>
          <button id="prospSaveCase" class="btn btn-secondary btn-sm"><i class="fa-solid fa-bookmark"></i> Save Company Case</button>
        </div>
      </div>

      <div class="form-row">
        <div class="form-group" style="flex:2;">
          <label class="form-label">Target Company Domain (Priority 1: Direct Site Crawl)</label>
          <input type="text" id="prospDomainInput" class="input" placeholder="e.g., zoho.com, razorpay.com, company.in">
        </div>
        <div class="form-group" style="flex:1.5;">
          <label class="form-label">Company Legal / Brand Name (Optional — boosts LinkedIn &amp; GLEIF)</label>
          <input type="text" id="prospCompanyInput" class="input" placeholder="e.g., Razorpay Software">
        </div>
        <button id="runWaterfallBtn" class="btn btn-primary">
          <i class="fa-solid fa-bolt"></i> Run 4-Stage Waterfall
        </button>
      </div>

      <div style="display:flex; gap:18px; flex-wrap:wrap; align-items:center;">
        <label class="checkbox-label">
          <input type="checkbox" id="optRunCatchAll" checked>
          <span>Run Catch-All Domain Guard</span>
        </label>
        <label class="checkbox-label">
          <input type="checkbox" id="optRunRapidFallback" checked>
          <span>Auto-Fallback to 17-Key RapidAPI Scraper if site crawl finds &lt;3 contacts</span>
        </label>
        <label class="checkbox-label">
          <input type="checkbox" id="optRunHunterSearch" checked>
          <span>Run Hunter Domain Search (13-Key Pool)</span>
        </label>
      </div>

      <div id="waterfallStatusBar" style="display:none; padding:10px 14px; background:var(--bg-input); border-radius:var(--radius-sm); border:1px solid var(--border-subtle); font-size:12.5px; color:var(--accent-cyan);">
        <i class="fa-solid fa-circle-notch fa-spin" style="margin-right:8px;"></i>
        <span id="waterfallStatusText">Initializing waterfall...</span>
      </div>
    </div>

    <!-- Module Tabs -->
    <div class="tabs" id="prospTabs">
      <button class="tab-btn active" data-tab="overview"><i class="fa-solid fa-building"></i> Company &amp; Employees (<span id="tabPeopleCount">0</span>)</button>
      <button class="tab-btn" data-tab="linkedin"><i class="fa-brands fa-linkedin"></i> LinkedIn X-Ray &amp; Importer</button>
      <button class="tab-btn" data-tab="finder"><i class="fa-solid fa-wand-magic-sparkles"></i> Person Email Finder</button>
      <button class="tab-btn" data-tab="registry"><i class="fa-solid fa-landmark"></i> GLEIF Registry &amp; Wayback</button>
      <button class="tab-btn" data-tab="pdf"><i class="fa-solid fa-file-pdf"></i> Local PDF Brochure Miner</button>
    </div>

    <!-- TAB 1: Company Profile & Unified Employees Table -->
    <div id="ptab-overview" style="display:flex; flex-direction:column; gap:18px;">
      <div id="companyOverviewCard" class="card">
        <p class="card-desc" style="text-align:center; padding:24px 0;">
          Enter a company domain above and click <strong>Run 4-Stage Waterfall</strong> to crawl the live website directly, decode Cloudflare-protected emails, extract JSON-LD &amp; team cards, query Hunter/GLEIF, and build your contact sheet.
        </p>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-people-group" style="color:var(--accent-emerald);"></i> Discovered Employees &amp; Contacts</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <input type="text" id="peopleFilterInput" class="input" placeholder="Filter name, title, email..." style="width:200px; padding:6px 10px;">
            <button id="enrichAllMissingBtn" class="btn btn-success btn-sm"><i class="fa-solid fa-envelope-circle-check"></i> Find &amp; Verify Missing Emails</button>
            <button id="addManualPersonBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-user-plus"></i> Add Person</button>
          </div>
        </div>

        <div class="table-wrap" style="max-height:460px; overflow-y:auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Title / Dept</th>
                <th>Work Email</th>
                <th>Status</th>
                <th>Phone</th>
                <th>LinkedIn</th>
                <th>Source</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody id="prospPeopleBody">
              <tr><td colspan="8" style="text-align:center; color:var(--text-muted); padding:24px;">No employees discovered yet. Run the waterfall or import from the LinkedIn tab.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- TAB 2: LinkedIn People Discovery & 1-Click Bookmarklet Importer -->
    <div id="ptab-linkedin" style="display:none; flex-direction:column; gap:18px;">
      <div class="grid-2" style="margin-bottom:0;">
        <!-- Department X-Ray Matrix -->
        <div class="card">
          <div class="card-header">
            <div class="card-title"><i class="fa-brands fa-linkedin" style="color:var(--accent-primary);"></i> Department &amp; C-Suite LinkedIn X-Ray</div>
            <span class="badge badge-info">1-Click Role Pivots</span>
          </div>
          <p class="card-desc">Click any department to open targeted Google X-Ray results for this company, or use Live In-App Search if you have a free Serper.dev key in Vault &amp; Settings.</p>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Company Name for X-Ray</label>
              <input type="text" id="liXrayCompany" class="input" placeholder="e.g., Razorpay">
            </div>
            <div class="form-group">
              <label class="form-label">Location Filter (Optional)</label>
              <input type="text" id="liXrayLoc" class="input" placeholder="e.g., India, Bengaluru, Mumbai">
            </div>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            ${DEPARTMENT_XRAY.map(
              (d) => `
              <button class="btn btn-secondary btn-sm" data-xray-dept="${d.id}">
                <i class="fa-solid ${d.icon}" style="color:var(--accent-cyan);"></i> ${d.label}
              </button>`
            ).join('')}
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; padding-top:8px; border-top:1px solid var(--border-subtle);">
            <button id="runSerperLiveBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-bolt"></i> Live In-App LinkedIn Fetch (Serper.dev)</button>
            <button id="openAllPeopleXrayBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-arrow-up-right-from-square"></i> All Employees X-Ray</button>
          </div>
          <div id="serperStatusOut" class="card-desc"></div>
        </div>

        <!-- 1-Click Logged-In Bookmarklet -->
        <div class="card">
          <div class="card-header">
            <div class="card-title"><i class="fa-solid fa-bookmark" style="color:var(--accent-amber);"></i> 1-Click Logged-In LinkedIn Bookmarklet</div>
            <span class="badge badge-success">100% Accurate • Zero Bot Blocks</span>
          </div>
          <p class="card-desc">
            Extract employees directly from any company's <strong>LinkedIn People tab</strong> or search results while logged into your normal Chrome/Edge session:
          </p>
          <ol style="font-size:12.5px; color:var(--text-secondary); padding-left:18px; display:flex; flex-direction:column; gap:5px;">
            <li>Drag the blue button below onto your browser's Bookmarks Bar (press <code>Ctrl + Shift + B</code> to show it).</li>
            <li>Open any company's <strong>LinkedIn → People</strong> tab and scroll to load employees.</li>
            <li>Click the bookmark — it copies clean JSON of all visible profiles to your clipboard. Paste it below!</li>
          </ol>
          <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
            <a href="${escapeHtml(bookmarkletHref)}" class="btn btn-primary btn-sm" onclick="event.preventDefault();" title="Drag this button to your Bookmarks Bar">
              <i class="fa-solid fa-magnet"></i> Grab LinkedIn People (Drag Me)
            </a>
            <button id="copyBookmarkletBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-copy"></i> Copy Bookmarklet Code</button>
          </div>
        </div>
      </div>

      <!-- Raw SERP / LinkedIn Paste Importer -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-file-import" style="color:var(--accent-emerald);"></i> LinkedIn / Google SERP Instant Parser &amp; Importer</div>
          <button id="parseLiImportBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-wand-magic-sparkles"></i> Parse &amp; Merge into People Table</button>
        </div>
        <p class="card-desc">Paste either the <strong>JSON copied by the Bookmarklet</strong> OR simply press <code>Ctrl + A</code> → <code>Ctrl + C</code> on a Google X-Ray / LinkedIn People page and paste raw text here.</p>
        <textarea id="liImportTextarea" class="textarea" style="min-height:140px;" placeholder='Paste Bookmarklet JSON or raw text from LinkedIn / Google X-Ray results here...'></textarea>
      </div>
    </div>

    <!-- TAB 3: Single Person Waterfall Email Finder -->
    <div id="ptab-finder" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-envelope-open-text" style="color:var(--accent-purple);"></i> Waterfall Person Email Finder</div>
        <span class="badge badge-purple">Hunter Finder → Prospeo → Pattern Permutations + 33-Key Verifier</span>
      </div>
      <p class="card-desc">Enter any person's full name and company domain. The engine tries Hunter Email Finder (13-key pool), optional Prospeo, and smart pattern permutations verified via your 33-key verifier pool.</p>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Full Name</label>
          <input type="text" id="finderNameInput" class="input" placeholder="e.g., Rohan Sharma">
        </div>
        <div class="form-group">
          <label class="form-label">Company Domain</label>
          <input type="text" id="finderDomainInput" class="input" placeholder="e.g., company.com">
        </div>
        <div class="form-group" style="max-width:190px;">
          <label class="form-label">Preferred Pattern</label>
          <select id="finderPatternSelect" class="select">
            <option value="{first}.{last}">{first}.{last}</option>
            <option value="{first}">{first}</option>
            <option value="{f}{last}">{f}{last}</option>
            <option value="{f}.{last}">{f}.{last}</option>
            <option value="{first}{last}">{first}{last}</option>
            <option value="{first}_{last}">{first}_{last}</option>
          </select>
        </div>
        <button id="runPersonFinderBtn" class="btn btn-primary"><i class="fa-solid fa-magnifying-glass"></i> Find &amp; Verify Email</button>
      </div>
      <div id="personFinderOutput"></div>
    </div>

    <!-- TAB 4: GLEIF Legal Entity Registry & Wayback Historical Contacts -->
    <div id="ptab-registry" style="display:none; flex-direction:column; gap:18px;">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-landmark" style="color:var(--accent-cyan);"></i> GLEIF Global Legal Entity Registry (Free, Zero-Key)</div>
          <div style="display:flex; gap:8px;">
            <input type="text" id="gleifQueryInput" class="input" placeholder="Legal entity name..." style="width:240px; padding:6px 10px;">
            <button id="runGleifBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-magnifying-glass"></i> Search GLEIF</button>
          </div>
        </div>
        <div id="gleifOutput">
          <p class="card-desc">Run the 4-Stage Waterfall or search an entity name above to view registered HQ addresses, LEI numbers, and legal status.</p>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-clock-rotate-left" style="color:var(--accent-amber);"></i> Wayback Historical Contact &amp; Team Page Miner</div>
          <button id="runWaybackMinerBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-hourglass-half"></i> Mine Archived /team &amp; /contact Pages</button>
        </div>
        <p class="card-desc">Discovers older Archive.org snapshots of <code>/team</code>, <code>/contact</code>, <code>/about</code>, and <code>/leadership</code> pages where companies often published direct staff emails and phone numbers.</p>
        <div id="waybackMinerOut"></div>
      </div>
    </div>

    <!-- TAB 5: Local PDF Brochure / Annual Report Miner -->
    <div id="ptab-pdf" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-file-pdf" style="color:var(--accent-rose);"></i> Local PDF Brochure &amp; Annual Report Contact Miner</div>
        <span class="badge badge-success">100% Browser-Local (pdf.js)</span>
      </div>
      <p class="card-desc">Drop any company pitch deck, brochure, tender PDF, or annual report. Extracts document metadata (Author/Creator), emails, phones, LinkedIn URLs, and executive names locally without uploading anything.</p>
      <div id="pdfDropzone" class="dropzone">
        <i class="fa-solid fa-file-pdf fa-2x" style="color:var(--accent-rose); margin-bottom:10px;"></i>
        <p style="font-weight:600;">Drag &amp; Drop a PDF Here or Click to Browse</p>
        <p class="card-desc">Scans up to 25 pages locally in your browser</p>
        <input type="file" id="pdfFileInput" accept=".pdf,application/pdf" style="display:none;">
      </div>
      <div id="pdfMinerOut"></div>
    </div>
  `;

  /* --- Tab Switching --- */
  const tabPanels = {
    overview: container.querySelector('#ptab-overview'),
    linkedin: container.querySelector('#ptab-linkedin'),
    finder: container.querySelector('#ptab-finder'),
    registry: container.querySelector('#ptab-registry'),
    pdf: container.querySelector('#ptab-pdf')
  };

  function switchTab(tabId) {
    container.querySelectorAll('#prospTabs .tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabId);
    });
    Object.entries(tabPanels).forEach(([k, el]) => {
      el.style.display = k === tabId ? 'flex' : 'none';
    });
  }

  container.querySelectorAll('#prospTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  /* --- Render Company Profile Overview --- */
  function renderCompanyOverview() {
    const el = container.querySelector('#companyOverviewCard');
    if (!state.domain) return;

    const socialChips = [];
    const addSocial = (label, icon, arr) => {
      (arr || []).slice(0, 2).forEach((u) => {
        socialChips.push(
          `<a href="${escapeHtml(u)}" target="_blank" rel="noopener" class="pivot-chip"><i class="${icon}"></i> ${label}</a>`
        );
      });
    };
    addSocial('LinkedIn', 'fa-brands fa-linkedin', state.socials.linkedinCompany);
    addSocial('X/Twitter', 'fa-brands fa-x-twitter', state.socials.twitter);
    addSocial('Instagram', 'fa-brands fa-instagram', state.socials.instagram);
    addSocial('Facebook', 'fa-brands fa-facebook', state.socials.facebook);
    addSocial('YouTube', 'fa-brands fa-youtube', state.socials.youtube);
    addSocial('GitHub', 'fa-brands fa-github', state.socials.github);
    addSocial('Telegram', 'fa-brands fa-telegram', state.socials.telegram);
    addSocial('WhatsApp', 'fa-brands fa-whatsapp', state.socials.whatsapp);

    const catchAllBadge =
      state.catchAll?.isCatchAll === true
        ? '<span class="badge badge-warning" title="Server accepts all addresses">Catch-All: YES</span>'
        : state.catchAll?.isCatchAll === false
        ? '<span class="badge badge-success" title="Server rejects invalid addresses">Catch-All: NO (Strict)</span>'
        : '<span class="badge badge-info">Catch-All: Unchecked</span>';

    el.innerHTML = `
      <div class="card-header">
        <div>
          <h3 style="font-size:17px; margin-bottom:2px;">
            ${escapeHtml(state.companyMeta.name || state.companyName || state.domain)}
            <span class="mono" style="font-size:13px; color:var(--accent-cyan); margin-left:8px;">${escapeHtml(state.domain)}</span>
          </h3>
          ${state.companyMeta.description ? `<p class="card-desc">${escapeHtml(state.companyMeta.description.slice(0, 220))}</p>` : ''}
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
          <span class="badge badge-cyan">Pages Crawled: ${state.pagesCrawled.length}</span>
          ${catchAllBadge}
          <span class="badge badge-purple">Pattern: ${escapeHtml(state.patternInfo.pattern)}</span>
        </div>
      </div>

      <div class="grid-3" style="margin-bottom:0;">
        <div class="card" style="background:var(--bg-input); padding:14px;">
          <div class="card-title" style="font-size:13px;"><i class="fa-solid fa-envelope-open" style="color:var(--accent-emerald);"></i> General / Site Emails (${state.generalEmails.length})</div>
          ${
            state.generalEmails.length
              ? `<div style="display:flex; flex-direction:column; gap:5px; max-height:140px; overflow-y:auto;">${state.generalEmails
                  .map(
                    (em) => `
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <span class="mono" style="font-size:11.5px; word-break:break-all;">${escapeHtml(em)}</span>
                    <button class="pivot-chip" data-ov-verify="${escapeHtml(em)}">Verify</button>
                  </div>`
                  )
                  .join('')}</div>`
              : '<span class="card-desc">None extracted</span>'
          }
        </div>

        <div class="card" style="background:var(--bg-input); padding:14px;">
          <div class="card-title" style="font-size:13px;"><i class="fa-solid fa-phone" style="color:var(--accent-amber);"></i> Company Phones (${state.phones.length})</div>
          ${
            state.phones.length
              ? `<div style="display:flex; flex-direction:column; gap:5px; max-height:140px; overflow-y:auto;">${state.phones
                  .map(
                    (ph) => `
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <span class="mono" style="font-size:12px;">${escapeHtml(ph)}</span>
                    <button class="pivot-chip" data-ov-phone="${escapeHtml(ph)}">Telecom</button>
                  </div>`
                  )
                  .join('')}</div>`
              : '<span class="card-desc">None extracted</span>'
          }
        </div>

        <div class="card" style="background:var(--bg-input); padding:14px;">
          <div class="card-title" style="font-size:13px;"><i class="fa-solid fa-server" style="color:var(--accent-primary);"></i> Infrastructure &amp; HQ</div>
          <div style="font-size:12px; color:var(--text-secondary); display:flex; flex-direction:column; gap:5px;">
            <div><strong>Mail Host:</strong> <span style="color:var(--text-primary);">${escapeHtml(state.mailProvider?.provider || 'Unknown')}</span></div>
            ${state.companyMeta.industry ? `<div><strong>Industry:</strong> ${escapeHtml(state.companyMeta.industry)}</div>` : ''}
            ${state.addresses.length ? `<div><strong>HQ:</strong> ${escapeHtml(state.addresses[0])}</div>` : ''}
            ${
              state.techStack.length
                ? `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:4px;">${state.techStack
                    .map((t) => `<span class="badge badge-info">${escapeHtml(t)}</span>`)
                    .join('')}</div>`
                : ''
            }
          </div>
        </div>
      </div>

      ${
        socialChips.length
          ? `<div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
              <span class="form-label" style="margin-right:4px;">Social Channels:</span>
              ${socialChips.join('')}
            </div>`
          : ''
      }
    `;

    el.querySelectorAll('[data-ov-verify]').forEach((b) => {
      b.addEventListener('click', () => pivotTo('email-suite', { email: b.dataset.ovVerify, autoRun: true }));
    });
    el.querySelectorAll('[data-ov-phone]').forEach((b) => {
      b.addEventListener('click', () => pivotTo('phone-intel', { phone: b.dataset.ovPhone, autoRun: true }));
    });
  }

  /* --- Render Unified Employees Table --- */
  function renderPeopleTable() {
    const tbody = container.querySelector('#prospPeopleBody');
    const countEl = container.querySelector('#tabPeopleCount');
    const q = (container.querySelector('#peopleFilterInput')?.value || '').trim().toLowerCase();

    if (countEl) countEl.textContent = String(state.people.length);

    const filtered = state.people.filter((p) => {
      if (!q) return true;
      return `${p.name} ${p.title} ${p.department} ${p.email} ${p.phone} ${p.source}`.toLowerCase().includes(q);
    });

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color:var(--text-muted); padding:22px;">No matching contacts.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map(
        (p) => `
      <tr>
        <td><strong>${escapeHtml(p.name)}</strong></td>
        <td style="font-size:12px; color:var(--text-secondary);">
          ${escapeHtml(p.title || '—')}
          ${p.department ? `<div style="font-size:11px; color:var(--text-muted);">${escapeHtml(p.department)}</div>` : ''}
        </td>
        <td class="mono" style="font-size:12px;">${p.email ? escapeHtml(p.email) : '<span style="color:var(--text-muted);">—</span>'}</td>
        <td>${emailStatusBadge(p.emailStatus)}</td>
        <td class="mono" style="font-size:12px;">${p.phone ? escapeHtml(p.phone) : '—'}</td>
        <td>
          ${
            p.linkedin
              ? `<a href="${escapeHtml(p.linkedin)}" target="_blank" rel="noopener" class="pivot-chip"><i class="fa-brands fa-linkedin"></i> Profile</a>`
              : '—'
          }
        </td>
        <td><span class="badge badge-info" style="font-size:10px;">${escapeHtml(p.source)}</span></td>
        <td style="display:flex; gap:4px; flex-wrap:wrap;">
          ${
            !p.email && state.domain
              ? `<button class="pivot-chip" data-find-person="${p.id}" title="Find Work Email"><i class="fa-solid fa-wand-magic-sparkles"></i> Find</button>`
              : ''
          }
          ${
            p.email
              ? `<button class="pivot-chip" data-verify-person="${p.id}" title="Verify Email"><i class="fa-solid fa-check"></i></button>
                 <button class="pivot-chip" data-breach-person="${escapeHtml(p.email)}" title="Breach Check"><i class="fa-solid fa-skull"></i></button>`
              : ''
          }
          <button class="pivot-chip" data-del-person="${p.id}" title="Remove"><i class="fa-solid fa-xmark"></i></button>
        </td>
      </tr>
    `
      )
      .join('');

    // Per-row bindings
    tbody.querySelectorAll('[data-find-person]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const person = state.people.find((x) => x.id === btn.dataset.findPerson);
        if (!person || !state.domain) return;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        await findEmailForPerson(person, state.domain);
        renderPeopleTable();
      });
    });

    tbody.querySelectorAll('[data-verify-person]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const person = state.people.find((x) => x.id === btn.dataset.verifyPerson);
        if (!person || !person.email) return;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        try {
          const res = await apiManager.verifyEmail(person.email, 'auto');
          person.emailStatus = res.status;
          storage.incrementStat('emailsVerified');
          updateSidebarKeyHealth();
          showToast(`${person.email}: ${res.status}`, res.status === 'VALID' ? 'success' : 'info');
        } catch (err) {
          showToast(err.message, 'error');
        }
        renderPeopleTable();
      });
    });

    tbody.querySelectorAll('[data-breach-person]').forEach((btn) => {
      btn.addEventListener('click', () => pivotTo('breach-intel', { email: btn.dataset.breachPerson, autoRun: true }));
    });

    tbody.querySelectorAll('[data-del-person]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.people = state.people.filter((x) => x.id !== btn.dataset.delPerson);
        renderPeopleTable();
      });
    });
  }

  container.querySelector('#peopleFilterInput').addEventListener('input', renderPeopleTable);

  /* --- Waterfall Email Finder for a Single Person Object --- */
  async function findEmailForPerson(person, domain) {
    const { first, last } = splitName(person.name);
    if (!first) return null;

    // 1. Try Hunter Email Finder (13-key pool)
    if (last) {
      try {
        const hRes = await apiManager.hunterEmailFinder(domain, first, last);
        updateSidebarKeyHealth();
        if (hRes?.email) {
          person.email = hRes.email.toLowerCase();
          person.emailStatus = hRes.status || 'FOUND';
          if (!person.linkedin && hRes.linkedin) person.linkedin = hRes.linkedin;
          if (!person.phone && hRes.phone) person.phone = hRes.phone;
          if (!person.source.includes('Hunter')) person.source += ', Hunter Finder';
          return { email: person.email, status: person.emailStatus, provider: 'Hunter Email Finder' };
        }
      } catch {
        // Proceed to next waterfall layer
      }
    }

    // 2. Try Optional Prospeo
    try {
      const pRes = await apiManager.findProspeoEmail(person.name, domain);
      if (pRes?.email) {
        person.email = pRes.email.toLowerCase();
        person.emailStatus = pRes.status;
        person.source += ', Prospeo';
        return pRes;
      }
    } catch {
      // Proceed to pattern permutation + verifier
    }

    // 3. Pattern Permutation + 33-Key Verifier (tests top 3 candidates to stay fast)
    const candidates = generateEmailCandidates(person.name, domain, state.patternInfo.pattern).slice(0, 3);
    for (const cand of candidates) {
      try {
        const vRes = await apiManager.verifyEmail(cand, 'auto');
        updateSidebarKeyHealth();
        storage.incrementStat('emailsVerified');
        if (vRes.status === 'VALID' || vRes.status === 'RISKY') {
          person.email = cand;
          person.emailStatus = state.catchAll?.isCatchAll ? 'ACCEPT_ALL' : vRes.status;
          person.source += `, Pattern (${vRes.provider})`;
          return { email: cand, status: person.emailStatus, provider: vRes.provider };
        }
      } catch {
        break;
      }
    }

    // Fallback: populate top guessed pattern clearly marked as GUESSED
    if (candidates[0]) {
      person.email = candidates[0];
      person.emailStatus = 'GUESSED';
      return { email: candidates[0], status: 'GUESSED', provider: 'Pattern Engine' };
    }
    return null;
  }

  /* --- MAIN 4-STAGE WATERFALL RUNNER --- */
  const runWaterfallBtn = container.querySelector('#runWaterfallBtn');
  const statusBar = container.querySelector('#waterfallStatusBar');
  const statusText = container.querySelector('#waterfallStatusText');

  async function runFourStageWaterfall() {
    const rawDomain = container.querySelector('#prospDomainInput').value.trim();
    const domain = rawDomain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
    if (!domain || !domain.includes('.')) {
      return showToast('Enter a valid company domain (e.g., razorpay.com).', 'warning');
    }

    const manualCompany = container.querySelector('#prospCompanyInput').value.trim();
    const doCatchAll = container.querySelector('#optRunCatchAll').checked;
    const doRapidFallback = container.querySelector('#optRunRapidFallback').checked;
    const doHunter = container.querySelector('#optRunHunterSearch').checked;

    // Reset state for new target
    state.domain = domain;
    state.companyName = manualCompany || domain.split('.')[0];
    state.mailProvider = null;
    state.catchAll = null;
    state.companyMeta = { name: manualCompany, legalName: '', description: '', industry: '', country: '', city: '', foundingDate: '' };
    state.pagesCrawled = [];
    state.techStack = [];
    state.addresses = [];
    state.phones = [];
    state.generalEmails = [];
    state.gleifRecords = [];
    state.waybackPages = [];
    state.people = [];
    state.socials = {
      linkedinCompany: [],
      twitter: [],
      instagram: [],
      facebook: [],
      youtube: [],
      github: [],
      telegram: [],
      whatsapp: []
    };

    runWaterfallBtn.disabled = true;
    statusBar.style.display = 'block';
    const setStatus = (msg) => {
      statusText.textContent = msg;
    };

    try {
      /* === STAGE 1: DIRECT WEBSITE MULTI-PAGE DEEP CRAWL (FIRST PRIORITY) === */
      setStatus(`Stage 1/4: Direct website crawl on https://${domain} (homepage + /contact, /about, /team)...`);
      const crawl = await deepCrawlWebsite(domain, setStatus);

      state.pagesCrawled = crawl.pagesCrawled || [];
      state.techStack = crawl.techStack || [];
      state.addresses = crawl.addresses || [];
      state.phones = [...new Set(crawl.phones || [])];
      state.generalEmails = [...new Set(crawl.emails || [])];
      state.socials = {
        linkedinCompany: crawl.socials.linkedinCompany || [],
        twitter: crawl.socials.twitter || [],
        instagram: crawl.socials.instagram || [],
        facebook: crawl.socials.facebook || [],
        youtube: crawl.socials.youtube || [],
        github: crawl.socials.github || [],
        telegram: crawl.socials.telegram || [],
        whatsapp: crawl.socials.whatsapp || []
      };

      if (crawl.companyMeta?.name) state.companyMeta.name = manualCompany || crawl.companyMeta.name;
      state.companyMeta.legalName = crawl.companyMeta.legalName || '';
      state.companyMeta.description = crawl.companyMeta.description || '';
      state.companyMeta.foundingDate = crawl.companyMeta.foundingDate || '';

      mergePeople(crawl.people || []);

      // Sync detected company name into sub-tabs
      const resolvedName = state.companyMeta.name || state.companyName;
      state.companyName = resolvedName;
      container.querySelector('#liXrayCompany').value = resolvedName;
      container.querySelector('#gleifQueryInput').value = state.companyMeta.legalName || resolvedName;
      container.querySelector('#finderDomainInput').value = domain;

      renderCompanyOverview();
      renderPeopleTable();

      /* === STAGE 2: MX MAIL PROVIDER + HUNTER DOMAIN SEARCH + GLEIF + OPTIONAL TOMBA === */
      setStatus(`Stage 2/4: Querying MX Mail Provider, Hunter Domain Search (13 keys), and GLEIF Corporate Registry...`);
      const [mxRes, hunterRes, gleifRes, tombaRes] = await Promise.allSettled([
        apiManager.detectMailProvider(domain),
        doHunter ? apiManager.hunterDomainSearch(domain, setStatus) : Promise.resolve(null),
        apiManager.fetchGLEIFEntity(state.companyMeta.legalName || resolvedName),
        apiManager.searchTombaDomain(domain)
      ]);

      updateSidebarKeyHealth();

      if (mxRes.status === 'fulfilled') state.mailProvider = mxRes.value;

      if (hunterRes.status === 'fulfilled' && hunterRes.value) {
        const h = hunterRes.value;
        if (h.organization && !manualCompany) state.companyMeta.name = h.organization;
        if (h.description && !state.companyMeta.description) state.companyMeta.description = h.description;
        if (h.industry) state.companyMeta.industry = h.industry;
        if (h.pattern) state.patternInfo = { pattern: h.pattern, confidence: 'Hunter Official', samples: h.people.length };
        if (h.socials?.linkedin && !state.socials.linkedinCompany.length) state.socials.linkedinCompany.push(h.socials.linkedin);
        if (h.socials?.twitter && !state.socials.twitter.length) state.socials.twitter.push(h.socials.twitter);
        if (h.socials?.facebook && !state.socials.facebook.length) state.socials.facebook.push(h.socials.facebook);
        if (h.socials?.instagram && !state.socials.instagram.length) state.socials.instagram.push(h.socials.instagram);

        mergePeople(h.people || []);
        (h.people || []).forEach((p) => {
          if (p.email && !state.generalEmails.includes(p.email)) state.generalEmails.push(p.email);
          if (p.phone && !state.phones.includes(p.phone)) state.phones.push(p.phone);
        });
      }

      if (tombaRes.status === 'fulfilled' && Array.isArray(tombaRes.value)) {
        mergePeople(tombaRes.value);
      }

      if (gleifRes.status === 'fulfilled' && Array.isArray(gleifRes.value)) {
        state.gleifRecords = gleifRes.value;
        if (state.gleifRecords[0]?.hqAddress && !state.addresses.length) {
          state.addresses.push(state.gleifRecords[0].hqAddress);
        }
        renderGleifTable();
      }

      /* === STAGE 3: RAPIDAPI CONTACT SCRAPER FALLBACK (ONLY IF SITE FOUND FEW CONTACTS) === */
      const totalContactsSoFar = state.generalEmails.length + state.people.length;
      if (doRapidFallback && totalContactsSoFar < 3) {
        setStatus(`Stage 3/4: Direct crawl found ${totalContactsSoFar} contact(s) — running 17-key RapidAPI Contact Scraper fallback...`);
        try {
          const rap = await apiManager.scrapeDomainContacts(domain);
          updateSidebarKeyHealth();
          (rap.emails || []).forEach((em) => {
            if (!state.generalEmails.includes(em.toLowerCase())) state.generalEmails.push(em.toLowerCase());
          });
          (rap.phones || []).forEach((ph) => {
            if (!state.phones.includes(ph)) state.phones.push(ph);
          });
          if (rap.socials?.linkedin && !state.socials.linkedinCompany.length) state.socials.linkedinCompany.push(rap.socials.linkedin);
          if (rap.socials?.twitter && !state.socials.twitter.length) state.socials.twitter.push(rap.socials.twitter);
          if (rap.socials?.instagram && !state.socials.instagram.length) state.socials.instagram.push(rap.socials.instagram);
          if (rap.socials?.facebook && !state.socials.facebook.length) state.socials.facebook.push(rap.socials.facebook);
        } catch (err) {
          console.warn('RapidAPI fallback skipped:', err.message);
        }
      }

      /* === STAGE 4: EMAIL PATTERN DETECTION + CATCH-ALL GUARD === */
      setStatus(`Stage 4/4: Detecting corporate email pattern & running Catch-All Guard...`);
      const allKnownEmails = [...new Set([...state.generalEmails, ...state.people.map((p) => p.email).filter(Boolean)])];
      if (state.patternInfo.confidence !== 'Hunter Official') {
        state.patternInfo = detectEmailPattern(allKnownEmails, domain);
      }
      const patSel = container.querySelector('#finderPatternSelect');
      if (patSel && [...patSel.options].some((o) => o.value === state.patternInfo.pattern)) {
        patSel.value = state.patternInfo.pattern;
      }

      if (doCatchAll) {
        state.catchAll = await apiManager.checkCatchAllDomain(domain);
        updateSidebarKeyHealth();
      }

      storage.incrementStat('domainsAnalyzed');
      storage.addHistory(
        'Prospector Waterfall',
        domain,
        `Crawled ${state.pagesCrawled.length} pages • ${state.people.length} people • ${state.generalEmails.length} emails • ${state.phones.length} phones`
      );

      renderCompanyOverview();
      renderPeopleTable();
      showToast(`Waterfall complete: ${state.people.length} employees & ${state.generalEmails.length} emails found.`, 'success');
    } catch (err) {
      showToast(`Waterfall error: ${err.message}`, 'error');
    } finally {
      statusBar.style.display = 'none';
      runWaterfallBtn.disabled = false;
    }
  }

  runWaterfallBtn.addEventListener('click', runFourStageWaterfall);
  container.querySelector('#prospDomainInput').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') runFourStageWaterfall();
  });

  /* --- Bulk Find & Verify Missing Emails --- */
  container.querySelector('#enrichAllMissingBtn').addEventListener('click', async () => {
    const dom = state.domain || container.querySelector('#prospDomainInput').value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (!dom) return showToast('Enter a target domain first.', 'warning');
    state.domain = dom;

    const targets = state.people.filter((p) => !p.email || !p.emailStatus);
    if (!targets.length) return showToast('All listed contacts already have verified emails.', 'info');

    const btn = container.querySelector('#enrichAllMissingBtn');
    btn.disabled = true;
    statusBar.style.display = 'block';

    for (let i = 0; i < targets.length; i++) {
      const p = targets[i];
      statusText.textContent = `Enriching ${i + 1}/${targets.length}: ${p.name}...`;
      if (!p.email) {
        await findEmailForPerson(p, dom);
      } else {
        try {
          const v = await apiManager.verifyEmail(p.email, 'auto');
          p.emailStatus = v.status;
          storage.incrementStat('emailsVerified');
          updateSidebarKeyHealth();
        } catch {
          p.emailStatus = 'ERROR';
        }
      }
      renderPeopleTable();
    }

    statusBar.style.display = 'none';
    btn.disabled = false;
    showToast(`Finished enriching ${targets.length} contact(s).`, 'success');
  });

  /* --- Add Manual Person --- */
  container.querySelector('#addManualPersonBtn').addEventListener('click', async () => {
    if (typeof window.Swal === 'undefined') return;
    const { value: formValues } = await window.Swal.fire({
      title: 'Add Employee / Decision-Maker',
      html: `
        <input id="swName" class="input" placeholder="Full Name (e.g., Priya Nair)" style="margin-bottom:8px;">
        <input id="swTitle" class="input" placeholder="Job Title (e.g., Head of Procurement)" style="margin-bottom:8px;">
        <input id="swLinkedIn" class="input" placeholder="LinkedIn URL (optional)">
      `,
      focusConfirm: false,
      showCancelButton: true,
      preConfirm: () => ({
        name: document.getElementById('swName').value.trim(),
        title: document.getElementById('swTitle').value.trim(),
        linkedin: document.getElementById('swLinkedIn').value.trim()
      })
    });
    if (formValues?.name) {
      mergePeople([{ ...formValues, source: 'Manual Entry' }]);
      renderPeopleTable();
      showToast(`Added ${formValues.name}. Click "Find" to discover email.`, 'success');
    }
  });

  /* --- TAB 2: LinkedIn X-Ray, Serper Live Fetch & Bookmarklet Importer --- */
  container.querySelectorAll('[data-xray-dept]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const company = container.querySelector('#liXrayCompany').value.trim() || state.companyName || state.domain;
      if (!company) return showToast('Enter a Company Name for LinkedIn X-Ray.', 'warning');
      const loc = container.querySelector('#liXrayLoc').value.trim();
      const dept = DEPARTMENT_XRAY.find((d) => d.id === btn.dataset.xrayDept);
      const q = `site:linkedin.com/in "${company}" (${dept.roles})${loc ? ` "${loc}"` : ''}`;
      window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, '_blank', 'noopener');
      storage.incrementStat('dorksLaunched');
      storage.addHistory('LinkedIn Dept X-Ray', `${company} (${dept.label})`, q);
    });
  });

  container.querySelector('#openAllPeopleXrayBtn').addEventListener('click', () => {
    const company = container.querySelector('#liXrayCompany').value.trim() || state.companyName || state.domain;
    if (!company) return showToast('Enter a Company Name.', 'warning');
    const loc = container.querySelector('#liXrayLoc').value.trim();
    const q = `site:linkedin.com/in "${company}"${loc ? ` "${loc}"` : ''}`;
    window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, '_blank', 'noopener');
    storage.incrementStat('dorksLaunched');
  });

  container.querySelector('#runSerperLiveBtn').addEventListener('click', async () => {
    const company = container.querySelector('#liXrayCompany').value.trim() || state.companyName || state.domain;
    if (!company) return showToast('Enter a Company Name first.', 'warning');
    const out = container.querySelector('#serperStatusOut');
    const btn = container.querySelector('#runSerperLiveBtn');
    btn.disabled = true;
    out.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Running live Serper.dev LinkedIn search for "${escapeHtml(company)}"...`;

    try {
      const found = await apiManager.searchSerperLinkedIn(company, DEPARTMENT_XRAY[0].roles + ' OR "VP" OR "Director" OR "Head"');
      const added = mergePeople(found);
      renderPeopleTable();
      out.innerHTML = `<span class="badge badge-success">Imported ${added} live LinkedIn profile(s) into People Table!</span>`;
      showToast(`Imported ${added} LinkedIn profiles via Serper.dev.`, 'success');
    } catch (err) {
      out.innerHTML = `<span style="color:var(--accent-amber);"><i class="fa-solid fa-key"></i> ${escapeHtml(err.message)}</span>`;
    } finally {
      btn.disabled = false;
    }
  });

  container.querySelector('#copyBookmarkletBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText(bookmarkletHref);
    showToast('Bookmarklet code copied! Create a browser bookmark and paste this as its URL.', 'success');
  });

  container.querySelector('#parseLiImportBtn').addEventListener('click', () => {
    const raw = container.querySelector('#liImportTextarea').value;
    const parsed = parseLinkedInOrSerpInput(raw);
    if (!parsed.length) {
      return showToast('No LinkedIn profiles detected in the pasted text.', 'warning');
    }
    const added = mergePeople(parsed);
    renderPeopleTable();
    container.querySelector('#liImportTextarea').value = '';
    switchTab('overview');
    showToast(`Imported ${added} new profile(s) (${parsed.length} parsed). Click "Find & Verify Missing Emails" to enrich!`, 'success');
  });

  /* --- TAB 3: Standalone Person Email Finder --- */
  container.querySelector('#runPersonFinderBtn').addEventListener('click', async () => {
    const name = container.querySelector('#finderNameInput').value.trim();
    const dom = container.querySelector('#finderDomainInput').value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
    const pat = container.querySelector('#finderPatternSelect').value;
    const out = container.querySelector('#personFinderOutput');

    if (!name || !dom) return showToast('Enter both Full Name and Company Domain.', 'warning');

    state.domain = state.domain || dom;
    state.patternInfo.pattern = pat;
    const tempPerson = { name, title: '', department: '', email: '', emailStatus: '', phone: '', linkedin: '', source: 'Email Finder' };

    const btn = container.querySelector('#runPersonFinderBtn');
    btn.disabled = true;
    out.innerHTML = `<p class="card-desc" style="margin-top:10px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Running Hunter Finder → Prospeo → Pattern Permutations + 33-Key Verification for <strong>${escapeHtml(name)}</strong> @ <span class="mono">${escapeHtml(dom)}</span>...</p>`;

    const result = await findEmailForPerson(tempPerson, dom);
    const allCands = generateEmailCandidates(name, dom, pat);
    mergePeople([tempPerson]);
    renderPeopleTable();

    out.innerHTML = `
      <div class="card" style="background:var(--bg-input); margin-top:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <span class="form-label">Best Match Found</span>
            <div class="mono" style="font-size:17px; color:var(--accent-emerald); margin-top:4px;">${escapeHtml(result?.email || 'No match found')}</div>
            <div class="card-desc">Provider: ${escapeHtml(result?.provider || 'None')}</div>
          </div>
          <div>${emailStatusBadge(result?.status)}</div>
        </div>
        <div style="margin-top:10px;">
          <span class="form-label">All Generated Permutations</span>
          <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:6px;">
            ${allCands.map((c) => `<span class="mono badge badge-info">${escapeHtml(c)}</span>`).join('')}
          </div>
        </div>
      </div>
    `;
    btn.disabled = false;
  });

  /* --- TAB 4: GLEIF & Wayback Contact Miner --- */
  function renderGleifTable() {
    const out = container.querySelector('#gleifOutput');
    if (!state.gleifRecords.length) {
      out.innerHTML = `<p class="card-desc">No GLEIF LEI legal entity records matched that name.</p>`;
      return;
    }
    out.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Legal Entity Name</th><th>LEI Code</th><th>Jurisdiction</th><th>Status</th><th>HQ Address</th><th>Link</th></tr>
          </thead>
          <tbody>
            ${state.gleifRecords
              .map(
                (g) => `
              <tr>
                <td><strong>${escapeHtml(g.legalName)}</strong></td>
                <td class="mono" style="font-size:11.5px;">${escapeHtml(g.lei)}</td>
                <td><span class="badge badge-info">${escapeHtml(g.jurisdiction)}</span></td>
                <td><span class="badge ${g.status === 'ACTIVE' ? 'badge-success' : 'badge-warning'}">${escapeHtml(g.status)}</span></td>
                <td style="font-size:12px; color:var(--text-secondary);">${escapeHtml(g.hqAddress)}</td>
                <td><a href="${escapeHtml(g.gleifUrl)}" target="_blank" rel="noopener" class="pivot-chip">GLEIF</a></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  container.querySelector('#runGleifBtn').addEventListener('click', async () => {
    const q = container.querySelector('#gleifQueryInput').value.trim();
    if (!q) return showToast('Enter a legal entity name.', 'warning');
    const out = container.querySelector('#gleifOutput');
    out.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Searching GLEIF Global LEI Registry...</p>`;
    try {
      state.gleifRecords = await apiManager.fetchGLEIFEntity(q);
      renderGleifTable();
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose);">${escapeHtml(err.message)}</p>`;
    }
  });

  container.querySelector('#runWaybackMinerBtn').addEventListener('click', async () => {
    const dom = state.domain || container.querySelector('#prospDomainInput').value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (!dom) return showToast('Enter a domain at the top first.', 'warning');
    const out = container.querySelector('#waybackMinerOut');
    out.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Querying Archive.org CDX index for historical /team and /contact pages on ${escapeHtml(dom)}...</p>`;

    try {
      const pages = await apiManager.fetchWaybackContactPages(dom);
      state.waybackPages = pages;
      if (!pages.length) {
        out.innerHTML = `<p class="card-desc">No archived /contact, /about, or /team pages returned for ${escapeHtml(dom)}.</p>`;
        return;
      }
      out.innerHTML = `
        <div class="table-wrap" style="max-height:320px; overflow-y:auto;">
          <table class="data-table">
            <thead><tr><th>Snapshot Date</th><th>Archived Page URL</th><th>Action</th></tr></thead>
            <tbody>
              ${pages
                .map(
                  (p) => `
                <tr>
                  <td class="mono" style="font-size:12px;">${escapeHtml(p.date)}</td>
                  <td class="mono" style="font-size:12px; word-break:break-all;">${escapeHtml(p.originalUrl)}</td>
                  <td><a href="${escapeHtml(p.archiveUrl)}" target="_blank" rel="noopener" class="pivot-chip"><i class="fa-solid fa-clock-rotate-left"></i> View Snapshot</a></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose);">${escapeHtml(err.message)}</p>`;
    }
  });

  /* --- TAB 5: Local PDF Brochure / Annual Report Miner --- */
  const pdfDrop = container.querySelector('#pdfDropzone');
  const pdfInput = container.querySelector('#pdfFileInput');
  const pdfOut = container.querySelector('#pdfMinerOut');

  pdfDrop.addEventListener('click', () => pdfInput.click());
  pdfDrop.addEventListener('dragover', (e) => {
    e.preventDefault();
    pdfDrop.classList.add('dragover');
  });
  pdfDrop.addEventListener('dragleave', () => pdfDrop.classList.remove('dragover'));
  pdfDrop.addEventListener('drop', (e) => {
    e.preventDefault();
    pdfDrop.classList.remove('dragover');
    if (e.dataTransfer.files[0]) handlePdfFile(e.dataTransfer.files[0]);
  });
  pdfInput.addEventListener('change', (e) => {
    if (e.target.files[0]) handlePdfFile(e.target.files[0]);
  });

  async function handlePdfFile(file) {
    pdfOut.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Parsing ${escapeHtml(file.name)} locally with pdf.js...</p>`;
    try {
      const res = await extractIntelFromPDF(file);
      storage.addHistory('PDF Miner', res.fileName, `${res.emails.length} emails, ${res.phones.length} phones, ${res.executives.length} executives`);

      pdfOut.innerHTML = `
        <div class="card" style="background:var(--bg-input); margin-top:12px;">
          <div class="card-header">
            <div class="card-title" style="font-size:13.5px;">${escapeHtml(res.fileName)} (${res.pagesScanned}/${res.pageCount} pages scanned)</div>
            <button id="mergePdfIntelBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-plus"></i> Merge into Current Company</button>
          </div>
          <div style="font-size:12px; color:var(--text-secondary);">
            <strong>Author:</strong> ${escapeHtml(res.metadata.Author || 'N/A')} &bull;
            <strong>Creator:</strong> ${escapeHtml(res.metadata.Creator || 'N/A')} &bull;
            <strong>Producer:</strong> ${escapeHtml(res.metadata.Producer || 'N/A')}
          </div>
          <div class="grid-3" style="margin-bottom:0;">
            <div>
              <p class="form-label">Emails (${res.emails.length})</p>
              <div class="code-box" style="max-height:130px;">${escapeHtml(res.emails.join('\n') || 'None')}</div>
            </div>
            <div>
              <p class="form-label">Phones (${res.phones.length})</p>
              <div class="code-box" style="max-height:130px;">${escapeHtml(res.phones.join('\n') || 'None')}</div>
            </div>
            <div>
              <p class="form-label">Executive Mentions (${res.executives.length})</p>
              <div class="code-box" style="max-height:130px;">${escapeHtml(res.executives.map((e) => `${e.name} — ${e.title}`).join('\n') || 'None')}</div>
            </div>
          </div>
        </div>
      `;

      pdfOut.querySelector('#mergePdfIntelBtn')?.addEventListener('click', () => {
        res.emails.forEach((em) => {
          if (!state.generalEmails.includes(em)) state.generalEmails.push(em);
        });
        res.phones.forEach((ph) => {
          if (!state.phones.includes(ph)) state.phones.push(ph);
        });
        mergePeople(res.executives);
        renderCompanyOverview();
        renderPeopleTable();
        switchTab('overview');
        showToast('Merged PDF contacts & executives into Prospector!', 'success');
      });
    } catch (err) {
      pdfOut.innerHTML = `<p style="color:var(--accent-rose);">${escapeHtml(err.message)}</p>`;
    }
  }

  /* --- Top Export / Graph / Casebook Actions --- */
  container.querySelector('#prospExportXlsx').addEventListener('click', () => {
    const rows = [
      ...state.people.map((p) => ({
        Company: state.companyName || state.domain,
        Domain: state.domain,
        Name: p.name,
        Title: p.title,
        Department: p.department,
        Email: p.email,
        EmailStatus: p.emailStatus || 'Unverified',
        Phone: p.phone,
        LinkedIn: p.linkedin,
        Source: p.source
      })),
      ...state.generalEmails
        .filter((em) => !state.people.some((p) => p.email === em))
        .map((em) => ({
          Company: state.companyName || state.domain,
          Domain: state.domain,
          Name: 'Company Inbox',
          Title: 'General Contact',
          Department: '',
          Email: em,
          EmailStatus: 'Unverified',
          Phone: state.phones[0] || '',
          LinkedIn: state.socials.linkedinCompany[0] || '',
          Source: 'Direct Website Crawl'
        }))
    ];

    if (!rows.length) return showToast('No contacts to export yet.', 'info');
    exporter.toXLSX(rows, 'CRM_Contacts', `${state.domain || 'prospector'}-crm-leads.xlsx`);
  });

  container.querySelector('#prospPushGraph').addEventListener('click', () => {
    if (!state.domain) return showToast('Run a company waterfall first.', 'warning');
    storage.addGraphEntity(state.domain, state.companyName || state.domain, 'domain');
    state.people.slice(0, 30).forEach((p) => {
      const pId = p.linkedin || p.email || p.name;
      storage.addGraphEntity(pId, `${p.name}${p.title ? ` (${p.title})` : ''}`, 'entity');
      storage.addGraphLink(state.domain, pId, 'EMPLOYEES');
      if (p.email) {
        storage.addGraphEntity(p.email, p.email, 'email');
        storage.addGraphLink(pId, p.email, 'EMAIL');
      }
    });
    state.phones.slice(0, 10).forEach((ph) => {
      storage.addGraphEntity(ph, ph, 'phone');
      storage.addGraphLink(state.domain, ph, 'PHONE');
    });
    showToast('Pushed Company, Employees, Emails & Phones to Entity Link Graph.', 'success');
  });

  container.querySelector('#prospSaveCase').addEventListener('click', () => {
    if (!state.domain) return showToast('Run a company waterfall first.', 'warning');
    storage.saveCase({
      title: `Company Prospector: ${state.companyName || state.domain}`,
      target: state.domain,
      category: 'Corporate & People',
      severity: 'Medium',
      notes: `Crawled ${state.pagesCrawled.length} pages | Pattern: ${state.patternInfo.pattern} | Mail: ${state.mailProvider?.provider || 'N/A'} | People: ${state.people.length} | Emails: ${state.generalEmails.length} | Phones: ${state.phones.length}`,
      payload: {
        companyMeta: state.companyMeta,
        pattern: state.patternInfo,
        catchAll: state.catchAll,
        emails: state.generalEmails,
        phones: state.phones,
        socials: state.socials,
        people: state.people,
        gleif: state.gleifRecords
      }
    });
    showToast('Company & People dossier saved to Casebook!', 'success');
  });

  // Handle cross-module pivot params
  if (params?.domain) {
    container.querySelector('#prospDomainInput').value = params.domain;
    if (params.company) container.querySelector('#prospCompanyInput').value = params.company;
    if (params.autoRun) runFourStageWaterfall();
  }
}