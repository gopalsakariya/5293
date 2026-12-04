import {
  DIRECTORY_SECTORS,
  COUNTRY_WIKIDATA_MAP,
  normalizeCompany,
  deduplicateCompanies,
  resolveAreaCoordinates,
  searchOverpassBusinesses,
  searchGeoapifyBusinesses,
  searchGleifByLocation,
  searchWikidataDirectory,
  enrichCompanyRecord,
  listStaticRepoDirectories,
  fetchStaticRepoDirectoryFile,
  buildDirectoryPortalLinks,
  directoryStore
} from '../core/directoryEngine.js';
import { localBridge } from '../core/localBridge.js';
import { localRegistry } from '../core/localRegistry.js';
import { storage } from '../core/storage.js';
import { exporter } from '../core/export.js';
import { showToast, pivotTo } from '../core/router.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function downloadCSV(rows, filename) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function companiesToExportRows(list) {
  return list.map((c) => ({
    Name: c.name,
    Sector: c.sector,
    Size: c.size,
    Employees: c.employees,
    Turnover_Capital: c.turnover,
    Directors_Leadership: (c.directors || []).join('; '),
    Emails: (c.emails || []).join('; '),
    Phones: (c.phones || []).join('; '),
    Website: c.website,
    Domain: c.domain,
    LinkedIn: c.linkedin,
    RegID_CIN_LEI: c.regId,
    Address: c.address,
    City: c.city,
    Country: c.country,
    Source: c.source,
    Notes: c.notes || ''
  }));
}

export function renderCompanyDirectory(container, params = null) {
  let activeCompanies = [];
  let bulkSearchHits = [];

  const opt = storage.getCustomVault()?.optional || {};
  const hasGeoapify = Boolean(opt.geoapifyKey);
  const hasAbstractCo = Boolean(opt.abstractCompanyKey);
  const hasPdl = Boolean(opt.pdlApiKey);

  container.innerHTML = `
    <div class="tabs" id="dirTabs">
      <button class="tab-btn active" data-tab="finder"><i class="fa-solid fa-magnifying-glass-location"></i> Area &amp; Sector Finder</button>
      <button class="tab-btn" data-tab="bulk"><i class="fa-solid fa-folder-tree"></i> Folder &amp; Bulk Collections</button>
      <button class="tab-btn" data-tab="enricher"><i class="fa-solid fa-wand-magic-sparkles"></i> Batch Auto-Enricher</button>
      <button class="tab-btn" data-tab="portals"><i class="fa-solid fa-compass"></i> India &amp; Global Portals</button>
      <button class="tab-btn" data-tab="leads"><i class="fa-solid fa-address-book"></i> Saved Leads CRM (<span id="dirLeadsCount">${directoryStore.getLeads().length}</span>)</button>
    </div>

    <!-- =========================================================
         TAB 1: AREA & SECTOR LIVE BUSINESS FINDER
         ========================================================= -->
    <div id="dtab-finder" style="display:flex; flex-direction:column; gap:16px;">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-city" style="color:var(--accent-cyan);"></i> Global &amp; India Company Directory Finder</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="pullDirTab1Btn" class="btn btn-success btn-sm"><i class="fa-brands fa-chrome"></i> Pull Open Maps / Justdial / IndiaMART Tab</button>
            <button id="exportDirXlsxBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> XLSX</button>
            <button id="exportDirCsvBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-csv"></i> CSV</button>
            <button id="exportDirJsonBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> JSON</button>
          </div>
        </div>
        <p class="card-desc">Search any city, industrial area, or country across all sectors and business sizes (micro-shops, SMEs, factories, and enterprises). 100% static — runs natively on GitHub Pages.</p>

        <div class="form-row">
          <div class="form-group" style="flex:1.4;">
            <label class="form-label">City / Area / Industrial Zone</label>
            <input type="text" id="dirAreaInput" class="input" placeholder="e.g., Ahmedabad, Rajkot, Bengaluru, Mumbai, Surat, Dubai">
          </div>
          <div class="form-group" style="max-width:170px;">
            <label class="form-label">Country</label>
            <select id="dirCountrySelect" class="select">
              ${COUNTRY_WIKIDATA_MAP.map((c) => `<option value="${c.code}" ${c.code === 'IN' ? 'selected' : ''}>${escapeHtml(c.name)} (${c.code})</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="flex:1.5;">
            <label class="form-label">Sector / Business Category</label>
            <select id="dirSectorSelect" class="select">
              ${DIRECTORY_SECTORS.map((s) => `<option value="${s.id}">${escapeHtml(s.label)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="max-width:125px;">
            <label class="form-label">Radius (km)</label>
            <select id="dirRadiusSelect" class="select">
              <option value="2000">2 km</option>
              <option value="5000" selected>5 km</option>
              <option value="10000">10 km</option>
              <option value="20000">20 km</option>
            </select>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group" style="flex:1.4;">
            <label class="form-label">Filter by Name / Keyword (Optional)</label>
            <input type="text" id="dirKeywordInput" class="input" placeholder="e.g., pharma, textile, tech, pvt ltd, exports">
          </div>
          <div class="form-group" style="max-width:190px;">
            <label class="form-label">Company Size Filter</label>
            <select id="dirSizeFilter" class="select">
              <option value="ALL">All Sizes (Small to Enterprise)</option>
              <option value="MICRO_SME">Micro / Local Shops &amp; SMEs</option>
              <option value="MID">Mid-Market &amp; Registered LEI</option>
              <option value="ENTERPRISE">Enterprise &amp; Listed</option>
            </select>
          </div>
          <div class="form-group" style="flex:2;">
            <label class="form-label">Live Static Discovery Sources</label>
            <div style="display:flex; flex-wrap:wrap; gap:12px; padding-top:6px; font-size:12px;">
              <label><input type="checkbox" class="dir-src" value="overpass" checked> OSM Overpass (Local/All)</label>
              <label><input type="checkbox" class="dir-src" value="gleif" checked> GLEIF Legal Entities</label>
              <label><input type="checkbox" class="dir-src" value="wikidata" checked> Wikidata (CEO/Revenue)</label>
              <label title="Add free key in Vault & Settings (3,000/day)"><input type="checkbox" class="dir-src" value="geoapify" ${hasGeoapify ? 'checked' : ''}> Geoapify ${hasGeoapify ? '✓' : '(Opt Key)'}</label>
            </div>
          </div>
        </div>

        <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
          <button id="runDirSearchBtn" class="btn btn-primary"><i class="fa-solid fa-radar"></i> Discover Businesses in Area</button>
          <button id="batchEnrichTopBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-wand-magic-sparkles"></i> Auto-Enrich Top 5 (Emails, LinkedIn, Directors, Turnover)</button>
          <button id="plotDirMapBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-map-pin"></i> Plot on GEOINT Map</button>
          <span id="dirStatusText" class="card-desc">Ready. Enter a city/area (e.g., Ahmedabad or Bengaluru) and click Discover.</span>
        </div>
      </div>

      <!-- Discovered Businesses Table -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-building" style="color:var(--accent-emerald);"></i> Discovered Businesses &amp; Companies (<span id="dirCountBadge">0</span>)</div>
          <span class="card-desc">Click <strong>Enrich</strong> on any row to pull Emails, Phones, LinkedIn, Directors &amp; Turnover automatically.</span>
        </div>
        <div id="dirResultsContainer">
          <p class="card-desc">No businesses loaded yet. Run an Area Search, load a Folder/Bulk Dataset, or Pull from an open Google Maps / Justdial / IndiaMART / LinkedIn tab.</p>
        </div>
      </div>
    </div>

    <!-- =========================================================
         TAB 2: STATIC REPO FOLDER & OFFLINE BULK COLLECTIONS
         ========================================================= -->
    <div id="dtab-bulk" style="display:none; flex-direction:column; gap:16px;">
      <!-- A. Static Repo Folder Loader (./data/directories/) -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-folder-open" style="color:var(--accent-amber);"></i> Repo Folder Collections (<code>./data/directories/</code> on GitHub Pages)</div>
          <button id="refreshRepoDirsBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-rotate"></i> Refresh Folder</button>
        </div>
        <p class="card-desc">Place any CSV or JSON company collection inside your repo's <code>data/directories/</code> folder and list its filename in <code>data/directories/index.json</code> — it loads directly on GitHub Pages in 1 click with zero server needed.</p>
        <div id="repoDirsList" style="display:flex; flex-wrap:wrap; gap:8px;"></div>
      </div>

      <!-- B. Offline Browser IndexedDB Bulk Vault (MCA RoC, PDL, Overture, Foursquare) -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-database" style="color:var(--accent-cyan);"></i> Offline Browser Bulk Collections (IndexedDB — Unlimited Local Searches)</div>
          <span class="badge badge-success">Works 100% Offline on GitHub Pages</span>
        </div>
        <p class="card-desc">Download free bulk datasets (<strong>India MCA RoC CSV</strong>, <strong>People Data Labs 22M Free Companies</strong>, <strong>Overture Maps Places CSV</strong>, <strong>Foursquare OS Places CSV</strong>) and stream-import them right into your browser's IndexedDB. Search offline and load matches straight into Tab 1 for enrichment.</p>

        <div class="form-row">
          <div class="form-group" style="max-width:250px;">
            <label class="form-label">Collection Source Type</label>
            <select id="dirBulkType" class="select">
              <option value="India MCA RoC CSV">India MCA RoC Master CSV (data.gov.in)</option>
              <option value="PDL Free Companies">People Data Labs Free Company Dataset</option>
              <option value="Overture Maps Places">Overture Maps Places CSV/JSON</option>
              <option value="Foursquare OS Places">Foursquare OS Places CSV</option>
              <option value="UK Companies House">UK Companies House Bulk CSV</option>
              <option value="Custom Business List">Custom Company Directory CSV/JSON</option>
            </select>
          </div>
          <div class="form-group" style="flex:2;">
            <label class="form-label">Select Downloaded CSV / JSON / NDJSON File</label>
            <input type="file" id="dirBulkFile" accept=".csv,.json,.jsonl,.ndjson" class="input">
          </div>
          <button id="dirBulkImportBtn" class="btn btn-primary"><i class="fa-solid fa-upload"></i> Import to Browser Vault</button>
        </div>

        <div id="dirBulkImportStatus" class="card-desc"></div>
        <div id="dirInstalledDatasets" style="display:flex; flex-wrap:wrap; gap:8px;"></div>

        <div class="form-row" style="padding-top:10px; border-top:1px solid var(--border-subtle);">
          <div class="form-group" style="flex:2;">
            <label class="form-label">Search Imported Offline Collections (City, Sector, Company Name, CIN, Capital)</label>
            <input type="text" id="dirBulkQuery" class="input" placeholder="e.g., Ahmedabad Private Limited, Pharma, Rajkot, Software...">
          </div>
          <button id="runDirBulkSearchBtn" class="btn btn-success"><i class="fa-solid fa-magnifying-glass"></i> Search Offline Vault</button>
          <button id="loadBulkToFinderBtn" class="btn btn-secondary"><i class="fa-solid fa-arrow-up-right-from-square"></i> Send Hits to Main Table</button>
        </div>

        <div id="dirBulkSearchOut"></div>
      </div>

      <!-- C. Free-Forever Bulk Download Directory -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-cloud-arrow-down" style="color:var(--accent-emerald);"></i> Free-Forever Official Bulk Datasets (Download &amp; Import)</div>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <a href="https://www.data.gov.in/catalog/company-master-data" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">India MCA RoC Master CSVs (data.gov.in)</a>
          <a href="https://docs.overturemaps.org/getting-data/" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Overture Maps 90M+ Places (Open Data)</a>
          <a href="https://huggingface.co/datasets/foursquare/fsq-os-places" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Foursquare 100M+ OS Places (Emails/Phones)</a>
          <a href="https://www.peopledatalabs.com/company-dataset" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">People Data Labs 22M+ Free Companies (LinkedIn/Size)</a>
          <a href="https://www.gleif.org/en/lei-data/gleif-concatenated-file/download-the-concatenated-file" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">GLEIF 3.5M+ Global LEI Entities</a>
          <a href="https://download.companieshouse.gov.uk/en_output.html" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">UK Companies House 5M+ Bulk CSV</a>
        </div>
      </div>
    </div>

    <!-- =========================================================
         TAB 3: BATCH AUTO-ENRICHER (EMAILS, LINKEDIN, DIRECTORS & TURNOVER)
         ========================================================= -->
    <div id="dtab-enricher" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-wand-magic-sparkles" style="color:var(--accent-purple);"></i> Bulk Company Enricher (Emails, Phones, LinkedIn, Directors &amp; Turnover)</div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <span class="badge badge-success">Direct Crawl + Hunter + GLEIF + SEC XBRL</span>
          ${hasAbstractCo ? '<span class="badge badge-purple">AbstractAPI v2 Active</span>' : ''}
          ${hasPdl ? '<span class="badge badge-info">PDL API Active</span>' : ''}
        </div>
      </div>
      <p class="card-desc">Paste a list of company names or websites (one per line, e.g., <code>Razorpay | razorpay.com</code> or just <code>zoho.com</code>). Runs Direct Website Deep Crawl, Hunter 13-key Domain Search, GLEIF Legal ID, SEC XBRL Turnover, and optional AbstractAPI/PDL enrichment.</p>
      <div class="form-group">
        <label class="form-label">Companies to Enrich (Max 15 per batch, one per line)</label>
        <textarea id="batchEnrichInput" class="textarea" style="min-height:140px;" placeholder="Razorpay | razorpay.com&#10;Zoho Corporation | zoho.com&#10;Infosys | infosys.com"></textarea>
      </div>
      <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
        <button id="runBatchEnrichBtn" class="btn btn-primary"><i class="fa-solid fa-bolt"></i> Enrich All &amp; Load into Directory</button>
        <span id="batchEnrichStatus" class="card-desc"></span>
      </div>
      <div id="batchEnrichLog" class="code-box" style="display:none; max-height:200px; overflow-y:auto;"></div>
    </div>

    <!-- =========================================================
         TAB 4: INDIA & GLOBAL DIRECTORY PORTAL LAUNCHER
         ========================================================= -->
    <div id="dtab-portals" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-compass" style="color:var(--accent-amber);"></i> India &amp; Global Business Directory Portal Launcher</div>
        <button id="pullDirTab4Btn" class="btn btn-success btn-sm"><i class="fa-brands fa-chrome"></i> Pull Open Directory Tab into Table</button>
      </div>
      <p class="card-desc">Launch pre-filtered searches on <strong>Google Maps, Justdial, IndiaMART, TradeIndia, ZaubaCorp, Tofler, AmbitionBox, Clutch, and LinkedIn Companies</strong>. Scroll the results in that tab, then click <strong>Pull Open Directory Tab</strong> to extract every company with zero bot blocks!</p>

      <div class="form-row">
        <div class="form-group" style="flex:1.4;">
          <label class="form-label">Sector / Industry / Product</label>
          <input type="text" id="portalSectorInput" class="input" placeholder="e.g., IT Companies, Ceramic Manufacturers, Pharma, CA Firms">
        </div>
        <div class="form-group" style="flex:1.2;">
          <label class="form-label">City / District / State</label>
          <input type="text" id="portalAreaInput" class="input" placeholder="e.g., Morbi, Rajkot, Ahmedabad, Pune, Bengaluru">
        </div>
        <button id="buildPortalsBtn" class="btn btn-primary"><i class="fa-solid fa-bolt"></i> Generate Portal Links</button>
      </div>

      <div id="portalLinksGrid" style="display:flex; flex-wrap:wrap; gap:10px;"></div>
    </div>

    <!-- =========================================================
         TAB 5: SAVED BUSINESS LEADS CRM
         ========================================================= -->
    <div id="dtab-leads" style="display:none; flex-direction:column; gap:16px;">
      <div class="grid-4" id="dirLeadsKpi" style="margin-bottom:0;"></div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-address-book" style="color:var(--accent-emerald);"></i> Saved Companies &amp; B2B Leads CRM</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <input type="text" id="leadsSearchInput" class="input" placeholder="Filter saved companies..." style="width:200px; padding:6px 10px;">
            <button id="exportLeadsXlsxBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> XLSX</button>
            <button id="exportLeadsCsvBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-csv"></i> CSV</button>
            <button id="exportLeadsJsonBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> JSON</button>
          </div>
        </div>
        <div id="dirLeadsTableContainer"></div>
      </div>
    </div>
  `;

  /* =========================================================
     TAB SWITCHING
     ========================================================= */
  const dPanels = {
    finder: container.querySelector('#dtab-finder'),
    bulk: container.querySelector('#dtab-bulk'),
    enricher: container.querySelector('#dtab-enricher'),
    portals: container.querySelector('#dtab-portals'),
    leads: container.querySelector('#dtab-leads')
  };

  function switchTab(tabId) {
    container.querySelectorAll('#dirTabs .tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabId);
    });
    Object.entries(dPanels).forEach(([k, el]) => {
      el.style.display = k === tabId ? 'flex' : 'none';
    });
    if (tabId === 'bulk') {
      loadRepoDirsList();
      refreshBulkDatasets();
    }
    if (tabId === 'leads') renderLeadsCRM();
  }

  container.querySelectorAll('#dirTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  function updateLeadsCount() {
    const el = container.querySelector('#dirLeadsCount');
    if (el) el.textContent = String(directoryStore.getLeads().length);
  }

  /* =========================================================
     MAIN COMPANIES TABLE RENDERER (INLINE ENRICH + OSINT PIVOTS)
     ========================================================= */
  function renderActiveCompaniesTable() {
    const outEl = container.querySelector('#dirResultsContainer');
    container.querySelector('#dirCountBadge').textContent = String(activeCompanies.length);

    if (!activeCompanies.length) {
      outEl.innerHTML = `<p class="card-desc">No businesses matched your current query. Try widening the radius, switching to "All Sectors", or pulling from an open Google Maps / Justdial tab.</p>`;
      return;
    }

    outEl.innerHTML = `
      <div class="table-wrap" style="max-height:560px; overflow-y:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Company, Sector &amp; Size</th>
              <th>Address / Location</th>
              <th>Contacts (Web, Email, Phone, LinkedIn)</th>
              <th>Directors &amp; Turnover</th>
              <th style="min-width:225px;">Enrich &amp; OSINT Pivots</th>
            </tr>
          </thead>
          <tbody>
            ${activeCompanies
              .map(
                (c, idx) => `
              <tr>
                <td>
                  <strong>${escapeHtml(c.name)}</strong>
                  ${c.enriched ? '<span class="badge badge-success" style="font-size:9.5px; margin-left:4px;">Enriched</span>' : ''}
                  <div style="display:flex; gap:4px; flex-wrap:wrap; margin-top:4px;">
                    <span class="badge badge-info" style="font-size:10px;">${escapeHtml(c.sector.slice(0, 32))}</span>
                    <span class="badge badge-purple" style="font-size:10px;">${escapeHtml(c.size)}</span>
                  </div>
                  ${c.regId ? `<div class="mono" style="font-size:10.5px; color:var(--accent-cyan); margin-top:3px;">${escapeHtml(c.regId)}</div>` : ''}
                  <div style="font-size:10px; color:var(--text-muted); margin-top:2px;">${escapeHtml(c.source)}</div>
                </td>
                <td style="font-size:11.5px; color:var(--text-secondary); max-width:210px;">
                  ${escapeHtml(c.address || c.city || '—')}
                </td>
                <td style="font-size:11.5px; max-width:240px;">
                  ${c.website ? `<div><a href="${escapeHtml(/^https?:\/\//i.test(c.website) ? c.website : 'https://' + c.website)}" target="_blank" rel="noopener" style="color:var(--accent-cyan);"><i class="fa-solid fa-globe"></i> ${escapeHtml(c.domain || c.website.slice(0, 28))}</a></div>` : ''}
                  ${c.linkedin ? `<div><a href="${escapeHtml(c.linkedin)}" target="_blank" rel="noopener" style="color:var(--accent-primary);"><i class="fa-brands fa-linkedin"></i> LinkedIn</a></div>` : ''}
                  ${c.emails.length ? `<div class="mono" style="color:var(--accent-emerald); word-break:break-all;"><i class="fa-solid fa-envelope"></i> ${escapeHtml(c.emails.slice(0, 2).join(', '))}${c.emails.length > 2 ? ` (+${c.emails.length - 2})` : ''}</div>` : ''}
                  ${c.phones.length ? `<div class="mono" style="color:var(--accent-amber);"><i class="fa-solid fa-phone"></i> ${escapeHtml(c.phones.slice(0, 2).join(', '))}</div>` : ''}
                  ${!c.website && !c.linkedin && !c.emails.length && !c.phones.length ? '<span style="color:var(--text-muted);">Click Enrich or Prospector</span>' : ''}
                </td>
                <td style="font-size:11.5px; max-width:200px;">
                  ${c.turnover ? `<div class="mono" style="color:var(--accent-emerald); font-weight:600;">${escapeHtml(c.turnover)}</div>` : ''}
                  ${c.employees ? `<div style="font-size:11px; color:var(--text-secondary);"><i class="fa-solid fa-users"></i> ${escapeHtml(c.employees)} staff</div>` : ''}
                  ${c.directors.length ? `<div style="margin-top:3px; color:var(--text-primary);">${escapeHtml(c.directors.slice(0, 3).join(' • '))}${c.directors.length > 3 ? ` (+${c.directors.length - 3})` : ''}</div>` : (!c.turnover && !c.employees ? '<span style="color:var(--text-muted);">—</span>' : '')}
                </td>
                <td>
                  <div style="display:flex; flex-wrap:wrap; gap:4px;">
                    <button class="btn btn-primary btn-xs" data-dir-enrich="${idx}" title="Auto-Enrich Emails, Phones, LinkedIn, Directors & Turnover"><i class="fa-solid fa-wand-magic-sparkles"></i> Enrich</button>
                    <button class="btn btn-success btn-xs" data-dir-save="${idx}" title="Save to Leads CRM"><i class="fa-solid fa-bookmark"></i> Save</button>
                    <button class="pivot-chip" data-dir-prosp="${idx}" title="Open in Company & People Prospector"><i class="fa-solid fa-user-tie"></i> Staff</button>
                    <button class="pivot-chip" data-dir-gov="${idx}" title="Check GLEIF / MCA / SEC Registry"><i class="fa-solid fa-landmark"></i> Gov</button>
                    <button class="pivot-chip" data-dir-graph="${idx}" title="Plot Company, Contacts & Directors in Maltego Graph"><i class="fa-solid fa-diagram-project"></i></button>
                  </div>
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    outEl.querySelectorAll('[data-dir-enrich]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.dirEnrich);
        const target = activeCompanies[idx];
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i>`;
        try {
          const { company, logs } = await enrichCompanyRecord(target);
          activeCompanies[idx] = company;
          renderActiveCompaniesTable();
          showToast(`Enriched ${company.name}: ${logs[0] || 'Done'}`, 'success');
        } catch (err) {
          showToast(`Enrich failed: ${err.message}`, 'error');
          btn.disabled = false;
          btn.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles"></i> Enrich`;
        }
      });
    });

    outEl.querySelectorAll('[data-dir-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = activeCompanies[Number(btn.dataset.dirSave)];
        const res = directoryStore.upsertLead(c);
        updateLeadsCount();
        showToast(res.added ? `Saved "${c.name}" to Leads CRM!` : `Updated "${c.name}" in Leads CRM.`, 'success');
      });
    });

    outEl.querySelectorAll('[data-dir-prosp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = activeCompanies[Number(btn.dataset.dirProsp)];
        pivotTo('prospector', { domain: c.domain || '', company: c.name, autoRun: Boolean(c.domain) });
      });
    });

    outEl.querySelectorAll('[data-dir-gov]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = activeCompanies[Number(btn.dataset.dirGov)];
        pivotTo('gov-registry', { query: c.name, autoRun: true });
      });
    });

    outEl.querySelectorAll('[data-dir-graph]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = activeCompanies[Number(btn.dataset.dirGraph)];
        const cid = c.domain || c.regId || `org:${c.name}`;
        storage.addGraphEntity(cid, c.name, c.domain ? 'domain' : 'company', c);
        c.emails.slice(0, 8).forEach((em) => {
          storage.addGraphEntity(em, em, 'email');
          storage.addGraphLink(cid, em, 'HAS_EMAIL');
        });
        c.phones.slice(0, 5).forEach((ph) => {
          storage.addGraphEntity(ph, ph, 'phone');
          storage.addGraphLink(cid, ph, 'HAS_PHONE');
        });
        c.directors.slice(0, 8).forEach((d) => {
          storage.addGraphEntity(`person:${d}`, d, 'person');
          storage.addGraphLink(cid, `person:${d}`, 'DIRECTOR_LEADER');
        });
        showToast(`Plotted ${c.name} in Maltego Graph!`, 'success');
        pivotTo('intel-graph', { tab: 'graph' });
      });
    });
  }

  /* =========================================================
     TAB 1: AREA & SECTOR DISCOVERY RUNNER
     ========================================================= */
  async function runAreaDiscovery() {
    const area = container.querySelector('#dirAreaInput').value.trim();
    const countryCode = container.querySelector('#dirCountrySelect').value;
    const countryName = COUNTRY_WIKIDATA_MAP.find((c) => c.code === countryCode)?.name || countryCode;
    const sectorId = container.querySelector('#dirSectorSelect').value;
    const radiusMeters = Number(container.querySelector('#dirRadiusSelect').value) || 5000;
    const keyword = container.querySelector('#dirKeywordInput').value.trim();
    const sizeFilter = container.querySelector('#dirSizeFilter').value;
    const sources = Array.from(container.querySelectorAll('.dir-src:checked')).map((c) => c.value);

    if (!sources.length) return showToast('Select at least one discovery source.', 'warning');
    if (!area && (sources.includes('overpass') || sources.includes('geoapify'))) {
      return showToast('Enter a City or Area (e.g., Ahmedabad, Rajkot, Bengaluru) for area-based search.', 'warning');
    }

    const btn = container.querySelector('#runDirSearchBtn');
    const statusEl = container.querySelector('#dirStatusText');
    btn.disabled = true;
    statusEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Resolving coordinates &amp; querying ${sources.length} live source(s)...`;

    try {
      let coords = null;
      if (area && (sources.includes('overpass') || sources.includes('geoapify'))) {
        coords = await resolveAreaCoordinates(area, countryName);
      }

      const tasks = [];
      const addTask = (label, p) => {
        tasks.push(
          p
            .then((rows) => ({ label, ok: true, rows: Array.isArray(rows) ? rows : [] }))
            .catch((err) => ({ label, ok: false, err: err.message, rows: [] }))
        );
      };

      if (sources.includes('overpass') && coords) {
        addTask('OSM Overpass', searchOverpassBusinesses({ lat: coords.lat, lon: coords.lon, radiusMeters, sectorId, cityHint: area, countryCode }));
      }
      if (sources.includes('geoapify') && coords) {
        addTask('Geoapify', searchGeoapifyBusinesses({ lat: coords.lat, lon: coords.lon, radiusMeters, sectorId, nameFilter: keyword }));
      }
      if (sources.includes('gleif')) {
        addTask('GLEIF', searchGleifByLocation({ countryCode, city: area, nameQuery: keyword }));
      }
      if (sources.includes('wikidata')) {
        addTask('Wikidata', searchWikidataDirectory({ countryCode, city: area, sectorId }));
      }

      const results = await Promise.all(tasks);
      const rawAll = results.flatMap((r) => r.rows);
      const failed = results.filter((r) => !r.ok).map((r) => `${r.label}: ${r.err}`);

      activeCompanies = deduplicateCompanies(rawAll, { keyword, sizeFilter });
      renderActiveCompaniesTable();

      statusEl.textContent = `Found ${activeCompanies.length} deduplicated companies (${rawAll.length} raw hits)${coords ? ` around ${coords.lat.toFixed(3)}, ${coords.lon.toFixed(3)}` : ''}.${failed.length ? ` Warnings: ${failed.join(' | ')}` : ''}`;
      storage.incrementStat('totalScans');
      storage.addHistory('Company Directory', `${area || countryName} (${sectorId})`, `${activeCompanies.length} companies found`);
    } catch (err) {
      statusEl.innerHTML = `<span style="color:var(--accent-rose);">${escapeHtml(err.message)}</span>`;
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  container.querySelector('#runDirSearchBtn').addEventListener('click', runAreaDiscovery);
  container.querySelector('#dirAreaInput').addEventListener('keypress', (e) => e.key === 'Enter' && runAreaDiscovery());

  container.querySelector('#batchEnrichTopBtn').addEventListener('click', async () => {
    const targets = activeCompanies.map((c, idx) => ({ c, idx })).filter((x) => !x.c.enriched).slice(0, 5);
    if (!targets.length) return showToast('No un-enriched companies in the current table.', 'info');
    const statusEl = container.querySelector('#dirStatusText');
    const btn = container.querySelector('#batchEnrichTopBtn');
    btn.disabled = true;

    for (let i = 0; i < targets.length; i++) {
      const { c, idx } = targets[i];
      statusEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Enriching (${i + 1}/${targets.length}): <strong>${escapeHtml(c.name)}</strong>...`;
      try {
        const { company } = await enrichCompanyRecord(c);
        activeCompanies[idx] = company;
        renderActiveCompaniesTable();
      } catch {
        // continue batch
      }
    }
    statusEl.textContent = `Completed auto-enrichment for ${targets.length} companies.`;
    btn.disabled = false;
    showToast(`Enriched ${targets.length} companies!`, 'success');
  });

  container.querySelector('#plotDirMapBtn').addEventListener('click', () => {
    const geoRows = activeCompanies.filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon));
    if (!geoRows.length) return showToast('No businesses in the table have GPS coordinates.', 'info');
    geoRows.slice(0, 60).forEach((c) => {
      storage.addGeoPin({
        lat: c.lat,
        lon: c.lon,
        label: c.name,
        type: c.sector,
        detail: [c.address, c.phones[0], c.website].filter(Boolean).join(' • ')
      });
    });
    showToast(`Plotted ${Math.min(geoRows.length, 60)} businesses on GEOINT Map!`, 'success');
    pivotTo('intel-graph', { tab: 'map' });
  });

  /* =========================================================
     EXTENSION v1.3.0: PULL OPEN DIRECTORY TAB
     ========================================================= */
  async function pullOpenDirectoryTab() {
    try {
      const res = await localBridge.extScrapeDirectoryTab();
      const raw = res?.companies || [];
      if (!raw.length) {
        return showToast('No company cards found on the open directory tab. Scroll down to load results and retry.', 'warning');
      }
      const imported = raw.map(normalizeCompany);
      activeCompanies = deduplicateCompanies([...imported, ...activeCompanies]);
      renderActiveCompaniesTable();
      switchTab('finder');
      storage.addHistory('Extension Directory Pull', res.tabTitle || 'Directory Tab', `${imported.length} companies extracted`);
      showToast(`Extracted ${imported.length} companies from "${res.tabTitle?.slice(0, 40)}"!`, 'success');
    } catch (err) {
      showToast(err.message, 'warning');
    }
  }

  container.querySelector('#pullDirTab1Btn').addEventListener('click', pullOpenDirectoryTab);
  container.querySelector('#pullDirTab4Btn').addEventListener('click', pullOpenDirectoryTab);

  /* =========================================================
     EXPORTS (TAB 1)
     ========================================================= */
  container.querySelector('#exportDirXlsxBtn').addEventListener('click', () => {
    if (!activeCompanies.length) return showToast('No companies to export.', 'info');
    exporter.toXLSX(companiesToExportRows(activeCompanies), 'CompanyDirectory', `company-directory-${new Date().toISOString().slice(0, 10)}.xlsx`);
  });
  container.querySelector('#exportDirCsvBtn').addEventListener('click', () => {
    if (!activeCompanies.length) return showToast('No companies to export.', 'info');
    downloadCSV(companiesToExportRows(activeCompanies), `company-directory-${new Date().toISOString().slice(0, 10)}.csv`);
  });
  container.querySelector('#exportDirJsonBtn').addEventListener('click', () => {
    if (!activeCompanies.length) return showToast('No companies to export.', 'info');
    exporter.toJSON(activeCompanies, `company-directory-${new Date().toISOString().slice(0, 10)}.json`);
  });

  /* =========================================================
     TAB 2: STATIC REPO FOLDER & INDEXEDDB BULK COLLECTIONS
     ========================================================= */
  async function loadRepoDirsList() {
    const el = container.querySelector('#repoDirsList');
    const files = await listStaticRepoDirectories();
    if (!files.length) {
      el.innerHTML = `<span class="card-desc">No static files listed in <code>./data/directories/index.json</code> yet. Drop CSV/JSON files into <code>data/directories/</code> and add their names to <code>index.json</code>.</span>`;
      return;
    }

    el.innerHTML = files
      .map(
        (f) => `
      <div class="status-pill" style="gap:8px;">
        <span><strong>${escapeHtml(f.label || f.file)}</strong> <span class="mono" style="font-size:11px; color:var(--text-muted);">${escapeHtml(f.file)}</span></span>
        <button class="btn btn-primary btn-xs" data-load-repo-dir="${escapeHtml(f.file)}">Load into Table</button>
      </div>`
      )
      .join('');

    el.querySelectorAll('[data-load-repo-dir]').forEach((b) => {
      b.addEventListener('click', async () => {
        const fname = b.dataset.loadRepoDir;
        try {
          const rows = await fetchStaticRepoDirectoryFile(fname);
          activeCompanies = deduplicateCompanies([...rows, ...activeCompanies]);
          renderActiveCompaniesTable();
          switchTab('finder');
          showToast(`Loaded ${rows.length} companies from ./data/directories/${fname}!`, 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  container.querySelector('#refreshRepoDirsBtn').addEventListener('click', loadRepoDirsList);

  async function refreshBulkDatasets() {
    const el = container.querySelector('#dirInstalledDatasets');
    try {
      const ds = await localRegistry.listDatasets();
      el.innerHTML = ds.length
        ? ds
            .map(
              (d) => `
          <div class="status-pill" style="gap:8px;">
            <span><strong>${escapeHtml(d.fileName)}</strong> <span class="badge badge-info">${escapeHtml(d.datasetType)}</span> <span class="mono">${d.rowCount.toLocaleString()} rows</span></span>
            <button class="btn btn-danger btn-xs" data-del-dir-ds="${escapeHtml(d.id)}"><i class="fa-solid fa-xmark"></i></button>
          </div>`
            )
            .join('')
        : `<span class="card-desc">No browser bulk files imported yet.</span>`;

      el.querySelectorAll('[data-del-dir-ds]').forEach((b) => {
        b.addEventListener('click', async () => {
          await localRegistry.deleteDataset(b.dataset.delDirDs);
          refreshBulkDatasets();
          showToast('Dataset removed from IndexedDB.', 'info');
        });
      });
    } catch (err) {
      el.innerHTML = `<span style="color:var(--accent-rose);">${escapeHtml(err.message)}</span>`;
    }
  }

  container.querySelector('#dirBulkImportBtn').addEventListener('click', async () => {
    const file = container.querySelector('#dirBulkFile').files[0];
    const type = container.querySelector('#dirBulkType').value;
    const statusEl = container.querySelector('#dirBulkImportStatus');
    const btn = container.querySelector('#dirBulkImportBtn');
    if (!file) return showToast('Select a downloaded CSV/JSON file first.', 'warning');

    btn.disabled = true;
    statusEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Indexing ${escapeHtml(file.name)} into browser IndexedDB...`;
    try {
      const meta = await localRegistry.importFile(file, type, (m) => (statusEl.textContent = m));
      statusEl.innerHTML = `<span class="badge badge-success">INDEXED ${meta.rowCount.toLocaleString()} COMPANIES</span> from <strong>${escapeHtml(meta.fileName)}</strong>.`;
      container.querySelector('#dirBulkFile').value = '';
      refreshBulkDatasets();
      showToast(`Indexed ${meta.rowCount.toLocaleString()} records offline!`, 'success');
    } catch (err) {
      statusEl.innerHTML = `<span style="color:var(--accent-rose);">${escapeHtml(err.message)}</span>`;
    } finally {
      btn.disabled = false;
    }
  });

  const runBulkOfflineSearch = async () => {
    const q = container.querySelector('#dirBulkQuery').value.trim();
    const out = container.querySelector('#dirBulkSearchOut');
    if (!q) return showToast('Enter search keywords (city, sector, or company name).', 'warning');

    const t0 = performance.now();
    const hits = await localRegistry.search(q, '', 100);
    const ms = Math.round(performance.now() - t0);
    bulkSearchHits = hits;

    if (!hits.length) {
      out.innerHTML = `<p class="card-desc">0 offline matches for "${escapeHtml(q)}" (${ms} ms).</p>`;
      return;
    }

    out.innerHTML = `
      <div class="card-desc" style="margin-bottom:6px;">Found <strong>${hits.length}</strong> offline record(s) in <strong>${ms} ms</strong>. Click <strong>Send Hits to Main Table</strong> to enrich or export them.</div>
      <div class="table-wrap" style="max-height:300px; overflow-y:auto;">
        <table class="data-table">
          <thead><tr><th>Company / Entity</th><th>ID / CIN</th><th>Status / Type</th><th>Address / Location</th></tr></thead>
          <tbody>
            ${hits
              .slice(0, 50)
              .map(
                (h) => `
              <tr>
                <td><strong>${escapeHtml(h.name)}</strong></td>
                <td class="mono" style="font-size:11.5px; color:var(--accent-cyan);">${escapeHtml(h.idCode || '—')}</td>
                <td style="font-size:11.5px;">${escapeHtml(h.status || h.datasetType)}</td>
                <td style="font-size:11.5px; color:var(--text-secondary);">${escapeHtml(h.location || '—')}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  };

  container.querySelector('#runDirBulkSearchBtn').addEventListener('click', runBulkOfflineSearch);
  container.querySelector('#dirBulkQuery').addEventListener('keypress', (e) => e.key === 'Enter' && runBulkOfflineSearch());

  container.querySelector('#loadBulkToFinderBtn').addEventListener('click', () => {
    if (!bulkSearchHits.length) return showToast('Run an offline search first.', 'info');
    const mapped = bulkSearchHits.map((h) => {
      const r = h.raw || {};
      return normalizeCompany({
        name: h.name,
        regId: h.idCode,
        address: h.location,
        sector: r.industry || r.CompanyCategory || r.sector || h.datasetType,
        size: r.size || r.employee_range || '',
        turnover: r.PaidupCapital || r.AuthorizedCapital || r.turnover || r.revenue || '',
        website: r.website || r.domain || '',
        linkedin: r.linkedin_url || r.linkedin || '',
        email: r.email || '',
        phone: r.tel || r.phone || '',
        source: `Vault:${h.datasetType}`
      });
    });
    activeCompanies = deduplicateCompanies([...mapped, ...activeCompanies]);
    renderActiveCompaniesTable();
    switchTab('finder');
    showToast(`Loaded ${mapped.length} offline vault records into main table!`, 'success');
  });

  /* =========================================================
     TAB 3: BATCH AUTO-ENRICHER
     ========================================================= */
  container.querySelector('#runBatchEnrichBtn').addEventListener('click', async () => {
    const rawLines = container
      .querySelector('#batchEnrichInput')
      .value.split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 15);
    if (!rawLines.length) return showToast('Paste at least one company name or domain.', 'warning');

    const btn = container.querySelector('#runBatchEnrichBtn');
    const statusEl = container.querySelector('#batchEnrichStatus');
    const logEl = container.querySelector('#batchEnrichLog');
    btn.disabled = true;
    logEl.style.display = 'block';
    logEl.textContent = '';

    const enrichedBatch = [];
    for (let i = 0; i < rawLines.length; i++) {
      const parts = rawLines[i].split('|').map((s) => s.trim());
      const isSingleDomain = parts.length === 1 && /\.[a-z]{2,}$/i.test(parts[0]) && !parts[0].includes(' ');
      const seed = normalizeCompany({
        name: isSingleDomain ? parts[0].split('.')[0] : parts[0],
        website: parts[1] || (isSingleDomain ? parts[0] : ''),
        source: 'Batch Enricher'
      });

      statusEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Enriching (${i + 1}/${rawLines.length}): ${escapeHtml(seed.name)}...`;
      try {
        const { company, logs } = await enrichCompanyRecord(seed);
        enrichedBatch.push(company);
        logEl.textContent += `[${i + 1}/${rawLines.length}] ${company.name} → ${logs.join(' | ')}\n`;
      } catch (err) {
        logEl.textContent += `[${i + 1}/${rawLines.length}] ${seed.name} → Error: ${err.message}\n`;
      }
    }

    activeCompanies = deduplicateCompanies([...enrichedBatch, ...activeCompanies]);
    renderActiveCompaniesTable();
    statusEl.textContent = `Finished enriching ${enrichedBatch.length} companies — loaded into Tab 1!`;
    btn.disabled = false;
    showToast(`Enriched ${enrichedBatch.length} companies!`, 'success');
  });

  /* =========================================================
     TAB 4: INDIA & GLOBAL PORTAL LAUNCHER
     ========================================================= */
  function renderPortalLinks() {
    const sec = container.querySelector('#portalSectorInput').value.trim();
    const area = container.querySelector('#portalAreaInput').value.trim();
    const links = buildDirectoryPortalLinks(sec, area, 'India');
    container.querySelector('#portalLinksGrid').innerHTML = links
      .map(
        (l) => `
      <a href="${escapeHtml(l.url)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">
        <i class="fa-solid ${l.icon}" style="color:var(--accent-cyan);"></i> ${escapeHtml(l.name)}
      </a>`
      )
      .join('');
  }

  container.querySelector('#buildPortalsBtn').addEventListener('click', () => {
    renderPortalLinks();
    storage.incrementStat('dorksLaunched');
  });
  renderPortalLinks();

  /* =========================================================
     TAB 5: SAVED BUSINESS LEADS CRM
     ========================================================= */
  function renderLeadsCRM() {
    const all = directoryStore.getLeads();
    updateLeadsCount();
    const q = (container.querySelector('#leadsSearchInput')?.value || '').trim().toLowerCase();
    const rows = q
      ? all.filter((c) => `${c.name} ${c.sector} ${c.city} ${c.address} ${c.emails.join(' ')} ${c.directors.join(' ')}`.toLowerCase().includes(q))
      : all;

    container.querySelector('#dirLeadsKpi').innerHTML = `
      <div class="kpi-card">
        <span class="kpi-label">Saved Companies</span>
        <span class="kpi-value">${all.length}</span>
        <span class="kpi-sub">Total leads CRM</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">With Emails</span>
        <span class="kpi-value" style="color:var(--accent-emerald);">${all.filter((x) => x.emails?.length).length}</span>
        <span class="kpi-sub">Ready for outreach</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">With Directors / Turnover</span>
        <span class="kpi-value" style="color:var(--accent-amber);">${all.filter((x) => x.directors?.length || x.turnover).length}</span>
        <span class="kpi-sub">Decision-maker intel</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">With LinkedIn / Web</span>
        <span class="kpi-value" style="color:var(--accent-cyan);">${all.filter((x) => x.linkedin || x.website).length}</span>
        <span class="kpi-sub">Verified digital presence</span>
      </div>
    `;

    const out = container.querySelector('#dirLeadsTableContainer');
    if (!rows.length) {
      out.innerHTML = `<p class="card-desc">No saved leads yet. Click <strong>Save</strong> on any discovered business in Tab 1 to build your B2B directory.</p>`;
      return;
    }

    out.innerHTML = `
      <div class="table-wrap" style="max-height:460px; overflow-y:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Company &amp; Sector</th>
              <th>Contacts</th>
              <th>Turnover / Directors</th>
              <th>Notes</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (c) => `
              <tr>
                <td>
                  <strong>${escapeHtml(c.name)}</strong>
                  <div style="font-size:11px; color:var(--accent-cyan);">${escapeHtml(c.sector)} • ${escapeHtml(c.size)}</div>
                  <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(c.address || c.city)}</div>
                </td>
                <td style="font-size:11.5px;">
                  ${c.emails.length ? `<div class="mono" style="color:var(--accent-emerald);">${escapeHtml(c.emails.slice(0, 2).join(', '))}</div>` : ''}
                  ${c.phones.length ? `<div class="mono" style="color:var(--accent-amber);">${escapeHtml(c.phones.slice(0, 2).join(', '))}</div>` : ''}
                  ${c.linkedin ? `<a href="${escapeHtml(c.linkedin)}" target="_blank" rel="noopener" style="color:var(--accent-primary);">LinkedIn</a>` : ''}
                </td>
                <td style="font-size:11.5px;">
                  ${c.turnover ? `<div class="mono">${escapeHtml(c.turnover)}</div>` : ''}
                  <div>${escapeHtml(c.directors.slice(0, 2).join(', ') || '—')}</div>
                </td>
                <td>
                  <input type="text" class="input" data-lead-note="${escapeHtml(c.id)}" value="${escapeHtml(c.notes || '')}" placeholder="Add outreach note..." style="padding:5px 8px; font-size:11.5px;">
                </td>
                <td>
                  <div style="display:flex; gap:4px; flex-wrap:wrap;">
                    <button class="pivot-chip" data-lead-prosp="${escapeHtml(c.id)}" title="Open in Prospector"><i class="fa-solid fa-user-tie"></i></button>
                    <button class="pivot-chip" data-lead-case="${escapeHtml(c.id)}" title="Save to Casebook"><i class="fa-solid fa-folder-plus"></i></button>
                    <button class="btn btn-danger btn-xs" data-lead-del="${escapeHtml(c.id)}"><i class="fa-solid fa-trash"></i></button>
                  </div>
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    out.querySelectorAll('[data-lead-note]').forEach((el) => {
      el.addEventListener('change', () => directoryStore.updateLead(el.dataset.leadNote, { notes: el.value.trim() }));
    });
    out.querySelectorAll('[data-lead-prosp]').forEach((b) => {
      b.addEventListener('click', () => {
        const c = directoryStore.getLeads().find((x) => x.id === b.dataset.leadProsp);
        if (c) pivotTo('prospector', { domain: c.domain || '', company: c.name, autoRun: Boolean(c.domain) });
      });
    });
    out.querySelectorAll('[data-lead-case]').forEach((b) => {
      b.addEventListener('click', () => {
        const c = directoryStore.getLeads().find((x) => x.id === b.dataset.leadCase);
        if (!c) return;
        storage.saveCase({
          title: `Company Profile: ${c.name}`,
          target: c.domain || c.regId || c.name,
          category: 'Company Directory',
          severity: 'Low',
          notes: `${c.sector} | ${c.size} | Turnover: ${c.turnover || 'N/A'} | Directors: ${c.directors.join(', ') || 'N/A'}`,
          payload: c
        });
        showToast(`Saved "${c.name}" to Casebook!`, 'success');
      });
    });
    out.querySelectorAll('[data-lead-del]').forEach((b) => {
      b.addEventListener('click', () => {
        directoryStore.deleteLead(b.dataset.leadDel);
        renderLeadsCRM();
      });
    });
  }

  container.querySelector('#leadsSearchInput').addEventListener('input', renderLeadsCRM);
  container.querySelector('#exportLeadsXlsxBtn').addEventListener('click', () => {
    const list = directoryStore.getLeads();
    if (!list.length) return showToast('No saved leads.', 'info');
    exporter.toXLSX(companiesToExportRows(list), 'SavedLeads', `saved-business-leads-${new Date().toISOString().slice(0, 10)}.xlsx`);
  });
  container.querySelector('#exportLeadsCsvBtn').addEventListener('click', () => {
    const list = directoryStore.getLeads();
    if (!list.length) return showToast('No saved leads.', 'info');
    downloadCSV(companiesToExportRows(list), `saved-business-leads-${new Date().toISOString().slice(0, 10)}.csv`);
  });
  container.querySelector('#exportLeadsJsonBtn').addEventListener('click', () => {
    const list = directoryStore.getLeads();
    if (!list.length) return showToast('No saved leads.', 'info');
    exporter.toJSON(list, `saved-business-leads-${new Date().toISOString().slice(0, 10)}.json`);
  });

  // Handle incoming cross-module pivot params
  if (params?.tab) switchTab(params.tab);
  if (params?.area) container.querySelector('#dirAreaInput').value = params.area;
  if (params?.sector) container.querySelector('#dirSectorSelect').value = params.sector;
  if (params?.autoRun) runAreaDiscovery();
}