import { storage } from './storage.js';
import { localBridge } from './localBridge.js';

/**
 * Hybrid Multi-Page Website Deep Crawler v5.0
 * Automatic Waterfall Priority:
 *   1. Chrome/Edge Companion Extension (Zero-CORS native browser fetch)
 *   2. Local Python Companion Bridge (localhost:8787 — full-speed PC crawl / Playwright)
 *   3. Optional Custom Proxy / Cloudflare Worker URL (from Vault & Settings)
 *   4. Zero-Backend Static Gateways (AllOrigins -> CodeTabs -> Jina Reader)
 *
 * Extracts: Emails (including Cloudflare data-cfemail XOR decoding & [at]/[dot] obfuscations),
 * Phones, WhatsApp links, Social Profiles, Schema.org JSON-LD Organization/Person records,
 * Team/Leadership Name+Title+LinkedIn cards, and Website Tech Stack.
 */

const SUBPAGE_KEYWORDS = [
  'contact', 'about', 'team', 'leadership', 'people', 'management',
  'board', 'founders', 'staff', 'executive', 'company', 'imprint', 'press', 'careers'
];

const DEFAULT_FALLBACK_PATHS = ['/contact', '/about', '/team', '/about-us', '/contact-us', '/leadership'];

const EMAIL_BLACKLIST_EXT = /\.(png|jpg|jpeg|gif|svg|webp|ico|css|js|woff|woff2|ttf|eot|map)$/i;
const GENERIC_IGNORE_EMAILS = ['example.com', 'domain.com', 'yourdomain.com', 'sentry.io', 'wixpress.com'];

export function decodeCloudflareEmail(hex) {
  if (!hex || hex.length < 4) return null;
  try {
    const key = parseInt(hex.slice(0, 2), 16);
    let out = '';
    for (let i = 2; i < hex.length; i += 2) {
      const byte = parseInt(hex.slice(i, i + 2), 16) ^ key;
      out += String.fromCharCode(byte);
    }
    return out.includes('@') ? out.trim() : null;
  } catch {
    return null;
  }
}

function normalizeObfuscatedText(text) {
  return String(text || '')
    .replace(/&#64;|&commat;|\[at\]|\(at\)|\s+at\s+/gi, '@')
    .replace(/&#46;|&period;|\[dot\]|\(dot\)/gi, '.');
}

export function extractEmailsFromText(text) {
  const cleaned = normalizeObfuscatedText(text);
  const matches = cleaned.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,10}/g) || [];
  const valid = new Set();
  matches.forEach((raw) => {
    const email = raw.trim().toLowerCase().replace(/^\.+|\.+$/g, '');
    if (EMAIL_BLACKLIST_EXT.test(email)) return;
    if (GENERIC_IGNORE_EMAILS.some((bad) => email.endsWith('@' + bad))) return;
    if (email.includes('john.doe') || email.includes('johndoe')) return;
    valid.add(email);
  });
  return [...valid];
}

export function extractPhonesFromText(text) {
  const matches = String(text || '').match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?){2,4}\d{3,4}/g) || [];
  const valid = new Set();
  matches.forEach((raw) => {
    const trimmed = raw.trim();
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 14) return;
    if (/^(19|20)\d{2}/.test(digits) && digits.length === 8) return;
    if (/^0{6,}|^1{6,}|^9{8,}/.test(digits)) return;
    valid.add(trimmed);
  });
  return [...valid].slice(0, 25);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

/**
 * Fetches raw HTML or rendered page text using the highest-priority available transport.
 */
async function fetchPageStatic(targetUrl) {
  // Priority 1: Chrome/Edge Companion Extension (Zero-CORS, works on localhost & GitHub Pages)
  if (localBridge.extensionDetected) {
    try {
      const extRes = await localBridge.extFetch(targetUrl);
      if (extRes?.ok && extRes.text && extRes.text.length > 150) {
        return { url: extRes.finalUrl || targetUrl, mode: 'html', gateway: 'ChromeExtension', content: extRes.text };
      }
    } catch {
      // Fall through to next transport
    }
  }

  // Priority 2: Local Python Companion Bridge (if running on PC)
  if (localBridge.bridgeOnline) {
    try {
      const bRes = await localBridge.bridgeCrawl(targetUrl, false);
      if (bRes?.content && bRes.content.length > 150) {
        return { url: bRes.finalUrl || targetUrl, mode: 'html', gateway: 'LocalPythonBridge', content: bRes.content };
      }
    } catch {
      // Fall through to static gateways
    }
  }

  const custom = storage.getCustomVault()?.optional || {};
  const customProxy = (custom.customProxy || '').trim();
  const jinaKey = (custom.jina || '').trim();

  const gateways = [];

  // Priority 3: Optional custom Cloudflare Worker / Private Proxy
  if (customProxy) {
    const sep = customProxy.includes('?') ? '&' : '?';
    gateways.push({
      name: 'CustomProxy',
      mode: 'html',
      run: () => fetchWithTimeout(`${customProxy}${sep}url=${encodeURIComponent(targetUrl)}`)
    });
  }

  // Priority 4: Zero-Backend Static Public Gateways
  gateways.push(
    {
      name: 'AllOrigins',
      mode: 'html',
      run: () => fetchWithTimeout(`https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`)
    },
    {
      name: 'CodeTabs',
      mode: 'html',
      run: () => fetchWithTimeout(`https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(targetUrl)}`)
    },
    {
      name: 'JinaReader',
      mode: 'markdown',
      run: () => {
        const headers = jinaKey ? { Authorization: `Bearer ${jinaKey}` } : {};
        return fetchWithTimeout(`https://r.jina.ai/${targetUrl}`, { headers }, 16000);
      }
    }
  );

  for (const gw of gateways) {
    try {
      const res = await gw.run();
      if (!res.ok) continue;
      const body = await res.text();
      if (body && body.length > 150) {
        return { url: targetUrl, mode: gw.mode, gateway: gw.name, content: body };
      }
    } catch {
      // Try next gateway
    }
  }
  return null;
}

function parseJsonLdBlocks(doc) {
  const orgs = [];
  const people = [];
  const contacts = { emails: [], phones: [], socials: [], addresses: [] };

  doc.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
    try {
      const raw = JSON.parse(script.textContent.trim());
      const items = Array.isArray(raw) ? raw : raw['@graph'] ? raw['@graph'] : [raw];

      const inspect = (obj) => {
        if (!obj || typeof obj !== 'object') return;
        const typeStr = Array.isArray(obj['@type']) ? obj['@type'].join(',') : String(obj['@type'] || '');

        if (/Organization|Corporation|LocalBusiness|Company/i.test(typeStr)) {
          orgs.push({
            name: obj.name || obj.legalName || null,
            legalName: obj.legalName || null,
            description: obj.description || null,
            url: obj.url || null,
            logo: typeof obj.logo === 'string' ? obj.logo : obj.logo?.url || null,
            foundingDate: obj.foundingDate || null
          });
          if (obj.email) contacts.emails.push(String(obj.email).replace(/^mailto:/i, ''));
          if (obj.telephone) contacts.phones.push(String(obj.telephone));
          if (Array.isArray(obj.sameAs)) contacts.socials.push(...obj.sameAs);
          else if (typeof obj.sameAs === 'string') contacts.socials.push(obj.sameAs);

          if (obj.address) {
            const a = Array.isArray(obj.address) ? obj.address[0] : obj.address;
            if (typeof a === 'string') contacts.addresses.push(a);
            else if (a && typeof a === 'object') {
              const addr = [a.streetAddress, a.addressLocality, a.addressRegion, a.postalCode, a.addressCountry]
                .filter(Boolean)
                .join(', ');
              if (addr) contacts.addresses.push(addr);
            }
          }

          if (obj.contactPoint) {
            const cps = Array.isArray(obj.contactPoint) ? obj.contactPoint : [obj.contactPoint];
            cps.forEach((cp) => {
              if (cp.email) contacts.emails.push(String(cp.email).replace(/^mailto:/i, ''));
              if (cp.telephone) contacts.phones.push(String(cp.telephone));
            });
          }

          if (obj.founder) {
            const founders = Array.isArray(obj.founder) ? obj.founder : [obj.founder];
            founders.forEach((f) => {
              if (f?.name) {
                people.push({
                  name: f.name,
                  title: f.jobTitle || 'Founder',
                  email: f.email ? String(f.email).replace(/^mailto:/i, '') : '',
                  linkedin: Array.isArray(f.sameAs) ? f.sameAs.find((u) => /linkedin\.com\/in\//i.test(u)) || '' : '',
                  source: 'Schema.org JSON-LD'
                });
              }
            });
          }
        }

        if (/Person/i.test(typeStr) && obj.name) {
          const sameAs = Array.isArray(obj.sameAs) ? obj.sameAs : obj.sameAs ? [obj.sameAs] : [];
          people.push({
            name: obj.name,
            title: obj.jobTitle || obj.description || '',
            email: obj.email ? String(obj.email).replace(/^mailto:/i, '') : '',
            phone: obj.telephone || '',
            linkedin: sameAs.find((u) => /linkedin\.com\/in\//i.test(u)) || '',
            source: 'Schema.org JSON-LD'
          });
        }
      };

      items.forEach(inspect);
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  });

  return { orgs, people, contacts };
}

function detectTechStack(html) {
  const stack = new Set();
  const h = html.toLowerCase();
  const checks = [
    ['WordPress', /wp-content|wp-includes/],
    ['Shopify', /cdn\.shopify\.com|shopify\.theme/],
    ['Webflow', /webflow\.com|w-webflow/],
    ['Wix', /wixstatic\.com|wix\.com/],
    ['Next.js / React', /__next_data__|_next\/static|react-root/],
    ['HubSpot CRM', /js\.hs-scripts\.com|hsforms\.net|hubspot/],
    ['Salesforce', /salesforce\.com|pardot\.com|force\.com/],
    ['Zoho', /zoho\.com|zohocdn\.com|salesiq/],
    ['Intercom', /widget\.intercom\.io/],
    ['Zendesk', /zdassets\.com|zendesk/],
    ['Google Analytics / GTM', /googletagmanager\.com|gtag\(/],
    ['Cloudflare', /cdn-cgi\/|cloudflareinsights/],
    ['Stripe', /js\.stripe\.com/],
    ['Razorpay', /checkout\.razorpay\.com/]
  ];
  checks.forEach(([name, re]) => {
    if (re.test(h)) stack.add(name);
  });
  return [...stack];
}

function classifySocialLink(url, socials) {
  const u = String(url || '').trim();
  if (!/^https?:\/\//i.test(u)) return;
  if (/linkedin\.com\/company\//i.test(u)) socials.linkedinCompany.add(u.split('?')[0]);
  else if (/linkedin\.com\/in\//i.test(u)) socials.linkedinPeople.add(u.split('?')[0]);
  else if (/(?:twitter\.com|x\.com)\/(?!share|intent|home)/i.test(u)) socials.twitter.add(u.split('?')[0]);
  else if (/instagram\.com\/(?!p\/|reel\/)/i.test(u)) socials.instagram.add(u.split('?')[0]);
  else if (/facebook\.com\/(?!sharer|share)/i.test(u)) socials.facebook.add(u.split('?')[0]);
  else if (/youtube\.com\/(?:@|c\/|channel\/|user\/)/i.test(u)) socials.youtube.add(u.split('?')[0]);
  else if (/github\.com\/[a-zA-Z0-9_-]+/i.test(u)) socials.github.add(u.split('?')[0]);
  else if (/t\.me\//i.test(u)) socials.telegram.add(u.split('?')[0]);
  else if (/(?:wa\.me|api\.whatsapp\.com)\//i.test(u)) socials.whatsapp.add(u);
}

function extractTeamCardsFromDOM(doc, pageUrl) {
  const people = [];
  const seen = new Set();

  doc.querySelectorAll('a[href*="linkedin.com/in/"]').forEach((a) => {
    const href = (a.getAttribute('href') || '').split('?')[0];
    const card = a.closest('article, li, .team-member, .member, .card, div') || a.parentElement;
    if (!card) return;

    const heading = card.querySelector('h1, h2, h3, h4, h5, strong, .name');
    let name = heading ? heading.textContent.trim() : a.textContent.trim();
    if (!name || /linkedin/i.test(name) || name.length > 55) {
      const slug = href.split('/in/')[1]?.replace(/\/.*$/, '') || '';
      name = slug
        .replace(/-[a-f0-9]{6,}$/i, '')
        .replace(/-\d+$/, '')
        .split('-')
        .filter((w) => w.length > 1)
        .map((w) => w[0].toUpperCase() + w.slice(1))
        .join(' ');
    }

    const roleEl = card.querySelector('p, span, .role, .title, .position, .designation, small');
    let title = roleEl ? roleEl.textContent.trim() : '';
    if (title === name || title.length > 80) title = '';

    const key = href.toLowerCase();
    if (name && !seen.has(key)) {
      seen.add(key);
      people.push({
        name,
        title,
        email: '',
        phone: '',
        linkedin: href,
        source: `Website (${new URL(pageUrl).pathname || '/'})`
      });
    }
  });

  if (/team|about|leader|people|board|founder|management/i.test(pageUrl)) {
    const rolePattern = /\b(CEO|CTO|CFO|COO|CMO|CISO|Founder|Co-Founder|Managing Director|Director|President|Vice President|VP|Head of|Manager|Partner|Chairman|Lead|Architect)\b/i;
    doc.querySelectorAll('section div, article, li').forEach((el) => {
      if (el.children.length > 8) return;
      const h = el.querySelector('h2, h3, h4, h5');
      if (!h) return;
      const name = h.textContent.trim();
      if (!/^[A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){1,3}$/.test(name)) return;

      const textBlock = el.textContent.replace(name, '').trim();
      const roleMatch = textBlock.match(new RegExp(`([^\\n.|,]{0,30}${rolePattern.source}[^\\n.|,]{0,40})`, 'i'));
      if (!roleMatch) return;

      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        const mailLink = el.querySelector('a[href^="mailto:"]');
        const liLink = el.querySelector('a[href*="linkedin.com/in/"]');
        people.push({
          name,
          title: roleMatch[1].trim(),
          email: mailLink ? mailLink.getAttribute('href').replace(/^mailto:/i, '').split('?')[0] : '',
          phone: '',
          linkedin: liLink ? liLink.getAttribute('href').split('?')[0] : '',
          source: `Website (${new URL(pageUrl).pathname || '/'})`
        });
      }
    });
  }

  return people;
}

function discoverSubpages(doc, baseUrl, domain) {
  const found = new Set();
  doc.querySelectorAll('a[href]').forEach((a) => {
    const rawHref = (a.getAttribute('href') || '').trim();
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:') || rawHref.startsWith('javascript:')) return;
    try {
      const resolved = new URL(rawHref, baseUrl);
      if (!resolved.hostname.endsWith(domain)) return;
      const pathLower = resolved.pathname.toLowerCase();
      const textLower = a.textContent.toLowerCase();
      if (SUBPAGE_KEYWORDS.some((kw) => pathLower.includes(kw) || textLower.includes(kw))) {
        resolved.hash = '';
        found.add(resolved.href);
      }
    } catch {
      // Invalid URL
    }
  });
  return [...found];
}

export async function deepCrawlWebsite(rawDomain, onProgress) {
  const domain = rawDomain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
  const baseUrl = `https://${domain}`;

  // Refresh local bridge status quickly before crawling
  if (!localBridge.bridgeOnline) {
    await localBridge.checkPythonBridge().catch(() => {});
  }

  const emails = new Set();
  const phones = new Set();
  const addresses = new Set();
  const techStack = new Set();
  const people = [];
  const pagesCrawled = [];
  let companyMeta = { name: '', legalName: '', description: '', logo: '', foundingDate: '' };

  const socials = {
    linkedinCompany: new Set(),
    linkedinPeople: new Set(),
    twitter: new Set(),
    instagram: new Set(),
    facebook: new Set(),
    youtube: new Set(),
    github: new Set(),
    telegram: new Set(),
    whatsapp: new Set()
  };

  function processPageResult(res) {
    if (!res) return null;
    pagesCrawled.push({ url: res.url, gateway: res.gateway, mode: res.mode });

    extractEmailsFromText(res.content).forEach((e) => emails.add(e));
    extractPhonesFromText(res.content).forEach((p) => phones.add(p));

    const urlMatches = res.content.match(/https?:\/\/[^\s"'<>)\]]+/gi) || [];
    urlMatches.forEach((u) => classifySocialLink(u, socials));

    const cfHashMatches = res.content.matchAll(/(?:data-cfemail="|email-protection#)([0-9a-fA-F]{4,})/g);
    for (const m of cfHashMatches) {
      const decoded = decodeCloudflareEmail(m[1]);
      if (decoded) emails.add(decoded.toLowerCase());
    }

    if (res.mode !== 'html') return null;

    const parser = new DOMParser();
    const doc = parser.parseFromString(res.content, 'text/html');

    if (!companyMeta.name) {
      const ogSite = doc.querySelector('meta[property="og:site_name"]')?.content?.trim();
      const title = doc.querySelector('title')?.textContent?.trim();
      companyMeta.name = ogSite || (title ? title.split(/[-|–—]/)[0].trim() : domain);
    }
    if (!companyMeta.description) {
      companyMeta.description =
        doc.querySelector('meta[name="description"]')?.content?.trim() ||
        doc.querySelector('meta[property="og:description"]')?.content?.trim() ||
        '';
    }

    detectTechStack(res.content).forEach((t) => techStack.add(t));

    doc.querySelectorAll('a[href^="mailto:"]').forEach((a) => {
      const em = a.getAttribute('href').replace(/^mailto:/i, '').split('?')[0].trim().toLowerCase();
      if (em.includes('@')) emails.add(em);
    });
    doc.querySelectorAll('a[href^="tel:"]').forEach((a) => {
      const ph = a.getAttribute('href').replace(/^tel:/i, '').trim();
      if (ph.replace(/\D/g, '').length >= 10) phones.add(ph);
    });

    doc.querySelectorAll('a[href]').forEach((a) => {
      try {
        classifySocialLink(new URL(a.getAttribute('href'), res.url).href, socials);
      } catch {
        // skip
      }
    });

    const ld = parseJsonLdBlocks(doc);
    if (ld.orgs.length) {
      const o = ld.orgs[0];
      companyMeta.name = o.name || companyMeta.name;
      companyMeta.legalName = o.legalName || companyMeta.legalName;
      companyMeta.description = o.description || companyMeta.description;
      companyMeta.logo = o.logo || companyMeta.logo;
      companyMeta.foundingDate = o.foundingDate || companyMeta.foundingDate;
    }
    ld.contacts.emails.forEach((e) => emails.add(e.toLowerCase()));
    ld.contacts.phones.forEach((p) => phones.add(p));
    ld.contacts.socials.forEach((s) => classifySocialLink(s, socials));
    ld.contacts.addresses.forEach((a) => addresses.add(a));
    ld.people.forEach((p) => people.push(p));

    extractTeamCardsFromDOM(doc, res.url).forEach((p) => people.push(p));
    return doc;
  }

  const transportLabel = localBridge.extensionDetected
    ? 'Chrome Extension (Zero-CORS)'
    : localBridge.bridgeOnline
    ? 'Local Python Bridge'
    : 'Static Gateway';

  if (onProgress) onProgress(`Stage 1: Crawling homepage ${baseUrl} via ${transportLabel}...`);
  const homeRes = await fetchPageStatic(baseUrl);
  const homeDoc = processPageResult(homeRes);

  const discovered = homeDoc ? discoverSubpages(homeDoc, baseUrl, domain) : [];
  const candidateSet = new Set(discovered);
  if (candidateSet.size < 4) {
    DEFAULT_FALLBACK_PATHS.forEach((p) => candidateSet.add(`${baseUrl}${p}`));
  }
  candidateSet.delete(baseUrl);
  candidateSet.delete(`${baseUrl}/`);

  // Crawl more subpages when using fast local/extension transport
  const maxSubs = localBridge.extensionDetected || localBridge.bridgeOnline ? 8 : 5;
  const subpagesToCrawl = [...candidateSet].slice(0, maxSubs);

  if (subpagesToCrawl.length) {
    if (onProgress) {
      onProgress(`Stage 1: Crawling ${subpagesToCrawl.length} subpages via ${transportLabel}...`);
    }
    const subResults = await Promise.all(subpagesToCrawl.map((url) => fetchPageStatic(url)));
    subResults.forEach(processPageResult);
  }

  const uniquePeople = [];
  const seenPeople = new Set();
  people.forEach((p) => {
    const key = (p.linkedin || p.email || p.name || '').toLowerCase();
    if (!key || seenPeople.has(key)) return;
    seenPeople.add(key);
    uniquePeople.push(p);
  });

  socials.linkedinPeople.forEach((liUrl) => {
    if (!seenPeople.has(liUrl.toLowerCase())) {
      const slug = liUrl.split('/in/')[1]?.replace(/\/.*$/, '') || '';
      const guessedName = slug
        .replace(/-[a-f0-9]{6,}$/i, '')
        .replace(/-\d+$/, '')
        .split('-')
        .filter((w) => w.length > 1)
        .map((w) => w[0].toUpperCase() + w.slice(1))
        .join(' ');
      if (guessedName) {
        seenPeople.add(liUrl.toLowerCase());
        uniquePeople.push({
          name: guessedName,
          title: 'Team Member (Site Link)',
          email: '',
          phone: '',
          linkedin: liUrl,
          source: 'Website LinkedIn Link'
        });
      }
    }
  });

  return {
    domain,
    companyMeta,
    pagesCrawled,
    emails: [...emails],
    phones: [...phones],
    addresses: [...addresses],
    techStack: [...techStack],
    people: uniquePeople,
    socials: {
      linkedinCompany: [...socials.linkedinCompany],
      linkedinPeople: [...socials.linkedinPeople],
      twitter: [...socials.twitter],
      instagram: [...socials.instagram],
      facebook: [...socials.facebook],
      youtube: [...socials.youtube],
      github: [...socials.github],
      telegram: [...socials.telegram],
      whatsapp: [...socials.whatsapp]
    }
  };
}