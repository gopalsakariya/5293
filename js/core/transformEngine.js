import { apiManager } from './apiManager.js';
import { deepCrawlWebsite } from './webCrawler.js';
import { generateEmailCandidates } from './peopleEngine.js';
import { localBridge } from './localBridge.js';
import { storage } from './storage.js';

/**
 * Browser-Native Maltego Transform & Machine Engine (v6.0)
 * Runs 25+ Atomic Entity Transforms and 5 Automated Multi-Hop Machines
 * directly inside your browser (and auto-unlocks Local Python CLI Transforms when bridge.py is online).
 */

function addNodeAndLink(parentId, childId, childLabel, childType, edgeLabel, meta = {}) {
  const cId = String(childId || '').trim();
  if (!cId || cId === parentId) return 0;
  storage.addGraphEntity(cId, childLabel || cId, childType, meta);
  storage.addGraphLink(parentId, cId, edgeLabel);
  return 1;
}

export const TRANSFORMS = [
  /* ===================== DOMAIN & SUBDOMAIN TRANSFORMS ===================== */
  {
    id: 'dom_to_dns',
    label: 'To DNS Infrastructure (A / MX / NS)',
    icon: 'fa-server',
    types: ['domain', 'subdomain'],
    desc: 'Resolves IPv4 A records, Mail Servers (MX), and Nameservers (NS) via Google DoH.',
    async run(node) {
      const dns = await apiManager.fetchDNS(node.id, ['A', 'MX', 'NS']);
      let count = 0;
      (dns.A || []).forEach((r) => {
        if (/^(\d{1,3}\.){3}\d{1,3}$/.test(r.data)) {
          count += addNodeAndLink(node.id, r.data, r.data, 'ip', 'RESOLVES_TO');
        }
      });
      (dns.MX || []).forEach((r) => {
        const host = r.data.split(' ').pop().replace(/\.$/, '');
        if (host) count += addNodeAndLink(node.id, host, host, 'subdomain', 'MX_HOST');
      });
      (dns.NS || []).forEach((r) => {
        const host = r.data.replace(/\.$/, '');
        if (host) count += addNodeAndLink(node.id, host, host, 'subdomain', 'NS_HOST');
      });
      return `Added ${count} DNS infrastructure node(s).`;
    }
  },
  {
    id: 'dom_to_subdomains',
    label: 'To Subdomains (crt.sh CT Logs)',
    icon: 'fa-sitemap',
    types: ['domain'],
    desc: 'Discovers passive subdomains from Certificate Transparency logs (top 20).',
    async run(node) {
      const subs = await apiManager.fetchSubdomains(node.id);
      let count = 0;
      subs.slice(0, 20).forEach((s) => {
        count += addNodeAndLink(node.id, s, s, 'subdomain', 'SUBDOMAIN');
      });
      return `Spawned ${count} of ${subs.length} subdomain(s).`;
    }
  },
  {
    id: 'dom_to_crawl',
    label: 'To Website Contacts & Team (Direct Crawl)',
    icon: 'fa-spider',
    types: ['domain'],
    desc: 'Crawls live site directly for emails, phones, social channels, and staff cards.',
    async run(node) {
      const crawl = await deepCrawlWebsite(node.id);
      let count = 0;
      (crawl.emails || []).slice(0, 15).forEach((em) => {
        count += addNodeAndLink(node.id, em, em, 'email', 'SITE_EMAIL');
      });
      (crawl.phones || []).slice(0, 10).forEach((ph) => {
        count += addNodeAndLink(node.id, ph, ph, 'phone', 'SITE_PHONE');
      });
      (crawl.people || []).slice(0, 15).forEach((p) => {
        const pid = p.linkedin || p.email || p.name;
        count += addNodeAndLink(node.id, pid, `${p.name}${p.title ? ` (${p.title})` : ''}`, 'person', 'TEAM_MEMBER');
        if (p.email) addNodeAndLink(pid, p.email, p.email, 'email', 'EMAIL');
      });
      return `Direct crawl added ${count} contact/team node(s) from ${crawl.pagesCrawled.length} page(s).`;
    }
  },
  {
    id: 'dom_to_hunter',
    label: 'To Employees & Work Emails (Hunter 13-Key)',
    icon: 'fa-user-tie',
    types: ['domain'],
    desc: 'Queries Hunter Domain Search for employees, titles, and verified corporate emails.',
    async run(node) {
      const h = await apiManager.hunterDomainSearch(node.id);
      let count = 0;
      if (h.organization) {
        count += addNodeAndLink(node.id, `org:${h.organization}`, h.organization, 'company', 'OWNED_BY');
      }
      (h.people || []).slice(0, 20).forEach((p) => {
        const pid = p.linkedin || `person:${p.name}`;
        count += addNodeAndLink(node.id, pid, `${p.name}${p.title ? ` (${p.title})` : ''}`, 'person', 'EMPLOYEE');
        if (p.email) addNodeAndLink(pid, p.email, p.email, 'email', 'WORK_EMAIL');
      });
      return `Hunter spawned ${count} employee/org node(s) (Pattern: ${h.pattern || 'N/A'}).`;
    }
  },
  {
    id: 'dom_to_hudsonrock',
    label: 'To Infostealer Exposure (Hudson Rock)',
    icon: 'fa-biohazard',
    types: ['domain'],
    desc: 'Checks corporate infostealer compromises and targeted internal employee portals.',
    async run(node) {
      const hr = await apiManager.checkHudsonRockDomain(node.id);
      let count = 0;
      if (hr.employees > 0 || hr.users > 0) {
        const statId = `stealer:${node.id}`;
        count += addNodeAndLink(
          node.id,
          statId,
          `Stealers: ${hr.employees} Emp / ${hr.users} Users`,
          'breach',
          'COMPROMISED_BY'
        );
      }
      (hr.employeesUrls || []).slice(0, 8).forEach((u) => {
        const rawUrl = typeof u === 'string' ? u : u.url;
        if (rawUrl) count += addNodeAndLink(node.id, rawUrl, rawUrl.slice(0, 40), 'subdomain', 'EXPOSED_PORTAL');
      });
      return `Hudson Rock found ${hr.employees} compromised employees & ${hr.users} users.`;
    }
  },
  {
    id: 'dom_to_gleif',
    label: 'To Legal Entity & Parent Tree (GLEIF)',
    icon: 'fa-landmark',
    types: ['domain', 'company'],
    desc: 'Finds official LEI legal entities and maps Direct/Ultimate Parent companies.',
    async run(node) {
      const cleanName = node.type === 'domain' ? node.id.split('.')[0] : node.label.replace(/^org:/i, '');
      const entities = await apiManager.fetchGLEIFEntity(cleanName);
      if (!entities.length) return 'No matching GLEIF legal entities found.';
      let count = 0;
      const top = entities[0];
      const leiId = `LEI:${top.lei}`;
      count += addNodeAndLink(node.id, leiId, `${top.legalName} (${top.jurisdiction})`, 'company', 'LEGAL_ENTITY', top);
      const tree = await apiManager.fetchGLEIFOwnershipTree(top.lei);
      if (tree.directParent) {
        const dpId = `LEI:${tree.directParent.lei}`;
        count += addNodeAndLink(leiId, dpId, `${tree.directParent.legalName} (${tree.directParent.jurisdiction})`, 'company', 'DIRECT_PARENT', tree.directParent);
      }
      if (tree.ultimateParent && tree.ultimateParent.lei !== tree.directParent?.lei) {
        const upId = `LEI:${tree.ultimateParent.lei}`;
        count += addNodeAndLink(leiId, upId, `${tree.ultimateParent.legalName} (${tree.ultimateParent.jurisdiction})`, 'company', 'ULTIMATE_PARENT', tree.ultimateParent);
      }
      (tree.directChildren || []).slice(0, 12).forEach((ch) => {
        const chId = `LEI:${ch.lei}`;
        count += addNodeAndLink(leiId, chId, `${ch.legalName} (${ch.jurisdiction})`, 'company', 'SUBSIDIARY', ch);
      });
      return `Mapped GLEIF legal entity & ${count} corporate ownership node(s).`;
    }
  },
  {
    id: 'dom_to_rdap',
    label: 'To RDAP Nameservers & Registrar',
    icon: 'fa-id-card',
    types: ['domain'],
    desc: 'Extracts official nameservers and domain registrar via RDAP.',
    async run(node) {
      const rdap = await apiManager.fetchRDAP(node.id);
      let count = 0;
      (rdap.nameservers || []).forEach((ns) => {
        if (ns.ldhName) count += addNodeAndLink(node.id, ns.ldhName.toLowerCase(), ns.ldhName.toLowerCase(), 'subdomain', 'RDAP_NS');
      });
      return `Extracted ${count} RDAP nameserver(s).`;
    }
  },

  /* ===================== IPv4 TRANSFORMS ===================== */
  {
    id: 'ip_to_shodan',
    label: 'To Open Ports, CVEs & Hostnames (Shodan)',
    icon: 'fa-bug',
    types: ['ip'],
    desc: 'Queries Shodan InternetDB for open ports, hostnames, and known CVEs.',
    async run(node) {
      const sh = await apiManager.fetchShodanInternetDB(node.id);
      if (sh.notFound) return 'IP not indexed in Shodan InternetDB.';
      let count = 0;
      (sh.vulns || []).slice(0, 12).forEach((cve) => {
        count += addNodeAndLink(node.id, cve, cve, 'cve', 'VULNERABLE_TO');
      });
      (sh.hostnames || []).slice(0, 8).forEach((h) => {
        count += addNodeAndLink(node.id, h, h, 'subdomain', 'HOSTNAME');
      });
      if ((sh.ports || []).length) {
        count += addNodeAndLink(node.id, `ports:${node.id}`, `Ports: ${sh.ports.join(', ')}`, 'entity', 'OPEN_PORTS');
      }
      return `Shodan added ${count} port/CVE/hostname node(s).`;
    }
  },
  {
    id: 'ip_to_geo_bgp',
    label: 'To GeoLocation, ASN & Abuse (RIPEstat)',
    icon: 'fa-earth-asia',
    types: ['ip'],
    desc: 'Resolves city/country, ASN, BGP prefix, and official abuse email (also plots on Map).',
    async run(node) {
      const [geo, ripe] = await Promise.all([
        apiManager.lookupIP(node.id),
        apiManager.fetchRIPEstat(node.id).catch(() => null)
      ]);
      let count = 0;
      if (geo.lat && geo.lon) {
        storage.addGeoPin({
          lat: geo.lat,
          lon: geo.lon,
          label: `Graph IP: ${geo.ip}`,
          type: 'Maltego Transform',
          detail: `${geo.city}, ${geo.country} (${geo.asn})`
        });
        count += addNodeAndLink(node.id, `loc:${geo.city},${geo.country}`, `${geo.city}, ${geo.country}`, 'location', 'LOCATED_IN');
      }
      if (geo.asn && geo.asn !== 'N/A') {
        count += addNodeAndLink(node.id, geo.asn, `${geo.asn} (${geo.isp})`, 'asn', 'ROUTED_BY');
      }
      (ripe?.abuseContacts || []).forEach((ab) => {
        count += addNodeAndLink(node.id, ab, ab, 'email', 'ABUSE_CONTACT');
      });
      return `Added ${count} Geo/ASN/Abuse node(s) & plotted map pin.`;
    }
  },
  {
    id: 'ip_to_dnsbl',
    label: 'To 10-List DNSBL Blacklist Status',
    icon: 'fa-ban',
    types: ['ip'],
    desc: 'Checks 10 major RBL spam/abuse blacklists via Google DoH.',
    async run(node) {
      const r = await apiManager.checkDNSBL(node.id);
      let count = 0;
      r.checks
        .filter((c) => c.status === 'LISTED')
        .forEach((c) => {
          count += addNodeAndLink(node.id, `rbl:${c.zone}`, `RBL: ${c.name}`, 'breach', 'LISTED_ON');
        });
      return count > 0 ? `Flagged on ${count} blacklist(s)!` : 'Clean across all 10 checked DNSBLs.';
    }
  },

  /* ===================== EMAIL TRANSFORMS ===================== */
  {
    id: 'email_to_breaches',
    label: 'To Data Breaches (XposedOrNot)',
    icon: 'fa-skull-crossbones',
    types: ['email'],
    desc: 'Maps every public data breach where this email appeared.',
    async run(node) {
      const r = await apiManager.checkEmailBreaches(node.id);
      if (!r.breached) return 'Clean — 0 breaches found in XposedOrNot.';
      let count = 0;
      r.breaches.slice(0, 20).forEach((b) => {
        count += addNodeAndLink(node.id, `breach:${b.name}`, `${b.name} (${b.date})`, 'breach', 'EXPOSED_IN');
      });
      return `Mapped ${count} data breach incident(s).`;
    }
  },
  {
    id: 'email_to_hudsonrock',
    label: 'To Infostealer Malware Logs (Hudson Rock)',
    icon: 'fa-biohazard',
    types: ['email'],
    desc: 'Detects compromised machines & stealer malware logs for this email.',
    async run(node) {
      const hr = await apiManager.checkHudsonRockEmail(node.id);
      if (!hr.stealers.length) return 'No infostealer infection logs found.';
      let count = 0;
      hr.stealers.forEach((s, idx) => {
        const sid = `stealer:${node.id}:${idx}`;
        count += addNodeAndLink(node.id, sid, `Stealer (${s.date_compromised || 'Logged'})`, 'breach', 'INFECTED_BY');
        if (s.ip && /^(\d{1,3}\.){3}\d{1,3}$/.test(s.ip)) {
          count += addNodeAndLink(sid, s.ip, s.ip, 'ip', 'EXFIL_IP');
        }
      });
      return `Found ${hr.stealers.length} infostealer log(s).`;
    }
  },
  {
    id: 'email_to_github_grav',
    label: 'To GitHub Accounts & Gravatar Profile',
    icon: 'fa-brands fa-github',
    types: ['email'],
    desc: 'Links email to GitHub developer accounts and Gravatar identity.',
    async run(node) {
      const [grav, gh] = await Promise.all([
        apiManager.checkGravatar(node.id).catch(() => null),
        apiManager.searchGitHubByEmail(node.id).catch(() => [])
      ]);
      let count = 0;
      if (grav?.hasAvatar) {
        count += addNodeAndLink(node.id, grav.profileUrl, `Gravatar (${grav.sha256.slice(0, 8)})`, 'username', 'GRAVATAR');
      }
      gh.forEach((u) => {
        count += addNodeAndLink(node.id, u.login, `@${u.login} (GitHub)`, 'username', 'GITHUB_USER');
      });
      return `Found ${count} identity link(s).`;
    }
  },
  {
    id: 'email_to_domain',
    label: 'To Parent Email Domain',
    icon: 'fa-globe',
    types: ['email'],
    desc: 'Extracts the domain portion of the email address as a Domain node.',
    async run(node) {
      const dom = node.id.split('@')[1]?.toLowerCase();
      if (!dom) return 'Not a valid email address.';
      addNodeAndLink(node.id, dom, dom, 'domain', 'BELONGS_TO');
      return `Spawned domain node: ${dom}`;
    }
  },

  /* ===================== COMPANY & LEGAL ENTITY TRANSFORMS ===================== */
  {
    id: 'company_to_sec',
    label: 'To US SEC EDGAR Filings & CIK',
    icon: 'fa-file-invoice-dollar',
    types: ['company', 'entity'],
    desc: 'Searches US SEC EDGAR registry for CIK, stock ticker, and official filings.',
    async run(node) {
      const hits = await apiManager.searchSECEdgar(node.label.replace(/\s*\(.*\)$/, ''));
      if (!hits.length) return 'No US SEC EDGAR ticker matches found.';
      let count = 0;
      hits.slice(0, 5).forEach((h) => {
        count += addNodeAndLink(node.id, `CIK:${h.cik}`, `SEC: ${h.title} (${h.ticker})`, 'company', 'SEC_FILER', h);
      });
      return `Linked ${count} SEC EDGAR entity match(es).`;
    }
  },
  {
    id: 'company_to_wikidata',
    label: 'To Wikidata Knowledge Graph Entities',
    icon: 'fa-diagram-next',
    types: ['company', 'person', 'entity'],
    desc: 'Links entity to structured Wikimedia Wikidata Q-IDs.',
    async run(node) {
      const items = await apiManager.searchWikidataCompany(node.label.replace(/\s*\(.*\)$/, ''));
      let count = 0;
      items.slice(0, 4).forEach((it) => {
        count += addNodeAndLink(node.id, it.id, `${it.label} (${it.id})`, 'entity', 'WIKIDATA', it);
      });
      return `Linked ${count} Wikidata Q-ID(s).`;
    }
  },
  {
    id: 'company_to_uk_ch',
    label: 'To UK Companies House Officers & PSCs (Optional Key)',
    icon: 'fa-crown',
    types: ['company', 'entity'],
    desc: 'Queries UK Companies House API for company number, directors, and beneficial owners.',
    async run(node) {
      const hits = await apiManager.searchUKCompaniesHouse(node.label.replace(/\s*\(.*\)$/, ''));
      if (!hits.length) return 'No UK Companies House matches.';
      const top = hits[0];
      const chId = `UKCH:${top.companyNumber}`;
      let count = addNodeAndLink(node.id, chId, `${top.title} (#${top.companyNumber})`, 'company', 'UK_REGISTRY', top);
      const det = await apiManager.fetchUKCompanyDetails(top.companyNumber);
      (det.officers || []).slice(0, 10).forEach((o) => {
        count += addNodeAndLink(chId, `officer:${o.name}`, `${o.name} (${o.role})`, 'person', 'DIRECTOR_OFFICER');
      });
      (det.pscs || []).slice(0, 10).forEach((p) => {
        count += addNodeAndLink(chId, `psc:${p.name}`, `${p.name} (PSC)`, 'person', 'BENEFICIAL_OWNER');
      });
      return `UK Companies House added ${count} officer & beneficial owner node(s).`;
    }
  },

  /* ===================== USERNAME / PERSON / CRYPTO TRANSFORMS ===================== */
  {
    id: 'user_to_github',
    label: 'To GitHub Profile & Commit Emails',
    icon: 'fa-brands fa-github',
    types: ['username', 'person', 'entity'],
    desc: 'Pulls GitHub user bio, company, location, and emails exposed in public git commits.',
    async run(node) {
      const clean = node.id.replace(/^@/, '');
      const p = await apiManager.fetchGitHubProfile(clean);
      let count = 0;
      if (p.company) count += addNodeAndLink(node.id, p.company, p.company, 'company', 'WORKS_AT');
      if (p.location) count += addNodeAndLink(node.id, `loc:${p.location}`, p.location, 'location', 'BASED_IN');
      (p.commitEmails || []).forEach((em) => {
        count += addNodeAndLink(node.id, em, em, 'email', 'COMMIT_EMAIL');
      });
      return `Extracted ${p.commitEmails.length} commit email(s) & profile attributes.`;
    }
  },
  {
    id: 'person_to_emails',
    label: 'To Candidate Corporate Emails (Pattern Gen)',
    icon: 'fa-wand-magic-sparkles',
    types: ['person'],
    desc: 'Generates top work email permutations if this person is connected to a domain node.',
    async run(node) {
      const graph = storage.getGraphData();
      const linkedDomEdge = graph.edges.find(
        (e) => (e.source === node.id || e.target === node.id) &&
          graph.nodes.some((n) => (n.id === e.source || n.id === e.target) && n.type === 'domain')
      );
      const domNode = linkedDomEdge
        ? graph.nodes.find((n) => (n.id === linkedDomEdge.source || n.id === linkedDomEdge.target) && n.type === 'domain')
        : graph.nodes.find((n) => n.type === 'domain');

      if (!domNode) return 'Add or link a Domain node on the graph first to generate candidate work emails.';
      const cleanName = node.label.replace(/\s*\(.*\)$/, '');
      const cands = generateEmailCandidates(cleanName, domNode.id).slice(0, 4);
      let count = 0;
      cands.forEach((em) => {
        count += addNodeAndLink(node.id, em, em, 'email', 'CANDIDATE_EMAIL');
      });
      return `Generated ${count} candidate email(s) for ${cleanName} @ ${domNode.id}.`;
    }
  },
  {
    id: 'btc_to_flow',
    label: 'To Counterparty BTC Wallets (Mempool.space)',
    icon: 'fa-brands fa-bitcoin',
    types: ['crypto', 'entity'],
    desc: 'Traces inbound & outbound Bitcoin counterparties via Mempool.space API.',
    async run(node) {
      const w = await apiManager.fetchBitcoinWallet(node.id);
      let count = 0;
      w.txs.slice(0, 10).forEach((tx) => {
        (tx.vin || []).forEach((inp) => {
          const from = inp.prevout?.scriptpubkey_address;
          if (from && from !== node.id && count < 18) {
            count += addNodeAndLink(node.id, from, `${from.slice(0, 8)}...${from.slice(-4)}`, 'crypto', 'RECEIVED_FROM');
          }
        });
        (tx.vout || []).forEach((outp) => {
          const to = outp.scriptpubkey_address;
          if (to && to !== node.id && count < 18) {
            count += addNodeAndLink(node.id, to, `${to.slice(0, 8)}...${to.slice(-4)}`, 'crypto', 'SENT_TO');
          }
        });
      });
      return `Mapped ${count} BTC counterparty wallet(s) (Bal: ${w.balanceBtc.toFixed(5)} BTC).`;
    }
  },

  /* ===================== LOCAL PYTHON BRIDGE CLI TRANSFORMS (AUTO-UNLOCKED) ===================== */
  {
    id: 'cli_holehe',
    label: '[Local Bridge] Holehe — Registered Sites',
    icon: 'fa-terminal',
    types: ['email'],
    requiresBridge: true,
    desc: 'Runs local Holehe CLI to find websites where this email is registered.',
    async run(node) {
      const res = await localBridge.bridgeRunTool('holehe', node.id);
      const hits = (res.stdout || '')
        .split('\n')
        .filter((l) => l.includes('[+]'))
        .map((l) => l.replace(/.*\[\+\]\s*/, '').trim())
        .filter(Boolean);
      let count = 0;
      hits.slice(0, 20).forEach((site) => {
        count += addNodeAndLink(node.id, `acct:${site}:${node.id}`, `Account: ${site}`, 'username', 'REGISTERED_ON');
      });
      return `Holehe found ${hits.length} registered account(s).`;
    }
  },
  {
    id: 'cli_subfinder',
    label: '[Local Bridge] Subfinder — Deep Subdomains',
    icon: 'fa-terminal',
    types: ['domain'],
    requiresBridge: true,
    desc: 'Runs local ProjectDiscovery Subfinder binary and spawns top 25 subdomains.',
    async run(node) {
      const res = await localBridge.bridgeRunTool('subfinder', node.id);
      const subs = (res.stdout || '').split(/\r?\n/).map((s) => s.trim()).filter((s) => s.includes('.'));
      let count = 0;
      subs.slice(0, 25).forEach((s) => {
        count += addNodeAndLink(node.id, s, s, 'subdomain', 'SUBFINDER');
      });
      return `Subfinder spawned ${count} of ${subs.length} subdomain(s).`;
    }
  },
  {
    id: 'cli_sherlock',
    label: '[Local Bridge] Sherlock — Social Accounts',
    icon: 'fa-terminal',
    types: ['username', 'person'],
    requiresBridge: true,
    desc: 'Runs local Sherlock CLI to find confirmed social accounts.',
    async run(node) {
      const res = await localBridge.bridgeRunTool('sherlock', node.id.replace(/^@/, ''));
      const urls = (res.stdout || '').match(/https?:\/\/[^\s]+/gi) || [];
      let count = 0;
      [...new Set(urls)].slice(0, 20).forEach((u) => {
        const host = new URL(u).hostname.replace(/^www\./, '');
        count += addNodeAndLink(node.id, u, host, 'username', 'PROFILE_FOUND');
      });
      return `Sherlock confirmed ${count} live social profile(s).`;
    }
  }
];

export function getTransformsForType(entityType) {
  return TRANSFORMS.filter((t) => t.types.includes(entityType) || t.types.includes('*'));
}

/* =========================================================
   5 AUTOMATED MALTEGO "MACHINES" (MULTI-HOP MACROS)
   ========================================================= */
export const MACHINES = [
  {
    id: 'company_footprint',
    name: 'Company Footprint Machine',
    icon: 'fa-building',
    seedType: 'domain',
    placeholder: 'e.g., razorpay.com',
    desc: 'Domain → Direct Website Contacts/Team + DNS Infrastructure + Subdomains + GLEIF Parent/Subsidiary Ownership Tree + Hudson Rock Stealers.',
    async run(seed, onProgress) {
      const dom = seed.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
      storage.addGraphEntity(dom, dom, 'domain');
      const steps = ['dom_to_dns', 'dom_to_crawl', 'dom_to_subdomains', 'dom_to_gleif', 'dom_to_hudsonrock'];
      const logs = [];
      for (const tid of steps) {
        const t = TRANSFORMS.find((x) => x.id === tid);
        if (onProgress) onProgress(`Running: ${t.label}...`);
        try {
          logs.push(`${t.label}: ${await t.run({ id: dom, label: dom, type: 'domain' })}`);
        } catch (err) {
          logs.push(`${t.label}: skipped (${err.message})`);
        }
      }
      return logs;
    }
  },
  {
    id: 'infra_attack_surface',
    name: 'Infrastructure & CVE Machine',
    icon: 'fa-shield-halved',
    seedType: 'domain',
    placeholder: 'e.g., target.com',
    desc: 'Domain → DNS A/MX/NS → Automatically pivots every resolved IPv4 into Shodan Open Ports & CVEs + GeoIP/ASN + 10-List DNSBL Blacklists.',
    async run(seed, onProgress) {
      const dom = seed.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
      storage.addGraphEntity(dom, dom, 'domain');
      const logs = [];

      if (onProgress) onProgress('Hop 1: Resolving DNS A/MX/NS records...');
      const dns = await apiManager.fetchDNS(dom, ['A', 'MX', 'NS']);
      const ips = (dns.A || []).map((a) => a.data).filter((ip) => /^(\d{1,3}\.){3}\d{1,3}$/.test(ip));
      ips.forEach((ip) => addNodeAndLink(dom, ip, ip, 'ip', 'RESOLVES_TO'));
      logs.push(`Resolved ${ips.length} IPv4 address(es).`);

      const shT = TRANSFORMS.find((x) => x.id === 'ip_to_shodan');
      const geoT = TRANSFORMS.find((x) => x.id === 'ip_to_geo_bgp');
      const rblT = TRANSFORMS.find((x) => x.id === 'ip_to_dnsbl');

      for (const ip of ips.slice(0, 4)) {
        if (onProgress) onProgress(`Hop 2: Auditing IP ${ip} (Shodan + RIPEstat + DNSBL)...`);
        const ipNode = { id: ip, label: ip, type: 'ip' };
        const [r1, r2, r3] = await Promise.allSettled([shT.run(ipNode), geoT.run(ipNode), rblT.run(ipNode)]);
        logs.push(`IP ${ip}: ${r1.value || 'Shodan err'} | ${r2.value || 'Geo err'} | ${r3.value || 'RBL err'}`);
      }
      return logs;
    }
  },
  {
    id: 'email_breach_pivot',
    name: 'Email & Identity Pivot Machine',
    icon: 'fa-user-shield',
    seedType: 'email',
    placeholder: 'e.g., target@company.com',
    desc: 'Email → Parent Domain + XposedOrNot Breaches + Hudson Rock Infostealers + Gravatar & GitHub Accounts (plus Holehe if Local Bridge is online).',
    async run(seed, onProgress) {
      const email = seed.trim().toLowerCase();
      storage.addGraphEntity(email, email, 'email');
      const steps = ['email_to_domain', 'email_to_breaches', 'email_to_hudsonrock', 'email_to_github_grav'];
      if (localBridge.bridgeOnline) steps.push('cli_holehe');
      const logs = [];
      for (const tid of steps) {
        const t = TRANSFORMS.find((x) => x.id === tid);
        if (onProgress) onProgress(`Running: ${t.label}...`);
        try {
          logs.push(`${t.label}: ${await t.run({ id: email, label: email, type: 'email' })}`);
        } catch (err) {
          logs.push(`${t.label}: skipped (${err.message})`);
        }
      }
      return logs;
    }
  },
  {
    id: 'corporate_ownership',
    name: 'Corporate Ownership Tree Machine',
    icon: 'fa-landmark',
    seedType: 'company',
    placeholder: 'e.g., Infosys or Reliance Industries',
    desc: 'Company Name → GLEIF Level-1 & Level-2 Direct/Ultimate Parents & Subsidiaries + US SEC EDGAR Filings + Wikidata Knowledge Graph.',
    async run(seed, onProgress) {
      const name = seed.trim();
      const cid = `org:${name}`;
      storage.addGraphEntity(cid, name, 'company');
      const steps = ['dom_to_gleif', 'company_to_sec', 'company_to_wikidata'];
      const logs = [];
      for (const tid of steps) {
        const t = TRANSFORMS.find((x) => x.id === tid);
        if (onProgress) onProgress(`Running: ${t.label}...`);
        try {
          logs.push(`${t.label}: ${await t.run({ id: cid, label: name, type: 'company' })}`);
        } catch (err) {
          logs.push(`${t.label}: skipped (${err.message})`);
        }
      }
      return logs;
    }
  },
  {
    id: 'crypto_money_trail',
    name: 'Crypto Follow-the-Money Machine',
    icon: 'fa-brands fa-bitcoin',
    seedType: 'crypto',
    placeholder: 'Enter Bitcoin address (1..., 3..., bc1...)',
    desc: 'BTC Wallet → Traces 1st-hop Inbound & Outbound counterparty wallets live via Mempool.space.',
    async run(seed, onProgress) {
      const addr = seed.trim();
      storage.addGraphEntity(addr, `${addr.slice(0, 10)}...${addr.slice(-6)}`, 'crypto');
      const t = TRANSFORMS.find((x) => x.id === 'btc_to_flow');
      if (onProgress) onProgress('Tracing Bitcoin transaction counterparties...');
      const msg = await t.run({ id: addr, label: addr, type: 'crypto' });
      return [msg];
    }
  }
];