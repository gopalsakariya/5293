import { apiManager } from '../core/apiManager.js';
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

export function renderGovRegistry(container, params = null) {
  let lastBulkHits = [];

  container.innerHTML = `
    <div class="tabs" id="govTabs">
      <button class="tab-btn active" data-tab="gleif"><i class="fa-solid fa-sitemap"></i> GLEIF Ownership Tree</button>
      <button class="tab-btn" data-tab="india-gov"><i class="fa-solid fa-landmark"></i> India MCA21 &amp; data.gov.in</button>
      <button class="tab-btn" data-tab="sec"><i class="fa-solid fa-file-invoice-dollar"></i> US SEC EDGAR</button>
      <button class="tab-btn" data-tab="uk-ch"><i class="fa-solid fa-crown"></i> UK Companies House</button>
      <button class="tab-btn" data-tab="bulk-vault"><i class="fa-solid fa-database"></i> Local Bulk Gov &amp; Leaks Vault</button>
    </div>

    <!-- TAB 1: GLEIF Level-1 & Level-2 Corporate Ownership Tree -->
    <div id="gtab-gleif" class="card">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-sitemap" style="color:var(--accent-cyan);"></i> GLEIF Global Corporate Ownership Tree ("Who Owns Whom")</div>
        <span class="badge badge-success">3.5M+ Entities • Free Zero-Key API</span>
      </div>
      <p class="card-desc">Search any Indian or global company name (or 20-char LEI) to inspect official legal registrations, Direct Parent, Ultimate Parent, and Subsidiaries — then plot the ownership tree in the Maltego Graph.</p>
      <div class="form-row">
        <input type="text" id="gleifSearchInput" class="input" placeholder="e.g., Infosys, Tata Consultancy, Reliance, or 20-char LEI" style="flex:1;">
        <button id="runGleifSearchBtn" class="btn btn-primary"><i class="fa-solid fa-magnifying-glass"></i> Search Entities</button>
      </div>
      <div id="gleifSearchOut"></div>
      <div id="gleifTreeOut"></div>
    </div>

    <!-- TAB 2: India MCA21 V3 Extension Pull & OGD data.gov.in API -->
    <div id="gtab-india-gov" style="display:none; flex-direction:column; gap:18px;">
      <div class="grid-2" style="margin-bottom:0;">
        <!-- A. 1-Click MCA21 V3 / ZaubaCorp Extension Extractor -->
        <div class="card">
          <div class="card-header">
            <div class="card-title"><i class="fa-brands fa-chrome" style="color:var(--accent-amber);"></i> 1-Click MCA21 / ZaubaCorp / Tofler Tab Pull</div>
            <span class="badge badge-warning">Uses Companion Extension</span>
          </div>
          <p class="card-desc">
            Open any company's page on <strong>mca.gov.in</strong>, <strong>zaubacorp.com</strong>, or <strong>tofler.in</strong> in Chrome/Edge, then click below to extract Master Data, CIN, Directors/DINs, and Charges straight into your suite &amp; Maltego Graph.
          </p>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="pullMcaTabBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-magnet"></i> Extract Open MCA / Zauba Tab</button>
            <a href="https://www.mca.gov.in/content/mca/global/en/mca/master-data/MDS.html" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Open MCA21 Portal</a>
          </div>
          <div id="mcaTabPullOut"></div>
        </div>

        <!-- B. OGD India data.gov.in Live MCA API -->
        <div class="card">
          <div class="card-header">
            <div class="card-title"><i class="fa-solid fa-landmark" style="color:var(--accent-emerald);"></i> OGD India (data.gov.in) Live MCA API</div>
            <span class="badge badge-info">Free data.gov.in Key</span>
          </div>
          <p class="card-desc">Query official Registrar of Companies (RoC) master records directly via your free <code>data.gov.in</code> API key (configured in Vault &amp; Settings).</p>
          <div class="form-row">
            <input type="text" id="dataGovQuery" class="input" placeholder="Company Name or 21-digit CIN" style="flex:1;">
            <button id="runDataGovBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-search"></i> Query OGD</button>
          </div>
          <div id="dataGovOut"></div>
        </div>
      </div>
    </div>

    <!-- TAB 3: US SEC EDGAR -->
    <div id="gtab-sec" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-file-invoice-dollar" style="color:var(--accent-emerald);"></i> US SEC EDGAR Corporate &amp; Filing Registry</div>
        <span class="badge badge-success">1.1M+ Public Filers • Free Govt API</span>
      </div>
      <p class="card-desc">Search public companies (including Indian ADRs like <code>INFY</code>, <code>HDB</code>, <code>WIT</code>, <code>MMYT</code>) by name, ticker, or CIK to view official 10-K, 20-F, and 8-K filings.</p>
      <div class="form-row">
        <input type="text" id="secSearchInput" class="input" placeholder="e.g., INFY, Infosys, HDFC, Apple, or CIK" style="flex:1;">
        <button id="runSecSearchBtn" class="btn btn-primary"><i class="fa-solid fa-magnifying-glass"></i> Search EDGAR</button>
      </div>
      <div id="secSearchOut"></div>
      <div id="secFilingsOut"></div>
    </div>

    <!-- TAB 4: UK Companies House -->
    <div id="gtab-uk-ch" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-crown" style="color:var(--accent-purple);"></i> UK Companies House — Directors &amp; Beneficial Owners (PSCs)</div>
        <span class="badge badge-purple">5M+ UK Companies • Free Official Key</span>
      </div>
      <p class="card-desc">Search UK-registered companies, active/resigned directors, and Persons with Significant Control (PSCs). Configure your free UK Companies House API key in <strong>Vault &amp; Settings</strong> (requires Chrome Extension or Local Bridge for browser CORS).</p>
      <div class="form-row">
        <input type="text" id="ukChInput" class="input" placeholder="e.g., Tata Steel UK, Infosys, or Company Number" style="flex:1;">
        <button id="runUkChBtn" class="btn btn-primary"><i class="fa-solid fa-magnifying-glass"></i> Search UK Registry</button>
      </div>
      <div id="ukChOut"></div>
      <div id="ukChDetailOut"></div>
    </div>

    <!-- TAB 5: Local Bulk Government & Leaks Vault (IndexedDB) -->
    <div id="gtab-bulk-vault" style="display:none; flex-direction:column; gap:18px;">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-database" style="color:var(--accent-cyan);"></i> Local Bulk Government &amp; Leaks Vault (Offline IndexedDB)</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="exportBulkHitsXlsx" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> Export Search Hits</button>
            <button id="clearVaultDbBtn" class="btn btn-danger btn-sm"><i class="fa-solid fa-trash"></i> Wipe All Datasets</button>
          </div>
        </div>
        <p class="card-desc">
          Import downloaded official bulk datasets (<strong>data.gov.in MCA RoC CSVs</strong>, <strong>ICIJ Offshore Leaks CSVs</strong>, <strong>OpenSanctions CSV/NDJSON</strong>, <strong>UK Companies House CSV</strong>, or <strong>OpenOwnership JSONL</strong>). Indexed locally in your browser's IndexedDB — persists across reloads and searches offline in milliseconds.
        </p>

        <div class="form-row">
          <div class="form-group" style="max-width:240px;">
            <label class="form-label">Dataset Type</label>
            <select id="bulkDatasetType" class="select">
              <option value="MCA RoC Master CSV">India MCA RoC Master CSV (data.gov.in)</option>
              <option value="ICIJ Offshore Leaks">ICIJ Offshore Leaks CSV (Panama/Pandora)</option>
              <option value="OpenSanctions PEP/Watchlist">OpenSanctions PEP/Sanctions (CSV/NDJSON)</option>
              <option value="UK Companies House">UK Companies House Bulk CSV</option>
              <option value="OpenOwnership BODS">OpenOwnership Beneficial Owners (JSONL)</option>
              <option value="Custom OSINT Dataset">Custom CSV / JSON Dataset</option>
            </select>
          </div>
          <div class="form-group" style="flex:2;">
            <label class="form-label">Select Bulk CSV / JSON / NDJSON File</label>
            <input type="file" id="bulkFileInput" accept=".csv,.json,.jsonl,.ndjson" class="input">
          </div>
          <button id="importBulkBtn" class="btn btn-primary"><i class="fa-solid fa-upload"></i> Stream &amp; Index Locally</button>
        </div>

        <div id="bulkImportStatus" class="card-desc"></div>

        <!-- Installed Datasets List -->
        <div id="installedDatasetsList" style="display:flex; flex-wrap:wrap; gap:8px;"></div>

        <!-- Offline Search Bar -->
        <div class="form-row" style="padding-top:10px; border-top:1px solid var(--border-subtle);">
          <div class="form-group" style="flex:2;">
            <label class="form-label">Offline Instant Search (Company, Director, CIN, Address, Jurisdiction)</label>
            <input type="text" id="bulkSearchInput" class="input" placeholder="Type keywords (e.g., Gujarat Private Limited, director name, CIN)...">
          </div>
          <div class="form-group" style="max-width:220px;">
            <label class="form-label">Filter by Dataset</label>
            <select id="bulkDatasetFilter" class="select">
              <option value="">All Imported Datasets</option>
            </select>
          </div>
          <button id="runBulkSearchBtn" class="btn btn-success"><i class="fa-solid fa-magnifying-glass"></i> Search Vault</button>
        </div>

        <div id="bulkSearchOut"></div>
      </div>

      <!-- Free Official Bulk Download Directory -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-cloud-arrow-down" style="color:var(--accent-emerald);"></i> Official Free Bulk Dataset Download Links</div>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <a href="https://www.data.gov.in/catalog/company-master-data" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">India MCA RoC Master CSVs (data.gov.in)</a>
          <a href="https://offshoreleaks.icij.org/pages/database" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">ICIJ Offshore Leaks CSV Archive</a>
          <a href="https://www.opensanctions.org/datasets/default/" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">OpenSanctions Bulk CSV/JSON</a>
          <a href="https://www.gleif.org/en/lei-data/gleif-concatenated-file/download-the-concatenated-file" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">GLEIF Concatenated Files</a>
          <a href="https://download.companieshouse.gov.uk/en_output.html" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">UK Companies House Bulk CSV</a>
          <a href="https://www.openownership.org/en/register/" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">OpenOwnership BODS Bulk</a>
        </div>
      </div>
    </div>
  `;

  /* --- Tab Switching --- */
  const gPanels = {
    gleif: container.querySelector('#gtab-gleif'),
    'india-gov': container.querySelector('#gtab-india-gov'),
    sec: container.querySelector('#gtab-sec'),
    'uk-ch': container.querySelector('#gtab-uk-ch'),
    'bulk-vault': container.querySelector('#gtab-bulk-vault')
  };

  function switchTab(tabId) {
    container.querySelectorAll('#govTabs .tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
    Object.entries(gPanels).forEach(([k, el]) => {
      el.style.display = k === tabId ? 'flex' : 'none';
    });
    if (tabId === 'bulk-vault') refreshDatasetsUI();
  }

  container.querySelectorAll('#govTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  /* =========================================================
     TAB 1: GLEIF LEVEL-1 + LEVEL-2 OWNERSHIP TREE
     ========================================================= */
  const gleifSearchOut = container.querySelector('#gleifSearchOut');
  const gleifTreeOut = container.querySelector('#gleifTreeOut');

  async function runGleifSearch() {
    const q = container.querySelector('#gleifSearchInput').value.trim();
    if (!q) return showToast('Enter a company name or LEI.', 'warning');
    gleifSearchOut.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Searching GLEIF Global LEI Registry...</p>`;
    gleifTreeOut.innerHTML = '';

    try {
      const list = await apiManager.fetchGLEIFEntity(q);
      storage.addHistory('GLEIF Search', q, `${list.length} legal entity match(es)`);
      if (!list.length) {
        gleifSearchOut.innerHTML = `<p class="card-desc">No GLEIF legal entities matched "${escapeHtml(q)}".</p>`;
        return;
      }

      gleifSearchOut.innerHTML = `
        <div class="table-wrap" style="margin-top:8px;">
          <table class="data-table">
            <thead>
              <tr><th>Legal Name</th><th>LEI</th><th>Jurisdiction</th><th>Status</th><th>HQ Address</th><th>Action</th></tr>
            </thead>
            <tbody>
              ${list
                .map(
                  (e) => `
                <tr>
                  <td><strong>${escapeHtml(e.legalName)}</strong></td>
                  <td class="mono" style="font-size:11.5px;">${escapeHtml(e.lei)}</td>
                  <td><span class="badge badge-info">${escapeHtml(e.jurisdiction)}</span></td>
                  <td><span class="badge ${e.status === 'ACTIVE' ? 'badge-success' : 'badge-warning'}">${escapeHtml(e.status)}</span></td>
                  <td style="font-size:12px; color:var(--text-secondary);">${escapeHtml(e.hqAddress)}</td>
                  <td>
                    <button class="btn btn-primary btn-xs" data-gleif-tree="${escapeHtml(e.lei)}">
                      <i class="fa-solid fa-sitemap"></i> Ownership Tree
                    </button>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      gleifSearchOut.querySelectorAll('[data-gleif-tree]').forEach((btn) => {
        btn.addEventListener('click', () => loadGleifTree(btn.dataset.gleifTree));
      });
    } catch (err) {
      gleifSearchOut.innerHTML = `<p style="color:var(--accent-rose);">${escapeHtml(err.message)}</p>`;
    }
  }

  async function loadGleifTree(lei) {
    gleifTreeOut.innerHTML = `<p class="card-desc" style="margin-top:10px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Fetching Level-2 Direct Parent, Ultimate Parent &amp; Subsidiaries for ${escapeHtml(lei)}...</p>`;
    try {
      const tree = await apiManager.fetchGLEIFOwnershipTree(lei);
      const ent = tree.entity;
      if (!ent) throw new Error('Entity details unavailable.');

      gleifTreeOut.innerHTML = `
        <div class="card" style="background:var(--bg-input); margin-top:12px; border-color:rgba(6,182,212,0.4);">
          <div class="card-header">
            <div class="card-title"><i class="fa-solid fa-sitemap" style="color:var(--accent-cyan);"></i> Ownership Tree — ${escapeHtml(ent.legalName)}</div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button id="plotGleifGraphBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-diagram-project"></i> Plot Tree in Maltego Graph</button>
              <button id="saveGleifTreeCase" class="btn btn-secondary btn-sm"><i class="fa-solid fa-bookmark"></i> Save Case</button>
            </div>
          </div>

          <div class="grid-3" style="margin-bottom:0;">
            <div class="card" style="background:var(--bg-surface); padding:12px;">
              <span class="form-label">Ultimate Parent</span>
              <div style="margin-top:4px;">${tree.ultimateParent ? `<strong>${escapeHtml(tree.ultimateParent.legalName)}</strong><div class="mono" style="font-size:11px; color:var(--accent-cyan);">${escapeHtml(tree.ultimateParent.lei)} (${escapeHtml(tree.ultimateParent.jurisdiction)})</div>` : '<span class="card-desc">None reported / Independent</span>'}</div>
            </div>
            <div class="card" style="background:var(--bg-surface); padding:12px;">
              <span class="form-label">Direct Parent</span>
              <div style="margin-top:4px;">${tree.directParent ? `<strong>${escapeHtml(tree.directParent.legalName)}</strong><div class="mono" style="font-size:11px; color:var(--accent-cyan);">${escapeHtml(tree.directParent.lei)} (${escapeHtml(tree.directParent.jurisdiction)})</div>` : '<span class="card-desc">None reported</span>'}</div>
            </div>
            <div class="card" style="background:var(--bg-surface); padding:12px;">
              <span class="form-label">Direct Subsidiaries (${tree.directChildren.length})</span>
              <div style="margin-top:4px; max-height:110px; overflow-y:auto; font-size:12px;">
                ${tree.directChildren.length ? tree.directChildren.map((c) => `<div>&bull; ${escapeHtml(c.legalName)} <span class="mono" style="font-size:10.5px; color:var(--text-muted);">(${escapeHtml(c.jurisdiction)})</span></div>`).join('') : '<span class="card-desc">No direct children listed</span>'}
              </div>
            </div>
          </div>
        </div>
      `;

      gleifTreeOut.querySelector('#plotGleifGraphBtn')?.addEventListener('click', () => {
        const rootId = `LEI:${ent.lei}`;
        storage.addGraphEntity(rootId, `${ent.legalName} (${ent.jurisdiction})`, 'company', ent);
        if (tree.directParent) {
          const dpId = `LEI:${tree.directParent.lei}`;
          storage.addGraphEntity(dpId, `${tree.directParent.legalName} (${tree.directParent.jurisdiction})`, 'company');
          storage.addGraphLink(rootId, dpId, 'DIRECT_PARENT');
        }
        if (tree.ultimateParent && tree.ultimateParent.lei !== tree.directParent?.lei) {
          const upId = `LEI:${tree.ultimateParent.lei}`;
          storage.addGraphEntity(upId, `${tree.ultimateParent.legalName} (${tree.ultimateParent.jurisdiction})`, 'company');
          storage.addGraphLink(rootId, upId, 'ULTIMATE_PARENT');
        }
        tree.directChildren.forEach((c) => {
          const cId = `LEI:${c.lei}`;
          storage.addGraphEntity(cId, `${c.legalName} (${c.jurisdiction})`, 'company');
          storage.addGraphLink(rootId, cId, 'SUBSIDIARY');
        });
        showToast('Corporate Ownership Tree plotted in Maltego Graph!', 'success');
        pivotTo('intel-graph', { tab: 'graph' });
      });

      gleifTreeOut.querySelector('#saveGleifTreeCase')?.addEventListener('click', () => {
        storage.saveCase({
          title: `GLEIF Ownership Tree: ${ent.legalName}`,
          target: ent.lei,
          category: 'Government Registry',
          severity: 'Low',
          notes: `Direct Parent: ${tree.directParent?.legalName || 'None'} | Ultimate Parent: ${tree.ultimateParent?.legalName || 'None'} | Subsidiaries: ${tree.directChildren.length}`,
          payload: tree
        });
        showToast('Saved ownership tree to Casebook.', 'success');
      });
    } catch (err) {
      gleifTreeOut.innerHTML = `<p style="color:var(--accent-rose); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  }

  container.querySelector('#runGleifSearchBtn').addEventListener('click', runGleifSearch);
  container.querySelector('#gleifSearchInput').addEventListener('keypress', (e) => e.key === 'Enter' && runGleifSearch());

  /* =========================================================
     TAB 2: INDIA MCA21 EXTENSION PULL & OGD data.gov.in
     ========================================================= */
  container.querySelector('#pullMcaTabBtn').addEventListener('click', async () => {
    const out = container.querySelector('#mcaTabPullOut');
    out.innerHTML = `<p class="card-desc" style="margin-top:8px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Reading open MCA21 / ZaubaCorp / Tofler tab via Companion Extension...</p>`;
    try {
      if (typeof localBridge.extScrapeMcaTab !== 'function') {
        throw new Error('Reload the upgraded v6.0 Chrome/Edge Companion Extension first.');
      }
      const data = await localBridge.extScrapeMcaTab();
      const fields = Object.entries(data.masterData || {});
      const directors = data.directors || [];

      storage.addHistory('MCA Tab Pull', data.companyName || data.tabTitle, `${fields.length} fields, ${directors.length} directors`);

      out.innerHTML = `
        <div style="margin-top:10px; display:flex; flex-direction:column; gap:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
            <span class="badge badge-success">${escapeHtml(data.companyName || data.tabTitle)}</span>
            <button id="pushMcaGraphBtn" class="btn btn-primary btn-xs"><i class="fa-solid fa-diagram-project"></i> Plot Company &amp; Directors in Graph</button>
          </div>
          ${
            directors.length
              ? `<div><span class="form-label">Directors / Signatories (${directors.length})</span><div class="code-box" style="max-height:110px;">${escapeHtml(
                  directors.map((d) => `${d.name}${d.din ? ` (DIN: ${d.din})` : ''}${d.designation ? ` — ${d.designation}` : ''}`).join('\n')
                )}</div></div>`
              : ''
          }
          ${
            fields.length
              ? `<div class="table-wrap" style="max-height:180px; overflow-y:auto;"><table class="data-table"><tbody>${fields
                  .slice(0, 20)
                  .map(([k, v]) => `<tr><th style="width:160px;">${escapeHtml(k)}</th><td class="mono" style="font-size:11.5px;">${escapeHtml(v)}</td></tr>`)
                  .join('')}</tbody></table></div>`
              : '<p class="card-desc">No structured master table detected on that tab.</p>'
          }
        </div>
      `;

      out.querySelector('#pushMcaGraphBtn')?.addEventListener('click', () => {
        const compId = data.cin || `org:${data.companyName || data.tabTitle}`;
        storage.addGraphEntity(compId, data.companyName || data.tabTitle, 'company', data.masterData);
        directors.forEach((d) => {
          const dId = d.din ? `DIN:${d.din}` : `person:${d.name}`;
          storage.addGraphEntity(dId, `${d.name}${d.din ? ` (${d.din})` : ''}`, 'person');
          storage.addGraphLink(compId, dId, d.designation || 'DIRECTOR');
        });
        showToast(`Plotted ${directors.length} director(s) onto Maltego Graph!`, 'success');
        pivotTo('intel-graph', { tab: 'graph' });
      });
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-amber); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  });

  const runDataGov = async () => {
    const q = container.querySelector('#dataGovQuery').value.trim();
    const out = container.querySelector('#dataGovOut');
    if (!q) return showToast('Enter a company name or CIN.', 'warning');
    out.innerHTML = `<p class="card-desc" style="margin-top:8px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Querying api.data.gov.in...</p>`;
    try {
      const res = await apiManager.searchDataGovIndia(q);
      storage.addHistory('OGD India MCA', q, `${res.records.length} of ${res.total} records`);
      if (!res.records.length) {
        out.innerHTML = `<p class="card-desc" style="margin-top:8px;">No records returned for "${escapeHtml(q)}".</p>`;
        return;
      }
      const cols = Object.keys(res.records[0]).slice(0, 5);
      out.innerHTML = `
        <div class="table-wrap" style="margin-top:8px; max-height:240px; overflow-y:auto;">
          <table class="data-table">
            <thead><tr>${cols.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
            <tbody>
              ${res.records.map((r) => `<tr>${cols.map((c) => `<td class="mono" style="font-size:11.5px;">${escapeHtml(r[c])}</td>`).join('')}</tr>`).join('')}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-amber); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  };
  container.querySelector('#runDataGovBtn').addEventListener('click', runDataGov);
  container.querySelector('#dataGovQuery').addEventListener('keypress', (e) => e.key === 'Enter' && runDataGov());

  /* =========================================================
     TAB 3: US SEC EDGAR
     ========================================================= */
  const secOut = container.querySelector('#secSearchOut');
  const secFilingsOut = container.querySelector('#secFilingsOut');

  const runSecSearch = async () => {
    const q = container.querySelector('#secSearchInput').value.trim();
    if (!q) return showToast('Enter a company name, ticker, or CIK.', 'warning');
    secOut.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Searching SEC EDGAR company_tickers.json...</p>`;
    secFilingsOut.innerHTML = '';

    try {
      const hits = await apiManager.searchSECEdgar(q);
      storage.addHistory('SEC EDGAR Search', q, `${hits.length} filer match(es)`);
      if (!hits.length) {
        secOut.innerHTML = `<p class="card-desc">No SEC EDGAR tickers matched "${escapeHtml(q)}".</p>`;
        return;
      }
      secOut.innerHTML = `
        <div class="table-wrap" style="margin-top:8px;">
          <table class="data-table">
            <thead><tr><th>Ticker</th><th>Company Name</th><th>CIK</th><th>Action</th></tr></thead>
            <tbody>
              ${hits
                .map(
                  (h) => `
                <tr>
                  <td><span class="badge badge-success">${escapeHtml(h.ticker)}</span></td>
                  <td><strong>${escapeHtml(h.title)}</strong></td>
                  <td class="mono">${escapeHtml(h.cik)}</td>
                  <td><button class="btn btn-primary btn-xs" data-sec-cik="${escapeHtml(h.cik)}">Load Filings</button></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
      secOut.querySelectorAll('[data-sec-cik]').forEach((b) => {
        b.addEventListener('click', () => loadSecFilings(b.dataset.secCik));
      });
    } catch (err) {
      secOut.innerHTML = `<p style="color:var(--accent-rose);">${escapeHtml(err.message)}</p>`;
    }
  };

  async function loadSecFilings(cik) {
    secFilingsOut.innerHTML = `<p class="card-desc" style="margin-top:10px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Fetching live SEC EDGAR submissions for CIK ${escapeHtml(cik)}...</p>`;
    try {
      const d = await apiManager.fetchSECSubmissions(cik);
      secFilingsOut.innerHTML = `
        <div class="card" style="background:var(--bg-input); margin-top:12px;">
          <div class="card-header">
            <div class="card-title">${escapeHtml(d.name)} <span class="mono" style="color:var(--accent-cyan); font-size:12px;">CIK ${escapeHtml(d.cik)}</span></div>
            <button id="saveSecCaseBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-bookmark"></i> Save Case</button>
          </div>
          <div style="font-size:12px; color:var(--text-secondary);">
            <strong>SIC:</strong> ${escapeHtml(d.sic)} (${escapeHtml(d.sicDescription)}) &bull;
            <strong>EIN:</strong> ${escapeHtml(d.ein || 'N/A')} &bull;
            <strong>Phone:</strong> ${escapeHtml(d.phone || 'N/A')}<br>
            <strong>Business Address:</strong> ${escapeHtml(d.address || 'N/A')}
          </div>
          <div class="table-wrap" style="max-height:280px; overflow-y:auto;">
            <table class="data-table">
              <thead><tr><th>Form</th><th>Filing Date</th><th>Accession #</th><th>Document</th></tr></thead>
              <tbody>
                ${d.filings
                  .map(
                    (f) => `
                  <tr>
                    <td><span class="badge badge-info">${escapeHtml(f.form)}</span></td>
                    <td class="mono">${escapeHtml(f.filingDate)}</td>
                    <td class="mono" style="font-size:11.5px;">${escapeHtml(f.accessionNumber)}</td>
                    <td><a href="${escapeHtml(f.documentUrl)}" target="_blank" rel="noopener" class="pivot-chip">Open Filing</a></td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
      secFilingsOut.querySelector('#saveSecCaseBtn')?.addEventListener('click', () => {
        storage.saveCase({
          title: `SEC EDGAR: ${d.name} (${d.tickers.join(', ')})`,
          target: `CIK:${d.cik}`,
          category: 'Government Registry',
          severity: 'Low',
          notes: `SIC: ${d.sicDescription} | Address: ${d.address} | Phone: ${d.phone}`,
          payload: d
        });
        showToast('Saved SEC EDGAR dossier to Casebook.', 'success');
      });
    } catch (err) {
      secFilingsOut.innerHTML = `<p style="color:var(--accent-rose); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  }

  container.querySelector('#runSecSearchBtn').addEventListener('click', runSecSearch);
  container.querySelector('#secSearchInput').addEventListener('keypress', (e) => e.key === 'Enter' && runSecSearch());

  /* =========================================================
     TAB 4: UK COMPANIES HOUSE
     ========================================================= */
  const ukOut = container.querySelector('#ukChOut');
  const ukDetailOut = container.querySelector('#ukChDetailOut');

  const runUkCh = async () => {
    const q = container.querySelector('#ukChInput').value.trim();
    if (!q) return showToast('Enter a UK company name or number.', 'warning');
    ukOut.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Searching UK Companies House...</p>`;
    ukDetailOut.innerHTML = '';

    try {
      const items = await apiManager.searchUKCompaniesHouse(q);
      storage.addHistory('UK Companies House', q, `${items.length} matches`);
      ukOut.innerHTML = `
        <div class="table-wrap" style="margin-top:8px;">
          <table class="data-table">
            <thead><tr><th>Company #</th><th>Title</th><th>Status</th><th>Address</th><th>Action</th></tr></thead>
            <tbody>
              ${items
                .map(
                  (it) => `
                <tr>
                  <td class="mono">${escapeHtml(it.companyNumber)}</td>
                  <td><strong>${escapeHtml(it.title)}</strong></td>
                  <td><span class="badge ${it.status === 'active' ? 'badge-success' : 'badge-warning'}">${escapeHtml(it.status)}</span></td>
                  <td style="font-size:12px;">${escapeHtml(it.address)}</td>
                  <td><button class="btn btn-primary btn-xs" data-uk-num="${escapeHtml(it.companyNumber)}" data-uk-title="${escapeHtml(it.title)}">Officers &amp; PSCs</button></td>
                </tr>`
                )
                .join('') || '<tr><td colspan="5" style="text-align:center;">No matches found.</td></tr>'}
            </tbody>
          </table>
        </div>
      `;
      ukOut.querySelectorAll('[data-uk-num]').forEach((b) => {
        b.addEventListener('click', async () => {
          const num = b.dataset.ukNum;
          const title = b.dataset.ukTitle;
          ukDetailOut.innerHTML = `<p class="card-desc" style="margin-top:10px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Loading Directors &amp; Beneficial Owners (PSCs) for #${escapeHtml(num)}...</p>`;
          try {
            const det = await apiManager.fetchUKCompanyDetails(num);
            ukDetailOut.innerHTML = `
              <div class="card" style="background:var(--bg-input); margin-top:12px;">
                <div class="card-header">
                  <div class="card-title">${escapeHtml(title)} (#${escapeHtml(num)})</div>
                  <button id="plotUkGraphBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-diagram-project"></i> Plot Officers &amp; PSCs in Graph</button>
                </div>
                <div class="grid-2" style="margin-bottom:0;">
                  <div>
                    <p class="form-label">Officers / Directors (${det.officers.length})</p>
                    <div class="code-box" style="max-height:180px;">${escapeHtml(det.officers.map((o) => `${o.name} — ${o.role} (${o.nationality || 'N/A'})${o.resignedOn ? ` [Resigned ${o.resignedOn}]` : ''}`).join('\n') || 'None')}</div>
                  </div>
                  <div>
                    <p class="form-label">Beneficial Owners / PSCs (${det.pscs.length})</p>
                    <div class="code-box" style="max-height:180px;">${escapeHtml(det.pscs.map((p) => `${p.name} — ${p.naturesOfControl}`).join('\n') || 'None')}</div>
                  </div>
                </div>
              </div>
            `;
            ukDetailOut.querySelector('#plotUkGraphBtn')?.addEventListener('click', () => {
              const cid = `UKCH:${num}`;
              storage.addGraphEntity(cid, `${title} (#${num})`, 'company');
              det.officers.forEach((o) => {
                storage.addGraphEntity(`officer:${o.name}`, `${o.name} (${o.role})`, 'person');
                storage.addGraphLink(cid, `officer:${o.name}`, 'OFFICER');
              });
              det.pscs.forEach((p) => {
                storage.addGraphEntity(`psc:${p.name}`, `${p.name} (PSC)`, 'person');
                storage.addGraphLink(cid, `psc:${p.name}`, 'BENEFICIAL_OWNER');
              });
              pivotTo('intel-graph', { tab: 'graph' });
            });
          } catch (err) {
            ukDetailOut.innerHTML = `<p style="color:var(--accent-rose);">${escapeHtml(err.message)}</p>`;
          }
        });
      });
    } catch (err) {
      ukOut.innerHTML = `<p style="color:var(--accent-amber); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  };
  container.querySelector('#runUkChBtn').addEventListener('click', runUkCh);
  container.querySelector('#ukChInput').addEventListener('keypress', (e) => e.key === 'Enter' && runUkCh());

  /* =========================================================
     TAB 5: LOCAL BULK GOVERNMENT & LEAKS VAULT (INDEXEDDB)
     ========================================================= */
  async function refreshDatasetsUI() {
    const listEl = container.querySelector('#installedDatasetsList');
    const filterSel = container.querySelector('#bulkDatasetFilter');
    try {
      const ds = await localRegistry.listDatasets();
      filterSel.innerHTML =
        `<option value="">All Imported Datasets (${ds.length})</option>` +
        ds.map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.fileName)} (${d.rowCount.toLocaleString()} rows)</option>`).join('');

      listEl.innerHTML = ds.length
        ? ds
            .map(
              (d) => `
            <div class="status-pill" style="gap:10px;">
              <span><strong>${escapeHtml(d.fileName)}</strong> <span class="badge badge-info">${escapeHtml(d.datasetType)}</span> <span class="mono">${d.rowCount.toLocaleString()} rows</span></span>
              <button class="btn btn-danger btn-xs" data-del-ds="${escapeHtml(d.id)}" title="Delete dataset"><i class="fa-solid fa-xmark"></i></button>
            </div>`
            )
            .join('')
        : `<span class="card-desc">No bulk datasets imported yet. Download any official CSV/JSON below and stream it into IndexedDB above.</span>`;

      listEl.querySelectorAll('[data-del-ds]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await localRegistry.deleteDataset(btn.dataset.delDs);
          showToast('Dataset removed from local IndexedDB.', 'info');
          refreshDatasetsUI();
        });
      });
    } catch (err) {
      listEl.innerHTML = `<span style="color:var(--accent-rose);">${escapeHtml(err.message)}</span>`;
    }
  }

  container.querySelector('#importBulkBtn').addEventListener('click', async () => {
    const file = container.querySelector('#bulkFileInput').files[0];
    const type = container.querySelector('#bulkDatasetType').value;
    const statusEl = container.querySelector('#bulkImportStatus');
    const btn = container.querySelector('#importBulkBtn');

    if (!file) return showToast('Select a CSV, JSON, or NDJSON file first.', 'warning');

    btn.disabled = true;
    statusEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Starting local IndexedDB stream for ${escapeHtml(file.name)}...`;
    try {
      const meta = await localRegistry.importFile(file, type, (msg) => {
        statusEl.textContent = msg;
      });
      statusEl.innerHTML = `<span class="badge badge-success">INDEXED ${meta.rowCount.toLocaleString()} ROWS</span> from <strong>${escapeHtml(meta.fileName)}</strong>.`;
      container.querySelector('#bulkFileInput').value = '';
      showToast(`Imported ${meta.rowCount.toLocaleString()} records into local Vault!`, 'success');
      refreshDatasetsUI();
    } catch (err) {
      statusEl.innerHTML = `<span style="color:var(--accent-rose);">Import failed: ${escapeHtml(err.message)}</span>`;
    } finally {
      btn.disabled = false;
    }
  });

  const runBulkSearch = async () => {
    const q = container.querySelector('#bulkSearchInput').value.trim();
    const dsFilter = container.querySelector('#bulkDatasetFilter').value;
    const out = container.querySelector('#bulkSearchOut');
    if (!q) return showToast('Enter keywords to search the local vault.', 'warning');

    out.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Searching local IndexedDB...</p>`;
    try {
      const t0 = performance.now();
      const hits = await localRegistry.search(q, dsFilter, 80);
      const ms = Math.round(performance.now() - t0);
      lastBulkHits = hits;

      if (!hits.length) {
        out.innerHTML = `<p class="card-desc">0 matches for "${escapeHtml(q)}" (${ms} ms).</p>`;
        return;
      }

      out.innerHTML = `
        <div class="card-desc" style="margin-bottom:8px;">Found <strong>${hits.length}</strong> match(es) in <strong>${ms} ms</strong> (offline IndexedDB).</div>
        <div class="table-wrap" style="max-height:380px; overflow-y:auto;">
          <table class="data-table">
            <thead>
              <tr><th>Entity / Name</th><th>ID / CIN / LEI</th><th>Status / Type</th><th>Location / Address</th><th>Actions</th></tr>
            </thead>
            <tbody>
              ${hits
                .map(
                  (h, idx) => `
                <tr>
                  <td><strong>${escapeHtml(h.name)}</strong><div style="font-size:10.5px; color:var(--text-muted);">${escapeHtml(h.datasetType)}</div></td>
                  <td class="mono" style="font-size:11.5px; color:var(--accent-cyan);">${escapeHtml(h.idCode || '—')}</td>
                  <td style="font-size:12px;">${escapeHtml(h.status || '—')}</td>
                  <td style="font-size:11.5px; color:var(--text-secondary);">${escapeHtml(h.location || '—')}</td>
                  <td style="display:flex; gap:4px;">
                    <button class="pivot-chip" data-bulk-graph="${idx}"><i class="fa-solid fa-diagram-project"></i> Graph</button>
                    <button class="pivot-chip" data-bulk-raw="${idx}">Raw</button>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      out.querySelectorAll('[data-bulk-graph]').forEach((b) => {
        b.addEventListener('click', () => {
          const item = hits[Number(b.dataset.bulkGraph)];
          const nid = item.idCode || item.name;
          storage.addGraphEntity(nid, item.name, 'company', item.raw);
          if (item.location) {
            storage.addGraphEntity(`loc:${item.location.slice(0, 40)}`, item.location.slice(0, 40), 'location');
            storage.addGraphLink(nid, `loc:${item.location.slice(0, 40)}`, 'REGISTERED_AT');
          }
          showToast(`Added "${item.name}" to Maltego Graph.`, 'success');
        });
      });

      out.querySelectorAll('[data-bulk-raw]').forEach((b) => {
        b.addEventListener('click', () => {
          const item = hits[Number(b.dataset.bulkRaw)];
          if (typeof window.Swal !== 'undefined') {
            window.Swal.fire({
              title: item.name,
              html: `<pre style="text-align:left; font-size:11.5px; max-height:360px; overflow:auto; background:#090b10; color:#e2e8f0; padding:10px; border-radius:6px;">${escapeHtml(JSON.stringify(item.raw, null, 2))}</pre>`,
              width: 680
            });
          }
        });
      });
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose);">${escapeHtml(err.message)}</p>`;
    }
  };

  container.querySelector('#runBulkSearchBtn').addEventListener('click', runBulkSearch);
  container.querySelector('#bulkSearchInput').addEventListener('keypress', (e) => e.key === 'Enter' && runBulkSearch());

  container.querySelector('#exportBulkHitsXlsx').addEventListener('click', () => {
    if (!lastBulkHits.length) return showToast('Run a vault search first.', 'info');
    exporter.toXLSX(
      lastBulkHits.map((h) => ({ Dataset: h.datasetType, Name: h.name, ID: h.idCode, Status: h.status, Location: h.location })),
      'GovVaultHits',
      'local-gov-vault-hits.xlsx'
    );
  });

  container.querySelector('#clearVaultDbBtn').addEventListener('click', async () => {
    await localRegistry.clearAll();
    showToast('All local IndexedDB datasets cleared.', 'info');
    refreshDatasetsUI();
  });

  // Handle cross-module pivot params
  if (params?.tab) switchTab(params.tab);
  if (params?.query) {
    container.querySelector('#gleifSearchInput').value = params.query;
    if (params.autoRun) runGleifSearch();
  }
}