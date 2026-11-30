import { API_VAULT } from '../config/keys.js';
import { storage } from './storage.js';
import { cryptoUtils } from './crypto.js';
import { localBridge } from './localBridge.js';

/**
 * Enterprise Multi-Key Failover & Free OSINT API Engine v6.0
 * - Preserves 100% of v1–v5 APIs (Contact Scraper, 33-Key Email Verifier, Hunter Domain Search/Finder,
 *   Catch-All Detector, MX Mail Provider, GLEIF Level-1, Wayback Availability & CDX, Optional Serper/Tomba/Prospeo,
 *   Hudson Rock Cavalier, 10-List DNSBL DoH, Abuse.ch URLhaus, AlienVault OTX, Razorpay IFSC, Mempool.space BTC,
 *   OSM Overpass & Nominatim, Wikidata, OpenSanctions/Yente, Google DoH, SPF/DMARC/DKIM Auditor, Shodan InternetDB,
 *   RIPEstat, XposedOrNot, HIBP Passwords, Gravatar, GitHub, RDAP WHOIS, crt.sh, GeoIP)
 * - Adds v6.0 APIs:
 *   * Dual Komoot Photon + Nominatim Geocoding (zero-key, CORS-safe)
 *   * GLEIF Level-2 Corporate Ownership Tree (direct-parent, ultimate-parent, direct-children)
 *   * US SEC EDGAR Company Tickers & Live Submissions Filing History
 *   * UK Companies House Live API (Company Search, Officers, PSC Beneficial Owners)
 *   * OGD Platform India (data.gov.in) Live MCA Resource API
 */
class ApiManager {
  constructor() {
    this.failedKeys = {
      contactScraper: new Set(),
      abstractEmail: new Set(),
      hunterEmail: new Set(),
      rapidEmail: new Set()
    };
    this._secTickersCache = null;
  }

  getKeysForPool(poolName) {
    const custom = storage.getCustomVault();
    if (Array.isArray(custom[poolName]) && custom[poolName].length > 0) {
      return custom[poolName];
    }
    return API_VAULT[poolName]?.keys || [];
  }

  getOptionalKey(name) {
    const custom = storage.getCustomVault();
    return (custom?.optional?.[name] || '').trim();
  }

  getHealthyKeys(poolName) {
    const all = this.getKeysForPool(poolName);
    return all.filter((k) => !this.failedKeys[poolName]?.has(k));
  }

  pickRandomKey(poolName) {
    const healthy = this.getHealthyKeys(poolName);
    if (healthy.length === 0) return null;
    return healthy[Math.floor(Math.random() * healthy.length)];
  }

  markFailed(poolName, key) {
    if (this.failedKeys[poolName]) {
      this.failedKeys[poolName].add(key);
    }
  }

  resetPool(poolName) {
    if (poolName && this.failedKeys[poolName]) {
      this.failedKeys[poolName].clear();
    } else {
      Object.keys(this.failedKeys).forEach((p) => this.failedKeys[p].clear());
    }
  }

  getPoolHealth() {
    const pools = ['contactScraper', 'abstractEmail', 'hunterEmail', 'rapidEmail'];
    return pools.map((name) => {
      const keys = this.getKeysForPool(name);
      const total = keys.length;
      const failed = keys.filter((k) => this.failedKeys[name].has(k)).length;
      const active = total - failed;
      return { name, total, active, failed };
    });
  }

  /* =========================================================
     INTERNAL HYBRID JSON HELPER (Direct -> Extension -> Bridge -> Static Proxy)
     ========================================================= */
  async _fetchJsonWithFallback(url, headers = {}) {
    // 1. Try Extension first if custom Auth/User-Agent headers are required (SEC / Companies House)
    const hasCustomHeaders = Object.keys(headers).length > 0;

    if (hasCustomHeaders && localBridge.bridgeOnline && typeof localBridge.bridgeProxyJson === 'function') {
      try {
        return await localBridge.bridgeProxyJson(url, headers);
      } catch {
        // Fall through
      }
    }

    if (hasCustomHeaders && localBridge.extensionDetected) {
      try {
        const ext = await localBridge.extFetch(url, { headers });
        if (ext?.ok && ext.text) return JSON.parse(ext.text);
      } catch {
        // Fall through
      }
    }

    // 2. Direct browser fetch
    try {
      const res = await fetch(url, hasCustomHeaders ? { headers } : undefined);
      if (res.ok) return await res.json();
      throw new Error(`HTTP ${res.status}`);
    } catch (directErr) {
      // 3. Extension fallback
      if (localBridge.extensionDetected) {
        try {
          const ext = await localBridge.extFetch(url, { headers });
          if (ext?.ok && ext.text) return JSON.parse(ext.text);
        } catch {
          // continue
        }
      }

      // 4. Local Python Bridge fallback
      if (localBridge.bridgeOnline) {
        try {
          if (typeof localBridge.bridgeProxyJson === 'function') {
            return await localBridge.bridgeProxyJson(url, headers);
          }
          const bRes = await localBridge.bridgeCrawl(url, false);
          if (bRes?.content) return JSON.parse(bRes.content);
        } catch {
          // continue
        }
      }

      // 5. Custom Cloudflare Worker Proxy (if configured)
      const customProxy = this.getOptionalKey('customProxy');
      if (customProxy) {
        const sep = customProxy.includes('?') ? '&' : '?';
        const cpRes = await fetch(`${customProxy}${sep}url=${encodeURIComponent(url)}`);
        if (cpRes.ok) return await cpRes.json();
      }

      // 6. Static public CORS fallback (only works when no auth header is required)
      if (!hasCustomHeaders) {
        const proxyRes = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`);
        if (proxyRes.ok) return await proxyRes.json();
      }

      throw directErr;
    }
  }

  /* =========================================================
     1. DOMAIN CONTACT SCRAPER (17-KEY RAPIDAPI POOL)
     ========================================================= */
  async scrapeDomainContacts(domain, onProgress) {
    const cleanDomain = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    let attempt = 0;

    while (true) {
      const key = this.pickRandomKey('contactScraper');
      if (!key) {
        throw new Error('All Contact Scraper API keys are currently exhausted or rate-limited.');
      }

      attempt++;
      if (onProgress) onProgress(`Trying Contact Scraper slot #${attempt}...`);

      try {
        const res = await fetch(
          `${API_VAULT.contactScraper.endpoint}?query=${encodeURIComponent(cleanDomain)}`,
          {
            method: 'GET',
            headers: {
              'X-RapidAPI-Key': key,
              'X-RapidAPI-Host': API_VAULT.contactScraper.host
            }
          }
        );

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const record = json?.data?.[0];
        if (!record) return { domain: cleanDomain, emails: [], phones: [], socials: {} };

        const emails = (record.emails || [])
          .map((e) => (typeof e === 'string' ? e : e.value))
          .filter((e) => e && !e.toLowerCase().includes('john'));

        const phones = (record.phone_numbers || [])
          .map((p) => (typeof p === 'string' ? p : p.value))
          .filter((p) => p && /^\d{10}$/.test(String(p).replace(/\D/g, '')));

        return {
          domain: cleanDomain,
          emails: [...new Set(emails)],
          phones: [...new Set(phones)],
          socials: {
            facebook: record.facebook || null,
            instagram: record.instagram || null,
            linkedin: record.linkedin || null,
            twitter: record.twitter || null
          }
        };
      } catch (err) {
        console.warn(`Contact Scraper key failed (${err.message}). Rotating...`);
        this.markFailed('contactScraper', key);
      }
    }
  }

  /* =========================================================
     2. MULTI-PROVIDER EMAIL VERIFIER (33-KEY FAILOVER POOL)
     ========================================================= */
  async verifyEmail(email, preferredProvider = 'auto', onProgress) {
    const providers =
      preferredProvider === 'auto'
        ? ['abstractEmail', 'hunterEmail', 'rapidEmail']
        : [preferredProvider];

    for (const provider of providers) {
      while (true) {
        const key = this.pickRandomKey(provider);
        if (!key) break;

        if (onProgress) onProgress(`Checking via ${provider}...`);

        try {
          if (provider === 'abstractEmail') {
            const url = `${API_VAULT.abstractEmail.endpoint}?api_key=${key}&email=${encodeURIComponent(email)}`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (data.error) throw new Error(data.error.message || 'Abstract Error');

            const deliv = (data.deliverability || 'UNKNOWN').toUpperCase();
            let status = 'UNKNOWN';
            if (deliv === 'DELIVERABLE') status = 'VALID';
            else if (deliv === 'UNDELIVERABLE') status = 'INVALID';
            else if (deliv === 'RISKY') status = 'RISKY';

            return {
              email: data.email || email,
              status,
              detail: deliv,
              isCatchAll: Boolean(data.is_catchall_email?.value),
              score: data.quality_score ?? 'N/A',
              provider: 'AbstractAPI'
            };
          }

          if (provider === 'hunterEmail') {
            const url = `${API_VAULT.hunterEmail.endpoint}?email=${encodeURIComponent(email)}&api_key=${key}`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            if (json.errors) throw new Error('Hunter Error');

            const d = json.data;
            const rawStatus = (d.status || 'unknown').toUpperCase();
            const status =
              rawStatus === 'VALID'
                ? 'VALID'
                : rawStatus === 'INVALID'
                ? 'INVALID'
                : rawStatus === 'ACCEPT_ALL'
                ? 'RISKY'
                : 'RISKY';

            return {
              email: d.email || email,
              status,
              detail: (d.result || rawStatus).toUpperCase(),
              isCatchAll: Boolean(d.accept_all),
              score: d.score ?? 'N/A',
              provider: 'Hunter.io'
            };
          }

          if (provider === 'rapidEmail') {
            const url = `${API_VAULT.rapidEmail.endpoint}${encodeURIComponent(email)}`;
            const res = await fetch(url, {
              method: 'GET',
              headers: {
                'X-RapidAPI-Key': key,
                'X-RapidAPI-Host': API_VAULT.rapidEmail.host
              }
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            const result = String(data.Result || 'Unknown');
            const status =
              result.toLowerCase() === 'valid'
                ? 'VALID'
                : result.toLowerCase() === 'invalid'
                ? 'INVALID'
                : 'UNKNOWN';

            return {
              email: data.Email || email,
              status,
              detail: result.toUpperCase(),
              isCatchAll: false,
              score: 'N/A',
              provider: 'RapidAPI Validator'
            };
          }
        } catch (err) {
          console.warn(`${provider} key failed (${err.message}). Rotating...`);
          this.markFailed(provider, key);
        }
      }
    }

    throw new Error('All email verification providers/keys exhausted. Try resetting pools in Vault & Settings.');
  }

  /* =========================================================
     3. v4.0 PROSPECTOR: HUNTER DOMAIN SEARCH & EMAIL FINDER
     ========================================================= */
  async hunterDomainSearch(domain, onProgress) {
    const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
    let attempt = 0;

    while (true) {
      const key = this.pickRandomKey('hunterEmail');
      if (!key) {
        throw new Error('All Hunter.io keys are currently exhausted or rate-limited.');
      }

      attempt++;
      if (onProgress) onProgress(`Stage 2: Hunter Domain Search (slot #${attempt})...`);

      try {
        const url = `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(clean)}&limit=50&api_key=${key}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (json.errors) throw new Error(json.errors[0]?.details || 'Hunter Domain Search Error');

        const d = json.data || {};
        const people = (d.emails || []).map((e) => {
          const fullName = [e.first_name, e.last_name].filter(Boolean).join(' ').trim();
          return {
            name: fullName || e.value.split('@')[0],
            firstName: e.first_name || '',
            lastName: e.last_name || '',
            title: e.position || '',
            department: e.department || '',
            seniority: e.seniority || '',
            email: e.value || '',
            confidence: e.confidence ?? 'N/A',
            phone: e.phone_number || '',
            linkedin: e.linkedin || '',
            twitter: e.twitter ? `https://x.com/${e.twitter.replace(/^@/, '')}` : '',
            verificationStatus: e.verification?.status ? e.verification.status.toUpperCase() : '',
            source: 'Hunter Domain Search'
          };
        });

        return {
          domain: d.domain || clean,
          organization: d.organization || '',
          description: d.description || '',
          industry: d.industry || '',
          country: d.country || '',
          city: d.city || '',
          pattern: d.pattern || '',
          acceptAll: Boolean(d.accept_all),
          disposable: Boolean(d.disposable),
          webmail: Boolean(d.webmail),
          socials: {
            linkedin: d.linkedin || null,
            twitter: d.twitter ? `https://x.com/${d.twitter.replace(/^@/, '')}` : null,
            facebook: d.facebook || null,
            instagram: d.instagram || null,
            youtube: d.youtube || null
          },
          people
        };
      } catch (err) {
        console.warn(`Hunter Domain Search key failed (${err.message}). Rotating...`);
        this.markFailed('hunterEmail', key);
      }
    }
  }

  async hunterEmailFinder(domain, firstName, lastName) {
    const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
    while (true) {
      const key = this.pickRandomKey('hunterEmail');
      if (!key) throw new Error('All Hunter.io keys exhausted for Email Finder.');

      try {
        const url =
          `https://api.hunter.io/v2/email-finder?domain=${encodeURIComponent(clean)}` +
          `&first_name=${encodeURIComponent(firstName)}&last_name=${encodeURIComponent(lastName)}&api_key=${key}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (json.errors) throw new Error(json.errors[0]?.details || 'Hunter Finder Error');

        const d = json.data || {};
        return {
          email: d.email || '',
          score: d.score ?? 0,
          position: d.position || '',
          linkedin: d.linkedin_url || '',
          phone: d.phone_number || '',
          status: d.verification?.status ? d.verification.status.toUpperCase() : d.email ? 'FOUND' : 'NOT_FOUND',
          provider: 'Hunter Email Finder'
        };
      } catch (err) {
        console.warn(`Hunter Email Finder key failed (${err.message}). Rotating...`);
        this.markFailed('hunterEmail', key);
      }
    }
  }

  /* =========================================================
     4. v4.0 + v6.0 CORPORATE: CATCH-ALL, MAIL PROVIDER, GLEIF L1+L2, WAYBACK CDX
     ========================================================= */
  async checkCatchAllDomain(domain) {
    const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
    const probe = `osintcheck${Math.floor(100000 + Math.random() * 899999)}fake@${clean}`;
    try {
      const res = await this.verifyEmail(probe, 'auto');
      const isCatchAll = res.isCatchAll || res.status === 'VALID' || res.detail === 'ACCEPT_ALL';
      return {
        domain: clean,
        probeEmail: probe,
        isCatchAll,
        provider: res.provider,
        detail: isCatchAll
          ? 'Catch-All (Accept-All) server detected — treats random addresses as deliverable.'
          : 'Strict mail server — rejects non-existent mailboxes (high verification accuracy).'
      };
    } catch (err) {
      return { domain: clean, probeEmail: probe, isCatchAll: null, detail: err.message };
    }
  }

  async detectMailProvider(domain) {
    const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
    const mxRes = await this.fetchDNSRecord(clean, 'MX');
    const mxHosts = mxRes.answers.map((a) => a.data.toLowerCase());
    const joined = mxHosts.join(' ');

    let provider = 'Custom / Self-Hosted SMTP';
    if (!mxHosts.length) provider = 'No MX Records';
    else if (/google\.com|googlemail\.com|aspmx\.l\.google/.test(joined)) provider = 'Google Workspace (Gmail)';
    else if (/protection\.outlook\.com|mail\.eo\.outlook|microsoft/.test(joined)) provider = 'Microsoft 365 (Exchange Online)';
    else if (/zoho\.(com|in|eu)/.test(joined)) provider = 'Zoho Mail';
    else if (/pphosted\.com|proofpoint/.test(joined)) provider = 'Proofpoint Enterprise Security';
    else if (/mimecast\.com/.test(joined)) provider = 'Mimecast Secure Email';
    else if (/protonmail\.ch|proton\.me/.test(joined)) provider = 'Proton Mail';
    else if (/secureserver\.net/.test(joined)) provider = 'GoDaddy Mail';
    else if (/yahoodns\.net|yahoomail/.test(joined)) provider = 'Yahoo Business Mail';
    else if (/amazonaws\.com/.test(joined)) provider = 'Amazon SES / WorkMail';
    else if (/rediffmailpro\.com/.test(joined)) provider = 'Rediffmail Pro';

    return { domain: clean, provider, mxRecords: mxRes.answers };
  }

  _parseGleifItem(item) {
    if (!item) return null;
    const e = item.attributes?.entity || {};
    const hq = e.headquartersAddress || {};
    const legalAddr = e.legalAddress || {};
    const formatAddr = (a) =>
      [...(a.addressLines || []), a.city, a.region, a.postalCode, a.country].filter(Boolean).join(', ');

    return {
      lei: item.id,
      legalName: e.legalName?.name || 'N/A',
      status: e.status || 'UNKNOWN',
      jurisdiction: e.jurisdiction || 'N/A',
      category: e.category || 'GENERAL',
      registeredAs: e.registeredAs || '',
      hqAddress: formatAddr(hq) || formatAddr(legalAddr) || 'N/A',
      legalAddress: formatAddr(legalAddr) || 'N/A',
      registrationStatus: item.attributes?.registration?.status || 'N/A',
      initialRegistrationDate: item.attributes?.registration?.initialRegistrationDate || '',
      gleifUrl: `https://search.gleif.org/#/record/${item.id}`
    };
  }

  async fetchGLEIFEntity(companyQuery) {
    const q = companyQuery.trim();
    if (!q) return [];
    const isLei = /^[A-Z0-9]{20}$/i.test(q);
    const url = isLei
      ? `https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(q.toUpperCase())}`
      : `https://api.gleif.org/api/v1/lei-records?filter[entity.legalName]=${encodeURIComponent(q)}&page[size]=10`;
    const res = await fetch(url, { headers: { Accept: 'application/vnd.api+json' } });
    if (!res.ok) throw new Error(`GLEIF API error (HTTP ${res.status})`);
    const json = await res.json();
    const list = Array.isArray(json.data) ? json.data : json.data ? [json.data] : [];
    return list.map((item) => this._parseGleifItem(item)).filter(Boolean);
  }

  /**
   * v6.0: GLEIF Level-2 Corporate Ownership Tree ("Who Owns Whom")
   * Fetches Direct Parent, Ultimate Parent, and Direct Subsidiaries/Children for an LEI.
   */
  async fetchGLEIFOwnershipTree(lei) {
    const id = lei.trim().toUpperCase();
    const hdrs = { Accept: 'application/vnd.api+json' };
    const safeGet = async (path) => {
      try {
        const res = await fetch(`https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(id)}${path}`, { headers: hdrs });
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      }
    };

    const [selfJson, directParentJson, ultimateParentJson, childrenJson] = await Promise.all([
      safeGet(''),
      safeGet('/direct-parent'),
      safeGet('/ultimate-parent'),
      safeGet('/direct-children?page[size]=25')
    ]);

    return {
      entity: this._parseGleifItem(selfJson?.data),
      directParent: this._parseGleifItem(directParentJson?.data),
      ultimateParent: this._parseGleifItem(ultimateParentJson?.data),
      directChildren: (childrenJson?.data || []).map((c) => this._parseGleifItem(c)).filter(Boolean)
    };
  }

  /* =========================================================
     v6.0 GOVERNMENT API: US SEC EDGAR (TICKERS + LIVE SUBMISSIONS)
     ========================================================= */
  async searchSECEdgar(query) {
    const q = query.trim().toUpperCase();
    if (!q) throw new Error('Enter a company name, stock ticker, or 10-digit CIK.');
    const secUa = this.getOptionalKey('secUserAgent') || 'TheGopalIntelSuite/6.0 (contact@thegopal.local)';
    const headers = { 'User-Agent': secUa, Accept: 'application/json' };

    if (!this._secTickersCache) {
      const raw = await this._fetchJsonWithFallback('https://www.sec.gov/files/company_tickers.json', headers);
      this._secTickersCache = Object.values(raw || {});
    }

    const matches = this._secTickersCache
      .filter((c) => {
        const cikStr = String(c.cik_str || '').padStart(10, '0');
        return (
          String(c.ticker || '').toUpperCase() === q ||
          cikStr === q.padStart(10, '0') ||
          String(c.title || '').toUpperCase().includes(q)
        );
      })
      .slice(0, 15)
      .map((c) => ({
        cik: String(c.cik_str).padStart(10, '0'),
        ticker: c.ticker,
        title: c.title,
        edgarUrl: `https://www.sec.gov/edgar/browse/?CIK=${String(c.cik_str).padStart(10, '0')}`
      }));

    return matches;
  }

  async fetchSECSubmissions(cik) {
    const padded = String(cik).replace(/\D/g, '').padStart(10, '0');
    const secUa = this.getOptionalKey('secUserAgent') || 'TheGopalIntelSuite/6.0 (contact@thegopal.local)';
    const data = await this._fetchJsonWithFallback(
      `https://data.sec.gov/submissions/CIK${padded}.json`,
      { 'User-Agent': secUa, Accept: 'application/json' }
    );

    const recent = data.filings?.recent || {};
    const forms = recent.form || [];
    const dates = recent.filingDate || [];
    const accNums = recent.accessionNumber || [];
    const primDocs = recent.primaryDocument || [];

    const filings = forms.slice(0, 20).map((form, i) => {
      const accClean = String(accNums[i] || '').replace(/-/g, '');
      const cikInt = String(parseInt(padded, 10));
      return {
        form,
        filingDate: dates[i] || '',
        accessionNumber: accNums[i] || '',
        documentUrl:
          accClean && primDocs[i]
            ? `https://www.sec.gov/Archives/edgar/data/${cikInt}/${accClean}/${primDocs[i]}`
            : `https://www.sec.gov/edgar/browse/?CIK=${padded}`
      };
    });

    const biz = data.addresses?.business || {};
    const address = [biz.street1, biz.street2, biz.city, biz.stateOrCountry, biz.zipCode].filter(Boolean).join(', ');

    return {
      cik: padded,
      name: data.name || 'N/A',
      sic: data.sic || '',
      sicDescription: data.sicDescription || '',
      ein: data.ein || '',
      stateOfIncorporation: data.stateOfIncorporation || '',
      tickers: data.tickers || [],
      exchanges: data.exchanges || [],
      website: data.website || '',
      phone: data.phone || '',
      address,
      formerNames: (data.formerNames || []).map((f) => f.name),
      filings
    };
  }

  /* =========================================================
     v6.0 GOVERNMENT API: UK COMPANIES HOUSE (COMPANIES, OFFICERS & PSCs)
     ========================================================= */
  async searchUKCompaniesHouse(query) {
    const apiKey = this.getOptionalKey('ukCompaniesHouseKey');
    if (!apiKey) {
      throw new Error('Add a free UK Companies House API key in Vault & Settings (plus Chrome Extension or Local Bridge for CORS).');
    }
    const authHeader = { Authorization: `Basic ${btoa(apiKey + ':')}` };
    const url = `https://api.company-information.service.gov.uk/search/companies?q=${encodeURIComponent(query.trim())}&items_per_page=15`;
    const data = await this._fetchJsonWithFallback(url, authHeader);
    return (data.items || []).map((it) => ({
      companyNumber: it.company_number,
      title: it.title,
      status: it.company_status,
      type: it.company_type,
      created: it.date_of_creation || '',
      address: it.address_snippet || '',
      url: `https://find-and-update.company-information.service.gov.uk/company/${it.company_number}`
    }));
  }

  async fetchUKCompanyDetails(companyNumber) {
    const apiKey = this.getOptionalKey('ukCompaniesHouseKey');
    if (!apiKey) throw new Error('UK Companies House API key not configured in Vault & Settings.');
    const authHeader = { Authorization: `Basic ${btoa(apiKey + ':')}` };
    const num = encodeURIComponent(companyNumber.trim());

    const [profile, officersRes, pscRes] = await Promise.all([
      this._fetchJsonWithFallback(`https://api.company-information.service.gov.uk/company/${num}`, authHeader).catch(() => null),
      this._fetchJsonWithFallback(`https://api.company-information.service.gov.uk/company/${num}/officers?items_per_page=30`, authHeader).catch(() => ({ items: [] })),
      this._fetchJsonWithFallback(`https://api.company-information.service.gov.uk/company/${num}/persons-with-significant-control?items_per_page=20`, authHeader).catch(() => ({ items: [] }))
    ]);

    return {
      profile,
      officers: (officersRes?.items || []).map((o) => ({
        name: o.name,
        role: o.officer_role,
        appointedOn: o.appointed_on || '',
        resignedOn: o.resigned_on || '',
        nationality: o.nationality || '',
        occupation: o.occupation || ''
      })),
      pscs: (pscRes?.items || []).map((p) => ({
        name: p.name,
        kind: p.kind,
        nationality: p.nationality || '',
        naturesOfControl: (p.natures_of_control || []).join(', '),
        notifiedOn: p.notified_on || ''
      }))
    };
  }

  /* =========================================================
     v6.0 GOVERNMENT API: OGD INDIA (data.gov.in) MCA RESOURCE API
     ========================================================= */
  async searchDataGovIndia(query, customResourceId = '') {
    const apiKey = this.getOptionalKey('dataGovInKey');
    const resourceId = customResourceId.trim() || this.getOptionalKey('dataGovInResourceId') || '4dbe5667-7b6b-41d7-82af-211562424d9a';
    if (!apiKey) {
      throw new Error('Add your free data.gov.in API key in Vault & Settings, or import any downloaded RoC CSV into the Local Bulk Vault tab.');
    }
    const q = query.trim();
    const isCin = /^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/i.test(q);
    const filterParam = isCin
      ? `filters[CIN]=${encodeURIComponent(q.toUpperCase())}`
      : `filters[CompanyName]=${encodeURIComponent(q)}`;
    const url = `https://api.data.gov.in/resource/${encodeURIComponent(resourceId)}?api-key=${encodeURIComponent(apiKey)}&format=json&limit=25&${filterParam}`;
    const data = await this._fetchJsonWithFallback(url);
    return {
      total: data.total || 0,
      title: data.title || 'OGD India MCA Dataset',
      records: data.records || []
    };
  }

  async fetchWaybackContactPages(domain) {
    const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
    const cdxUrl =
      `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(clean + '/*')}` +
      `&output=json&fl=timestamp,original,statuscode&filter=statuscode:200&collapse=urlkey&limit=150`;

    let rows = null;
    try {
      const r = await fetch(cdxUrl);
      if (r.ok) rows = await r.json();
    } catch {
      const r2 = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(cdxUrl)}`);
      if (r2.ok) rows = await r2.json();
    }

    if (!Array.isArray(rows) || rows.length <= 1) return [];
    const kwRegex = /contact|about|team|people|leader|founder|staff|board|management|imprint|press/i;

    return rows
      .slice(1)
      .filter((r) => kwRegex.test(r[1]))
      .slice(0, 20)
      .map(([ts, orig]) => ({
        timestamp: ts,
        date: `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`,
        originalUrl: orig,
        archiveUrl: `https://web.archive.org/web/${ts}/${orig}`
      }));
  }

  /* =========================================================
     5. v4.0 OPTIONAL B2B & LIVE SEARCH SLOTS (SERPER, TOMBA, PROSPEO)
     ========================================================= */
  async searchSerperLinkedIn(company, roleQuery = '') {
    const apiKey = this.getOptionalKey('serper');
    if (!apiKey) {
      throw new Error('Add a free Serper.dev API key in Vault & Settings to run live in-app LinkedIn search.');
    }

    const q = roleQuery
      ? `site:linkedin.com/in "${company}" (${roleQuery})`
      : `site:linkedin.com/in "${company}"`;

    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q, num: 20 })
    });

    if (!res.ok) throw new Error(`Serper API error (HTTP ${res.status})`);
    const data = await res.json();

    return (data.organic || [])
      .filter((item) => /linkedin\.com\/in\//i.test(item.link || ''))
      .map((item) => {
        const cleanTitle = (item.title || '').replace(/\s*\|\s*LinkedIn$/i, '');
        const parts = cleanTitle.split(/\s*[-–—]\s*/);
        return {
          name: (parts[0] || '').trim(),
          title: (parts[1] || item.snippet?.slice(0, 70) || '').trim(),
          company: (parts[2] || company).trim(),
          linkedin: item.link.split('?')[0],
          email: '',
          phone: '',
          source: 'Serper Live X-Ray'
        };
      });
  }

  async searchTombaDomain(domain) {
    const key = this.getOptionalKey('tombaKey');
    const secret = this.getOptionalKey('tombaSecret');
    if (!key || !secret) return null;

    const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const res = await fetch(`https://api.tomba.io/v1/domain-search?domain=${encodeURIComponent(clean)}`, {
      headers: { 'X-Tomba-Key': key, 'X-Tomba-Secret': secret }
    });
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data?.emails || []).map((e) => ({
      name: [e.first_name, e.last_name].filter(Boolean).join(' ') || e.email.split('@')[0],
      title: e.position || '',
      department: e.department || '',
      email: e.email || '',
      phone: e.phone_number || '',
      linkedin: e.linkedin || '',
      source: 'Tomba.io'
    }));
  }

  async findProspeoEmail(fullName, domain) {
    const key = this.getOptionalKey('prospeo');
    if (!key) return null;
    const res = await fetch('https://api.prospeo.io/email-finder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-KEY': key },
      body: JSON.stringify({ full_name: fullName, company: domain })
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json.error || !json.response?.email) return null;
    return {
      email: json.response.email,
      status: (json.response.email_status || 'FOUND').toUpperCase(),
      provider: 'Prospeo'
    };
  }

  /* =========================================================
     6. v5.0 FREE API: HUDSON ROCK CAVALIER INFOSTEALER INTEL
     ========================================================= */
  async checkHudsonRockEmail(email) {
    const clean = email.trim().toLowerCase();
    const url = `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-email?email=${encodeURIComponent(clean)}`;
    const data = await this._fetchJsonWithFallback(url);
    return {
      query: clean,
      message: data.message || '',
      stealers: Array.isArray(data.stealers) ? data.stealers : [],
      totalCorporateServices: data.total_corporate_services || 0,
      totalUserServices: data.total_user_services || 0
    };
  }

  async checkHudsonRockDomain(domain) {
    const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
    const url = `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-domain?domain=${encodeURIComponent(clean)}`;
    const data = await this._fetchJsonWithFallback(url);
    return {
      domain: clean,
      message: data.message || '',
      employees: data.employees || 0,
      users: data.users || 0,
      thirdParties: data.third_parties || 0,
      employeesUrls: data.data?.employees_urls || [],
      clientsUrls: data.data?.clients_urls || [],
      stealerFamilies: data.stealerFamilies || {},
      stats: data.stats || {}
    };
  }

  /* =========================================================
     7. v5.0 FREE API: 10-LIST DNSBL IP BLACKLIST CHECKER (GOOGLE DoH)
     ========================================================= */
  async checkDNSBL(ip) {
    const clean = ip.trim();
    if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(clean)) {
      throw new Error('DNSBL check requires a valid IPv4 address.');
    }
    const reversed = clean.split('.').reverse().join('.');
    const rbls = [
      { zone: 'zen.spamhaus.org', name: 'Spamhaus ZEN' },
      { zone: 'bl.spamcop.net', name: 'SpamCop' },
      { zone: 'b.barracudacentral.org', name: 'Barracuda RBL' },
      { zone: 'cbl.abuseat.org', name: 'Composite Blocking List (CBL)' },
      { zone: 'dnsbl.sorbs.net', name: 'SORBS Aggregate' },
      { zone: 'dnsbl-1.uceprotect.net', name: 'UCEPROTECT Level 1' },
      { zone: 'psbl.surriel.com', name: 'Passive Spam Block List' },
      { zone: 'all.s5h.net', name: 'S5H All-in-One' },
      { zone: 'bl.mailspike.net', name: 'Mailspike BL' },
      { zone: 'spam.dnsbl.anonmails.de', name: 'AnonMails DNSBL' }
    ];

    const checks = await Promise.all(
      rbls.map(async (rbl) => {
        try {
          const r = await this.fetchDNSRecord(`${reversed}.${rbl.zone}`, 'A');
          if (r.status === 0 && r.answers.length > 0) {
            const codes = r.answers.map((a) => a.data);
            const isResolverBlocked = codes.every((c) => c.startsWith('127.255.255.'));
            return {
              ...rbl,
              status: isResolverBlocked ? 'QUERY_BLOCKED' : 'LISTED',
              codes
            };
          }
          return { ...rbl, status: 'CLEAN', codes: [] };
        } catch {
          return { ...rbl, status: 'ERROR', codes: [] };
        }
      })
    );

    return {
      ip: clean,
      listedCount: checks.filter((c) => c.status === 'LISTED').length,
      totalChecked: checks.length,
      checks
    };
  }

  /* =========================================================
     8. v5.0 FREE API: ABUSE.CH URLHAUS & OPTIONAL ALIENVAULT OTX
     ========================================================= */
  async checkUrlhaus(hostOrUrl) {
    const clean = hostOrUrl.trim();
    const isUrl = /^https?:\/\//i.test(clean);
    const endpoint = isUrl ? 'https://urlhaus-api.abuse.ch/v1/url/' : 'https://urlhaus-api.abuse.ch/v1/host/';
    const bodyKey = isUrl ? 'url' : 'host';

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `${bodyKey}=${encodeURIComponent(clean)}`
    });
    if (!res.ok) throw new Error(`URLhaus API error (HTTP ${res.status})`);
    return res.json();
  }

  async checkAlienVaultOTX(indicator, type = 'domain') {
    const key = this.getOptionalKey('otx');
    if (!key) return null;
    const section = type === 'ip' ? 'IPv4' : 'domain';
    const res = await fetch(`https://otx.alienvault.com/api/v1/indicators/${section}/${encodeURIComponent(indicator)}/general`, {
      headers: { 'X-OTX-API-KEY': key }
    });
    if (!res.ok) return null;
    return res.json();
  }

  /* =========================================================
     9. v5.0 FREE API: RAZORPAY INDIAN IFSC BANK LOOKUP
     ========================================================= */
  async lookupIFSC(ifscCode) {
    const code = ifscCode.trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(code)) {
      throw new Error('Invalid IFSC format (expected 11 chars: 4 letters + 0 + 6 alphanumeric, e.g., SBIN0000300).');
    }
    const res = await fetch(`https://ifsc.razorpay.com/${encodeURIComponent(code)}`);
    if (res.status === 404) throw new Error(`IFSC code "${code}" not found in RBI registry.`);
    if (!res.ok) throw new Error(`Razorpay IFSC API error (HTTP ${res.status})`);
    return res.json();
  }

  /* =========================================================
     10. v5.0 FREE API: MEMPOOL.SPACE BITCOIN WALLET & TX TRACER
     ========================================================= */
  async fetchBitcoinWallet(address) {
    const clean = address.trim();
    const [infoRes, txsRes, utxoRes] = await Promise.all([
      fetch(`https://mempool.space/api/address/${encodeURIComponent(clean)}`),
      fetch(`https://mempool.space/api/address/${encodeURIComponent(clean)}/txs`),
      fetch(`https://mempool.space/api/address/${encodeURIComponent(clean)}/utxo`)
    ]);

    if (!infoRes.ok) throw new Error(`Invalid Bitcoin address or Mempool.space error (HTTP ${infoRes.status})`);
    const info = await infoRes.json();
    const txs = txsRes.ok ? await txsRes.json() : [];
    const utxos = utxoRes.ok ? await utxoRes.json() : [];

    const cs = info.chain_stats || {};
    const ms = info.mempool_stats || {};
    const totalReceivedSats = (cs.funded_txo_sum || 0) + (ms.funded_txo_sum || 0);
    const totalSpentSats = (cs.spent_txo_sum || 0) + (ms.spent_txo_sum || 0);
    const balanceSats = totalReceivedSats - totalSpentSats;

    return {
      address: clean,
      balanceBtc: balanceSats / 1e8,
      totalReceivedBtc: totalReceivedSats / 1e8,
      totalSpentBtc: totalSpentSats / 1e8,
      txCount: (cs.tx_count || 0) + (ms.tx_count || 0),
      utxoCount: Array.isArray(utxos) ? utxos.length : 0,
      txs: Array.isArray(txs) ? txs.slice(0, 25) : []
    };
  }

  /* =========================================================
     11. v6.0 DUAL GEOCODER (PHOTON + NOMINATIM) & OSM OVERPASS
     ========================================================= */
  async geocodeNominatim(query) {
    const q = query.trim();
    if (!q) throw new Error('Enter a location name or address.');

    // Priority 1: Komoot Photon (OpenStreetMap, fast, CORS-friendly, no key)
    try {
      const pRes = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5`);
      if (pRes.ok) {
        const pData = await pRes.json();
        const feats = pData.features || [];
        if (feats.length) {
          return feats.map((f) => {
            const p = f.properties || {};
            const nameParts = [p.name, p.street, p.city || p.locality, p.state, p.country].filter(Boolean);
            return {
              lat: String(f.geometry.coordinates[1]),
              lon: String(f.geometry.coordinates[0]),
              display_name: nameParts.join(', ') || q
            };
          });
        }
      }
    } catch {
      // Fall back to Nominatim
    }

    // Priority 2: OSM Nominatim fallback
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) throw new Error(`Geocoder search failed (HTTP ${res.status})`);
    return res.json();
  }

  async reverseGeocodeNominatim(lat, lon) {
    // Priority 1: Komoot Photon Reverse
    try {
      const pRes = await fetch(`https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
      if (pRes.ok) {
        const pData = await pRes.json();
        const f = pData.features?.[0];
        if (f?.properties) {
          const p = f.properties;
          const display = [p.name, p.housenumber, p.street, p.district, p.city, p.state, p.postcode, p.country]
            .filter(Boolean)
            .join(', ');
          if (display) return { display_name: display, properties: p, source: 'Photon' };
        }
      }
    } catch {
      // Fall back to Nominatim
    }

    // Priority 2: Nominatim Reverse
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) throw new Error(`Reverse geocode failed (HTTP ${res.status})`);
    return res.json();
  }

  async searchOverpassLandmarks(lat, lon, radiusMeters = 500, category = 'amenity', value = 'fuel') {
    const r = Math.min(Math.max(Number(radiusMeters) || 500, 50), 5000);
    const tagFilter = value === '*' ? `["${category}"]` : `["${category}"="${value}"]`;
    const ql = `[out:json][timeout:20];(node${tagFilter}(around:${r},${lat},${lon});way${tagFilter}(around:${r},${lat},${lon}););out center 60;`;

    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(ql)}`
    });
    if (!res.ok) throw new Error(`Overpass API error or busy (HTTP ${res.status})`);
    const data = await res.json();

    return (data.elements || [])
      .map((el) => ({
        id: el.id,
        type: el.type,
        lat: el.lat ?? el.center?.lat,
        lon: el.lon ?? el.center?.lon,
        name: el.tags?.name || el.tags?.brand || el.tags?.operator || `${category}:${value}`,
        tags: el.tags || {}
      }))
      .filter((el) => Number.isFinite(el.lat) && Number.isFinite(el.lon));
  }

  /* =========================================================
     12. v5.0 FREE API: WIKIDATA / WIKIPEDIA & OPENSANCTIONS
     ========================================================= */
  async searchWikidataCompany(query) {
    const q = query.trim();
    if (!q) return [];
    const url =
      `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(q)}` +
      `&language=en&limit=6&format=json&origin=*`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Wikidata API error (HTTP ${res.status})`);
    const json = await res.json();
    return (json.search || []).map((item) => ({
      id: item.id,
      label: item.label || '',
      description: item.description || '',
      url: `https://www.wikidata.org/wiki/${item.id}`
    }));
  }

  async searchOpenSanctions(query) {
    const q = query.trim();
    if (!q) throw new Error('Enter a person or organization name.');

    const yenteUrl = this.getOptionalKey('yenteUrl');
    const osApiKey = this.getOptionalKey('opensanctionsKey');

    if (yenteUrl) {
      const base = yenteUrl.replace(/\/+$/, '');
      const res = await fetch(`${base}/search/default?q=${encodeURIComponent(q)}&limit=15`);
      if (res.ok) {
        const data = await res.json();
        return { source: 'Local Yente Engine', results: data.results || [], total: data.total?.value || 0 };
      }
    }

    if (osApiKey) {
      const res = await fetch(`https://api.opensanctions.org/search/default?q=${encodeURIComponent(q)}&limit=15`, {
        headers: { Authorization: `ApiKey ${osApiKey}` }
      });
      if (res.ok) {
        const data = await res.json();
        return { source: 'OpenSanctions API', results: data.results || [], total: data.total?.value || 0 };
      }
    }

    return {
      source: 'Public Portal Pivots',
      results: [],
      total: 0,
      needsKeyOrYente: true,
      portalUrls: {
        openSanctions: `https://www.opensanctions.org/search/?q=${encodeURIComponent(q)}`,
        ofacSdn: `https://sanctionssearch.ofac.treas.gov/`,
        unSanctions: `https://www.google.com/search?q=${encodeURIComponent(`site:un.org "${q}" sanctions`)}`,
        interpolRed: `https://www.interpol.int/How-we-work/Notices/Red-Notices/View-Red-Notices`,
        sebiDebarred: `https://www.google.com/search?q=${encodeURIComponent(`site:sebi.gov.in "${q}"`)}`
      }
    };
  }

  /* =========================================================
     13. LIVE DNS OVER HTTPS (GOOGLE DoH) & EMAIL SECURITY AUDIT
     ========================================================= */
  async fetchDNSRecord(name, type = 'A') {
    const res = await fetch(
      `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`
    );
    if (!res.ok) return { status: -1, answers: [] };
    const data = await res.json();
    return {
      status: data.Status,
      ad: Boolean(data.AD),
      answers: (data.Answer || []).map((a) => ({
        name: a.name,
        ttl: a.TTL,
        data: a.data
      }))
    };
  }

  async fetchDNS(domain, types = ['A', 'AAAA', 'MX', 'TXT', 'NS', 'CAA']) {
    const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const results = {};

    await Promise.all(
      types.map(async (type) => {
        try {
          const r = await this.fetchDNSRecord(clean, type);
          results[type] = r.answers;
        } catch {
          results[type] = [];
        }
      })
    );
    return results;
  }

  async auditEmailSecurity(domain) {
    const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const dkimSelectors = ['default', 'google', 'selector1', 'selector2', 'k1', 'mail', 'dkim', 's1', 's2'];

    const [txtRes, dmarcRes, caaRes, mxRes, ...dkimResults] = await Promise.all([
      this.fetchDNSRecord(clean, 'TXT'),
      this.fetchDNSRecord(`_dmarc.${clean}`, 'TXT'),
      this.fetchDNSRecord(clean, 'CAA'),
      this.fetchDNSRecord(clean, 'MX'),
      ...dkimSelectors.map(async (sel) => {
        const r = await this.fetchDNSRecord(`${sel}._domainkey.${clean}`, 'TXT');
        return { selector: sel, found: r.answers.length > 0, records: r.answers };
      })
    ]);

    const spfRecord =
      txtRes.answers.map((a) => a.data.replace(/^"|"$/g, '')).find((s) => s.toLowerCase().startsWith('v=spf1')) || null;
    const dmarcRecord =
      dmarcRes.answers.map((a) => a.data.replace(/^"|"$/g, '')).find((s) => s.toLowerCase().startsWith('v=dmarc1')) || null;
    const foundDkim = dkimResults.filter((d) => d.found);
    const hasCAA = caaRes.answers.length > 0;
    const dnssec = txtRes.ad || mxRes.ad;

    let score = 0;
    const findings = [];

    if (!spfRecord) {
      findings.push({ area: 'SPF', severity: 'High', msg: 'Missing SPF record — domain is vulnerable to direct email spoofing.' });
    } else if (spfRecord.includes('-all')) {
      score += 35;
      findings.push({ area: 'SPF', severity: 'Pass', msg: 'Strict SPF hard-fail policy (-all) configured.' });
    } else if (spfRecord.includes('~all')) {
      score += 25;
      findings.push({ area: 'SPF', severity: 'Medium', msg: 'SPF uses soft-fail (~all). Consider upgrading to -all.' });
    } else {
      score += 10;
      findings.push({ area: 'SPF', severity: 'High', msg: 'SPF record uses weak/neutral qualifier (+all or ?all).' });
    }

    if (!dmarcRecord) {
      findings.push({ area: 'DMARC', severity: 'High', msg: 'No DMARC record at _dmarc.' + clean });
    } else if (/p=reject/i.test(dmarcRecord)) {
      score += 40;
      findings.push({ area: 'DMARC', severity: 'Pass', msg: 'Strong DMARC enforcement policy (p=reject) active.' });
    } else if (/p=quarantine/i.test(dmarcRecord)) {
      score += 30;
      findings.push({ area: 'DMARC', severity: 'Low', msg: 'DMARC policy is p=quarantine. Upgrade to p=reject for maximum protection.' });
    } else {
      score += 12;
      findings.push({ area: 'DMARC', severity: 'Medium', msg: 'DMARC is in monitoring-only mode (p=none) — spoofed emails are not blocked.' });
    }

    if (foundDkim.length > 0) {
      score += 15;
      findings.push({ area: 'DKIM', severity: 'Pass', msg: `Detected DKIM selector(s): ${foundDkim.map((d) => d.selector).join(', ')}` });
    } else {
      findings.push({ area: 'DKIM', severity: 'Low', msg: 'No common DKIM selectors detected (domain may use a custom selector).' });
    }

    if (hasCAA) {
      score += 5;
      findings.push({ area: 'CAA', severity: 'Pass', msg: `${caaRes.answers.length} CAA certificate authority restriction(s) set.` });
    } else {
      findings.push({ area: 'CAA', severity: 'Low', msg: 'No CAA records found (any CA can issue certificates for this domain).' });
    }

    if (dnssec) {
      score += 5;
      findings.push({ area: 'DNSSEC', severity: 'Pass', msg: 'DNSSEC validation bit (AD) is enabled.' });
    } else {
      findings.push({ area: 'DNSSEC', severity: 'Low', msg: 'DNSSEC not validated via Google DoH.' });
    }

    let grade = 'F';
    if (score >= 95) grade = 'A+';
    else if (score >= 85) grade = 'A';
    else if (score >= 70) grade = 'B';
    else if (score >= 55) grade = 'C';
    else if (score >= 35) grade = 'D';

    return {
      domain: clean,
      score,
      grade,
      spfRecord,
      dmarcRecord,
      foundDkim,
      caaRecords: caaRes.answers,
      mxRecords: mxRes.answers,
      dnssec,
      findings
    };
  }

  /* =========================================================
     14. SHODAN INTERNETDB & RIPESTAT BGP/ABUSE
     ========================================================= */
  async fetchShodanInternetDB(ip) {
    const clean = ip.trim();
    const res = await fetch(`https://internetdb.shodan.io/${encodeURIComponent(clean)}`);
    if (res.status === 404) {
      return { ip: clean, ports: [], hostnames: [], cpes: [], tags: [], vulns: [], notFound: true };
    }
    if (!res.ok) throw new Error(`Shodan InternetDB error (HTTP ${res.status})`);
    return res.json();
  }

  async fetchRIPEstat(ip) {
    const clean = ip.trim();
    const [prefixRes, abuseRes] = await Promise.all([
      fetch(`https://stat.ripe.net/data/prefix-overview/data.json?resource=${encodeURIComponent(clean)}`).then((r) => r.json()).catch(() => null),
      fetch(`https://stat.ripe.net/data/abuse-contact-finder/data.json?resource=${encodeURIComponent(clean)}`).then((r) => r.json()).catch(() => null)
    ]);

    return {
      ip: clean,
      prefix: prefixRes?.data?.resource || 'N/A',
      announced: prefixRes?.data?.announced ?? false,
      asns: prefixRes?.data?.asns || [],
      abuseContacts: abuseRes?.data?.abuse_contacts || [],
      authoritativeRegistry: abuseRes?.data?.authoritative_registry || 'N/A'
    };
  }

  /* =========================================================
     15. XPOSEDORNOT & HIBP PWNED PASSWORDS
     ========================================================= */
  async checkEmailBreaches(email) {
    const clean = email.trim().toLowerCase();
    const res = await fetch(`https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(clean)}`);

    if (res.status === 404) {
      return { email: clean, breached: false, breachCount: 0, breaches: [], risk: null };
    }
    if (!res.ok) throw new Error(`XposedOrNot API error (HTTP ${res.status})`);
    const data = await res.json();

    if (data.Error === 'Not found' || !data.ExposedBreaches?.breaches_details?.length) {
      return { email: clean, breached: false, breachCount: 0, breaches: [], risk: null };
    }

    const details = data.ExposedBreaches.breaches_details || [];
    const risk = data.BreachMetrics?.risk?.[0] || null;
    const pasteCount = data.PastesSummary?.cnt || 0;

    return {
      email: clean,
      breached: true,
      breachCount: details.length,
      pasteCount,
      risk,
      breaches: details.map((b) => ({
        name: b.breach,
        domain: b.domain || 'N/A',
        date: b.xposed_date || 'Unknown',
        records: b.xposed_records || 0,
        dataClasses: b.xposed_data || 'Unknown',
        industry: b.industry || 'General',
        passwordRisk: b.password_risk || 'Unknown',
        description: b.details || ''
      }))
    };
  }

  async checkPasswordPwned(password) {
    const sha1 = await cryptoUtils.sha1(password);
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);

    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`);
    if (!res.ok) throw new Error(`HIBP Range API error (HTTP ${res.status})`);
    const text = await res.text();
    const lines = text.split('\n');

    for (const line of lines) {
      const [hashSuffix, countStr] = line.trim().split(':');
      if (hashSuffix === suffix) {
        return { pwned: true, count: parseInt(countStr, 10) || 1, hashPrefix: prefix };
      }
    }
    return { pwned: false, count: 0, hashPrefix: prefix };
  }

  /* =========================================================
     16. GITHUB, GRAVATAR, RDAP, SUBDOMAINS, GEOIP & WAYBACK
     ========================================================= */
  async checkGravatar(email) {
    const clean = email.trim().toLowerCase();
    const sha256 = await cryptoUtils.sha256(clean);
    const avatarUrl = `https://www.gravatar.com/avatar/${sha256}?d=404&s=160`;
    let hasAvatar = false;
    try {
      const res = await fetch(avatarUrl);
      hasAvatar = res.ok;
    } catch {
      hasAvatar = false;
    }
    return { email: clean, sha256, hasAvatar, avatarUrl, profileUrl: `https://gravatar.com/${sha256}` };
  }

  async searchGitHubByEmail(email) {
    const clean = email.trim();
    const res = await fetch(`https://api.github.com/search/users?q=${encodeURIComponent(clean)}+in:email`);
    if (!res.ok) throw new Error(`GitHub API rate limit or error (HTTP ${res.status})`);
    const data = await res.json();
    return data.items || [];
  }

  async fetchGitHubProfile(username) {
    const clean = username.trim().replace(/^@/, '');
    const [profileRes, eventsRes] = await Promise.all([
      fetch(`https://api.github.com/users/${encodeURIComponent(clean)}`),
      fetch(`https://api.github.com/users/${encodeURIComponent(clean)}/events/public?per_page=30`)
    ]);
    if (!profileRes.ok) throw new Error(`GitHub user "${clean}" not found (HTTP ${profileRes.status})`);
    const profile = await profileRes.json();
    const events = eventsRes.ok ? await eventsRes.json() : [];

    const commitEmails = new Set();
    if (Array.isArray(events)) {
      events.forEach((ev) => {
        if (ev.type === 'PushEvent' && Array.isArray(ev.payload?.commits)) {
          ev.payload.commits.forEach((c) => {
            if (c.author?.email && !c.author.email.includes('users.noreply.github.com')) {
              commitEmails.add(c.author.email);
            }
          });
        }
      });
    }

    return {
      login: profile.login,
      name: profile.name,
      bio: profile.bio,
      company: profile.company,
      location: profile.location,
      email: profile.email,
      blog: profile.blog,
      avatar: profile.avatar_url,
      publicRepos: profile.public_repos,
      followers: profile.followers,
      createdAt: profile.created_at,
      url: profile.html_url,
      commitEmails: [...commitEmails]
    };
  }

  async fetchRDAP(domain) {
    const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(clean)}`);
    if (!res.ok) throw new Error(`RDAP lookup unavailable for ${clean} (HTTP ${res.status})`);
    return res.json();
  }

  async fetchSubdomains(domain) {
    const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const res = await fetch(`https://crt.sh/?q=%25.${encodeURIComponent(clean)}&output=json`);
    if (!res.ok) throw new Error('crt.sh rate-limited or unavailable');
    const data = await res.json();
    const set = new Set();
    data.forEach((entry) => {
      if (entry.name_value) {
        entry.name_value.split('\n').forEach((sub) => {
          const s = sub.trim().toLowerCase().replace(/^\*\./, '');
          if (s.endsWith(clean.toLowerCase())) set.add(s);
        });
      }
    });
    return [...set].sort();
  }

  async lookupIP(ipOrEmpty = '') {
    const target = ipOrEmpty.trim();
    try {
      const url = target ? `https://ipwho.is/${encodeURIComponent(target)}` : 'https://ipwho.is/';
      const res = await fetch(url);
      const data = await res.json();
      if (data.success === false) throw new Error(data.message || 'Invalid IP');
      return {
        ip: data.ip,
        type: data.type,
        country: data.country,
        region: data.region,
        city: data.city,
        isp: data.connection?.isp || 'N/A',
        org: data.connection?.org || 'N/A',
        asn: data.connection?.asn ? `AS${data.connection.asn}` : 'N/A',
        timezone: data.timezone?.id || 'N/A',
        lat: data.latitude,
        lon: data.longitude
      };
    } catch {
      const url = target ? `https://ipapi.co/${encodeURIComponent(target)}/json/` : 'https://ipapi.co/json/';
      const res = await fetch(url);
      const d = await res.json();
      if (d.error) throw new Error(d.reason || 'IP Lookup Failed');
      return {
        ip: d.ip,
        type: d.version || 'IPv4',
        country: d.country_name,
        region: d.region,
        city: d.city,
        isp: d.org || 'N/A',
        org: d.org || 'N/A',
        asn: d.asn || 'N/A',
        timezone: d.timezone || 'N/A',
        lat: d.latitude,
        lon: d.longitude
      };
    }
  }

  async checkWayback(targetUrl) {
    const clean = targetUrl.trim();
    const res = await fetch(`https://archive.org/wayback/available?url=${encodeURIComponent(clean)}`);
    if (!res.ok) throw new Error('Wayback API unreachable');
    const data = await res.json();
    return data?.archived_snapshots?.closest || null;
  }
}

export const apiManager = new ApiManager();