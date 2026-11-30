import { COUNTRY_TLDS } from '../config/countries.js';
import { storage } from '../core/storage.js';
import { showToast } from '../core/router.js';

function launchGoogleDork(query, label, target) {
  const url = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
  window.open(url, '_blank', 'noopener');
  storage.incrementStat('dorksLaunched');
  storage.addHistory(label, target || query, query);
}

const ENTERPRISE_PRESETS = [
  {
    id: 'cloud-buckets',
    label: 'Exposed Cloud Buckets (S3 / Azure / GCP)',
    icon: 'fa-cloud',
    build: (t) => `(site:s3.amazonaws.com OR site:blob.core.windows.net OR site:storage.googleapis.com) "${t}"`
  },
  {
    id: 'git-env',
    label: 'Exposed .env / .git / Configs',
    icon: 'fa-code-branch',
    build: (t) => `site:${t} (inurl:.env OR inurl:.git OR ext:env OR ext:yml OR ext:xml OR ext:conf) ("DB_PASSWORD" OR "API_KEY" OR "SECRET")`
  },
  {
    id: 'admin-dash',
    label: 'Admin Portals & Dashboards',
    icon: 'fa-lock-open',
    build: (t) => `site:${t} (inurl:admin OR inurl:login OR inurl:dashboard OR intitle:"Admin Login" OR intitle:"Dashboard")`
  },
  {
    id: 'open-dir',
    label: 'Open Directory Listings',
    icon: 'fa-folder-open',
    build: (t) => `site:${t} intitle:"index of" ("parent directory" OR "backup" OR "uploads" OR "private")`
  },
  {
    id: 'india-corp',
    label: 'India GST / CIN / MCA Filings',
    icon: 'fa-landmark',
    build: (t) => `(site:zaubacorp.com OR site:tofler.in OR site:mca.gov.in OR site:gst.gov.in) "${t}"`
  },
  {
    id: 'paste-github',
    label: 'Pastebin & GitHub Leaks',
    icon: 'fa-paste',
    build: (t) => `(site:pastebin.com OR site:github.com OR site:gist.github.com OR site:trello.com) "${t}"`
  }
];

export function renderDorkStudio(container) {
  const countryOptions = Object.entries(COUNTRY_TLDS)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, tld]) => `<option value="${name}">${name} (${tld})</option>`)
    .join('');

  container.innerHTML = `
    <!-- Enterprise 1-Click Dork Templates -->
    <div class="card" style="margin-bottom:18px;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-wand-magic-sparkles" style="color:var(--accent-amber);"></i> 1-Click Enterprise &amp; Security Dork Presets</div>
        <span class="badge badge-warning">Instant Templates</span>
      </div>
      <div class="form-row">
        <input type="text" id="presetTargetInput" class="input" placeholder="Enter target domain or company name (e.g., company.com or Infosys)" style="flex:1;">
      </div>
      <div style="display:flex; flex-wrap:wrap; gap:8px;">
        ${ENTERPRISE_PRESETS.map(
          (p) => `
          <button class="btn btn-secondary btn-sm" data-preset-id="${p.id}">
            <i class="fa-solid ${p.icon}" style="color:var(--accent-cyan);"></i> ${p.label}
          </button>`
        ).join('')}
      </div>
    </div>

    <div class="grid-2">
      <!-- 1. Site X-Ray -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-bullseye" style="color:var(--accent-purple);"></i> Site X-Ray Search</div>
          <span class="badge badge-purple">site:</span>
        </div>
        <p class="card-desc">Search indexed pages, keywords, or usernames restricted to a specific target domain.</p>
        <div class="form-group">
          <label class="form-label">Target Website / Domain</label>
          <input type="text" id="xraySite" class="input" placeholder="e.g., example.com or twitter.com">
        </div>
        <div class="form-group">
          <label class="form-label">Query / Keywords</label>
          <input type="text" id="xrayQuery" class="input" placeholder="e.g., confidential OR login">
        </div>
        <div>
          <button id="runXrayBtn" class="btn btn-primary"><i class="fa-solid fa-magnifying-glass"></i> Execute X-Ray</button>
        </div>
      </div>

      <!-- 2. Document Hunter -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-file-shield" style="color:var(--accent-emerald);"></i> Document Hunter</div>
          <span class="badge badge-success">filetype:</span>
        </div>
        <p class="card-desc">Locate exposed documents, spreadsheets, configs, or media files on a target site.</p>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Target Domain</label>
            <input type="text" id="docSite" class="input" placeholder="e.g., company.com">
          </div>
          <div class="form-group">
            <label class="form-label">File Type</label>
            <select id="docType" class="select">
              <option value="pdf">PDF (.pdf)</option>
              <option value="xlsx">Excel Modern (.xlsx)</option>
              <option value="xls">Excel Legacy (.xls)</option>
              <option value="csv">CSV (.csv)</option>
              <option value="docx">Word (.docx)</option>
              <option value="txt">Text (.txt)</option>
              <option value="sql">SQL Dump (.sql)</option>
              <option value="env">Env Config (.env)</option>
              <option value="jpg">Image (.jpg)</option>
              <option value="png">Image (.png)</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Keyword Inside File (Optional)</label>
          <input type="text" id="docQuery" class="input" placeholder="e.g., invoice, budget, password">
        </div>
        <div>
          <button id="runDocBtn" class="btn btn-primary"><i class="fa-solid fa-folder-tree"></i> Hunt Files</button>
        </div>
      </div>

      <!-- 3. Country Intel Search -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-earth-asia" style="color:var(--accent-cyan);"></i> Country Intel Search</div>
          <span class="badge badge-info">195+ TLDs</span>
        </div>
        <p class="card-desc">Restrict searches to a specific country's national top-level domain space.</p>
        <div class="form-group">
          <label class="form-label">Target Country</label>
          <select id="countrySelect" class="select">
            <option value="">Select a country...</option>
            ${countryOptions}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Intel Query</label>
          <input type="text" id="countryQuery" class="input" placeholder="e.g., tender notice, director name">
        </div>
        <div>
          <button id="runCountryBtn" class="btn btn-primary"><i class="fa-solid fa-location-crosshairs"></i> Launch Country Search</button>
        </div>
      </div>

      <!-- 4. Interactive Custom Dork Builder -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-sliders" style="color:var(--accent-amber);"></i> Custom Dork Builder</div>
          <span class="badge badge-warning">Advanced</span>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">site:</label>
            <input type="text" id="cbSite" class="input" placeholder="example.com">
          </div>
          <div class="form-group">
            <label class="form-label">inurl:</label>
            <input type="text" id="cbInurl" class="input" placeholder="admin, login, backup">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">intitle:</label>
            <input type="text" id="cbIntitle" class="input" placeholder="index of, dashboard">
          </div>
          <div class="form-group">
            <label class="form-label">intext:</label>
            <input type="text" id="cbIntext" class="input" placeholder="internal use only">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Exclude (-site: or -word)</label>
          <input type="text" id="cbExclude" class="input" placeholder="e.g., www.example.com">
        </div>
        <div class="card" style="background:var(--bg-input); padding:10px 12px;">
          <span class="form-label" style="font-size:11px;">Live Query Preview</span>
          <code id="dorkPreview" style="color:var(--accent-cyan); font-size:12.5px; word-break:break-all;">Fill any field above to build a dork...</code>
        </div>
        <div style="display:flex; gap:8px;">
          <button id="runCustomDorkBtn" class="btn btn-primary"><i class="fa-solid fa-rocket"></i> Run Custom Dork</button>
          <button id="copyCustomDorkBtn" class="btn btn-secondary"><i class="fa-solid fa-copy"></i> Copy</button>
        </div>
      </div>
    </div>
  `;

  // Enterprise Presets
  container.querySelectorAll('[data-preset-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = container.querySelector('#presetTargetInput').value.trim();
      if (!target) return showToast('Enter a target domain or company name first.', 'warning');
      const preset = ENTERPRISE_PRESETS.find((p) => p.id === btn.dataset.presetId);
      if (preset) launchGoogleDork(preset.build(target), preset.label, target);
    });
  });

  // 1. Site X-Ray
  const runXray = () => {
    const site = container.querySelector('#xraySite').value.trim();
    const q = container.querySelector('#xrayQuery').value.trim();
    if (!site) return showToast('Enter a target website.', 'warning');
    const query = q ? `site:${site} ${q}` : `site:${site}`;
    launchGoogleDork(query, 'Site X-Ray', site);
  };
  container.querySelector('#runXrayBtn').addEventListener('click', runXray);
  container.querySelector('#xrayQuery').addEventListener('keypress', (e) => e.key === 'Enter' && runXray());

  // 2. Document Hunter
  const runDoc = () => {
    const site = container.querySelector('#docSite').value.trim();
    const q = container.querySelector('#docQuery').value.trim();
    const ft = container.querySelector('#docType').value;
    if (!site) return showToast('Enter a target domain.', 'warning');
    const query = q ? `site:${site} "${q}" filetype:${ft}` : `site:${site} filetype:${ft}`;
    launchGoogleDork(query, 'Document Hunter', `${site} (.${ft})`);
  };
  container.querySelector('#runDocBtn').addEventListener('click', runDoc);
  container.querySelector('#docQuery').addEventListener('keypress', (e) => e.key === 'Enter' && runDoc());

  // 3. Country Intel
  const runCountry = () => {
    const country = container.querySelector('#countrySelect').value;
    const q = container.querySelector('#countryQuery').value.trim();
    const tld = COUNTRY_TLDS[country];
    if (!tld) return showToast('Please select a country.', 'warning');
    if (!q) return showToast('Enter a search query.', 'warning');
    launchGoogleDork(`site:${tld} "${q}"`, 'Country Intel', `${country} (${tld})`);
  };
  container.querySelector('#runCountryBtn').addEventListener('click', runCountry);
  container.querySelector('#countryQuery').addEventListener('keypress', (e) => e.key === 'Enter' && runCountry());

  // 4. Custom Dork Builder
  const cbFields = ['#cbSite', '#cbInurl', '#cbIntitle', '#cbIntext', '#cbExclude'];
  const previewEl = container.querySelector('#dorkPreview');

  function buildCustomQuery() {
    const parts = [];
    const site = container.querySelector('#cbSite').value.trim();
    const inurl = container.querySelector('#cbInurl').value.trim();
    const intitle = container.querySelector('#cbIntitle').value.trim();
    const intext = container.querySelector('#cbIntext').value.trim();
    const excl = container.querySelector('#cbExclude').value.trim();

    if (site) parts.push(`site:${site}`);
    if (inurl) parts.push(`inurl:"${inurl}"`);
    if (intitle) parts.push(`intitle:"${intitle}"`);
    if (intext) parts.push(`intext:"${intext}"`);
    if (excl) parts.push(excl.includes('.') ? `-site:${excl}` : `-${excl}`);
    return parts.join(' ');
  }

  cbFields.forEach((sel) => {
    container.querySelector(sel).addEventListener('input', () => {
      const q = buildCustomQuery();
      previewEl.textContent = q || 'Fill any field above to build a dork...';
    });
  });

  container.querySelector('#runCustomDorkBtn').addEventListener('click', () => {
    const q = buildCustomQuery();
    if (!q) return showToast('Build a query first.', 'warning');
    launchGoogleDork(q, 'Custom Dork', container.querySelector('#cbSite').value.trim() || 'Custom');
  });

  container.querySelector('#copyCustomDorkBtn').addEventListener('click', async () => {
    const q = buildCustomQuery();
    if (!q) return showToast('Nothing to copy.', 'info');
    await navigator.clipboard.writeText(q);
    showToast('Dork copied to clipboard.', 'success');
  });
}