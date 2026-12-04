import { storage } from './storage.js';
import { localBridge } from './localBridge.js';

/**
 * Job Hunter & Active Outreach Core Engine (v7.0)
 * - Zero-Key Public APIs: Remotive, Jobicy, Arbeitnow (EU/Global & UK), The Muse, RemoteOK, Himalayas
 * - Direct Employer ATS JSON Feeds: Greenhouse, Lever, Ashby
 * - Optional Free-Key APIs: Adzuna (India/Global), Jooble, Reed (UK), USAJOBS (US Federal)
 * - LinkedIn Power-Filter URL Builder (f_TPR, f_EA, f_AL, f_WT, f_E, f_JT, f_VJ, f_JIYN, geoId) + Hiring-Post Radar
 * - Cross-ATS Google X-Ray Matrix (Workday, Darwinbox, Zoho Recruit, Keka, Naukri, Instahyre, Hirist, Wellfound, Internshala)
 * - Browser-Local Resume vs. JD ATS Matcher, Cold Outreach Generator & Application CRM Storage
 */

const LS_CRM = 'gopal_jobs_crm_v7';
const LS_RESUME = 'gopal_jobs_resume_v7';
const LS_WATCHLIST = 'gopal_jobs_watchlist_v7';
const LS_SEARCHES = 'gopal_jobs_saved_searches_v7';

export const LINKEDIN_GEO_IDS = [
  { label: 'India (All)', id: '102713980' },
  { label: 'Bengaluru, Karnataka', id: '105214831' },
  { label: 'Mumbai, Maharashtra', id: '106164952' },
  { label: 'Pune, Maharashtra', id: '114806696' },
  { label: 'Hyderabad, Telangana', id: '105556991' },
  { label: 'Delhi NCR / Gurugram / Noida', id: '115918471' },
  { label: 'Ahmedabad / Gujarat, India', id: '104990346' },
  { label: 'Chennai, Tamil Nadu', id: '106888327' },
  { label: 'United Arab Emirates (Dubai/UAE)', id: '104305776' },
  { label: 'United Kingdom', id: '101165590' },
  { label: 'United States', id: '103644278' },
  { label: 'European Union / EMEA', id: '91000000' },
  { label: 'Singapore', id: '102454443' },
  { label: 'Worldwide (No Geo Filter)', id: '' }
];

export const DEFAULT_ATS_WATCHLIST = [
  { company: 'Razorpay', ats: 'greenhouse', slug: 'razorpaysoftwareprivatelimited', domain: 'razorpay.com' },
  { company: 'Stripe', ats: 'greenhouse', slug: 'stripe', domain: 'stripe.com' },
  { company: 'Postman', ats: 'greenhouse', slug: 'postman', domain: 'postman.com' },
  { company: 'Cloudflare', ats: 'greenhouse', slug: 'cloudflare', domain: 'cloudflare.com' },
  { company: 'GitLab', ats: 'greenhouse', slug: 'gitlab', domain: 'gitlab.com' },
  { company: 'Datadog', ats: 'greenhouse', slug: 'datadog', domain: 'datadoghq.com' },
  { company: 'Meesho', ats: 'lever', slug: 'meesho', domain: 'meesho.com' },
  { company: 'CRED', ats: 'lever', slug: 'cred', domain: 'cred.club' },
  { company: 'Notion', ats: 'ashby', slug: 'notion', domain: 'notion.so' },
  { company: 'Linear', ats: 'ashby', slug: 'linear', domain: 'linear.app' },
  { company: 'Perplexity', ats: 'ashby', slug: 'perplexity', domain: 'perplexity.ai' },
  { company: 'Deel', ats: 'ashby', slug: 'deel', domain: 'deel.com' }
];

const STOP_WORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'all', 'also', 'and', 'any', 'are', 'around', 'as', 'at',
  'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by', 'can', 'company',
  'could', 'day', 'did', 'do', 'does', 'doing', 'during', 'each', 'etc', 'experience', 'few', 'for',
  'from', 'full', 'further', 'good', 'great', 'had', 'has', 'have', 'having', 'her', 'here', 'high',
  'him', 'his', 'how', 'ideal', 'if', 'in', 'including', 'into', 'is', 'it', 'its', 'job', 'join', 'just',
  'looking', 'make', 'may', 'more', 'most', 'must', 'need', 'new', 'not', 'now', 'of', 'off', 'on', 'once',
  'one', 'only', 'or', 'other', 'our', 'out', 'over', 'own', 'part', 'people', 'please', 'position', 'role',
  'same', 'she', 'should', 'skills', 'so', 'some', 'strong', 'such', 'team', 'than', 'that', 'the', 'their',
  'them', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'time', 'to', 'too', 'under', 'up',
  'use', 'using', 'very', 'want', 'was', 'we', 'well', 'were', 'what', 'when', 'where', 'which', 'while',
  'who', 'why', 'will', 'with', 'work', 'working', 'world', 'would', 'year', 'years', 'you', 'your'
]);

function getOpt(key) {
  return (storage.getCustomVault()?.optional?.[key] || '').trim();
}

export function stripHtml(html) {
  return String(html || '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseJobAgeHours(dateVal) {
  if (!dateVal) return null;
  const ts = typeof dateVal === 'number' ? (dateVal < 1e12 ? dateVal * 1000 : dateVal) : Date.parse(dateVal);
  if (!Number.isFinite(ts)) return null;
  const hrs = (Date.now() - ts) / 3600000;
  return hrs < 0 ? 0 : Math.round(hrs * 10) / 10;
}

export function formatAgeLabel(ageHours) {
  if (ageHours === null || ageHours === undefined) return 'Unknown';
  if (ageHours < 1) return `${Math.max(1, Math.round(ageHours * 60))}m ago`;
  if (ageHours < 24) return `${Math.round(ageHours)}h ago`;
  const days = Math.round(ageHours / 24);
  return `${days}d ago`;
}

export function getFreshnessFlag(ageHours) {
  if (ageHours === null || ageHours === undefined) return { label: 'Unknown Age', cls: 'badge-info' };
  if (ageHours <= 24) return { label: 'HOT (<24h)', cls: 'badge-success' };
  if (ageHours <= 72) return { label: 'Fresh (3d)', cls: 'badge-cyan' };
  if (ageHours <= 336) return { label: 'Active (14d)', cls: 'badge-info' };
  if (ageHours >= 720) return { label: 'Ghost Risk (30d+)', cls: 'badge-danger' };
  return { label: 'Aging (15–29d)', cls: 'badge-warning' };
}

function guessDomainFromCompany(company, url = '') {
  try {
    if (url) {
      const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
      const boardHosts = [
        'linkedin.com', 'indeed.com', 'naukri.com', 'glassdoor.com', 'glassdoor.co.in',
        'remotive.com', 'jobicy.com', 'arbeitnow.com', 'arbeitnow.co.uk', 'themuse.com',
        'remoteok.com', 'himalayas.app', 'greenhouse.io', 'boards.greenhouse.io', 'job-boards.greenhouse.io',
        'lever.co', 'jobs.lever.co', 'ashbyhq.com', 'jobs.ashbyhq.com', 'adzuna.in', 'adzuna.com',
        'jooble.org', 'reed.co.uk', 'usajobs.gov', 'wellfound.com', 'instahyre.com'
      ];
      if (!boardHosts.some((bh) => host === bh || host.endsWith('.' + bh))) {
        return host;
      }
    }
  } catch {
    // ignore
  }
  const clean = String(company || '')
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|inc|llc|corp|corporation|technologies|technology|software|solutions|india)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
  return clean ? `${clean}.com` : '';
}

async function fetchJsonSmart(url, options = {}) {
  const method = options.method || 'GET';
  const headers = options.headers || {};
  const body = options.body;
  const hasCustomHeaders = Object.keys(headers).length > 0;

  if (method === 'GET' && hasCustomHeaders && localBridge.bridgeOnline && typeof localBridge.bridgeProxyJson === 'function') {
    try {
      return await localBridge.bridgeProxyJson(url, headers);
    } catch {
      // fall through
    }
  }

  if (method === 'GET' && hasCustomHeaders && localBridge.extensionDetected) {
    try {
      const ext = await localBridge.extFetch(url, { headers });
      if (ext?.ok && ext.text) return JSON.parse(ext.text);
    } catch {
      // fall through
    }
  }

  try {
    const res = await fetch(url, { method, headers, body });
    if (res.ok) return await res.json();
    throw new Error(`HTTP ${res.status}`);
  } catch (directErr) {
    if (method === 'GET' && localBridge.extensionDetected) {
      try {
        const ext = await localBridge.extFetch(url, { headers });
        if (ext?.ok && ext.text) return JSON.parse(ext.text);
      } catch {
        // continue
      }
    }
    if (method === 'GET' && localBridge.bridgeOnline && typeof localBridge.bridgeProxyJson === 'function') {
      try {
        return await localBridge.bridgeProxyJson(url, headers);
      } catch {
        // continue
      }
    }
    if (method === 'GET' && !hasCustomHeaders) {
      const proxyRes = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`);
      if (proxyRes.ok) return await proxyRes.json();
    }
    throw directErr;
  }
}

function normalizeJob(raw) {
  const postedAt = raw.postedAt || null;
  const ageHours = raw.ageHours !== undefined ? raw.ageHours : parseJobAgeHours(postedAt);
  const title = String(raw.title || 'Untitled Role').trim();
  const company = String(raw.company || 'Unknown Company').trim();
  const url = String(raw.url || '').trim();
  return {
    id: raw.id || `job_${Math.random().toString(36).slice(2, 10)}`,
    title,
    company,
    domain: raw.domain || guessDomainFromCompany(company, url),
    location: String(raw.location || 'Remote / Unspecified').trim(),
    remote: Boolean(raw.remote || /\bremote\b/i.test(`${raw.location || ''} ${title}`)),
    jobType: String(raw.jobType || 'Full-time').trim(),
    salary: String(raw.salary || '').trim(),
    salaryMin: Number(raw.salaryMin) || 0,
    postedAt,
    ageHours,
    source: raw.source || 'Unknown',
    url,
    description: stripHtml(raw.description || '').slice(0, 3000),
    tags: Array.isArray(raw.tags) ? raw.tags.slice(0, 8) : [],
    recruiterEmail: raw.recruiterEmail || ''
  };
}

/* =========================================================
   1. ZERO-KEY PUBLIC JOB APIs (REMOTIVE, JOBICY, ARBEITNOW, THE MUSE, REMOTEOK, HIMALAYAS)
   ========================================================= */
export async function fetchRemotiveJobs(query = '') {
  const url = query
    ? `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}&limit=40`
    : 'https://remotive.com/api/remote-jobs?limit=40';
  const data = await fetchJsonSmart(url);
  return (data.jobs || []).map((j) =>
    normalizeJob({
      id: `remotive_${j.id}`,
      title: j.title,
      company: j.company_name,
      location: j.candidate_required_location || 'Worldwide Remote',
      remote: true,
      jobType: j.job_type || 'Full-time',
      salary: j.salary || '',
      postedAt: j.publication_date,
      source: 'Remotive',
      url: j.url,
      description: j.description,
      tags: j.tags || []
    })
  );
}

export async function fetchJobicyJobs(query = '') {
  const params = new URLSearchParams({ count: '40' });
  if (query) params.set('tag', query.split(/\s+/)[0]);
  const data = await fetchJsonSmart(`https://jobicy.com/api/v2/remote-jobs?${params.toString()}`);
  return (data.jobs || []).map((j) => {
    const sal =
      j.annualSalaryMin || j.annualSalaryMax
        ? `${j.salaryCurrency || 'USD'} ${j.annualSalaryMin || '?'} - ${j.annualSalaryMax || '?'}`
        : '';
    return normalizeJob({
      id: `jobicy_${j.id}`,
      title: j.jobTitle,
      company: j.companyName,
      location: j.jobGeo || 'Remote',
      remote: true,
      jobType: Array.isArray(j.jobType) ? j.jobType.join(', ') : j.jobType || 'Full-time',
      salary: sal,
      salaryMin: Number(j.annualSalaryMin) || 0,
      postedAt: j.pubDate,
      source: 'Jobicy',
      url: j.url,
      description: j.jobDescription || j.jobExcerpt || '',
      tags: Array.isArray(j.jobIndustry) ? j.jobIndustry : []
    });
  });
}

export async function fetchArbeitnowJobs(ukBoard = false) {
  const endpoint = ukBoard
    ? 'https://www.arbeitnow.co.uk/api/job-board-api'
    : 'https://www.arbeitnow.com/api/job-board-api';
  const data = await fetchJsonSmart(endpoint);
  return (data.data || []).slice(0, 60).map((j) =>
    normalizeJob({
      id: `arbeitnow_${ukBoard ? 'uk_' : ''}${j.slug}`,
      title: j.title,
      company: j.company_name,
      location: j.location || (ukBoard ? 'United Kingdom' : 'Europe / Remote'),
      remote: Boolean(j.remote),
      jobType: Array.isArray(j.job_types) && j.job_types.length ? j.job_types.join(', ') : 'Full-time',
      postedAt: j.created_at,
      source: ukBoard ? 'Arbeitnow UK' : 'Arbeitnow',
      url: j.url,
      description: j.description,
      tags: j.tags || []
    })
  );
}

export async function fetchTheMuseJobs(location = '') {
  const params = new URLSearchParams({ page: '1' });
  if (location) params.set('location', location);
  const data = await fetchJsonSmart(`https://www.themuse.com/api/public/jobs?${params.toString()}`);
  return (data.results || []).map((j) =>
    normalizeJob({
      id: `muse_${j.id}`,
      title: j.name,
      company: j.company?.name || 'Unknown',
      location: (j.locations || []).map((l) => l.name).join(', ') || 'Flexible',
      remote: (j.locations || []).some((l) => /remote|flexible/i.test(l.name)),
      jobType: (j.levels || []).map((l) => l.name).join(', ') || 'Full-time',
      postedAt: j.publication_date,
      source: 'The Muse',
      url: j.refs?.landing_page || '',
      description: j.contents || '',
      tags: (j.categories || []).map((c) => c.name)
    })
  );
}

export async function fetchRemoteOKJobs() {
  const data = await fetchJsonSmart('https://remoteok.com/api');
  const rows = Array.isArray(data) ? data.filter((r) => r && r.id && r.position) : [];
  return rows.slice(0, 50).map((j) => {
    const sal = j.salary_min || j.salary_max ? `USD ${j.salary_min || '?'} - ${j.salary_max || '?'}` : '';
    return normalizeJob({
      id: `remoteok_${j.id}`,
      title: j.position,
      company: j.company,
      location: j.location || 'Worldwide Remote',
      remote: true,
      salary: sal,
      salaryMin: Number(j.salary_min) || 0,
      postedAt: j.date || j.epoch,
      source: 'RemoteOK',
      url: j.apply_url || j.url || `https://remoteok.com/remote-jobs/${j.id}`,
      description: j.description || '',
      tags: j.tags || []
    });
  });
}

export async function fetchHimalayasJobs(query = '') {
  const base = query
    ? `https://himalayas.app/jobs/api/search?q=${encodeURIComponent(query)}&limit=30`
    : 'https://himalayas.app/jobs/api?limit=30';
  const data = await fetchJsonSmart(base);
  return (data.jobs || []).map((j) => {
    const sal =
      j.minSalary || j.maxSalary
        ? `${j.currency || 'USD'} ${j.minSalary || '?'} - ${j.maxSalary || '?'}`
        : '';
    return normalizeJob({
      id: `himalayas_${j.guid || j.applicationLink || Math.random()}`,
      title: j.title,
      company: j.companyName,
      location: Array.isArray(j.locationRestrictions) && j.locationRestrictions.length
        ? j.locationRestrictions.join(', ')
        : 'Worldwide Remote',
      remote: true,
      jobType: j.employmentType || 'Full-time',
      salary: sal,
      salaryMin: Number(j.minSalary) || 0,
      postedAt: j.pubDate,
      source: 'Himalayas',
      url: j.applicationLink || j.guid || '',
      description: j.description || j.excerpt || '',
      tags: j.categories || []
    });
  });
}

/* =========================================================
   2. OPTIONAL FREE-KEY AGGREGATOR APIs (ADZUNA INDIA/GLOBAL, JOOBLE, REED UK, USAJOBS)
   ========================================================= */
export async function fetchAdzunaJobs(query = '', location = '', country = 'in') {
  const appId = getOpt('adzunaAppId');
  const appKey = getOpt('adzunaAppKey');
  if (!appId || !appKey) return [];
  const cc = (country || 'in').toLowerCase();
  const params = new URLSearchParams({
    app_id: appId,
    app_key: appKey,
    results_per_page: '30',
    'content-type': 'application/json'
  });
  if (query) params.set('what', query);
  if (location) params.set('where', location);

  const data = await fetchJsonSmart(`https://api.adzuna.com/v1/api/jobs/${encodeURIComponent(cc)}/search/1?${params.toString()}`);
  return (data.results || []).map((j) => {
    const sal =
      j.salary_min || j.salary_max
        ? `${cc === 'in' ? 'INR' : cc.toUpperCase()} ${Math.round(j.salary_min || 0).toLocaleString()} - ${Math.round(j.salary_max || 0).toLocaleString()}`
        : '';
    return normalizeJob({
      id: `adzuna_${j.id}`,
      title: j.title,
      company: j.company?.display_name || 'Unknown',
      location: j.location?.display_name || cc.toUpperCase(),
      remote: /\bremote\b/i.test(`${j.title} ${j.description || ''}`),
      jobType: j.contract_time || j.contract_type || 'Full-time',
      salary: sal,
      salaryMin: Number(j.salary_min) || 0,
      postedAt: j.created,
      source: `Adzuna (${cc.toUpperCase()})`,
      url: j.redirect_url,
      description: j.description || ''
    });
  });
}

export async function fetchJoobleJobs(query = '', location = '') {
  const apiKey = getOpt('joobleApiKey');
  const domain = getOpt('joobleDomain') || 'jooble.org';
  if (!apiKey) return [];
  const cleanHost = domain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  const data = await fetchJsonSmart(`https://${cleanHost}/api/${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keywords: query || 'software', location: location || 'India', page: '1' })
  });
  return (data.jobs || []).map((j) =>
    normalizeJob({
      id: `jooble_${j.id}`,
      title: j.title,
      company: j.company || 'Unknown',
      location: j.location || location || 'Unspecified',
      jobType: j.type || 'Full-time',
      salary: j.salary || '',
      postedAt: j.updated,
      source: `Jooble (${j.source || cleanHost})`,
      url: j.link,
      description: j.snippet || ''
    })
  );
}

export async function fetchReedUkJobs(query = '', location = '') {
  const apiKey = getOpt('reedApiKey');
  if (!apiKey) return [];
  const params = new URLSearchParams({ resultsToTake: '30' });
  if (query) params.set('keywords', query);
  if (location) params.set('locationName', location);
  const data = await fetchJsonSmart(`https://www.reed.co.uk/api/1.0/search?${params.toString()}`, {
    headers: { Authorization: `Basic ${btoa(apiKey + ':')}` }
  });
  return (data.results || []).map((j) => {
    const sal =
      j.minimumSalary || j.maximumSalary
        ? `GBP ${j.minimumSalary || '?'} - ${j.maximumSalary || '?'}`
        : '';
    return normalizeJob({
      id: `reed_${j.jobId}`,
      title: j.jobTitle,
      company: j.employerName || 'Unknown',
      location: j.locationName || 'United Kingdom',
      salary: sal,
      salaryMin: Number(j.minimumSalary) || 0,
      postedAt: j.date,
      source: 'Reed UK',
      url: j.jobUrl,
      description: j.jobDescription || ''
    });
  });
}

export async function fetchUsaJobs(query = '', location = '') {
  const apiKey = getOpt('usajobsApiKey');
  const email = getOpt('usajobsEmail');
  if (!apiKey || !email) return [];
  const params = new URLSearchParams({ ResultsPerPage: '25' });
  if (query) params.set('Keyword', query);
  if (location) params.set('LocationName', location);

  const data = await fetchJsonSmart(`https://data.usajobs.gov/api/search?${params.toString()}`, {
    headers: {
      'Authorization-Key': apiKey,
      'User-Agent': email,
      Host: 'data.usajobs.gov'
    }
  });
  return (data.SearchResult?.SearchResultItems || []).map((item) => {
    const d = item.MatchedObjectDescriptor || {};
    const rem = d.PositionRemuneration?.[0];
    const sal = rem ? `USD ${rem.MinimumRange} - ${rem.MaximumRange}` : '';
    return normalizeJob({
      id: `usajobs_${item.MatchedObjectId}`,
      title: d.PositionTitle,
      company: d.OrganizationName || 'US Federal Govt',
      location: d.PositionLocationDisplay || 'United States',
      salary: sal,
      salaryMin: Number(rem?.MinimumRange) || 0,
      postedAt: d.PublicationStartDate,
      source: 'USAJOBS',
      url: d.PositionURI || '',
      description: d.QualificationSummary || ''
    });
  });
}

/* =========================================================
   3. DIRECT EMPLOYER ATS PUBLIC JSON FEEDS (GREENHOUSE, LEVER, ASHBY)
   ========================================================= */
export async function fetchAtsBoard(entry) {
  const { company, ats, slug, domain } = entry;
  const cleanSlug = String(slug || '').trim();
  if (!cleanSlug) return [];

  if (ats === 'greenhouse') {
    const data = await fetchJsonSmart(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(cleanSlug)}/jobs?content=true`
    );
    return (data.jobs || []).map((j) =>
      normalizeJob({
        id: `gh_${cleanSlug}_${j.id}`,
        title: j.title,
        company: company || cleanSlug,
        domain: domain || `${cleanSlug}.com`,
        location: j.location?.name || 'Flexible',
        postedAt: j.updated_at || j.first_published,
        source: `Greenhouse (${company})`,
        url: j.absolute_url,
        description: j.content || '',
        tags: (j.departments || []).map((d) => d.name)
      })
    );
  }

  if (ats === 'lever') {
    const data = await fetchJsonSmart(
      `https://api.lever.co/v0/postings/${encodeURIComponent(cleanSlug)}?mode=json`
    );
    return (Array.isArray(data) ? data : []).map((j) =>
      normalizeJob({
        id: `lever_${cleanSlug}_${j.id}`,
        title: j.text,
        company: company || cleanSlug,
        domain: domain || `${cleanSlug}.com`,
        location: j.categories?.location || j.workplaceType || 'Flexible',
        remote: /remote/i.test(`${j.workplaceType || ''} ${j.categories?.location || ''}`),
        jobType: j.categories?.commitment || 'Full-time',
        postedAt: j.createdAt,
        source: `Lever (${company})`,
        url: j.hostedUrl || j.applyUrl || '',
        description: j.descriptionPlain || j.description || '',
        tags: [j.categories?.team, j.categories?.department].filter(Boolean)
      })
    );
  }

  if (ats === 'ashby') {
    const data = await fetchJsonSmart(
      `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(cleanSlug)}`
    );
    return (data.jobs || []).map((j) =>
      normalizeJob({
        id: `ashby_${cleanSlug}_${j.id}`,
        title: j.title,
        company: company || cleanSlug,
        domain: domain || `${cleanSlug}.com`,
        location: j.location || (j.isRemote ? 'Remote' : 'Unspecified'),
        remote: Boolean(j.isRemote),
        jobType: j.employmentType || 'Full-time',
        salary: j.compensation?.compensationTierSummary || '',
        postedAt: j.publishedAt,
        source: `Ashby (${company})`,
        url: j.jobUrl || j.applyUrl || '',
        description: j.descriptionPlain || j.descriptionHtml || '',
        tags: [j.department, j.team].filter(Boolean)
      })
    );
  }

  return [];
}

/* =========================================================
   4. UNIFIED AGGREGATOR, FILTERING & CROSS-BOARD DEDUPLICATION
   ========================================================= */
export function deduplicateAndFilterJobs(jobs, filters = {}) {
  const {
    keywords = '',
    excludeKeywords = '',
    location = '',
    remoteOnly = false,
    maxAgeHours = 0,
    minSalary = 0
  } = filters;

  const incTokens = keywords
    .toLowerCase()
    .split(/[,|]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const excTokens = excludeKeywords
    .toLowerCase()
    .split(/[,|]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const locTokens = location
    .toLowerCase()
    .split(/[,|]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const seen = new Map();

  for (const job of jobs) {
    const normKey = `${job.title.toLowerCase().replace(/[^a-z0-9]/g, '')}__${job.company.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    if (seen.has(normKey)) {
      const existing = seen.get(normKey);
      if (!existing.source.includes(job.source)) {
        existing.source = `${existing.source} + ${job.source}`;
      }
      if (!existing.salary && job.salary) existing.salary = job.salary;
      if (job.ageHours !== null && (existing.ageHours === null || job.ageHours < existing.ageHours)) {
        existing.ageHours = job.ageHours;
        existing.postedAt = job.postedAt;
      }
      continue;
    }

    const hay = `${job.title} ${job.company} ${job.description} ${(job.tags || []).join(' ')}`.toLowerCase();
    const locHay = `${job.location} ${job.remote ? 'remote worldwide anywhere' : ''}`.toLowerCase();

    if (incTokens.length && !incTokens.some((tok) => hay.includes(tok))) continue;
    if (excTokens.length && excTokens.some((tok) => hay.includes(tok))) continue;
    if (locTokens.length && !locTokens.some((tok) => locHay.includes(tok))) continue;
    if (remoteOnly && !job.remote) continue;
    if (maxAgeHours > 0 && job.ageHours !== null && job.ageHours > maxAgeHours) continue;
    if (minSalary > 0 && job.salaryMin > 0 && job.salaryMin < minSalary) continue;

    seen.set(normKey, { ...job });
  }

  return [...seen.values()].sort((a, b) => {
    const aa = a.ageHours === null ? 999999 : a.ageHours;
    const bb = b.ageHours === null ? 999999 : b.ageHours;
    return aa - bb;
  });
}

/* =========================================================
   5. LINKEDIN POWER-FILTER URL BUILDER, HIRING POSTS & ATS X-RAY
   ========================================================= */
export function buildLinkedInJobUrl(opts = {}) {
  const {
    keywords = '',
    locationText = '',
    geoId = '',
    tprSeconds = '',
    under10Applicants = false,
    easyApply = false,
    verifiedOnly = false,
    inYourNetwork = false,
    workTypes = [],
    expLevels = [],
    jobTypes = [],
    companyIds = '',
    sortBy = 'DD',
    guestCleanMode = false
  } = opts;

  const base = guestCleanMode
    ? 'https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search'
    : 'https://www.linkedin.com/jobs/search/';

  const params = new URLSearchParams();
  if (keywords.trim()) params.set('keywords', keywords.trim());
  if (geoId) params.set('geoId', geoId);
  else if (locationText.trim()) params.set('location', locationText.trim());
  if (tprSeconds) params.set('f_TPR', `r${tprSeconds}`);
  if (under10Applicants) params.set('f_EA', 'true');
  if (easyApply) params.set('f_AL', 'true');
  if (verifiedOnly) params.set('f_VJ', 'true');
  if (inYourNetwork) params.set('f_JIYN', 'true');
  if (workTypes.length) params.set('f_WT', workTypes.join(','));
  if (expLevels.length) params.set('f_E', expLevels.join(','));
  if (jobTypes.length) params.set('f_JT', jobTypes.join(','));
  if (companyIds.trim()) params.set('f_C', companyIds.replace(/\s+/g, ''));
  if (sortBy) params.set('sortBy', sortBy);

  return `${base}?${params.toString()}`;
}

export function buildLinkedInHiringPostsUrl(roleKeywords, extraTerm = '', dateFilter = 'past-24h') {
  const role = roleKeywords.trim() || 'developer';
  const extra = extraTerm.trim() ? ` AND "${extraTerm.trim()}"` : '';
  const query = `("hiring" OR "we are looking for" OR "opening for") AND (${role})${extra} AND ("email" OR "DM" OR "resume" OR "CV" OR "apply" OR "@")`;
  const params = new URLSearchParams({
    keywords: query,
    origin: 'FACETED_SEARCH',
    sortBy: '"date_posted"'
  });
  if (dateFilter) params.set('datePosted', `"${dateFilter}"`);
  return `https://www.linkedin.com/search/results/content/?${params.toString()}`;
}

export function buildAtsXrayUrls(roleQuery, locationQuery = '', timeCode = 'qdr:w') {
  const role = roleQuery.trim() || 'Software Engineer';
  const loc = locationQuery.trim() ? ` "${locationQuery.trim()}"` : '';
  const tbs = timeCode ? `&tbs=${encodeURIComponent(timeCode)}` : '';
  const mk = (dork) => `https://www.google.com/search?q=${encodeURIComponent(dork)}${tbs}`;

  return [
    { name: 'Greenhouse Direct', url: mk(`site:boards.greenhouse.io OR site:job-boards.greenhouse.io "${role}"${loc}`) },
    { name: 'Lever Direct', url: mk(`site:jobs.lever.co "${role}"${loc}`) },
    { name: 'Ashby Direct', url: mk(`site:jobs.ashbyhq.com "${role}"${loc}`) },
    { name: 'Workday Portals', url: mk(`site:myworkdayjobs.com "${role}"${loc}`) },
    { name: 'Darwinbox (India)', url: mk(`site:darwinbox.in "${role}"${loc}`) },
    { name: 'Zoho Recruit & Keka', url: mk(`(site:zohorecruit.in OR site:zohorecruit.com OR site:keka.com) "${role}"${loc}`) },
    { name: 'SmartRecruiters', url: mk(`site:jobs.smartrecruiters.com "${role}"${loc}`) },
    { name: 'Workable & BambooHR', url: mk(`(site:apply.workable.com OR site:bamboohr.com/careers) "${role}"${loc}`) },
    { name: 'Naukri X-Ray', url: mk(`site:naukri.com/job-listings "${role}"${loc}`) },
    { name: 'Instahyre & Hirist', url: mk(`(site:instahyre.com OR site:hirist.tech) "${role}"${loc}`) },
    { name: 'Wellfound (Startups)', url: mk(`site:wellfound.com/jobs "${role}"${loc}`) },
    { name: 'Internshala', url: mk(`site:internshala.com "${role}"${loc}`) }
  ];
}

/* =========================================================
   6. BROWSER-LOCAL RESUME VS JD ATS SCORER & OUTREACH GENERATOR
   ========================================================= */
function extractKeywords(text) {
  const tokens = String(text || '')
    .toLowerCase()
    .match(/[a-z][a-z0-9+#.-]{1,28}/g) || [];
  const freq = new Map();
  tokens.forEach((raw) => {
    const t = raw.replace(/^[.-]+|[.-]+$/g, '');
    if (t.length < 2 || STOP_WORDS.has(t) || /^\d+$/.test(t)) return;
    freq.set(t, (freq.get(t) || 0) + 1);
  });
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([word]) => word);
}

export function scoreResumeAgainstJD(resumeText, jdText) {
  const resSet = new Set(extractKeywords(resumeText));
  const jdTop = extractKeywords(jdText).slice(0, 45);
  if (!jdTop.length) {
    return { score: 0, matched: [], missing: [] };
  }
  const matched = jdTop.filter((kw) => resSet.has(kw));
  const missing = jdTop.filter((kw) => !resSet.has(kw));
  const score = Math.round((matched.length / jdTop.length) * 100);
  return { score, matched, missing };
}

export function generateOutreachTemplates({ candidateName = 'Gopal', role = '', company = '', matchedSkills = [], jobUrl = '' }) {
  const skillsStr = matchedSkills.slice(0, 4).join(', ') || 'the core skills listed in the role';
  const subject = `Application for ${role || 'Open Role'} at ${company || 'your team'} — ${candidateName}`;

  const emailBody = `Hi [Hiring Manager / Recruiter Name],

I saw the ${role || 'open'} role at ${company || 'your company'}${jobUrl ? ` (${jobUrl})` : ''} and wanted to reach out directly.

My background aligns closely with what your team is looking for—specifically in ${skillsStr}. I have built and shipped production projects in this stack and can contribute quickly with minimal ramp-up.

I have attached my resume for your review. Would you be open to a quick 10-minute call this week, or could you point me to the right person on the hiring team?

Best regards,
${candidateName}
[Phone / Portfolio / GitHub URL]`;

  const linkedinDm = `Hi [Name], I noticed ${company || 'your team'} is hiring for ${role || 'an open role'}. I have hands-on experience with ${skillsStr} and just applied—would love to connect and share a quick overview of my relevant work if you're the right person to chat with!`;

  return { subject, emailBody, linkedinDm };
}

/* =========================================================
   7. LOCAL STORAGE HELPERS (CRM, RESUME, WATCHLIST, SAVED SEARCHES)
   ========================================================= */
function readLS(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export const jobStore = {
  getCRM() {
    return readLS(LS_CRM, []);
  },
  saveCRM(list) {
    localStorage.setItem(LS_CRM, JSON.stringify(list));
  },
  addToCRM(job) {
    const list = this.getCRM();
    const exists = list.find(
      (x) => (job.url && x.url === job.url) || (x.title === job.title && x.company === job.company)
    );
    if (exists) return { added: false, item: exists };
    const item = {
      id: 'APP-' + Date.now().toString(36).toUpperCase(),
      title: job.title,
      company: job.company,
      domain: job.domain || '',
      location: job.location || '',
      salary: job.salary || '',
      source: job.source || 'Manual',
      url: job.url || '',
      status: 'Saved',
      recruiterName: '',
      recruiterEmail: job.recruiterEmail || '',
      followUpDate: '',
      notes: '',
      createdAt: new Date().toISOString()
    };
    list.unshift(item);
    this.saveCRM(list);
    return { added: true, item };
  },
  updateCRM(id, patch) {
    const list = this.getCRM().map((item) => (item.id === id ? { ...item, ...patch } : item));
    this.saveCRM(list);
  },
  deleteCRM(id) {
    this.saveCRM(this.getCRM().filter((x) => x.id !== id));
  },

  getResume() {
    return readLS(LS_RESUME, { name: 'Gopal', text: '' });
  },
  saveResume(obj) {
    localStorage.setItem(LS_RESUME, JSON.stringify(obj));
  },

  getWatchlist() {
    const saved = readLS(LS_WATCHLIST, null);
    return Array.isArray(saved) && saved.length ? saved : DEFAULT_ATS_WATCHLIST;
  },
  saveWatchlist(list) {
    localStorage.setItem(LS_WATCHLIST, JSON.stringify(list));
  },

  getSavedSearches() {
    return readLS(LS_SEARCHES, []);
  },
  saveSavedSearches(list) {
    localStorage.setItem(LS_SEARCHES, JSON.stringify(list));
  }
};