import { localBridge } from '../core/localBridge.js';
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

// Built-in Curated WhatsMyName-compatible OSINT Site Catalog (45+ High-Value Platforms)
// Also supports importing the full 691-site official `wmn-data.json` dataset locally
const BUILTIN_WMN_SITES = [
  // Social
  { name: 'Instagram', cat: 'Social', uri: 'https://www.instagram.com/{account}/' },
  { name: 'X / Twitter', cat: 'Social', uri: 'https://x.com/{account}' },
  { name: 'Facebook', cat: 'Social', uri: 'https://www.facebook.com/{account}' },
  { name: 'Threads', cat: 'Social', uri: 'https://www.threads.net/@{account}' },
  { name: 'TikTok', cat: 'Social', uri: 'https://www.tiktok.com/@{account}' },
  { name: 'Snapchat', cat: 'Social', uri: 'https://www.snapchat.com/add/{account}' },
  { name: 'Pinterest', cat: 'Social', uri: 'https://www.pinterest.com/{account}/' },
  { name: 'Bluesky', cat: 'Social', uri: 'https://bsky.app/profile/{account}.bsky.social' },
  { name: 'Mastodon.social', cat: 'Social', uri: 'https://mastodon.social/@{account}' },
  { name: 'Tumblr', cat: 'Social', uri: 'https://{account}.tumblr.com' },
  // Developer & Tech
  { name: 'GitHub', cat: 'Developer', uri: 'https://github.com/{account}' },
  { name: 'GitLab', cat: 'Developer', uri: 'https://gitlab.com/{account}' },
  { name: 'Bitbucket', cat: 'Developer', uri: 'https://bitbucket.org/{account}/' },
  { name: 'HackerNews', cat: 'Developer', uri: 'https://news.ycombinator.com/user?id={account}' },
  { name: 'Dev.to', cat: 'Developer', uri: 'https://dev.to/{account}' },
  { name: 'npm', cat: 'Developer', uri: 'https://www.npmjs.com/~{account}' },
  { name: 'PyPI', cat: 'Developer', uri: 'https://pypi.org/user/{account}/' },
  { name: 'Docker Hub', cat: 'Developer', uri: 'https://hub.docker.com/u/{account}' },
  { name: 'Kaggle', cat: 'Developer', uri: 'https://www.kaggle.com/{account}' },
  { name: 'Replit', cat: 'Developer', uri: 'https://replit.com/@{account}' },
  { name: 'CodePen', cat: 'Developer', uri: 'https://codepen.io/{account}' },
  { name: 'Keybase', cat: 'Developer', uri: 'https://keybase.io/{account}' },
  { name: 'HackerOne', cat: 'Developer', uri: 'https://hackerone.com/{account}' },
  { name: 'TryHackMe', cat: 'Developer', uri: 'https://tryhackme.com/p/{account}' },
  // Business & Creative
  { name: 'LinkedIn', cat: 'Business', uri: 'https://www.linkedin.com/in/{account}' },
  { name: 'Crunchbase', cat: 'Business', uri: 'https://www.crunchbase.com/person/{account}' },
  { name: 'ProductHunt', cat: 'Business', uri: 'https://www.producthunt.com/@{account}' },
  { name: 'Behance', cat: 'Business', uri: 'https://www.behance.net/{account}' },
  { name: 'Dribbble', cat: 'Business', uri: 'https://dribbble.com/{account}' },
  { name: 'Medium', cat: 'Business', uri: 'https://medium.com/@{account}' },
  { name: 'Substack', cat: 'Business', uri: 'https://{account}.substack.com' },
  { name: 'About.me', cat: 'Business', uri: 'https://about.me/{account}' },
  { name: 'Linktree', cat: 'Business', uri: 'https://linktr.ee/{account}' },
  { name: 'Patreon', cat: 'Business', uri: 'https://www.patreon.com/{account}' },
  // Messaging & Forums
  { name: 'Telegram', cat: 'Messaging', uri: 'https://t.me/{account}' },
  { name: 'Reddit', cat: 'Forums', uri: 'https://www.reddit.com/user/{account}' },
  { name: 'Quora', cat: 'Forums', uri: 'https://www.quora.com/profile/{account}' },
  { name: 'YouTube', cat: 'Media', uri: 'https://www.youtube.com/@{account}' },
  { name: 'Vimeo', cat: 'Media', uri: 'https://vimeo.com/{account}' },
  { name: 'SoundCloud', cat: 'Media', uri: 'https://soundcloud.com/{account}' },
  { name: 'Spotify', cat: 'Media', uri: 'https://open.spotify.com/user/{account}' },
  { name: 'Flickr', cat: 'Media', uri: 'https://www.flickr.com/people/{account}/' },
  { name: 'Twitch', cat: 'Gaming', uri: 'https://www.twitch.tv/{account}' },
  { name: 'Steam', cat: 'Gaming', uri: 'https://steamcommunity.com/id/{account}' },
  { name: 'Chess.com', cat: 'Gaming', uri: 'https://www.chess.com/member/{account}' },
  { name: 'Wikipedia', cat: 'Forums', uri: 'https://en.wikipedia.org/wiki/User:{account}' }
];

export function renderCorpPeople(container) {
  let activeSites = [...BUILTIN_WMN_SITES];
  let liveProbeResults = [];

  container.innerHTML = `
    <div class="grid-2">
      <!-- 1. Employee Email Hunter -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-user-tie" style="color:var(--accent-amber);"></i> Employee Email Hunter</div>
          <span class="badge badge-warning">LinkedIn Dork</span>
        </div>
        <p class="card-desc">Find LinkedIn employee profiles that publicly display corporate email domains.</p>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Company Name</label>
            <input type="text" id="empCompany" class="input" placeholder="e.g., Infosys, Tata">
          </div>
          <div class="form-group">
            <label class="form-label">Email Domain</label>
            <input type="text" id="empDomain" class="input" placeholder="e.g., @infosys.com">
          </div>
        </div>
        <div>
          <button id="runEmpBtn" class="btn btn-primary"><i class="fa-solid fa-users-viewfinder"></i> Find Employees</button>
        </div>
      </div>

      <!-- 2. LinkedIn Profiler -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-brands fa-linkedin" style="color:var(--accent-primary);"></i> LinkedIn Profiler</div>
          <span class="badge badge-info">People OSINT</span>
        </div>
        <p class="card-desc">Locate LinkedIn profiles by exact name, designation, or department.</p>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Name or Job Title</label>
            <input type="text" id="liQuery" class="input" placeholder="e.g., Chief Information Security Officer">
          </div>
          <div class="form-group">
            <label class="form-label">Location / Company (Optional)</label>
            <input type="text" id="liExtra" class="input" placeholder="e.g., Mumbai, Bengaluru">
          </div>
        </div>
        <div>
          <button id="runLiBtn" class="btn btn-primary"><i class="fa-solid fa-id-badge"></i> Search Profiles</button>
        </div>
      </div>

      <!-- 3. Global Business Registry -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-building-columns" style="color:var(--accent-cyan);"></i> Global Business Registry</div>
          <span class="badge badge-info">OpenCorporates</span>
        </div>
        <p class="card-desc">Look up registered legal entities, officers, directors, and incorporation filings globally.</p>
        <div class="form-group">
          <label class="form-label">Company / Entity Name</label>
          <input type="text" id="corpInput" class="input" placeholder="e.g., Reliance Industries">
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button id="runCorpBtn" class="btn btn-primary"><i class="fa-solid fa-landmark"></i> OpenCorporates</button>
          <button id="runZaubaBtn" class="btn btn-secondary"><i class="fa-solid fa-file-contract"></i> India MCA / Zauba Dork</button>
        </div>
      </div>

      <!-- 4. Client & Vendor Leak Scanner -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-triangle-exclamation" style="color:var(--accent-rose);"></i> Client &amp; Vendor Leak Scanner</div>
          <span class="badge badge-danger">Exposure Check</span>
        </div>
        <p class="card-desc">Scan indexed spreadsheets and PDFs for exposed client, vendor, or employee lists.</p>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Target Domain</label>
            <input type="text" id="leakDomain" class="input" placeholder="e.g., target.com">
          </div>
          <div class="form-group">
            <label class="form-label">Target List Type</label>
            <select id="leakType" class="select">
              <option value="client list">Client List</option>
              <option value="vendor list">Vendor / Supplier List</option>
              <option value="employee directory">Employee Directory</option>
              <option value="price list">Internal Price List</option>
            </select>
          </div>
        </div>
        <div>
          <button id="runLeakBtn" class="btn btn-danger"><i class="fa-solid fa-magnifying-glass-dollar"></i> Scan Exposed Files</button>
        </div>
      </div>
    </div>

    <!-- 5. UPGRADED v5.0: WhatsMyName Categorized Username OSINT Engine + Live Prober -->
    <div class="card">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-fingerprint" style="color:var(--accent-emerald);"></i> WhatsMyName Username OSINT Engine (<span id="wmnSiteCount">${activeSites.length}</span> Sites)</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
            <i class="fa-solid fa-upload"></i> Load wmn-data.json (691+ Sites)
            <input type="file" id="wmnFileInput" accept=".json,application/json" style="display:none;">
          </label>
          <button id="exportWmnXlsx" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> Export XLSX</button>
        </div>
      </div>

      <p class="card-desc">
        Generate categorized 1-click profile links instantly, or click <strong>Live HTTP Probe</strong> (uses your Chrome Extension or Local Python Bridge) to auto-detect existing accounts without opening tabs.
      </p>

      <div class="form-row">
        <div class="form-group" style="flex:2;">
          <label class="form-label">Target Username / Handle</label>
          <input type="text" id="usernameInput" class="input" placeholder="e.g., gopalsakariya">
        </div>
        <div class="form-group" style="max-width:200px;">
          <label class="form-label">Category Filter</label>
          <select id="wmnCatSelect" class="select"></select>
        </div>
        <button id="genUsernameMatrixBtn" class="btn btn-primary"><i class="fa-solid fa-diagram-project"></i> Generate Links</button>
        <button id="liveProbeWmnBtn" class="btn btn-success"><i class="fa-solid fa-radar"></i> Live HTTP Probe</button>
      </div>

      <div id="wmnProbeStatus" class="card-desc"></div>
      <div id="usernameMatrixOut" style="display:flex; flex-wrap:wrap; gap:8px; margin-top:6px;"></div>
    </div>
  `;

  /* --- 1–4 Existing Handlers (100% Preserved) --- */
  const runEmp = () => {
    const c = container.querySelector('#empCompany').value.trim();
    const d = container.querySelector('#empDomain').value.trim();
    if (!c || !d) return showToast('Enter both Company Name and Email Domain.', 'warning');
    const q = `site:linkedin.com/in "${c}" "${d}"`;
    window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, '_blank', 'noopener');
    storage.incrementStat('dorksLaunched');
    storage.addHistory('Employee Hunter', `${c} (${d})`, q);
  };
  container.querySelector('#runEmpBtn').addEventListener('click', runEmp);
  container.querySelector('#empDomain').addEventListener('keypress', (e) => e.key === 'Enter' && runEmp());

  const runLi = () => {
    const q = container.querySelector('#liQuery').value.trim();
    const extra = container.querySelector('#liExtra').value.trim();
    if (!q) return showToast('Enter a name or job title.', 'warning');
    const full = extra ? `site:linkedin.com/in "${q}" "${extra}"` : `site:linkedin.com/in "${q}"`;
    window.open(`https://www.google.com/search?q=${encodeURIComponent(full)}`, '_blank', 'noopener');
    storage.incrementStat('dorksLaunched');
    storage.addHistory('LinkedIn Profiler', q, full);
  };
  container.querySelector('#runLiBtn').addEventListener('click', runLi);
  container.querySelector('#liQuery').addEventListener('keypress', (e) => e.key === 'Enter' && runLi());

  const runCorp = () => {
    const c = container.querySelector('#corpInput').value.trim();
    if (!c) return showToast('Enter a company name.', 'warning');
    window.open(`https://opencorporates.com/companies?q=${encodeURIComponent(c)}`, '_blank', 'noopener');
    storage.incrementStat('dorksLaunched');
    storage.addHistory('Business Registry', c, 'OpenCorporates lookup');
  };
  container.querySelector('#runCorpBtn').addEventListener('click', runCorp);
  container.querySelector('#corpInput').addEventListener('keypress', (e) => e.key === 'Enter' && runCorp());

  container.querySelector('#runZaubaBtn').addEventListener('click', () => {
    const c = container.querySelector('#corpInput').value.trim();
    if (!c) return showToast('Enter a company name.', 'warning');
    const q = `site:zaubacorp.com "${c}"`;
    window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, '_blank', 'noopener');
    storage.incrementStat('dorksLaunched');
    storage.addHistory('India MCA Dork', c, q);
  });

  const runLeak = () => {
    const d = container.querySelector('#leakDomain').value.trim();
    const t = container.querySelector('#leakType').value;
    if (!d) return showToast('Enter a target domain.', 'warning');
    const q = `site:${d} (filetype:xls OR filetype:xlsx OR filetype:csv OR filetype:pdf) "${t}"`;
    window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, '_blank', 'noopener');
    storage.incrementStat('dorksLaunched');
    storage.addHistory('Leak Scanner', d, t);
  };
  container.querySelector('#runLeakBtn').addEventListener('click', runLeak);

  /* --- 5. WhatsMyName Engine (NEW v5.0) --- */
  const catSelect = container.querySelector('#wmnCatSelect');
  const countEl = container.querySelector('#wmnSiteCount');
  const outEl = container.querySelector('#usernameMatrixOut');
  const statusEl = container.querySelector('#wmnProbeStatus');

  function populateCategories() {
    const cats = [...new Set(activeSites.map((s) => s.cat || 'Misc'))].sort();
    catSelect.innerHTML =
      `<option value="ALL">All Categories (${activeSites.length})</option>` +
      cats
        .map((c) => {
          const n = activeSites.filter((s) => (s.cat || 'Misc') === c).length;
          return `<option value="${escapeHtml(c)}">${escapeHtml(c)} (${n})</option>`;
        })
        .join('');
    countEl.textContent = String(activeSites.length);
  }

  populateCategories();

  // Auto-load ./data/wmn-data.json if the user placed the 691-site file in their repo
  fetch('./data/wmn-data.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((json) => {
      if (json?.sites?.length) {
        activeSites = json.sites.map((s) => ({
          name: s.name,
          cat: s.cat || 'Misc',
          uri: s.uri_pretty || s.uri_check
        }));
        populateCategories();
        statusEl.textContent = `Auto-loaded ${activeSites.length} sites from ./data/wmn-data.json.`;
      }
    })
    .catch(() => {});

  // Manual wmn-data.json upload
  container.querySelector('#wmnFileInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      const list = Array.isArray(json) ? json : json.sites || [];
      if (!list.length) throw new Error('No sites array found in JSON.');
      activeSites = list
        .filter((s) => s.name && (s.uri_pretty || s.uri_check || s.uri))
        .map((s) => ({
          name: s.name,
          cat: s.cat || 'Misc',
          uri: s.uri_pretty || s.uri_check || s.uri
        }));
      populateCategories();
      showToast(`Loaded ${activeSites.length} sites from ${file.name}!`, 'success');
    } catch (err) {
      showToast(`Invalid WhatsMyName JSON: ${err.message}`, 'error');
    }
  });

  function getFilteredSites() {
    const cat = catSelect.value;
    return cat === 'ALL' ? activeSites : activeSites.filter((s) => (s.cat || 'Misc') === cat);
  }

  function renderLinksMatrix() {
    const raw = container.querySelector('#usernameInput').value.trim().replace(/^@/, '');
    if (!raw) return showToast('Enter a username.', 'warning');
    const u = encodeURIComponent(raw);
    const list = getFilteredSites().slice(0, 120);

    liveProbeResults = list.map((s) => ({
      Site: s.name,
      Category: s.cat,
      URL: s.uri.replace(/\{account\}/g, u),
      Status: 'Link Only'
    }));

    outEl.innerHTML =
      `<a href="https://www.google.com/search?q=%22${u}%22" target="_blank" rel="noopener" class="btn btn-primary btn-xs"><i class="fa-brands fa-google"></i> Google Exact "${escapeHtml(raw)}"</a>` +
      `<button id="pivGhCommitBtn" class="btn btn-secondary btn-xs"><i class="fa-brands fa-github"></i> GitHub Commit Emails</button>` +
      list
        .map((s) => {
          const url = s.uri.replace(/\{account\}/g, u);
          return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener" class="pivot-chip">${escapeHtml(s.name)} <span style="opacity:0.55;">(${escapeHtml(s.cat)})</span></a>`;
        })
        .join('');

    outEl.querySelector('#pivGhCommitBtn')?.addEventListener('click', () => {
      pivotTo('breach-intel', { githubUser: raw, autoRun: true });
    });

    statusEl.textContent = `Generated ${list.length} profile links for "${raw}"${getFilteredSites().length > 120 ? ' (showing first 120 — narrow by category for more)' : ''}.`;
    storage.incrementStat('dorksLaunched');
    storage.addHistory('Username Matrix', raw, `Generated ${list.length} profile links`);
  }

  container.querySelector('#genUsernameMatrixBtn').addEventListener('click', renderLinksMatrix);
  container.querySelector('#usernameInput').addEventListener('keypress', (e) => e.key === 'Enter' && renderLinksMatrix());

  // Live HTTP Probing via Extension or Local Python Bridge
  container.querySelector('#liveProbeWmnBtn').addEventListener('click', async () => {
    const raw = container.querySelector('#usernameInput').value.trim().replace(/^@/, '');
    if (!raw) return showToast('Enter a username first.', 'warning');

    await localBridge.checkPythonBridge().catch(() => {});
    if (!localBridge.extensionDetected && !localBridge.bridgeOnline) {
      return showToast('Load the Chrome Extension (/extension/) or start python companion/bridge.py for live HTTP probing.', 'warning');
    }

    const u = encodeURIComponent(raw);
    const targets = getFilteredSites().slice(0, 40);
    const btn = container.querySelector('#liveProbeWmnBtn');
    btn.disabled = true;
    liveProbeResults = [];
    outEl.innerHTML = '';

    let foundCount = 0;
    const batchSize = 5;

    for (let i = 0; i < targets.length; i += batchSize) {
      const batch = targets.slice(i, i + batchSize);
      statusEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Probing ${Math.min(i + batchSize, targets.length)} of ${targets.length} sites for "${escapeHtml(raw)}"...`;

      const resBatch = await Promise.all(
        batch.map(async (s) => {
          const url = s.uri.replace(/\{account\}/g, u);
          try {
            const p = await localBridge.probeProfileUrl(url);
            const found = p.status === 200;
            if (found) foundCount++;
            return { Site: s.name, Category: s.cat, URL: url, Status: found ? 'FOUND (200)' : `HTTP ${p.status}`, found };
          } catch {
            return { Site: s.name, Category: s.cat, URL: url, Status: 'TIMEOUT/BLOCKED', found: false };
          }
        })
      );

      resBatch.forEach((r) => {
        liveProbeResults.push({ Site: r.Site, Category: r.Category, URL: r.URL, Status: r.Status });
        if (r.found) {
          outEl.insertAdjacentHTML(
            'beforeend',
            `<a href="${escapeHtml(r.URL)}" target="_blank" rel="noopener" class="btn btn-success btn-xs"><i class="fa-solid fa-check"></i> ${escapeHtml(r.Site)}</a>`
          );
        }
      });
    }

    statusEl.textContent = `Live probe complete: ${foundCount} confirmed HTTP 200 matches out of ${targets.length} sites checked.`;
    storage.addHistory('Live Username Probe', raw, `${foundCount}/${targets.length} accounts detected`);
    btn.disabled = false;
    showToast(`Live probe found ${foundCount} matching profiles.`, 'success');
  });

  container.querySelector('#exportWmnXlsx').addEventListener('click', () => {
    if (!liveProbeResults.length) return showToast('Generate or probe usernames first.', 'info');
    exporter.toXLSX(liveProbeResults, 'UsernameOSINT', 'username-osint-matrix.xlsx');
  });
}