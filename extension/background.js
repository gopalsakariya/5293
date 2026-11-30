/**
 * Background Service Worker — Zero-CORS Fetch & Active LinkedIn Tab Scraper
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
});