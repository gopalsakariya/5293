/**
 * Background Service Worker v1.1.0
 * - Zero-CORS Fetch (with custom headers support)
 * - Active LinkedIn Tab Profile Scraper
 * - Active MCA21 V3 / ZaubaCorp / Tofler Corporate Tab Extractor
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

  // Extract 2-column key/value rows from tables or definition lists
  document.querySelectorAll('table tr').forEach((tr) => {
    const cells = Array.from(tr.querySelectorAll('th, td')).map((c) => (c.innerText || '').trim());
    if (cells.length >= 2 && cells[0] && cells[1] && cells[0].length < 60 && cells[1].length < 240) {
      masterData[cells[0]] = cells[1];
    }
  });

  // Extract directors / DINs if present in tables or rows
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
});