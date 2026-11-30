import { extractEmailsFromText, extractPhonesFromText } from './webCrawler.js';

/**
 * People, Email Pattern, LinkedIn & Local PDF Intelligence Engine
 * - Infers corporate email patterns from known emails
 * - Generates prioritized email candidates from Person Name + Domain
 * - Parses raw copied LinkedIn People / Google SERP text into structured contacts
 * - Generates a 1-Click Logged-In LinkedIn Bookmarklet (zero bot detection)
 * - Extracts metadata, emails, phones, and executive mentions from local PDF brochures/annual reports
 */

const ROLE_INBOXES = new Set([
  'info', 'contact', 'support', 'sales', 'hello', 'admin', 'hr', 'careers',
  'jobs', 'press', 'media', 'billing', 'accounts', 'help', 'office', 'team',
  'privacy', 'legal', 'security', 'noreply', 'no-reply', 'webmaster', 'marketing', 'enquiry', 'inquiry'
]);

export function splitName(fullName) {
  const clean = String(fullName || '')
    .replace(/\b(Dr|Mr|Mrs|Ms|Prof|CA|CS|Adv)\.?\s+/gi, '')
    .replace(/,.*$/, '')
    .replace(/[^a-zA-Z\s'-]/g, ' ')
    .trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: '', last: '' };
  if (parts.length === 1) return { first: parts[0].toLowerCase(), last: '' };
  return {
    first: parts[0].toLowerCase().replace(/[^a-z]/g, ''),
    last: parts[parts.length - 1].toLowerCase().replace(/[^a-z]/g, '')
  };
}

/**
 * Detects corporate email format (e.g., "{first}.{last}", "{f}{last}", "{first}")
 */
export function detectEmailPattern(emails, domain) {
  const cleanDom = domain.trim().toLowerCase().replace(/^www\./, '');
  const personalLocals = (emails || [])
    .map((e) => e.toLowerCase().trim())
    .filter((e) => e.endsWith(`@${cleanDom}`))
    .map((e) => e.split('@')[0])
    .filter((local) => local && !ROLE_INBOXES.has(local));

  if (!personalLocals.length) return { pattern: '{first}.{last}', confidence: 'Default', samples: 0 };

  const scores = {
    '{first}.{last}': 0,
    '{first}_{last}': 0,
    '{f}.{last}': 0,
    '{f}{last}': 0,
    '{first}': 0
  };

  personalLocals.forEach((local) => {
    if (/^[a-z]\.[a-z]{2,}$/.test(local)) scores['{f}.{last}']++;
    else if (/^[a-z]{2,}\.[a-z]{2,}$/.test(local)) scores['{first}.{last}']++;
    else if (/^[a-z]{2,}_[a-z]{2,}$/.test(local)) scores['{first}_{last}']++;
    else if (/^[a-z]{3,14}$/.test(local)) scores['{first}']++;
  });

  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return {
    pattern: best && best[1] > 0 ? best[0] : '{first}.{last}',
    confidence: best && best[1] >= 2 ? 'High' : 'Medium',
    samples: personalLocals.length
  };
}

/**
 * Generates candidate emails for a person based on detected pattern + top corporate fallbacks
 */
export function generateEmailCandidates(fullName, domain, preferredPattern = '{first}.{last}') {
  const { first, last } = splitName(fullName);
  const dom = domain.trim().toLowerCase().replace(/^https?:\/\//i, '').replace(/^www\./, '').replace(/\/.*$/, '');
  if (!first || !dom) return [];

  const f = first[0];
  const l = last ? last[0] : '';

  const mapPattern = (pat) => {
    if (!last && pat.includes('{last}')) return null;
    return pat
      .replace(/\{first\}/g, first)
      .replace(/\{last\}/g, last)
      .replace(/\{f\}/g, f)
      .replace(/\{l\}/g, l);
  };

  const orderedPatterns = [
    preferredPattern,
    '{first}.{last}',
    '{first}',
    '{f}{last}',
    '{f}.{last}',
    '{first}{last}',
    '{first}_{last}',
    '{last}.{first}',
    '{first}{l}'
  ];

  const out = new Set();
  orderedPatterns.forEach((p) => {
    const local = mapPattern(p);
    if (local && /^[a-z0-9._-]+$/.test(local)) {
      out.add(`${local}@${dom}`);
    }
  });
  return [...out];
}

/**
 * Parses raw text copied (Ctrl+A -> Ctrl+C) from LinkedIn People/Search pages or Google X-Ray results,
 * OR JSON exported by the 1-Click LinkedIn Bookmarklet.
 */
export function parseLinkedInOrSerpInput(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return [];

  // 1. Direct JSON array from Bookmarklet
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : parsed.people || [parsed];
      return arr
        .filter((p) => p && (p.name || p.linkedin))
        .map((p) => ({
          name: String(p.name || '').trim(),
          title: String(p.title || p.position || '').trim(),
          company: String(p.company || '').trim(),
          linkedin: String(p.linkedin || p.url || '').split('?')[0].trim(),
          email: String(p.email || '').trim(),
          phone: String(p.phone || '').trim(),
          source: p.source || 'LinkedIn Bookmarklet'
        }));
    } catch {
      // Fall through to text parser
    }
  }

  const results = [];
  const seen = new Set();
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  // 2. Google SERP / LinkedIn Title Pattern: "Rohan Sharma - VP Engineering - Acme Corp | LinkedIn"
  lines.forEach((line, idx) => {
    const googleMatch = line.match(/^([A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){1,3})\s*[-–—|]\s*(.+?)(?:\s*\|\s*LinkedIn)?$/);
    if (googleMatch && (line.includes('LinkedIn') || (lines[idx + 1] && /linkedin\.com\/in\//i.test(lines[idx + 1])))) {
      const name = googleMatch[1].trim();
      const restParts = googleMatch[2].split(/\s*[-–—@]\s*|\s+at\s+/i);
      const title = (restParts[0] || '').trim();
      const company = (restParts[1] || '').replace(/\|\s*LinkedIn/i, '').trim();

      // Look nearby for a linkedin.com/in/ URL
      let liUrl = '';
      for (let j = Math.max(0, idx - 1); j <= Math.min(lines.length - 1, idx + 3); j++) {
        const m = lines[j].match(/https?:\/\/(?:[\w-]+\.)?linkedin\.com\/in\/[a-zA-Z0-9_%-]+/i);
        if (m) {
          liUrl = m[0];
          break;
        }
      }

      const key = (liUrl || name).toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        results.push({ name, title, company, linkedin: liUrl, email: '', phone: '', source: 'SERP / LinkedIn Paste' });
      }
      return;
    }

    // 3. Standalone LinkedIn profile URLs anywhere in pasted text
    const urlMatches = line.match(/https?:\/\/(?:[\w-]+\.)?linkedin\.com\/in\/[a-zA-Z0-9_%-]+/gi) || [];
    urlMatches.forEach((u) => {
      const cleanUrl = u.split('?')[0];
      if (seen.has(cleanUrl.toLowerCase())) return;
      const slug = cleanUrl.split('/in/')[1]?.replace(/\/.*$/, '') || '';
      const guessedName = slug
        .replace(/-[a-f0-9]{6,}$/i, '')
        .replace(/-\d+$/, '')
        .split('-')
        .filter((w) => w.length > 1)
        .map((w) => w[0].toUpperCase() + w.slice(1))
        .join(' ');
      if (guessedName) {
        seen.add(cleanUrl.toLowerCase());
        results.push({
          name: guessedName,
          title: '',
          company: '',
          linkedin: cleanUrl,
          email: '',
          phone: '',
          source: 'LinkedIn URL Extract'
        });
      }
    });
  });

  // 4. Logged-in LinkedIn People Tab copy-paste heuristic (Name followed by "1st/2nd/3rd" then Title)
  for (let i = 0; i < lines.length - 2; i++) {
    if (/^(1st|2nd|3rd|•\s*2nd|•\s*3rd|View .* profile)$/i.test(lines[i + 1])) {
      const name = lines[i].replace(/•.*$/, '').trim();
      const title = lines[i + 2].trim();
      if (/^[A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){1,3}$/.test(name) && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        results.push({ name, title, company: '', linkedin: '', email: '', phone: '', source: 'LinkedIn People Paste' });
      }
    }
  }

  return results;
}

/**
 * Generates the 1-Click Logged-In LinkedIn Extractor Bookmarklet (100% browser-local)
 */
export function getLinkedInBookmarkletCode() {
  const fn = () => {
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
        card.querySelector('.org-people-profile-card__profile-title, .entity-result__title-text span[aria-hidden="true"], .artdeco-entity-lockup__title, span[dir="ltr"] span[aria-hidden="true"]')
          ?.innerText ||
        a.innerText ||
        ''
      )
        .split('\n')[0]
        .replace(/View .* profile/i, '')
        .trim();
      if (!rawName || /LinkedIn Member/i.test(rawName) || rawName.length < 2) return;
      const title = (
        card.querySelector('.artdeco-entity-lockup__subtitle, .entity-result__primary-subtitle, .lt-line-clamp--multi-line')
          ?.innerText || ''
      )
        .split('\n')[0]
        .trim();
      seen.add(url);
      out.push({ name: rawName, title, linkedin: url, source: 'LinkedIn Bookmarklet' });
    });
    const json = JSON.stringify(out, null, 2);
    navigator.clipboard
      .writeText(json)
      .then(() => alert(`Extracted ${out.length} LinkedIn profiles & copied JSON to clipboard!\n\nPaste it into The Gopal Intel Suite -> Prospector -> LinkedIn Importer.`))
      .catch(() => prompt(`Copy these ${out.length} profiles:`, json));
  };

  return `javascript:(${fn.toString()})();`;
}

/**
 * Local Browser PDF Brochure / Annual Report Extractor via pdf.js
 */
export async function extractIntelFromPDF(file) {
  if (typeof window.pdfjsLib === 'undefined') {
    throw new Error('pdf.js CDN is unavailable offline.');
  }

  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

  const buffer = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
  const metaObj = await pdf.getMetadata().catch(() => ({ info: {} }));

  const maxPages = Math.min(pdf.numPages, 25);
  let fullText = '';

  for (let p = 1; p <= maxPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    fullText += content.items.map((it) => it.str).join(' ') + '\n';
  }

  const emails = extractEmailsFromText(fullText);
  const phones = extractPhonesFromText(fullText);
  const linkedinUrls = [...new Set(fullText.match(/https?:\/\/(?:[\w-]+\.)?linkedin\.com\/(?:in|company)\/[a-zA-Z0-9_%-]+/gi) || [])];

  // Look for executive mentions ("Name, CEO" or "CEO: Name")
  const execMatches = [];
  const execRegex = /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\s*[,\-–]\s*(CEO|CTO|CFO|COO|Founder|Co-Founder|Managing Director|Director|Chairman|VP\s+[A-Za-z]+|Head of\s+[A-Za-z]+)/g;
  const seenExec = new Set();
  for (const m of fullText.matchAll(execRegex)) {
    const key = m[1].toLowerCase();
    if (!seenExec.has(key)) {
      seenExec.add(key);
      execMatches.push({ name: m[1].trim(), title: m[2].trim(), source: `PDF (${file.name})` });
    }
  }

  return {
    fileName: file.name,
    pageCount: pdf.numPages,
    pagesScanned: maxPages,
    metadata: metaObj?.info || {},
    emails,
    phones,
    linkedinUrls,
    executives: execMatches
  };
}