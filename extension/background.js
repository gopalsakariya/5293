/**
 * Background Service Worker v1.3.0
 * - Zero-CORS Fetch (FETCH)
 * - Active LinkedIn Tab Profile Scraper (SCRAPE_LINKEDIN_TAB)
 * - Active MCA21 V3 / ZaubaCorp / Tofler Corporate Tab Extractor (SCRAPE_MCA_TAB)
 * - Active Job & Recruiter Post Tab Scraper (SCRAPE_JOB_TAB)
 * - Active Business Directory Tab Scraper (SCRAPE_DIRECTORY_TAB):
 *     Google Maps, Justdial, IndiaMART, TradeIndia, LinkedIn Companies,
 *     ZaubaCorp, Tofler, AmbitionBox, Clutch, GoodFirms
 */

function extractLinkedInProfilesFromDOM() {
  const out = [];
  const seen = new Set();
  document.querySelectorAll('a[href*="/in/"]').forEach((a) => {
    const url = a.href.split('?')[0];
    if (!/linkedin\.com\/in\/[^/]+/i.test(url) || seen.has(url)) return;
    const card =
      a.closest('li, .org-people-profile-card, .reusable-search__result-container, .entity-result, article') ||
      a.parentElement?.parentElement;
    if (!card) return;

    const rawName = (
      card.querySelector(
        '.org-people-profile-card__profile-title, .entity-result__title-text span[aria-hidden="true"], .artdeco-entity-lockup__title, span[dir="ltr"] span[aria-hidden="true"]'
      )?.innerText ||
      a.innerText ||
      ''
    )
      .split('\n')[0]
      .replace(/View .* profile/i, '')
      .trim();

    if (!rawName || /LinkedIn Member/i.test(rawName) || rawName.length < 2) return;

    const title = (
      card.querySelector(
        '.artdeco-entity-lockup__subtitle, .entity-result__primary-subtitle, .lt-line-clamp--multi-line'
      )?.innerText || ''
    )
      .split('\n')[0]
      .trim();

    seen.add(url);
    out.push({ name: rawName, title, linkedin: url, source: 'Chrome Extension (LinkedIn Tab)' });
  });
  return out;
}

function extractMcaOrCorporateTabDOM() {
  const bodyText = document.body?.innerText || '';
  const cinMatch = bodyText.match(/\b[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}\b/);
  const cin = cinMatch ? cinMatch[0] : '';

  const headingEl = document.querySelector('h1, h2, .company-name, .entity-name');
  const companyName = (headingEl?.innerText || document.title || '').split('|')[0].split('-')[0].trim();

  const masterData = {};
  if (cin) masterData.CIN = cin;

  document.querySelectorAll('table tr').forEach((tr) => {
    const cells = Array.from(tr.querySelectorAll('th, td')).map((c) => (c.innerText || '').trim());
    if (cells.length >= 2 && cells[0] && cells[1] && cells[0].length < 60 && cells[1].length < 240) {
      masterData[cells[0]] = cells[1];
    }
  });

  const directors = [];
  const seenDir = new Set();
  document.querySelectorAll('table tr, .director-row, li').forEach((row) => {
    const txt = (row.innerText || '').trim();
    if (!txt || txt.length > 260) return;
    const dinMatch = txt.match(/\b\d{8}\b/);
    const roleMatch = txt.match(/\b(Managing Director|Whole-?time Director|Director|Additional Director|Nominee Director|Independent Director|CFO|CEO|Company Secretary)\b/i);
    if (dinMatch || roleMatch) {
      const cols = Array.from(row.querySelectorAll('td')).map((c) => (c.innerText || '').trim());
      const nameCandidate =
        cols.find((c) => /^[A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){1,4}$/.test(c)) ||
        (txt.split(/\t|\n|\s{2,}/)[0] || '').trim();
      if (nameCandidate && nameCandidate.length > 2 && nameCandidate.length < 70) {
        const key = `${nameCandidate.toLowerCase()}__${dinMatch ? dinMatch[0] : ''}`;
        if (!seenDir.has(key)) {
          seenDir.add(key);
          directors.push({
            name: nameCandidate,
            din: dinMatch ? dinMatch[0] : '',
            designation: roleMatch ? roleMatch[0] : ''
          });
        }
      }
    }
  });

  return {
    tabTitle: document.title,
    tabUrl: location.href,
    companyName,
    cin,
    masterData,
    directors
  };
}

function extractJobsOrPostsFromDOM() {
  const host = location.hostname.toLowerCase();
  const href = location.href;
  const jobs = [];
  const seen = new Set();

  const pushJob = (item) => {
    const title = String(item.title || '').replace(/\s+/g, ' ').trim();
    const company = String(item.company || '').replace(/\s+/g, ' ').trim();
    const url = String(item.url || '').split('?')[0].trim();
    if (!title || title.length < 2) return;
    const key = `${title.toLowerCase()}__${company.toLowerCase()}__${url.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    jobs.push({
      title: title.slice(0, 140),
      company: company.slice(0, 100) || 'Unknown Company',
      location: String(item.location || 'See Listing').replace(/\s+/g, ' ').trim().slice(0, 100),
      salary: String(item.salary || '').trim(),
      url: url || href,
      source: item.source || host,
      description: String(item.description || '').replace(/\s+/g, ' ').trim().slice(0, 1200),
      recruiterEmail: item.recruiterEmail || ''
    });
  };

  if (host.includes('linkedin.com') && (/\/search\/results\/content/i.test(href) || /\/feed/i.test(href))) {
    const posts = document.querySelectorAll('.feed-shared-update-v2, .reusable-search__result-container, [data-urn*="activity"]');
    posts.forEach((post) => {
      const text = (post.querySelector('.update-components-text, .feed-shared-update-v2__description')?.innerText || post.innerText || '').trim();
      if (text.length < 25) return;
      const author = (
        post.querySelector('.update-components-actor__name span[aria-hidden="true"], .update-components-actor__title span[aria-hidden="true"]')?.innerText ||
        'LinkedIn Recruiter'
      ).split('\n')[0].trim();
      const subtitle = (post.querySelector('.update-components-actor__description')?.innerText || '').split('\n')[0].trim();
      const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,10}/);
      const firstLine = text.split('\n').find((l) => l.trim().length > 10) || text.slice(0, 90);
      const urn = post.getAttribute('data-urn') || '';
      const postUrl = urn.includes('activity:')
        ? `https://www.linkedin.com/feed/update/${urn}/`
        : post.querySelector('a[href*="/feed/update/"]')?.href || href;

      pushJob({
        title: `[Hiring Post] ${firstLine.slice(0, 95)}`,
        company: subtitle ? `${author} (${subtitle.slice(0, 45)})` : author,
        location: 'LinkedIn Feed Post',
        url: postUrl,
        source: 'Ext:LinkedIn Post',
        description: text,
        recruiterEmail: emailMatch ? emailMatch[0] : ''
      });
    });
  }

  if (host.includes('linkedin.com') && jobs.length === 0) {
    const cards = document.querySelectorAll(
      '.job-card-container, .jobs-search-results__list-item, .base-card, li[data-occludable-job-id]'
    );
    cards.forEach((card) => {
      const linkEl = card.querySelector('a[href*="/jobs/view/"], a.job-card-list__title--link, a.base-card__full-link');
      const title = (
        card.querySelector('.job-card-list__title--link, .base-search-card__title, strong')?.innerText ||
        linkEl?.innerText ||
        ''
      ).split('\n')[0].trim();
      const company = (
        card.querySelector('.artdeco-entity-lockup__subtitle, .job-card-container__primary-description, .base-search-card__subtitle')?.innerText || ''
      ).split('\n')[0].trim();
      const loc = (
        card.querySelector('.job-card-container__metadata-wrapper, .artdeco-entity-lockup__caption, .job-search-card__location')?.innerText || ''
      ).split('\n')[0].trim();

      if (title) {
        pushJob({ title, company, location: loc, url: linkEl?.href || href, source: 'Ext:LinkedIn Jobs' });
      }
    });
  }

  if (host.includes('naukri.com')) {
    document.querySelectorAll('.srp-jobtuple-wrapper, article.jobTuple, .cust-job-tuple').forEach((card) => {
      const linkEl = card.querySelector('a.title, a[href*="job-listings"]');
      const title = (linkEl?.innerText || '').trim();
      const company = (card.querySelector('a.comp-name, .comp-name, .subTitle')?.innerText || '').trim();
      const loc = (card.querySelector('.locWdth, .loc-wrap, .location')?.innerText || '').trim();
      const sal = (card.querySelector('.sal-wrap, .salary')?.innerText || '').trim();
      if (title) {
        pushJob({ title, company, location: loc, salary: sal, url: linkEl?.href || href, source: 'Ext:Naukri' });
      }
    });
  }

  if (host.includes('indeed.com')) {
    document.querySelectorAll('.job_seen_beacon, .resultContent, [data-jk]').forEach((card) => {
      const linkEl = card.querySelector('h2 a, a.jcs-JobTitle');
      const title = (linkEl?.innerText || card.querySelector('h2')?.innerText || '').trim();
      const company = (card.querySelector('[data-testid="company-name"], .companyName')?.innerText || '').trim();
      const loc = (card.querySelector('[data-testid="text-location"], .companyLocation')?.innerText || '').trim();
      const sal = (card.querySelector('.salary-snippet-container, [data-testid="attribute_snippet_testid"]')?.innerText || '').trim();
      if (title) {
        pushJob({ title, company, location: loc, salary: sal, url: linkEl?.href || href, source: 'Ext:Indeed' });
      }
    });
  }

  if (jobs.length === 0) {
    document.querySelectorAll('a[href*="/jobs/"], a[href*="/job/"], a[href*="job-listings"], a[href*="/internship/"]').forEach((a) => {
      const title = (a.innerText || '').split('\n')[0].trim();
      if (!title || title.length < 4 || title.length > 110) return;
      const card = a.closest('article, li, .card, div') || a.parentElement;
      const lines = (card?.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean);
      const company = lines.find((l) => l !== title && l.length > 2 && l.length < 60) || host.replace(/^www\./, '');
      pushJob({
        title,
        company,
        location: 'From Open Tab',
        url: a.href,
        source: `Ext:${host.replace(/^www\./, '')}`
      });
    });
  }

  return { tabTitle: document.title, tabUrl: href, count: jobs.length, jobs: jobs.slice(0, 60) };
}

function extractDirectoryBusinessesFromDOM() {
  const host = location.hostname.toLowerCase();
  const href = location.href;
  const companies = [];
  const seen = new Set();

  const phoneRe = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?)\d{3,5}[\s.-]?\d{3,5}/g;
  const emailRe = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,10}/g;
  const cinRe = /\b[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}\b/;

  const pushBiz = (raw) => {
    const name = String(raw.name || '').replace(/\s+/g, ' ').trim();
    if (!name || name.length < 2 || name.length > 140) return;
    const key = name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 36);
    if (!key || seen.has(key)) return;
    seen.add(key);

    const txt = String(raw._rawText || '');
    const emails = [...new Set([...(raw.emails || []), ...(txt.match(emailRe) || [])])];
    const phones = [...new Set([...(raw.phones || []), ...(txt.match(phoneRe) || []).filter((p) => p.replace(/\D/g, '').length >= 10 && p.replace(/\D/g, '').length <= 14)])];
    const cinHit = raw.regId || (txt.match(cinRe) ? txt.match(cinRe)[0] : '');

    companies.push({
      name,
      sector: String(raw.sector || 'Business').replace(/\s+/g, ' ').trim().slice(0, 90),
      size: String(raw.size || '').trim().slice(0, 60),
      turnover: String(raw.turnover || '').trim().slice(0, 80),
      address: String(raw.address || '').replace(/\s+/g, ' ').trim().slice(0, 220),
      city: String(raw.city || '').trim().slice(0, 60),
      website: String(raw.website || '').trim(),
      linkedin: String(raw.linkedin || '').trim(),
      emails: emails.slice(0, 5),
      phones: phones.slice(0, 4),
      directors: Array.isArray(raw.directors) ? raw.directors.slice(0, 6) : [],
      regId: cinHit,
      source: raw.source || `Ext:${host.replace(/^www\./, '')}`,
      notes: String(raw.notes || '').trim().slice(0, 200)
    });
  };

  // 1. Google Maps (Search Feed Cards + Active Detail Drawer)
  if (host.includes('google.') && /\/maps/i.test(href)) {
    // Active detail pane (when user clicked a specific business)
    const detailH1 = document.querySelector('h1.DUwDvf, h1[class*="fontHeadline"]');
    if (detailH1?.innerText?.trim()) {
      const addrBtn = document.querySelector('button[data-item-id="address"], button[aria-label^="Address:"]');
      const phoneBtn = document.querySelector('button[data-item-id^="phone:"], button[aria-label^="Phone:"]');
      const webLink = document.querySelector('a[data-item-id="authority"], a[aria-label^="Website:"]');
      const catBtn = document.querySelector('button[jsaction*="category"]');
      pushBiz({
        name: detailH1.innerText.trim(),
        sector: catBtn?.innerText?.trim() || 'Google Maps Place',
        address: (addrBtn?.innerText || addrBtn?.getAttribute('aria-label') || '').replace(/^Address:\s*/i, ''),
        phones: [(phoneBtn?.innerText || phoneBtn?.getAttribute('aria-label') || '').replace(/^Phone:\s*/i, '')].filter(Boolean),
        website: webLink?.href || '',
        source: 'Ext:Google Maps'
      });
    }

    // Feed list cards
    document.querySelectorAll('.Nv2PK, div[role="feed"] > div').forEach((card) => {
      const link = card.querySelector('a.hfpxzc, a[href*="/maps/place/"]');
      const name = (card.querySelector('.qBF1Pd, .fontHeadlineSmall')?.innerText || link?.getAttribute('aria-label') || '').trim();
      if (!name) return;
      const lines = (card.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean);
      const infoLine = lines.find((l) => l.includes('·')) || '';
      const parts = infoLine.split('·').map((p) => p.trim());
      const webEl = card.querySelector('a[data-value="Website"], a[href^="http"]:not([href*="google.com/maps"])');

      pushBiz({
        name,
        sector: parts[0] && !/^\d/.test(parts[0]) ? parts[0] : 'Local Business',
        address: parts.slice(1).join(', ') || lines.slice(2, 4).join(', '),
        website: webEl?.href || '',
        _rawText: card.innerText,
        source: 'Ext:Google Maps'
      });
    });
  }

  // 2. LinkedIn Company Search
  if (host.includes('linkedin.com') && /\/search\/results\/companies|\/company\//i.test(href)) {
    document.querySelectorAll('.reusable-search__result-container, .entity-result, li.reusable-search__result-container').forEach((card) => {
      const a = card.querySelector('a[href*="/company/"]');
      if (!a) return;
      const name = (card.querySelector('.entity-result__title-text a, .entity-result__title-text')?.innerText || a.innerText || '').split('\n')[0].trim();
      const subtitle = (card.querySelector('.entity-result__primary-subtitle')?.innerText || '').trim();
      const secondary = (card.querySelector('.entity-result__secondary-subtitle')?.innerText || '').trim();
      const [sector, city] = subtitle.split('•').map((s) => s.trim());
      pushBiz({
        name,
        sector: sector || 'LinkedIn Company',
        city: city || '',
        address: city || '',
        size: secondary || '',
        linkedin: a.href.split('?')[0],
        _rawText: card.innerText,
        source: 'Ext:LinkedIn Companies'
      });
    });
  }

  // 3. Justdial (India Local & SME Directory)
  if (host.includes('justdial.com')) {
    document.querySelectorAll('.resultbox_info, .jsx-3349e7cd87e12d75, li.cntanr, [class*="resultbox"]').forEach((card) => {
      const name = (card.querySelector('.resultbox_title_anchor, h2, h3, .lng_cont_name')?.innerText || '').trim();
      if (!name) return;
      const addr = (card.querySelector('.resultbox_address, .cont_fl_addr, [class*="address"]')?.innerText || '').trim();
      const cat = (card.querySelector('.resultbox_cat, [class*="category"]')?.innerText || '').trim();
      pushBiz({
        name,
        sector: cat || 'Justdial SME',
        address: addr,
        _rawText: card.innerText,
        source: 'Ext:Justdial'
      });
    });
  }

  // 4. IndiaMART & TradeIndia (Manufacturers & B2B Suppliers)
  if (host.includes('indiamart.com') || host.includes('tradeindia.com')) {
    const cards = document.querySelectorAll('.card, .prd-card, .lst_cl, .company-card, .supplier-card, [class*="company"]');
    cards.forEach((card) => {
      const nameEl = card.querySelector('.companyname, .lcname, a[href*="indiamart.com/"], .comp-name, h2, h3');
      const name = (nameEl?.innerText || '').split('\n')[0].trim();
      if (!name || name.length < 3) return;
      const loc = (card.querySelector('.newLocationUi, .clg, .city, .location, [class*="loc"]')?.innerText || '').trim();
      const prod = (card.querySelector('.prd-name, .product-title, .title')?.innerText || '').trim();
      const link = nameEl?.href || card.querySelector('a[href^="http"]')?.href || '';
      pushBiz({
        name,
        sector: prod || 'B2B Manufacturer / Supplier',
        address: loc,
        city: loc.split(',')[0] || '',
        website: /indiamart\.com|tradeindia\.com/i.test(link) ? '' : link,
        _rawText: card.innerText,
        source: host.includes('indiamart') ? 'Ext:IndiaMART' : 'Ext:TradeIndia'
      });
    });
  }

  // 5. ZaubaCorp / Tofler (India MCA Directors & Turnover)
  if (host.includes('zaubacorp.com') || host.includes('tofler.in')) {
    const body = document.body?.innerText || '';
    const revMatch = body.match(/(?:Revenue|Turnover|Operating Revenue)[^₹\n]*?(INR|Rs\.?|₹)\s*[\d.,]+\s*(?:Cr|Crore|Lakh|Million|Billion)?/i);
    const h1 = (document.querySelector('h1')?.innerText || '').trim();
    if (h1 && cinRe.test(body)) {
      const dirs = [];
      document.querySelectorAll('a[href*="/director/"], a[href*="/people/"]').forEach((a) => {
        const d = (a.innerText || '').trim();
        if (d.length > 2 && d.length < 60) dirs.push(d);
      });
      pushBiz({
        name: h1,
        sector: 'Indian Registered Company',
        turnover: revMatch ? revMatch[0].trim() : '',
        directors: [...new Set(dirs)],
        _rawText: body.slice(0, 4000),
        source: host.includes('tofler') ? 'Ext:Tofler' : 'Ext:ZaubaCorp'
      });
    }

    document.querySelectorAll('table tr').forEach((tr) => {
      const cells = Array.from(tr.querySelectorAll('td')).map((c) => (c.innerText || '').trim());
      if (cells.length >= 2) {
        const cinCell = cells.find((c) => cinRe.test(c));
        const nameCell = cells.find((c) => c !== cinCell && c.length > 3 && !/^(active|strike|in progress)/i.test(c));
        if (cinCell && nameCell) {
          pushBiz({
            name: nameCell,
            regId: cinCell.match(cinRe)[0],
            address: cells[cells.length - 1] || '',
            source: host.includes('tofler') ? 'Ext:Tofler' : 'Ext:ZaubaCorp'
          });
        }
      }
    });
  }

  // 6. AmbitionBox / Clutch / GoodFirms
  if (host.includes('ambitionbox.com') || host.includes('clutch.co') || host.includes('goodfirms.co')) {
    document.querySelectorAll('.companyCardWrapper, .provider-row, .firm-wrapper, article, li.provider').forEach((card) => {
      const name = (card.querySelector('h2, h3, .companyCardWrapper__companyName, .company_info a')?.innerText || '').trim();
      if (!name) return;
      const meta = (card.querySelector('.companyCardWrapper__interLinking, .module-list, .firm-location')?.innerText || '').trim();
      const web = card.querySelector('a.website-link__item, a[href^="http"]:not([href*="clutch.co"]):not([href*="ambitionbox.com"])')?.href || '';
      const empMatch = (card.innerText || '').match(/(\d[\d,]*\s*[-+–]\s*\d[\d,]*|\d[\d,]*\+)\s*(?:Employees|employees)/);
      pushBiz({
        name,
        sector: meta.split('|')[0]?.trim() || 'Company',
        size: empMatch ? empMatch[0] : '',
        address: meta,
        website: web,
        _rawText: card.innerText,
        source: `Ext:${host.replace(/^www\./, '')}`
      });
    });
  }

  // 7. Generic Fallback (Google Search Results / Any Business Directory Page)
  if (companies.length === 0) {
    document.querySelectorAll('h2, h3').forEach((h) => {
      const name = (h.innerText || '').trim();
      if (name.length < 3 || name.length > 90) return;
      const box = h.closest('article, li, .g, .card, section, div') || h.parentElement;
      const txt = box?.innerText || '';
      const link = h.querySelector('a')?.href || box?.querySelector('a[href^="http"]')?.href || '';
      if (txt.length > 20) {
        pushBiz({
          name,
          website: /google\.com/i.test(link) ? '' : link,
          _rawText: txt.slice(0, 600),
          source: `Ext:${host.replace(/^www\./, '')}`
        });
      }
    });
  }

  return {
    tabTitle: document.title,
    tabUrl: href,
    count: companies.length,
    companies: companies.slice(0, 100)
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === 'FETCH') {
    const { url, method = 'GET', headers = {} } = message.payload || {};
    fetch(url, { method, headers, redirect: 'follow' })
      .then(async (res) => {
        const text = await res.text();
        sendResponse({
          payload: { ok: res.ok, status: res.status, finalUrl: res.url, text }
        });
      })
      .catch((err) => sendResponse({ error: err.message || 'Extension fetch failed' }));
    return true;
  }

  if (message.action === 'SCRAPE_LINKEDIN_TAB') {
    chrome.tabs.query({ url: 'https://*.linkedin.com/*' }, async (tabs) => {
      if (!tabs || tabs.length === 0) {
        return sendResponse({ error: 'No open LinkedIn tab found. Open a LinkedIn People or Search tab first.' });
      }
      const targetTab = tabs.find((t) => t.active) || tabs[0];
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: targetTab.id },
          func: extractLinkedInProfilesFromDOM
        });
        const profiles = results?.[0]?.result || [];
        sendResponse({ payload: { tabTitle: targetTab.title, tabUrl: targetTab.url, profiles } });
      } catch (err) {
        sendResponse({ error: err.message || 'Failed to read LinkedIn tab' });
      }
    });
    return true;
  }

  if (message.action === 'SCRAPE_MCA_TAB') {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      const candidateTabs = await new Promise((resolve) =>
        chrome.tabs.query(
          { url: ['*://*.mca.gov.in/*', '*://*.zaubacorp.com/*', '*://*.tofler.in/*', '*://*.company-information.service.gov.uk/*'] },
          resolve
        )
      );
      const targetTab =
        (candidateTabs && candidateTabs.find((t) => t.active)) ||
        (candidateTabs && candidateTabs[0]) ||
        (tabs && tabs[0]);

      if (!targetTab?.id) {
        return sendResponse({ error: 'No active MCA21, ZaubaCorp, or Tofler tab found.' });
      }
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: targetTab.id },
          func: extractMcaOrCorporateTabDOM
        });
        sendResponse({ payload: results?.[0]?.result || {} });
      } catch (err) {
        sendResponse({ error: err.message || 'Failed to inspect active corporate tab' });
      }
    });
    return true;
  }

  if (message.action === 'SCRAPE_JOB_TAB') {
    const jobUrlPatterns = [
      '*://*.linkedin.com/*',
      '*://*.naukri.com/*',
      '*://*.indeed.com/*',
      '*://*.wellfound.com/*',
      '*://*.instahyre.com/*',
      '*://*.hirist.tech/*',
      '*://*.internshala.com/*',
      '*://*.glassdoor.co.in/*',
      '*://*.glassdoor.com/*',
      '*://*.foundit.in/*'
    ];
    chrome.tabs.query({ url: jobUrlPatterns }, async (tabs) => {
      if (!tabs || tabs.length === 0) {
        return sendResponse({
          error: 'No open Job Portal tab found. Open LinkedIn Jobs, LinkedIn Hiring Posts, Naukri, Indeed, Wellfound, or Instahyre first.'
        });
      }
      const targetTab =
        tabs.find((t) => t.active) ||
        tabs.find((t) => /linkedin\.com\/(jobs|search\/results\/content)|naukri\.com|indeed\.com/i.test(t.url || '')) ||
        tabs[0];

      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: targetTab.id },
          func: extractJobsOrPostsFromDOM
        });
        sendResponse({ payload: results?.[0]?.result || { count: 0, jobs: [] } });
      } catch (err) {
        sendResponse({ error: err.message || 'Failed to extract jobs from tab' });
      }
    });
    return true;
  }

  if (message.action === 'SCRAPE_DIRECTORY_TAB') {
    const dirPatterns = [
      '*://*.google.com/maps*',
      '*://*.google.co.in/maps*',
      '*://*.justdial.com/*',
      '*://*.indiamart.com/*',
      '*://*.tradeindia.com/*',
      '*://*.zaubacorp.com/*',
      '*://*.tofler.in/*',
      '*://*.ambitionbox.com/*',
      '*://*.clutch.co/*',
      '*://*.goodfirms.co/*',
      '*://*.linkedin.com/search/results/companies*'
    ];
    chrome.tabs.query({ url: dirPatterns }, async (tabs) => {
      if (!tabs || tabs.length === 0) {
        return sendResponse({
          error: 'No open Business Directory tab found. Open Google Maps, Justdial, IndiaMART, TradeIndia, Tofler, ZaubaCorp, AmbitionBox, Clutch, or LinkedIn Companies first.'
        });
      }
      const targetTab = tabs.find((t) => t.active) || tabs[0];
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: targetTab.id },
          func: extractDirectoryBusinessesFromDOM
        });
        sendResponse({ payload: results?.[0]?.result || { count: 0, companies: [] } });
      } catch (err) {
        sendResponse({ error: err.message || 'Failed to extract businesses from directory tab' });
      }
    });
    return true;
  }
});