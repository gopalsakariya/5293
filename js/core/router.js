import { renderDashboard } from '../modules/dashboard.js';
import { renderProspector } from '../modules/prospector.js';
import { renderJobHunter } from '../modules/jobHunter.js';
import { renderCompanyDirectory } from '../modules/companyDirectory.js';
import { renderDomainIntel } from '../modules/domainIntel.js';
import { renderEmailSuite } from '../modules/emailSuite.js';
import { renderBreachIntel } from '../modules/breachIntel.js';
import { renderSecurityAudit } from '../modules/securityAudit.js';
import { renderDorkStudio } from '../modules/dorkStudio.js';
import { renderCorpPeople } from '../modules/corpPeople.js';
import { renderGovRegistry } from '../modules/govRegistry.js';
import { renderIndiaIntel } from '../modules/indiaIntel.js';
import { renderPhoneIntel } from '../modules/phoneIntel.js';
import { renderCryptoIntel } from '../modules/cryptoIntel.js';
import { renderForensicsLab } from '../modules/forensicsLab.js';
import { renderNetworkArchive } from '../modules/networkArchive.js';
import { renderLocalTools } from '../modules/localTools.js';
import { renderIntelGraph } from '../modules/intelGraph.js';
import { renderCasebook } from '../modules/casebook.js';
import { renderSettings } from '../modules/settings.js';
import { apiManager } from './apiManager.js';

export const ROUTES = [
  {
    id: 'dashboard',
    title: 'Command Dashboard',
    icon: 'fa-gauge-high',
    keywords: 'home overview kpi stats health chart briefing',
    render: renderDashboard
  },
  {
    id: 'prospector',
    title: 'Company & People Prospector',
    icon: 'fa-user-tie',
    keywords: 'company employees linkedin waterfall direct crawl scraper hunter domain search gleif pdf brochure pattern catchall bookmarklet crm',
    render: renderProspector
  },
  {
    id: 'job-hunter',
    title: 'Job Hunter & Outreach',
    icon: 'fa-briefcase',
    keywords: 'jobs career hiring linkedin sniper f_tpr f_ea under 10 applicants naukri indeed jobspy remotive jobicy arbeitnow greenhouse lever ashby ats workday darwinbox resume matcher cold email recruiter crm outreach',
    render: renderJobHunter
  },
  {
    id: 'company-directory',
    title: 'Business & Company Finder',
    icon: 'fa-city',
    keywords: 'company directory business finder local area sector india sme factory shops overpass geoapify gleif wikidata overture foursquare pdl mca roc turnover revenue directors justdial indiamart tradeindia google maps tofler ambitionbox leads crm',
    render: renderCompanyDirectory
  },
  {
    id: 'domain-intel',
    title: 'Domain Intelligence',
    icon: 'fa-globe',
    keywords: 'contacts scraper dns whois rdap subdomains crt.sh full recon',
    render: renderDomainIntel
  },
  {
    id: 'email-suite',
    title: 'Email Verification',
    icon: 'fa-envelope-circle-check',
    keywords: 'mail verify bulk abstract hunter rapidapi deliverability',
    render: renderEmailSuite
  },
  {
    id: 'breach-intel',
    title: 'Breach & Infostealers',
    icon: 'fa-user-shield',
    keywords: 'xposedornot hibp pwned password leak breach gravatar github hudson rock cavalier infostealer redline lumma',
    render: renderBreachIntel
  },
  {
    id: 'security-audit',
    title: 'Attack Surface Audit',
    icon: 'fa-shield-halved',
    keywords: 'spf dmarc dkim caa dnssec shodan ports cve typosquatting phishing',
    render: renderSecurityAudit
  },
  {
    id: 'network-archive',
    title: 'Network, DNSBL & Archive',
    icon: 'fa-network-wired',
    keywords: 'ip asn geo ripestat bgp abuse shodan wayback archive virustotal dnsbl blacklist rbl spamhaus urlhaus abuse.ch otx alienvault',
    render: renderNetworkArchive
  },
  {
    id: 'dork-studio',
    title: 'Google Dork Studio',
    icon: 'fa-magnifying-glass-chart',
    keywords: 'xray site document hunter pdf country tld dork s3 bucket mca gst',
    render: renderDorkStudio
  },
  {
    id: 'corp-people',
    title: 'Corporate & WhatsMyName',
    icon: 'fa-building-user',
    keywords: 'linkedin employee opencorporates leaks vendor client username whatsmyname wmn probe social handle',
    render: renderCorpPeople
  },
  {
    id: 'gov-registry',
    title: 'Gov Registries & Bulk Vault',
    icon: 'fa-scale-balanced',
    keywords: 'government gleif ownership tree parent subsidiary sec edgar cik filings uk companies house psc officers data.gov.in mca21 zaubacorp tofler icij offshore leaks openownership indexeddb bulk csv vault',
    render: renderGovRegistry
  },
  {
    id: 'india-intel',
    title: 'India Corporate & ID Intel',
    icon: 'fa-landmark',
    keywords: 'india gstin gst pan cin mca ifsc razorpay bank rbi zaubacorp tofler checksum',
    render: renderIndiaIntel
  },
  {
    id: 'phone-intel',
    title: 'Phone & Telecom',
    icon: 'fa-phone-volume',
    keywords: 'phone mobile number whatsapp telegram e164 telecom carrier',
    render: renderPhoneIntel
  },
  {
    id: 'crypto-intel',
    title: 'Crypto & Sanctions Intel',
    icon: 'fa-bitcoin',
    keywords: 'bitcoin btc mempool wallet blockchain transaction eth tron opensanctions pep yente ofac wikidata',
    render: renderCryptoIntel
  },
  {
    id: 'forensics-lab',
    title: 'Forensics, OCR & ELA Lab',
    icon: 'fa-microscope',
    keywords: 'email header eml exif photo gps foca docx xlsx office jszip ocr tesseract screenshot ela tampering fotoforensics reverse image ioc defang jwt base64 sha256 hash',
    render: renderForensicsLab
  },
  {
    id: 'local-tools',
    title: 'Local CLI & Pyodide Hub',
    icon: 'fa-terminal',
    keywords: 'local bridge python companion extension holehe maigret sherlock theharvester subfinder httpx exiftool playwright smtp pyodide wasm sandbox',
    render: renderLocalTools
  },
  {
    id: 'intel-graph',
    title: 'Maltego Graph & GEOINT Map',
    icon: 'fa-diagram-project',
    keywords: 'maltego transforms machines graph cytoscape nodes entities map leaflet satellite osm photon nominatim gps locations overpass landmarks suncalc shadow chronolocation',
    render: renderIntelGraph
  },
  {
    id: 'casebook',
    title: 'Casebook & Reports',
    icon: 'fa-folder-open',
    keywords: 'cases notes history severity export print pdf report',
    render: renderCasebook
  },
  {
    id: 'settings',
    title: 'Vault & Settings',
    icon: 'fa-sliders',
    keywords: 'api keys vault backup restore encrypt aes password serper jina tomba prospeo proxy bridge otx yente opensanctions sec edgar uk companies house data.gov.in adzuna jooble reed usajobs geoapify abstract company pdl config',
    render: renderSettings
  }
];

export function showToast(title, icon = 'success') {
  if (typeof window.Swal !== 'undefined') {
    window.Swal.fire({
      toast: true,
      position: 'bottom-end',
      icon,
      title,
      showConfirmButton: false,
      timer: 2600,
      timerProgressBar: true
    });
  }
}

export function updateSidebarKeyHealth() {
  const el = document.getElementById('sidebarKeyCount');
  if (!el) return;
  const health = apiManager.getPoolHealth();
  const active = health.reduce((sum, p) => sum + p.active, 0);
  const total = health.reduce((sum, p) => sum + p.total, 0);
  el.textContent = `${active}/${total}`;
  el.style.color = active > total * 0.5 ? 'var(--accent-emerald)' : 'var(--accent-amber)';
}

export function navigateTo(routeId, params = null) {
  const route = ROUTES.find((r) => r.id === routeId) || ROUTES[0];
  const workspace = document.getElementById('workspace');
  const pageTitle = document.getElementById('pageTitle');

  if (pageTitle) pageTitle.textContent = route.title;

  document.querySelectorAll('#sidebarNav .nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === route.id);
  });

  document.getElementById('sidebar')?.classList.remove('open');
  document.getElementById('sidebarOverlay')?.classList.remove('open');

  if (window.location.hash !== `#${route.id}`) {
    history.replaceState(null, '', `#${route.id}`);
  }

  if (workspace) {
    workspace.classList.remove('fade-in');
    void workspace.offsetWidth;
    workspace.classList.add('fade-in');
    workspace.innerHTML = '';
    route.render(workspace, params);
  }

  updateSidebarKeyHealth();
}

export function pivotTo(routeId, params = {}) {
  navigateTo(routeId, params);
}

export function initCommandPalette() {
  const backdrop = document.getElementById('cmdBackdrop');
  const input = document.getElementById('cmdSearchInput');
  const list = document.getElementById('cmdList');
  const trigger = document.getElementById('cmdPaletteTrigger');

  function renderList(filter = '') {
    const q = filter.trim().toLowerCase();
    const matches = ROUTES.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.keywords.toLowerCase().includes(q)
    );

    list.innerHTML = matches
      .map(
        (r) => `
      <div class="cmd-item" data-cmd-route="${r.id}">
        <span><i class="fa-solid ${r.icon}" style="width:20px; color:var(--accent-primary);"></i> ${r.title}</span>
        <span style="font-size:11px; color:var(--text-muted);">${r.id}</span>
      </div>
    `
      )
      .join('');

    list.querySelectorAll('.cmd-item').forEach((item) => {
      item.addEventListener('click', () => {
        navigateTo(item.dataset.cmdRoute);
        closePalette();
      });
    });
  }

  function openPalette() {
    backdrop.classList.add('open');
    input.value = '';
    renderList('');
    setTimeout(() => input.focus(), 40);
  }

  function closePalette() {
    backdrop.classList.remove('open');
  }

  trigger?.addEventListener('click', openPalette);
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) closePalette();
  });
  input?.addEventListener('input', (e) => renderList(e.target.value));

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      backdrop.classList.contains('open') ? closePalette() : openPalette();
    } else if (e.key === 'Escape' && backdrop.classList.contains('open')) {
      closePalette();
    }
  });
}