import { API_VAULT } from '../config/keys.js';
import { apiManager } from '../core/apiManager.js';
import { localBridge } from '../core/localBridge.js';
import { localRegistry } from '../core/localRegistry.js';
import { storage } from '../core/storage.js';
import { cryptoUtils } from '../core/crypto.js';
import { exporter } from '../core/export.js';
import { showToast, updateSidebarKeyHealth } from '../core/router.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const POOL_META = [
  { id: 'contactScraper', label: 'RapidAPI Contact Scraper', hint: 'website-contacts-scraper.p.rapidapi.com' },
  { id: 'abstractEmail', label: 'AbstractAPI Email Validation', hint: 'emailvalidation.abstractapi.com' },
  { id: 'hunterEmail', label: 'Hunter.io (Verifier + Domain Search + Finder)', hint: 'api.hunter.io/v2/*' },
  { id: 'rapidEmail', label: 'RapidAPI Email Validator', hint: 'email-verifier-validator.p.rapidapi.com' }
];

export function renderSettings(container) {
  const customVault = storage.getCustomVault();
  const optionalKeys = customVault.optional || {};

  container.innerHTML = `
    <div class="tabs" id="settingsTabs">
      <button class="tab-btn active" data-tab="vault"><i class="fa-solid fa-vault"></i> API Key Vault Manager</button>
      <button class="tab-btn" data-tab="backup"><i class="fa-solid fa-shield-halved"></i> Encrypted Backup &amp; Restore</button>
      <button class="tab-btn" data-tab="maintenance"><i class="fa-solid fa-screwdriver-wrench"></i> Workspace Maintenance</button>
    </div>

    <!-- 1. API Key Vault Manager -->
    <div id="spanel-vault" style="display:flex; flex-direction:column; gap:18px;">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-key" style="color:var(--accent-amber);"></i> Multi-Key Failover Pools (Browser-Editable)</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="resetAllHealthBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-heart-pulse"></i> Reset Failed Status</button>
            <button id="restoreDefaultKeysBtn" class="btn btn-danger btn-sm"><i class="fa-solid fa-rotate-left"></i> Restore Built-in Keys</button>
          </div>
        </div>
        <p class="card-desc">Add, remove, or replace keys directly in the browser (persisted in <code>localStorage</code> overriding <code>keys.js</code>). Enter one key per line and click Save Pool.</p>

        <div class="grid-2" style="margin-bottom:0;">
          ${POOL_META.map((pool) => {
            const activeList = apiManager.getKeysForPool(pool.id);
            const healthyCount = apiManager.getHealthyKeys(pool.id).length;
            const isOverridden = Array.isArray(customVault[pool.id]) && customVault[pool.id].length > 0;
            return `
              <div class="card" style="background:var(--bg-input);">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                  <div>
                    <strong style="font-size:13.5px;">${pool.label}</strong>
                    <div class="mono" style="font-size:11px; color:var(--text-muted);">${pool.hint}</div>
                  </div>
                  <div style="display:flex; gap:6px; align-items:center;">
                    ${isOverridden ? '<span class="badge badge-purple">Custom</span>' : '<span class="badge badge-info">Default</span>'}
                    <span class="badge ${healthyCount > 0 ? 'badge-success' : 'badge-danger'}">${healthyCount}/${activeList.length}</span>
                  </div>
                </div>
                <textarea class="textarea" data-pool-input="${pool.id}" style="min-height:110px;">${escapeHtml(activeList.join('\n'))}</textarea>
                <div style="display:flex; gap:8px;">
                  <button class="btn btn-primary btn-sm" data-save-pool="${pool.id}"><i class="fa-solid fa-floppy-disk"></i> Save Pool</button>
                  <button class="btn btn-secondary btn-sm" data-reset-pool="${pool.id}">Reset Health</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- Optional Prospector, Crawler & Local Bridge Endpoints -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-user-tie" style="color:var(--accent-cyan);"></i> Optional Prospector, Crawler &amp; Local Bridge Config</div>
          <span class="badge badge-success">All Fields Optional</span>
        </div>
        <p class="card-desc">The suite runs 100% free without these fields. Populate any slot below to activate live in-app Serper LinkedIn search, custom Cloudflare Workers, or a custom local bridge port.</p>
        <div class="grid-3" style="margin-bottom:0;">
          <div class="form-group">
            <label class="form-label">Local Python Bridge URL</label>
            <input type="text" id="optLocalBridgeUrl" class="input mono" value="${escapeHtml(optionalKeys.localBridgeUrl || '')}" placeholder="http://localhost:8787 (default)">
          </div>
          <div class="form-group">
            <label class="form-label">Custom Proxy / Cloudflare Worker URL</label>
            <input type="text" id="optCustomProxy" class="input mono" value="${escapeHtml(optionalKeys.customProxy || '')}" placeholder="https://crawl.yourdomain.workers.dev">
          </div>
          <div class="form-group">
            <label class="form-label">Serper.dev API Key (Live LinkedIn X-Ray)</label>
            <input type="password" id="optSerperKey" class="input" value="${escapeHtml(optionalKeys.serper || '')}" placeholder="2,500 free searches on signup">
          </div>
          <div class="form-group">
            <label class="form-label">Jina Reader API Key (Higher Crawl Limit)</label>
            <input type="password" id="optJinaKey" class="input" value="${escapeHtml(optionalKeys.jina || '')}" placeholder="Optional r.jina.ai Bearer key">
          </div>
          <div class="form-group">
            <label class="form-label">Tomba.io API Key (Optional B2B)</label>
            <input type="password" id="optTombaKey" class="input" value="${escapeHtml(optionalKeys.tombaKey || '')}" placeholder="Optional Tomba Key">
          </div>
          <div class="form-group">
            <label class="form-label">Tomba.io Secret Key (Optional B2B)</label>
            <input type="password" id="optTombaSecret" class="input" value="${escapeHtml(optionalKeys.tombaSecret || '')}" placeholder="Optional Tomba Secret">
          </div>
          <div class="form-group">
            <label class="form-label">Prospeo.io API Key (Optional Email Finder)</label>
            <input type="password" id="optProspeoKey" class="input" value="${escapeHtml(optionalKeys.prospeo || '')}" placeholder="Optional Prospeo Key">
          </div>
        </div>
      </div>

      <!-- NEW v8.0: Optional Company Directory & Firmographic Enrichment Keys -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-city" style="color:var(--accent-cyan);"></i> Optional Company Directory &amp; Enrichment Keys (v8.0)</div>
          <span class="badge badge-success">Free Forever Tiers • GitHub Pages Safe</span>
        </div>
        <p class="card-desc">OSM Overpass, GLEIF, Wikidata SPARQL, Direct Crawl, and Hunter work immediately with zero extra keys. Add these optional free keys to unlock 3,000/day Geoapify Places searches and automated Revenue/Headcount enrichment.</p>
        <div class="grid-3" style="margin-bottom:0;">
          <div class="form-group">
            <label class="form-label">Geoapify Places API Key (3,000 credits/day)</label>
            <input type="password" id="optGeoapifyKey" class="input" value="${escapeHtml(optionalKeys.geoapifyKey || '')}" placeholder="Free key from myprojects.geoapify.com">
          </div>
          <div class="form-group">
            <label class="form-label">AbstractAPI Company Enrichment v2 Key</label>
            <input type="password" id="optAbstractCompanyKey" class="input" value="${escapeHtml(optionalKeys.abstractCompanyKey || '')}" placeholder="100 free domain enrichments (Turnover/Size)">
          </div>
          <div class="form-group">
            <label class="form-label">People Data Labs (PDL) API Key</label>
            <input type="password" id="optPdlApiKey" class="input" value="${escapeHtml(optionalKeys.pdlApiKey || '')}" placeholder="100 free company enrichments/month">
          </div>
        </div>
      </div>

      <!-- Optional Job Hunter Aggregator Keys (v7.0) -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-briefcase" style="color:var(--accent-amber);"></i> Optional Job Hunter Aggregator Keys (v7.0)</div>
          <span class="badge badge-warning">Free Tiers • India &amp; Global</span>
        </div>
        <p class="card-desc">Zero-key boards (Remotive, Jobicy, Arbeitnow, The Muse, RemoteOK, Greenhouse, Lever, Ashby) work immediately. Add free keys below to also pull live listings from Adzuna India, Jooble, Reed UK, and USAJOBS.</p>
        <div class="grid-3" style="margin-bottom:0;">
          <div class="form-group">
            <label class="form-label">Adzuna App ID (India &amp; Global)</label>
            <input type="text" id="optAdzunaAppId" class="input mono" value="${escapeHtml(optionalKeys.adzunaAppId || '')}" placeholder="Free App ID from developer.adzuna.com">
          </div>
          <div class="form-group">
            <label class="form-label">Adzuna App Key</label>
            <input type="password" id="optAdzunaAppKey" class="input" value="${escapeHtml(optionalKeys.adzunaAppKey || '')}" placeholder="Adzuna App Key">
          </div>
          <div class="form-group">
            <label class="form-label">Jooble API Key</label>
            <input type="password" id="optJoobleKey" class="input" value="${escapeHtml(optionalKeys.joobleApiKey || '')}" placeholder="Free key from jooble.org/api/about">
          </div>
          <div class="form-group">
            <label class="form-label">Jooble Domain (Default: jooble.org)</label>
            <input type="text" id="optJoobleDomain" class="input mono" value="${escapeHtml(optionalKeys.joobleDomain || '')}" placeholder="in.jooble.org or jooble.org">
          </div>
          <div class="form-group">
            <label class="form-label">Reed.co.uk API Key (UK Jobs)</label>
            <input type="password" id="optReedKey" class="input" value="${escapeHtml(optionalKeys.reedApiKey || '')}" placeholder="Optional Reed UK key">
          </div>
          <div class="form-group">
            <label class="form-label">USAJOBS API Key (US Federal)</label>
            <input type="password" id="optUsaJobsKey" class="input" value="${escapeHtml(optionalKeys.usajobsApiKey || '')}" placeholder="Optional USAJOBS key">
          </div>
          <div class="form-group">
            <label class="form-label">USAJOBS Registered Email (User-Agent)</label>
            <input type="text" id="optUsaJobsEmail" class="input mono" value="${escapeHtml(optionalKeys.usajobsEmail || '')}" placeholder="Required with USAJOBS key">
          </div>
        </div>
      </div>

      <!-- Optional Government Registry API Keys (v6.0) -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-scale-balanced" style="color:var(--accent-emerald);"></i> Optional Government Corporate Registry Keys (v6.0)</div>
          <span class="badge badge-success">Free Official Registrations</span>
        </div>
        <p class="card-desc">Configure free official keys for live OGD India MCA queries, UK Companies House directors/PSCs, and custom SEC EDGAR compliance User-Agent.</p>
        <div class="grid-2" style="margin-bottom:0;">
          <div class="form-group">
            <label class="form-label">OGD India (data.gov.in) API Key</label>
            <input type="password" id="optDataGovKey" class="input" value="${escapeHtml(optionalKeys.dataGovInKey || '')}" placeholder="Free API key from data.gov.in dashboard">
          </div>
          <div class="form-group">
            <label class="form-label">OGD India MCA Resource UUID (Optional Override)</label>
            <input type="text" id="optDataGovResId" class="input mono" value="${escapeHtml(optionalKeys.dataGovInResourceId || '')}" placeholder="4dbe5667-7b6b-41d7-82af-211562424d9a (default)">
          </div>
          <div class="form-group">
            <label class="form-label">UK Companies House REST API Key</label>
            <input type="password" id="optUkChKey" class="input" value="${escapeHtml(optionalKeys.ukCompaniesHouseKey || '')}" placeholder="Free key from developer.company-information.service.gov.uk">
          </div>
          <div class="form-group">
            <label class="form-label">US SEC EDGAR Compliance User-Agent</label>
            <input type="text" id="optSecUserAgent" class="input mono" value="${escapeHtml(optionalKeys.secUserAgent || '')}" placeholder="YourName/1.0 (you@yourdomain.com)">
          </div>
        </div>
      </div>

      <!-- Optional Threat, Sanctions & Intelligence Keys (v5.0) -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-plug" style="color:var(--accent-purple);"></i> Optional Threat Intel &amp; Sanctions API Keys</div>
          <span class="badge badge-info">Stored Locally Only</span>
        </div>
        <div class="grid-3" style="margin-bottom:0;">
          <div class="form-group">
            <label class="form-label">AlienVault OTX API Key (Free Threat Pulses)</label>
            <input type="password" id="optOtxKey" class="input" value="${escapeHtml(optionalKeys.otx || '')}" placeholder="Optional OTX API key">
          </div>
          <div class="form-group">
            <label class="form-label">OpenSanctions API Key (PEP/Sanctions)</label>
            <input type="password" id="optOpenSanctionsKey" class="input" value="${escapeHtml(optionalKeys.opensanctionsKey || '')}" placeholder="Optional OpenSanctions key">
          </div>
          <div class="form-group">
            <label class="form-label">Local OpenSanctions Yente URL (Free Local)</label>
            <input type="text" id="optYenteUrl" class="input mono" value="${escapeHtml(optionalKeys.yenteUrl || '')}" placeholder="e.g., http://localhost:8000">
          </div>
          <div class="form-group">
            <label class="form-label">VirusTotal API Key (Optional)</label>
            <input type="password" id="optVtKey" class="input" value="${escapeHtml(optionalKeys.virustotal || '')}" placeholder="Optional VT v3 key">
          </div>
          <div class="form-group">
            <label class="form-label">URLScan.io API Key (Optional)</label>
            <input type="password" id="optUrlscanKey" class="input" value="${escapeHtml(optionalKeys.urlscan || '')}" placeholder="Optional URLScan key">
          </div>
          <div class="form-group">
            <label class="form-label">Shodan Full API Key (Optional)</label>
            <input type="password" id="optShodanKey" class="input" value="${escapeHtml(optionalKeys.shodan || '')}" placeholder="Optional Shodan key">
          </div>
        </div>
        <div>
          <button id="saveOptionalKeysBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-check"></i> Save All Optional Config &amp; Keys</button>
        </div>
      </div>
    </div>

    <!-- 2. Encrypted Backup & Restore -->
    <div id="spanel-backup" class="grid-2" style="display:none;">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-file-export" style="color:var(--accent-emerald);"></i> Export Workspace Backup</div>
          <span class="badge badge-success">AES-256-GCM Optional</span>
        </div>
        <p class="card-desc">Exports your complete Casebook, Audit History, Entity Graph, GeoMap Pins, KPIs, and Custom API Vault into a single portable file.</p>
        <div class="form-group">
          <label class="form-label">Encryption Passphrase (Leave blank for plain JSON)</label>
          <input type="password" id="backupEncryptPass" class="input" placeholder="Optional strong passphrase for AES-256 encryption">
        </div>
        <div>
          <button id="exportWorkspaceBtn" class="btn btn-primary"><i class="fa-solid fa-download"></i> Download Backup File</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-file-import" style="color:var(--accent-cyan);"></i> Restore Workspace Backup</div>
          <span class="badge badge-info">Auto-Detects Encryption</span>
        </div>
        <p class="card-desc">Import a previously exported plain or AES-256 encrypted workspace backup file to restore your environment on any device.</p>
        <div class="form-group">
          <label class="form-label">Decryption Passphrase (Only if backup is encrypted)</label>
          <input type="password" id="backupDecryptPass" class="input" placeholder="Enter passphrase if restoring encrypted backup">
        </div>
        <div class="form-group">
          <label class="form-label">Select Backup JSON File</label>
          <input type="file" id="restoreFileInput" accept=".json,application/json" class="input">
        </div>
        <div>
          <button id="restoreWorkspaceBtn" class="btn btn-success"><i class="fa-solid fa-upload"></i> Restore Workspace</button>
        </div>
      </div>
    </div>

    <!-- 3. Workspace Maintenance -->
    <div id="spanel-maintenance" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-database" style="color:var(--accent-rose);"></i> Local Storage, IndexedDB &amp; Cache Hygiene</div>
      </div>
      <div class="grid-4" style="margin-bottom:0;">
        <div class="card" style="background:var(--bg-input);">
          <strong>Clear Audit History</strong>
          <p class="card-desc">Deletes all recorded session history logs while preserving saved cases and keys.</p>
          <button id="maintClearHistory" class="btn btn-danger btn-sm">Clear History</button>
        </div>
        <div class="card" style="background:var(--bg-input);">
          <strong>Clear Graph &amp; Map Pins</strong>
          <p class="card-desc">Resets all Maltego Graph nodes/edges and plotted Leaflet GeoMap pins.</p>
          <button id="maintClearVisuals" class="btn btn-danger btn-sm">Clear Graph &amp; Map</button>
        </div>
        <div class="card" style="background:var(--bg-input);">
          <strong>Wipe Bulk Gov IndexedDB</strong>
          <p class="card-desc">Deletes all imported MCA, ICIJ, PDL, Overture, and OpenSanctions bulk datasets from IndexedDB.</p>
          <button id="maintClearGovDb" class="btn btn-danger btn-sm">Wipe Bulk Vault</button>
        </div>
        <div class="card" style="background:var(--bg-input);">
          <strong>Clear Service Worker Cache</strong>
          <p class="card-desc">Forces the PWA to refresh all cached assets on next page reload.</p>
          <button id="maintClearCache" class="btn btn-secondary btn-sm">Purge PWA Cache</button>
        </div>
      </div>
    </div>
  `;

  // Tab switching
  const sPanels = {
    vault: container.querySelector('#spanel-vault'),
    backup: container.querySelector('#spanel-backup'),
    maintenance: container.querySelector('#spanel-maintenance')
  };

  container.querySelectorAll('#settingsTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('#settingsTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      Object.entries(sPanels).forEach(([k, el]) => {
        el.style.display = k === btn.dataset.tab ? (k === 'backup' ? 'grid' : 'flex') : 'none';
      });
    });
  });

  // Save individual API pool
  container.querySelectorAll('[data-save-pool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const poolId = btn.dataset.savePool;
      const raw = container.querySelector(`[data-pool-input="${poolId}"]`).value;
      const keys = [...new Set(raw.split(/\r?\n/).map((k) => k.trim()).filter(Boolean))];
      if (!keys.length) return showToast('Pool must contain at least 1 key.', 'warning');

      const vault = storage.getCustomVault();
      vault[poolId] = keys;
      storage.saveCustomVault(vault);
      apiManager.resetPool(poolId);
      updateSidebarKeyHealth();
      showToast(`Saved ${keys.length} key(s) for ${poolId}.`, 'success');
      renderSettings(container);
    });
  });

  container.querySelectorAll('[data-reset-pool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      apiManager.resetPool(btn.dataset.resetPool);
      updateSidebarKeyHealth();
      showToast(`Health reset for ${btn.dataset.resetPool}.`, 'success');
      renderSettings(container);
    });
  });

  container.querySelector('#resetAllHealthBtn').addEventListener('click', () => {
    apiManager.resetPool();
    updateSidebarKeyHealth();
    showToast('All API key pools marked healthy.', 'success');
    renderSettings(container);
  });

  container.querySelector('#restoreDefaultKeysBtn').addEventListener('click', () => {
    storage.resetCustomVault();
    apiManager.resetPool();
    updateSidebarKeyHealth();
    showToast(`Restored built-in defaults (${Object.keys(API_VAULT).length - 1} pools).`, 'info');
    renderSettings(container);
  });

  // Save All Optional Keys & Local Endpoints (v4 + v5 + v6 + v7 + v8)
  container.querySelector('#saveOptionalKeysBtn').addEventListener('click', async () => {
    const vault = storage.getCustomVault();
    vault.optional = {
      localBridgeUrl: container.querySelector('#optLocalBridgeUrl').value.trim(),
      customProxy: container.querySelector('#optCustomProxy').value.trim(),
      serper: container.querySelector('#optSerperKey').value.trim(),
      jina: container.querySelector('#optJinaKey').value.trim(),
      tombaKey: container.querySelector('#optTombaKey').value.trim(),
      tombaSecret: container.querySelector('#optTombaSecret').value.trim(),
      prospeo: container.querySelector('#optProspeoKey').value.trim(),
      geoapifyKey: container.querySelector('#optGeoapifyKey').value.trim(),
      abstractCompanyKey: container.querySelector('#optAbstractCompanyKey').value.trim(),
      pdlApiKey: container.querySelector('#optPdlApiKey').value.trim(),
      adzunaAppId: container.querySelector('#optAdzunaAppId').value.trim(),
      adzunaAppKey: container.querySelector('#optAdzunaAppKey').value.trim(),
      joobleApiKey: container.querySelector('#optJoobleKey').value.trim(),
      joobleDomain: container.querySelector('#optJoobleDomain').value.trim(),
      reedApiKey: container.querySelector('#optReedKey').value.trim(),
      usajobsApiKey: container.querySelector('#optUsaJobsKey').value.trim(),
      usajobsEmail: container.querySelector('#optUsaJobsEmail').value.trim(),
      dataGovInKey: container.querySelector('#optDataGovKey').value.trim(),
      dataGovInResourceId: container.querySelector('#optDataGovResId').value.trim(),
      ukCompaniesHouseKey: container.querySelector('#optUkChKey').value.trim(),
      secUserAgent: container.querySelector('#optSecUserAgent').value.trim(),
      otx: container.querySelector('#optOtxKey').value.trim(),
      opensanctionsKey: container.querySelector('#optOpenSanctionsKey').value.trim(),
      yenteUrl: container.querySelector('#optYenteUrl').value.trim(),
      virustotal: container.querySelector('#optVtKey').value.trim(),
      urlscan: container.querySelector('#optUrlscanKey').value.trim(),
      shodan: container.querySelector('#optShodanKey').value.trim()
    };
    storage.saveCustomVault(vault);
    await localBridge.checkPythonBridge().catch(() => {});
    showToast('All optional keys and endpoints saved locally.', 'success');
  });

  // Export Workspace Backup
  container.querySelector('#exportWorkspaceBtn').addEventListener('click', async () => {
    const pass = container.querySelector('#backupEncryptPass').value;
    const dump = storage.exportWorkspace();
    const dateTag = new Date().toISOString().slice(0, 10);

    try {
      if (pass) {
        const encrypted = await cryptoUtils.encryptJSON(dump, pass);
        exporter.toJSON(encrypted, `gopal-intel-backup-encrypted-${dateTag}.json`);
        showToast('Encrypted AES-256 workspace backup downloaded.', 'success');
      } else {
        exporter.toJSON(dump, `gopal-intel-backup-${dateTag}.json`);
        showToast('Workspace backup JSON downloaded.', 'success');
      }
    } catch (err) {
      showToast(`Backup failed: ${err.message}`, 'error');
    }
  });

  // Restore Workspace Backup
  container.querySelector('#restoreWorkspaceBtn').addEventListener('click', async () => {
    const file = container.querySelector('#restoreFileInput').files[0];
    const pass = container.querySelector('#backupDecryptPass').value;
    if (!file) return showToast('Select a backup .json file first.', 'warning');

    try {
      const text = await file.text();
      let parsed = JSON.parse(text);

      if (parsed.encrypted) {
        if (!pass) {
          return showToast('This backup is AES-256 encrypted. Enter your passphrase to restore.', 'warning');
        }
        parsed = await cryptoUtils.decryptJSON(parsed, pass);
      }

      storage.importWorkspace(parsed);
      apiManager.resetPool();
      updateSidebarKeyHealth();
      showToast('Workspace restored successfully!', 'success');
      renderSettings(container);
    } catch (err) {
      showToast(`Restore failed (wrong passphrase or invalid file): ${err.message}`, 'error');
    }
  });

  // Maintenance actions
  container.querySelector('#maintClearHistory').addEventListener('click', () => {
    storage.clearHistory();
    showToast('Session audit history cleared.', 'info');
  });

  container.querySelector('#maintClearVisuals').addEventListener('click', () => {
    storage.clearGraph();
    storage.clearGeoPins();
    showToast('Maltego Graph and GeoMap pins cleared.', 'info');
  });

  container.querySelector('#maintClearGovDb').addEventListener('click', async () => {
    await localRegistry.clearAll();
    showToast('All Local Bulk IndexedDB datasets wiped.', 'info');
  });

  container.querySelector('#maintClearCache').addEventListener('click', async () => {
    if ('caches' in window) {
      const names = await caches.keys();
      await Promise.all(names.map((n) => caches.delete(n)));
      showToast('PWA caches cleared. Reload to fetch fresh assets.', 'success');
    } else {
      showToast('Cache API not supported in this browser.', 'info');
    }
  });
}