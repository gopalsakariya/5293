import { apiManager } from './apiManager.js';
import { deepCrawlWebsite } from './webCrawler.js';
import { localBridge } from './localBridge.js';
import { storage } from './storage.js';

/**
 * Global & India Company Directory & Business Finder Engine (v8.0 — 100% Static / GitHub Pages)
 * Zero npm, zero Node.js, zero mandatory backend.
 *
 * Discovery Sources:
 *  - OpenStreetMap Overpass API (zero-key, CORS-safe — local shops, offices, factories, all sectors)
 *  - Geoapify Places API v2 (optional free key — 3,000 credits/day, 800+ categories)
 *  - GLEIF Global LEI Registry (zero-key, CORS-safe — filter by Country & City across 3.5M+ entities)
 *  - Wikidata SPARQL (zero-key, CORS-safe — companies by Country/Sector with CEO, Founder, Employees & Turnover)
 *
 * Enrichment Sources:
 *  - Direct Website Deep Crawl (webCrawler.js — emails, phones, LinkedIn, team, tech stack)
 *  - Hunter 13-Key Domain Search (apiManager.js — corporate emails & staff)
 *  - SEC EDGAR XBRL Company Facts (audited annual revenue/turnover)
 *  - Optional AbstractAPI Company Enrichment v2 & People Data Labs (PDL) Company API
 *  - Static ./data/directories/ Repo Folder Loader + IndexedDB Bulk Vault
 */

const LS_DIR_LEADS = 'gopal_dir_leads_v8';

export const DIRECTORY_SECTORS = [
  {
    id: 'all',
    label: 'All Sectors (Offices, Factories, Shops & Services)',
    overpassFilters: ['["office"]', '["industrial"]', '["company"]', '["craft"]', '["shop"]'],
    geoapifyCats: 'commercial,office,service,production',
    wikidataHint: ''
  },
  {
    id: 'it',
    label: 'IT, Software, SaaS & Tech',
    overpassFilters: ['["office"="it"]', '["office"="company"]', '["office"="telecommunication"]', '["office"="research"]'],
    geoapifyCats: 'office.it,office.company,office.telecommunication',
    wikidataHint: 'software|information technology|internet|telecommunications|computer'
  },
  {
    id: 'manufacturing',
    label: 'Manufacturing, Industrial & Factories',
    overpassFilters: ['["industrial"]', '["man_made"="works"]', '["craft"]', '["building"="industrial"]'],
    geoapifyCats: 'production,commercial.industrial',
    wikidataHint: 'manufacturing|industrial|automotive|chemical|steel|textile|engineering'
  },
  {
    id: 'pharma',
    label: 'Healthcare, Hospitals & Pharma',
    overpassFilters: ['["amenity"="hospital"]', '["amenity"="clinic"]', '["amenity"="pharmacy"]', '["healthcare"]'],
    geoapifyCats: 'healthcare',
    wikidataHint: 'pharmaceutical|healthcare|biotechnology|medical'
  },
  {
    id: 'finance',
    label: 'Finance, Banking, CA & Insurance',
    overpassFilters: ['["amenity"="bank"]', '["office"="financial"]', '["office"="accountant"]', '["office"="insurance"]'],
    geoapifyCats: 'service.financial,office.financial,office.accountant,office.insurance',
    wikidataHint: 'financial|banking|insurance|investment|fintech'
  },
  {
    id: 'realestate',
    label: 'Real Estate, Construction & Architecture',
    overpassFilters: ['["office"="estate_agent"]', '["office"="architect"]', '["office"="construction_company"]', '["craft"="builder"]'],
    geoapifyCats: 'office.estate_agent,office.architect,commercial.hardware',
    wikidataHint: 'real estate|construction|infrastructure|cement'
  },
  {
    id: 'retail',
    label: 'Retail, Wholesale, Traders & Shops',
    overpassFilters: ['["shop"]', '["commercial"="retail"]', '["amenity"="marketplace"]'],
    geoapifyCats: 'commercial.supermarket,commercial.shopping_mall,commercial.department_store,commercial.wholesale',
    wikidataHint: 'retail|e-commerce|consumer|wholesale'
  },
  {
    id: 'logistics',
    label: 'Logistics, Transport, Export & Warehousing',
    overpassFilters: ['["office"="logistics"]', '["industrial"="warehouse"]', '["office"="moving_company"]'],
    geoapifyCats: 'service.logistics,commercial.vehicle',
    wikidataHint: 'logistics|transport|shipping|aviation|freight'
  },
  {
    id: 'consulting',
    label: 'Consulting, Legal, Marketing & Agencies',
    overpassFilters: ['["office"="consulting"]', '["office"="lawyer"]', '["office"="advertising_agency"]', '["office"="tax_advisor"]'],
    geoapifyCats: 'office.consulting,office.lawyer,office.advertising_agency',
    wikidataHint: 'consulting|legal|media|advertising'
  },
  {
    id: 'hospitality',
    label: 'Hotels, Restaurants & Food Processing',
    overpassFilters: ['["tourism"="hotel"]', '["amenity"="restaurant"]', '["amenity"="cafe"]'],
    geoapifyCats: 'accommodation.hotel,catering.restaurant',
    wikidataHint: 'hospitality|food|beverage|hotel|restaurant'
  },
  {
    id: 'education',
    label: 'Education, Colleges, Training & EdTech',
    overpassFilters: ['["amenity"="college"]', '["amenity"="university"]', '["amenity"="school"]', '["office"="educational_institution"]'],
    geoapifyCats: 'education',
    wikidataHint: 'education|university|edtech'
  }
];

export const COUNTRY_WIKIDATA_MAP = [
  { code: 'IN', name: 'India', qid: 'Q668' },
  { code: 'US', name: 'United States', qid: 'Q30' },
  { code: 'GB', name: 'United Kingdom', qid: 'Q145' },
  { code: 'AE', name: 'United Arab Emirates', qid: 'Q878' },
  { code: 'SG', name: 'Singapore', qid: 'Q334' },
  { code: 'DE', name: 'Germany', qid: 'Q183' },
  { code: 'CA', name: 'Canada', qid: 'Q16' },
  { code: 'AU', name: 'Australia', qid: 'Q408' },
  { code: 'FR', name: 'France', qid: 'Q142' },
  { code: 'JP', name: 'Japan', qid: 'Q17' },
  { code: 'NL', name: 'Netherlands', qid: 'Q55' },
  { code: 'CH', name: 'Switzerland', qid: 'Q39' }
];

function getOpt(key) {
  return (storage.getCustomVault()?.optional?.[key] || '').trim();
}

export function extractDomain(urlOrText) {
  const s = String(urlOrText || '').trim();
  if (!s) return '';
  try {
    const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    const host = new URL(withProto).hostname.replace(/^www\./i, '').toLowerCase();
    return host.includes('.') ? host : '';
  } catch {
    return '';
  }
}

export function inferSizeBand(employees, turnoverText = '', sourceHint = '') {
  const emp = Number(String(employees || '').replace(/[^\d]/g, ''));
  if (emp > 0) {
    if (emp >= 1000) return 'Enterprise (1000+)';
    if (emp >= 200) return 'Mid-Market (200–999)';
    if (emp >= 50) return 'Medium SME (50–199)';
    if (emp >= 11) return 'Small (11–49)';
    return 'Micro (1–10)';
  }
  if (/billion|crore|public|listed/i.test(turnoverText)) return 'Enterprise / Listed';
  if (/gleif|sec|wikidata/i.test(sourceHint)) return 'Mid / Enterprise';
  return 'Local / SME';
}

export function normalizeCompany(raw) {
  const name = String(raw.name || '').trim();
  const website = String(raw.website || '').trim();
  const domain = raw.domain || extractDomain(website);
  const emails = [...new Set((Array.isArray(raw.emails) ? raw.emails : raw.email ? [raw.email] : []).map((e) => String(e).trim()).filter(Boolean))];
  const phones = [...new Set((Array.isArray(raw.phones) ? raw.phones : raw.phone ? [raw.phone] : []).map((p) => String(p).trim()).filter(Boolean))];
  const directors = [...new Set((Array.isArray(raw.directors) ? raw.directors : raw.director ? [raw.director] : []).map((d) => String(d).trim()).filter(Boolean))];

  return {
    id: raw.id || `biz_${Math.random().toString(36).slice(2, 10)}`,
    name: name || 'Unnamed Business',
    sector: String(raw.sector || 'General Business').trim(),
    size: String(raw.size || inferSizeBand(raw.employees, raw.turnover, raw.source)).trim(),
    employees: raw.employees ? String(raw.employees) : '',
    turnover: String(raw.turnover || '').trim(),
    address: String(raw.address || '').trim(),
    city: String(raw.city || '').trim(),
    country: String(raw.country || '').trim(),
    website,
    domain,
    emails,
    phones,
    linkedin: String(raw.linkedin || '').trim(),
    directors,
    regId: String(raw.regId || '').trim(), // CIN / LEI / GSTIN / CIK
    lat: Number.isFinite(Number(raw.lat)) ? Number(raw.lat) : null,
    lon: Number.isFinite(Number(raw.lon)) ? Number(raw.lon) : null,
    source: String(raw.source || 'Directory').trim(),
    enriched: Boolean(raw.enriched),
    notes: String(raw.notes || '').trim()
  };
}

export function deduplicateCompanies(list, filters = {}) {
  const { keyword = '', sizeFilter = 'ALL' } = filters;
  const kw = keyword.trim().toLowerCase();
  const map = new Map();

  for (const raw of list) {
    const c = normalizeCompany(raw);
    const key =
      (c.domain && !/facebook\.com|instagram\.com|linkedin\.com|justdial\.com|indiamart\.com/i.test(c.domain)
        ? `dom:${c.domain}`
        : `name:${c.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32)}_${c.city.toLowerCase().slice(0, 12)}`);

    if (map.has(key)) {
      const ex = map.get(key);
      ex.emails = [...new Set([...ex.emails, ...c.emails])];
      ex.phones = [...new Set([...ex.phones, ...c.phones])];
      ex.directors = [...new Set([...ex.directors, ...c.directors])];
      if (!ex.website && c.website) { ex.website = c.website; ex.domain = c.domain; }
      if (!ex.linkedin && c.linkedin) ex.linkedin = c.linkedin;
      if (!ex.address && c.address) ex.address = c.address;
      if (!ex.turnover && c.turnover) ex.turnover = c.turnover;
      if (!ex.employees && c.employees) ex.employees = c.employees;
      if (!ex.regId && c.regId) ex.regId = c.regId;
      if (!ex.source.includes(c.source)) ex.source += ` + ${c.source}`;
      continue;
    }
    map.set(key, c);
  }

  let out = [...map.values()];

  if (kw) {
    const toks = kw.split(/\s+/).filter(Boolean);
    out = out.filter((c) => {
      const blob = `${c.name} ${c.sector} ${c.address} ${c.city} ${c.domain} ${c.regId} ${c.directors.join(' ')}`.toLowerCase();
      return toks.every((t) => blob.includes(t));
    });
  }

  if (sizeFilter && sizeFilter !== 'ALL') {
    out = out.filter((c) => {
      const s = c.size.toLowerCase();
      if (sizeFilter === 'MICRO_SME') return /micro|small|local|sme/.test(s);
      if (sizeFilter === 'MID') return /mid|medium/.test(s);
      if (sizeFilter === 'ENTERPRISE') return /enterprise|listed|1000/.test(s);
      return true;
    });
  }

  return out;
}

/* =========================================================
   1. AREA GEOCODER (PHOTON + NOMINATIM — ZERO KEY)
   ========================================================= */
export async function resolveAreaCoordinates(areaText, countryName = '') {
  const q = [areaText.trim(), countryName.trim()].filter(Boolean).join(', ');
  const hits = await apiManager.geocodeNominatim(q);
  if (!hits || !hits.length) {
    throw new Error(`Could not geocode "${q}". Try entering a well-known city or district name.`);
  }
  return {
    lat: parseFloat(hits[0].lat),
    lon: parseFloat(hits[0].lon),
    displayName: hits[0].display_name
  };
}

/* =========================================================
   2. OPENSTREETMAP OVERPASS BUSINESS DIRECTORY (ZERO KEY, CORS-SAFE)
   ========================================================= */
export async function searchOverpassBusinesses({ lat, lon, radiusMeters = 5000, sectorId = 'all', cityHint = '', countryCode = 'IN', limit = 120 }) {
  const sector = DIRECTORY_SECTORS.find((s) => s.id === sectorId) || DIRECTORY_SECTORS[0];
  const r = Math.min(Math.max(Number(radiusMeters) || 5000, 300), 25000);
  const filters = sector.overpassFilters;

  const clauses = filters
    .map((f) => `node${f}["name"](around:${r},${lat},${lon});way${f}["name"](around:${r},${lat},${lon});`)
    .join('');

  const ql = `[out:json][timeout:25];(${clauses});out center ${Math.min(limit, 200)};`;

  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(ql)}`
  });
  if (!res.ok) throw new Error(`OSM Overpass API busy or error (HTTP ${res.status})`);
  const data = await res.json();

  return (data.elements || [])
    .map((el) => {
      const t = el.tags || {};
      const name = t.name || t['name:en'] || t.brand || '';
      if (!name) return null;

      const addrParts = [
        t['addr:housenumber'],
        t['addr:street'],
        t['addr:suburb'],
        t['addr:city'] || cityHint,
        t['addr:state'],
        t['addr:postcode']
      ].filter(Boolean);

      const category =
        t.office || t.industrial || t.craft || t.shop || t.healthcare || t.amenity || t.tourism || sector.label;
      const website = t.website || t['contact:website'] || t.url || '';
      const phone = t.phone || t['contact:phone'] || t['contact:mobile'] || '';
      const email = t.email || t['contact:email'] || '';
      const linkedin = t['contact:linkedin'] || '';

      return normalizeCompany({
        id: `osm_${el.type}_${el.id}`,
        name,
        sector: String(category).replace(/_/g, ' '),
        address: addrParts.join(', ') || cityHint,
        city: t['addr:city'] || cityHint,
        country: t['addr:country'] || countryCode,
        website,
        email,
        phone,
        linkedin,
        lat: el.lat ?? el.center?.lat,
        lon: el.lon ?? el.center?.lon,
        source: 'OSM Overpass'
      });
    })
    .filter(Boolean);
}

/* =========================================================
   3. GEOAPIFY PLACES API v2 (OPTIONAL FREE KEY — 3,000 CREDITS/DAY)
   ========================================================= */
export async function searchGeoapifyBusinesses({ lat, lon, radiusMeters = 5000, sectorId = 'all', nameFilter = '', limit = 60 }) {
  const apiKey = getOpt('geoapifyKey');
  if (!apiKey) return [];

  const sector = DIRECTORY_SECTORS.find((s) => s.id === sectorId) || DIRECTORY_SECTORS[0];
  const r = Math.min(Math.max(Number(radiusMeters) || 5000, 300), 50000);
  const params = new URLSearchParams({
    categories: sector.geoapifyCats,
    filter: `circle:${lon},${lat},${r}`,
    bias: `proximity:${lon},${lat}`,
    limit: String(Math.min(limit, 100)),
    apiKey
  });
  if (nameFilter.trim()) params.set('name', nameFilter.trim());

  const res = await fetch(`https://api.geoapify.com/v2/places?${params.toString()}`);
  if (!res.ok) throw new Error(`Geoapify Places API error (HTTP ${res.status})`);
  const data = await res.json();

  return (data.features || [])
    .map((f) => {
      const p = f.properties || {};
      if (!p.name) return null;
      const contact = p.contact || {};
      return normalizeCompany({
        id: `geoapify_${p.place_id || Math.random()}`,
        name: p.name,
        sector: Array.isArray(p.categories) ? p.categories[p.categories.length - 1]?.replace(/\./g, ' / ') : sector.label,
        address: p.formatted || p.address_line2 || '',
        city: p.city || p.county || '',
        country: p.country_code?.toUpperCase() || '',
        website: p.website || '',
        phone: contact.phone || '',
        email: contact.email || '',
        lat: p.lat ?? f.geometry?.coordinates?.[1],
        lon: p.lon ?? f.geometry?.coordinates?.[0],
        source: 'Geoapify Places'
      });
    })
    .filter(Boolean);
}

/* =========================================================
   4. GLEIF GLOBAL LEGAL ENTITY DIRECTORY BY COUNTRY & CITY (ZERO KEY)
   ========================================================= */
export async function searchGleifByLocation({ countryCode = 'IN', city = '', nameQuery = '', limit = 50 }) {
  const params = new URLSearchParams({ 'page[size]': String(Math.min(limit, 100)) });
  if (countryCode) params.set('filter[entity.legalAddress.country]', countryCode.toUpperCase());
  if (city.trim()) params.set('filter[entity.legalAddress.city]', city.trim());
  if (nameQuery.trim()) params.set('filter[entity.legalName]', nameQuery.trim());

  const url = `https://api.gleif.org/api/v1/lei-records?${params.toString()}`;
  const res = await fetch(url, { headers: { Accept: 'application/vnd.api+json' } });
  if (!res.ok) throw new Error(`GLEIF Location API error (HTTP ${res.status})`);
  const json = await res.json();

  return (json.data || []).map((item) => {
    const e = item.attributes?.entity || {};
    const addr = e.headquartersAddress || e.legalAddress || {};
    const fmtAddr = [...(addr.addressLines || []), addr.city, addr.region, addr.postalCode, addr.country]
      .filter(Boolean)
      .join(', ');

    return normalizeCompany({
      id: `gleif_${item.id}`,
      name: e.legalName?.name || 'Unknown Legal Entity',
      sector: e.category || 'Registered Legal Entity',
      size: 'Mid / Enterprise (LEI)',
      address: fmtAddr,
      city: addr.city || city,
      country: addr.country || countryCode,
      regId: `LEI:${item.id}`,
      source: 'GLEIF Registry',
      notes: `Status: ${e.status || 'N/A'} | Jurisdiction: ${e.jurisdiction || 'N/A'}`
    });
  });
}

/* =========================================================
   5. WIKIDATA SPARQL CORPORATE DIRECTORY (REVENUE, EMPLOYEES, CEO, FOUNDER — ZERO KEY)
   ========================================================= */
export async function searchWikidataDirectory({ countryCode = 'IN', city = '', sectorId = 'all', limit = 45 }) {
  const cEntry = COUNTRY_WIKIDATA_MAP.find((c) => c.code === countryCode.toUpperCase()) || COUNTRY_WIKIDATA_MAP[0];
  const sector = DIRECTORY_SECTORS.find((s) => s.id === sectorId) || DIRECTORY_SECTORS[0];

  const cityFilter = city.trim()
    ? `FILTER(CONTAINS(LCASE(STR(?hqLabel)), "${city.trim().toLowerCase().replace(/"/g, '')}"))`
    : '';
  const sectorFilter = sector.wikidataHint
    ? `FILTER(REGEX(LCASE(STR(?industryLabel)), "${sector.wikidataHint}"))`
    : '';

  const sparql = `
    SELECT ?company ?companyLabel ?website ?hqLabel ?industryLabel ?employees ?revenue ?ceoLabel ?founderLabel WHERE {
      ?company wdt:P31/wdt:P279* wd:Q4830453 .
      ?company wdt:P17 wd:${cEntry.qid} .
      OPTIONAL { ?company wdt:P856 ?website . }
      OPTIONAL { ?company wdt:P159 ?hq . ?hq rdfs:label ?hqLabel . FILTER(LANG(?hqLabel) = "en") }
      OPTIONAL { ?company wdt:P452 ?ind . ?ind rdfs:label ?industryLabel . FILTER(LANG(?industryLabel) = "en") }
      OPTIONAL { ?company wdt:P1128 ?employees . }
      OPTIONAL { ?company wdt:P2139 ?revenue . }
      OPTIONAL { ?company wdt:P169 ?ceo . ?ceo rdfs:label ?ceoLabel . FILTER(LANG(?ceoLabel) = "en") }
      OPTIONAL { ?company wdt:P112 ?founder . ?founder rdfs:label ?founderLabel . FILTER(LANG(?founderLabel) = "en") }
      ${cityFilter}
      ${sectorFilter}
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    }
    ORDER BY DESC(?revenue) DESC(?employees)
    LIMIT ${Math.min(limit, 80)}
  `;

  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
  const res = await fetch(url, { headers: { Accept: 'application/sparql-results+json' } });
  if (!res.ok) throw new Error(`Wikidata SPARQL busy or timed out (HTTP ${res.status})`);
  const json = await res.json();

  const grouped = new Map();
  for (const row of json.results?.bindings || []) {
    const qid = (row.company?.value || '').split('/').pop();
    const label = row.companyLabel?.value || '';
    if (!qid || !label || /^Q\d+$/.test(label)) continue;

    if (!grouped.has(qid)) {
      const revRaw = row.revenue?.value ? Number(row.revenue.value) : 0;
      const revFmt = revRaw
        ? revRaw >= 1e9
          ? `${(revRaw / 1e9).toFixed(2)} Billion`
          : revRaw >= 1e6
          ? `${(revRaw / 1e6).toFixed(1)} Million`
          : revRaw.toLocaleString()
        : '';

      grouped.set(qid, {
        id: `wd_${qid}`,
        name: label,
        sector: row.industryLabel?.value || sector.label,
        employees: row.employees?.value || '',
        turnover: revFmt,
        address: row.hqLabel?.value ? `${row.hqLabel.value}, ${cEntry.name}` : cEntry.name,
        city: row.hqLabel?.value || city,
        country: cEntry.code,
        website: row.website?.value || '',
        directors: [],
        regId: `WD:${qid}`,
        source: 'Wikidata SPARQL'
      });
    }

    const entry = grouped.get(qid);
    if (row.ceoLabel?.value && !entry.directors.includes(`CEO: ${row.ceoLabel.value}`)) {
      entry.directors.push(`CEO: ${row.ceoLabel.value}`);
    }
    if (row.founderLabel?.value && !entry.directors.includes(`Founder: ${row.founderLabel.value}`)) {
      entry.directors.push(`Founder: ${row.founderLabel.value}`);
    }
  }

  return [...grouped.values()].map(normalizeCompany);
}

/* =========================================================
   6. MULTI-SOURCE 1-CLICK COMPANY ENRICHER (EMAILS, PHONES, LINKEDIN, DIRECTORS & TURNOVER)
   ========================================================= */
export async function enrichCompanyRecord(company, onProgress) {
  const c = normalizeCompany(company);
  const logs = [];

  // Step 1: Direct Website Deep Crawl (emails, phones, socials, team/directors, tech stack)
  if (c.domain) {
    if (onProgress) onProgress(`Crawling ${c.domain} directly...`);
    try {
      const crawl = await deepCrawlWebsite(c.domain);
      c.emails = [...new Set([...c.emails, ...(crawl.emails || [])])];
      c.phones = [...new Set([...c.phones, ...(crawl.phones || [])])];
      if (!c.linkedin && crawl.socials?.linkedin) c.linkedin = crawl.socials.linkedin;
      if (!c.address && crawl.schemaOrgs?.[0]?.address) c.address = crawl.schemaOrgs[0].address;
      (crawl.people || []).slice(0, 8).forEach((p) => {
        const entry = p.title ? `${p.name} (${p.title})` : p.name;
        if (!c.directors.includes(entry)) c.directors.push(entry);
      });
      logs.push(`Direct Crawl: ${crawl.emails.length} email(s), ${crawl.phones.length} phone(s), ${crawl.people.length} staff`);
    } catch (err) {
      logs.push(`Direct Crawl skipped (${err.message})`);
    }
  }

  // Step 2: Optional AbstractAPI Company Enrichment v2 (Revenue, Employees, LinkedIn, Contacts)
  const absKey = getOpt('abstractCompanyKey');
  if (absKey && c.domain) {
    if (onProgress) onProgress(`Checking AbstractAPI Company Enrichment for ${c.domain}...`);
    try {
      const r = await fetch(
        `https://companyenrichment.abstractapi.com/v2?api_key=${encodeURIComponent(absKey)}&domain=${encodeURIComponent(c.domain)}`
      );
      if (r.ok) {
        const d = await r.json();
        if (d.annual_revenue || d.revenue_range) c.turnover = d.revenue_range || `$${Number(d.annual_revenue).toLocaleString()}`;
        if (d.employee_count || d.employee_range) {
          c.employees = String(d.employee_count || d.employee_range);
          c.size = d.employee_range || inferSizeBand(d.employee_count, c.turnover);
        }
        if (d.linkedin_url && !c.linkedin) c.linkedin = d.linkedin_url.startsWith('http') ? d.linkedin_url : `https://${d.linkedin_url}`;
        if (Array.isArray(d.email_addresses)) c.emails = [...new Set([...c.emails, ...d.email_addresses])];
        if (Array.isArray(d.phone_numbers)) c.phones = [...new Set([...c.phones, ...d.phone_numbers])];
        if (d.industry && c.sector === 'General Business') c.sector = d.industry;
        logs.push('AbstractAPI v2 enriched turnover/size');
      }
    } catch {
      // ignore optional failure
    }
  }

  // Step 3: Optional People Data Labs (PDL) Company Enrich
  const pdlKey = getOpt('pdlApiKey');
  if (pdlKey && (c.domain || c.name)) {
    if (onProgress) onProgress('Checking People Data Labs Company API...');
    try {
      const qs = c.domain ? `website=${encodeURIComponent(c.domain)}` : `name=${encodeURIComponent(c.name)}`;
      const r = await fetch(`https://api.peopledatalabs.com/v5/company/enrich?${qs}`, {
        headers: { 'X-Api-Key': pdlKey }
      });
      if (r.ok) {
        const d = await r.json();
        if (d.employee_count) {
          c.employees = String(d.employee_count);
          c.size = d.size || inferSizeBand(d.employee_count);
        }
        if (d.linkedin_url && !c.linkedin) c.linkedin = `https://${d.linkedin_url.replace(/^https?:\/\//, '')}`;
        if (d.industry && c.sector === 'General Business') c.sector = d.industry;
        logs.push('PDL API enriched size/LinkedIn');
      }
    } catch {
      // ignore optional failure
    }
  }

  // Step 4: Hunter 13-Key Domain Search (if domain exists and emails < 3)
  if (c.domain && c.emails.length < 3) {
    if (onProgress) onProgress(`Checking Hunter Domain Search for ${c.domain}...`);
    try {
      const h = await apiManager.hunterDomainSearch(c.domain);
      if (h.socials?.linkedin && !c.linkedin) c.linkedin = h.socials.linkedin;
      (h.people || []).slice(0, 10).forEach((p) => {
        if (p.email && !c.emails.includes(p.email)) c.emails.push(p.email);
        if (p.name && p.title && /ceo|founder|director|head|vp|chief|manager/i.test(p.title)) {
          const entry = `${p.name} (${p.title})`;
          if (!c.directors.includes(entry)) c.directors.push(entry);
        }
      });
      logs.push(`Hunter found ${h.people.length} corporate contact(s)`);
    } catch {
      // skip if pool exhausted
    }
  }

  // Step 5: GLEIF Legal Registration & SEC EDGAR Audited Turnover (if still missing regId or turnover)
  if (!c.regId) {
    try {
      const gleifHits = await apiManager.fetchGLEIFEntity(c.name);
      if (gleifHits.length) {
        c.regId = `LEI:${gleifHits[0].lei}`;
        if (!c.address && gleifHits[0].hqAddress !== 'N/A') c.address = gleifHits[0].hqAddress;
        logs.push(`GLEIF LEI matched (${gleifHits[0].lei})`);
      }
    } catch {
      // ignore
    }
  }

  if (!c.turnover) {
    try {
      const secHits = await apiManager.searchSECEdgar(c.name);
      if (secHits.length) {
        const padded = secHits[0].cik;
        const secUrl = `https://data.sec.gov/api/xbrl/companyfacts/CIK${padded}.json`;
        const secUa = getOpt('secUserAgent') || 'TheGopalIntelSuite/8.0 (contact@thegopal.local)';
        let facts = null;
        if (localBridge.extensionDetected) {
          const ext = await localBridge.extFetch(secUrl, { headers: { 'User-Agent': secUa } });
          if (ext?.ok && ext.text) facts = JSON.parse(ext.text);
        }
        const revArr =
          facts?.facts?.['us-gaap']?.Revenues?.units?.USD ||
          facts?.facts?.['us-gaap']?.RevenueFromContractWithCustomerExcludingAssessedTax?.units?.USD ||
          facts?.facts?.['ifrs-full']?.Revenue?.units?.USD ||
          [];
        const latestFy = [...revArr].reverse().find((x) => x.form === '10-K' || x.form === '20-F') || revArr[revArr.length - 1];
        if (latestFy?.val) {
          c.turnover = `USD ${(latestFy.val / 1e6).toFixed(1)}M (${latestFy.fy || 'SEC XBRL'})`;
          logs.push(`SEC XBRL Turnover: ${c.turnover}`);
        }
      }
    } catch {
      // optional public company check
    }
  }

  c.enriched = true;
  return { company: c, logs };
}

/* =========================================================
   7. STATIC GITHUB PAGES REPO FOLDER DIRECTORY LOADER (./data/directories/index.json)
   ========================================================= */
export async function listStaticRepoDirectories() {
  try {
    const res = await fetch('./data/directories/index.json', { cache: 'no-store' });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json.files) ? json.files : [];
  } catch {
    return [];
  }
}

export async function fetchStaticRepoDirectoryFile(fileName) {
  const safeName = String(fileName || '').replace(/[^a-zA-Z0-9._-]/g, '');
  const res = await fetch(`./data/directories/${safeName}`);
  if (!res.ok) throw new Error(`Could not load ./data/directories/${safeName} (HTTP ${res.status})`);
  const text = await res.text();
  if (/\.json$/i.test(safeName)) {
    const parsed = JSON.parse(text);
    const arr = Array.isArray(parsed) ? parsed : parsed.companies || parsed.data || [];
    return arr.map(normalizeCompany);
  }

  // Parse CSV directly in browser
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const parseLine = (line) => {
    const out = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cur += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };

  const headers = parseLine(lines[0]).map((h) => h.replace(/^\uFEFF/, '').toLowerCase().trim());
  const pick = (obj, keys) => {
    for (const k of keys) {
      if (obj[k]) return obj[k];
    }
    return '';
  };

  return lines.slice(1).map((line) => {
    const cols = parseLine(line);
    const obj = {};
    headers.forEach((h, i) => { obj[h] = cols[i] || ''; });
    return normalizeCompany({
      name: pick(obj, ['companyname', 'company_name', 'name', 'legal_name', 'title']),
      sector: pick(obj, ['sector', 'industry', 'category', 'companycategory', 'nic_description']),
      size: pick(obj, ['size', 'employee_range', 'company_size']),
      employees: pick(obj, ['employees', 'employee_count']),
      turnover: pick(obj, ['turnover', 'revenue', 'paidup_capital', 'authorized_capital']),
      address: pick(obj, ['registered_office_address', 'address', 'locality', 'location']),
      city: pick(obj, ['city', 'roc', 'district']),
      country: pick(obj, ['country']),
      website: pick(obj, ['website', 'domain', 'url']),
      email: pick(obj, ['email', 'contact_email']),
      phone: pick(obj, ['phone', 'tel', 'mobile']),
      linkedin: pick(obj, ['linkedin', 'linkedin_url']),
      director: pick(obj, ['directors', 'director', 'ceo', 'founder']),
      regId: pick(obj, ['cin', 'lei', 'gstin', 'company_number']),
      source: `Folder:${safeName}`
    });
  });
}

/* =========================================================
   8. INDIA & GLOBAL DIRECTORY PORTAL LAUNCHER (PAIR WITH EXTENSION v1.3.0)
   ========================================================= */
export function buildDirectoryPortalLinks(sectorText, areaText, countryName = 'India') {
  const sec = sectorText.trim() || 'Companies';
  const area = areaText.trim() || countryName;
  const q = `${sec} in ${area}`;
  const enc = encodeURIComponent;

  return [
    { name: 'Google Maps (All Sizes)', icon: 'fa-map-location-dot', url: `https://www.google.com/maps/search/${enc(q)}` },
    { name: 'LinkedIn Company Search', icon: 'fa-brands fa-linkedin', url: `https://www.linkedin.com/search/results/companies/?keywords=${enc(`${sec} ${area}`)}` },
    { name: 'Justdial (India SMEs)', icon: 'fa-phone-volume', url: `https://www.google.com/search?q=${enc(`site:justdial.com "${area}" ${sec}`)}` },
    { name: 'IndiaMART (Manufacturers)', icon: 'fa-industry', url: `https://dir.indiamart.com/search.mp?ss=${enc(q)}` },
    { name: 'TradeIndia (B2B Suppliers)', icon: 'fa-boxes-stacked', url: `https://www.tradeindia.com/search.html?keyword=${enc(q)}` },
    { name: 'ZaubaCorp (MCA Directors)', icon: 'fa-landmark', url: `https://www.google.com/search?q=${enc(`site:zaubacorp.com "${area}" ${sec}`)}` },
    { name: 'Tofler (India Turnover)', icon: 'fa-chart-line', url: `https://www.google.com/search?q=${enc(`site:tofler.in "${area}" ${sec}`)}` },
    { name: 'AmbitionBox (Size & Reviews)', icon: 'fa-building', url: `https://www.ambitionbox.com/list-of-companies?location=${enc(area)}` },
    { name: 'Clutch.co (B2B Agencies)', icon: 'fa-award', url: `https://clutch.co/search?q=${enc(q)}` },
    { name: 'Startup India / Tracxn', icon: 'fa-rocket', url: `https://www.google.com/search?q=${enc(`(site:tracxn.com OR site:startupindia.gov.in) "${area}" ${sec}`)}` }
  ];
}

/* =========================================================
   9. SAVED BUSINESS DIRECTORY CRM (LOCALSTORAGE)
   ========================================================= */
export const directoryStore = {
  getLeads() {
    try {
      return JSON.parse(localStorage.getItem(LS_DIR_LEADS) || '[]');
    } catch {
      return [];
    }
  },
  saveLeads(list) {
    localStorage.setItem(LS_DIR_LEADS, JSON.stringify(list));
  },
  upsertLead(company) {
    const c = normalizeCompany(company);
    const list = this.getLeads();
    const idx = list.findIndex(
      (x) => (c.domain && x.domain === c.domain) || (x.name.toLowerCase() === c.name.toLowerCase() && x.city.toLowerCase() === c.city.toLowerCase())
    );
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...c, id: list[idx].id };
      this.saveLeads(list);
      return { added: false, item: list[idx] };
    }
    const item = { ...c, id: 'BIZ-' + Date.now().toString(36).toUpperCase(), savedAt: new Date().toISOString() };
    list.unshift(item);
    this.saveLeads(list);
    return { added: true, item };
  },
  updateLead(id, patch) {
    this.saveLeads(this.getLeads().map((x) => (x.id === id ? { ...x, ...patch } : x)));
  },
  deleteLead(id) {
    this.saveLeads(this.getLeads().filter((x) => x.id !== id));
  }
};