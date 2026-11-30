import { apiManager } from '../core/apiManager.js';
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

export function renderBreachIntel(container, params = null) {
  let lastBreachReport = null;

  container.innerHTML = `
    <div class="tabs" id="breachTabs">
      <button class="tab-btn active" data-tab="email-breach"><i class="fa-solid fa-skull-crossbones"></i> Email Breach Timeline (XposedOrNot)</button>
      <button class="tab-btn" data-tab="hudson-rock"><i class="fa-solid fa-biohazard"></i> Infostealers (Hudson Rock)</button>
      <button class="tab-btn" data-tab="pwned-pass"><i class="fa-solid fa-key"></i> Password Leak Check (HIBP k-Anonymity)</button>
      <button class="tab-btn" data-tab="identity-recon"><i class="fa-brands fa-github"></i> Gravatar &amp; GitHub Identity Recon</button>
    </div>

    <!-- 1. XposedOrNot Email Breach Panel -->
    <div id="panel-email-breach" class="card">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-user-shield" style="color:var(--accent-rose);"></i> Email Breach &amp; Exposure Analytics</div>
        <span class="badge badge-danger">11.7B+ Records • Free API</span>
      </div>
      <p class="card-desc">Query XposedOrNot for known data breaches, paste exposures, leaked data classes, and risk scoring.</p>
      <div class="form-row">
        <input type="text" id="breachEmailInput" class="input" placeholder="e.g., target@company.com" style="flex:1;">
        <button id="runBreachCheckBtn" class="btn btn-primary"><i class="fa-solid fa-magnifying-glass"></i> Scan Breaches</button>
      </div>
      <div id="breachEmailOutput"></div>
    </div>

    <!-- 2. Hudson Rock Cavalier Infostealer Panel (NEW v5.0) -->
    <div id="panel-hudson-rock" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-biohazard" style="color:var(--accent-amber);"></i> Hudson Rock Cavalier — Global Infostealer Logs</div>
        <span class="badge badge-warning">RedLine / Lumma / Vidar • Free OSINT API</span>
      </div>
      <p class="card-desc">
        Check whether a specific email or an entire corporate domain appears in global infostealer malware infections (compromised employee/user workstations).
      </p>

      <div class="grid-2" style="margin-bottom:0;">
        <div class="card" style="background:var(--bg-input);">
          <div class="card-title" style="font-size:13.5px;"><i class="fa-solid fa-envelope" style="color:var(--accent-rose);"></i> Infostealer Check by Email</div>
          <div class="form-row">
            <input type="text" id="hrEmailInput" class="input" placeholder="e.g., user@company.com" style="flex:1;">
            <button id="runHrEmailBtn" class="btn btn-primary btn-sm">Check Email</button>
          </div>
          <div id="hrEmailOutput"></div>
        </div>

        <div class="card" style="background:var(--bg-input);">
          <div class="card-title" style="font-size:13.5px;"><i class="fa-solid fa-building-shield" style="color:var(--accent-cyan);"></i> Corporate Domain Infection Exposure</div>
          <div class="form-row">
            <input type="text" id="hrDomainInput" class="input" placeholder="e.g., company.com" style="flex:1;">
            <button id="runHrDomainBtn" class="btn btn-primary btn-sm">Check Domain</button>
          </div>
          <div id="hrDomainOutput"></div>
        </div>
      </div>
    </div>

    <!-- 3. HIBP Pwned Passwords Panel -->
    <div id="panel-pwned-pass" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-lock" style="color:var(--accent-amber);"></i> Safe Password Exposure Checker</div>
        <span class="badge badge-success">Zero-Knowledge k-Anonymity</span>
      </div>
      <p class="card-desc">
        Your password is <strong>never transmitted</strong>. The browser computes a local SHA-1 hash via Web Crypto API and only sends the first 5 characters to HIBP to check exposure count.
      </p>
      <div class="form-row">
        <div style="flex:1; position:relative; display:flex; gap:8px;">
          <input type="password" id="pwnedPassInput" class="input" placeholder="Enter password to audit..." autocomplete="new-password" style="flex:1;">
          <button id="togglePassVisBtn" class="btn btn-secondary" title="Show/Hide"><i class="fa-solid fa-eye"></i></button>
        </div>
        <button id="runPassCheckBtn" class="btn btn-primary"><i class="fa-solid fa-shield-halved"></i> Check Exposure</button>
      </div>
      <div id="pwnedPassOutput"></div>
    </div>

    <!-- 4. Gravatar & GitHub Identity Recon Panel -->
    <div id="panel-identity-recon" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-id-card-clip" style="color:var(--accent-cyan);"></i> Gravatar &amp; GitHub Identity Recon</div>
        <span class="badge badge-cyan">Developer &amp; Avatar OSINT</span>
      </div>
      <div class="grid-2" style="margin-bottom:0;">
        <div class="card" style="background:var(--bg-input);">
          <div class="card-title" style="font-size:13.5px;"><i class="fa-solid fa-envelope" style="color:var(--accent-primary);"></i> Lookup by Email (Gravatar + GitHub)</div>
          <div class="form-row">
            <input type="text" id="reconEmailInput" class="input" placeholder="e.g., dev@company.com" style="flex:1;">
            <button id="runEmailReconBtn" class="btn btn-primary btn-sm">Scan</button>
          </div>
          <div id="emailReconOutput"></div>
        </div>

        <div class="card" style="background:var(--bg-input);">
          <div class="card-title" style="font-size:13.5px;"><i class="fa-brands fa-github" style="color:var(--accent-emerald);"></i> GitHub Commit Email Extractor</div>
          <div class="form-row">
            <input type="text" id="reconGhUserInput" class="input" placeholder="GitHub username (e.g., gopalsakariya)" style="flex:1;">
            <button id="runGhUserReconBtn" class="btn btn-primary btn-sm">Inspect</button>
          </div>
          <div id="ghUserReconOutput"></div>
        </div>
      </div>
    </div>
  `;

  // Tab switching
  const panels = {
    'email-breach': container.querySelector('#panel-email-breach'),
    'hudson-rock': container.querySelector('#panel-hudson-rock'),
    'pwned-pass': container.querySelector('#panel-pwned-pass'),
    'identity-recon': container.querySelector('#panel-identity-recon')
  };

  function switchTab(tabId) {
    container.querySelectorAll('#breachTabs .tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabId);
    });
    Object.entries(panels).forEach(([k, el]) => {
      el.style.display = k === tabId ? 'flex' : 'none';
    });
  }

  container.querySelectorAll('#breachTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  /* --- 1. Email Breach Check --- */
  const breachInput = container.querySelector('#breachEmailInput');
  const breachOutput = container.querySelector('#breachEmailOutput');
  const runBreachBtn = container.querySelector('#runBreachCheckBtn');

  async function runEmailBreachScan() {
    const email = breachInput.value.trim();
    if (!email || !email.includes('@')) {
      showToast('Enter a valid email address.', 'warning');
      return;
    }

    runBreachBtn.disabled = true;
    breachOutput.innerHTML = `<p class="card-desc" style="padding:16px 0;"><i class="fa-solid fa-circle-notch fa-spin"></i> Querying XposedOrNot breach intelligence for <span class="mono">${escapeHtml(email)}</span>...</p>`;

    try {
      const report = await apiManager.checkEmailBreaches(email);
      lastBreachReport = report;
      storage.incrementStat('breachesChecked');
      storage.addHistory(
        'Breach Scan',
        email,
        report.breached ? `Found in ${report.breachCount} breach(es)` : 'Clean (0 breaches)'
      );

      if (!report.breached) {
        breachOutput.innerHTML = `
          <div class="card" style="background:var(--bg-input); border-color:rgba(16,185,129,0.35); margin-top:10px;">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
              <div>
                <span class="badge badge-success">NO BREACHES FOUND</span>
                <p class="card-desc" style="margin-top:8px;">No public breach exposures found for <strong class="mono">${escapeHtml(report.email)}</strong> in XposedOrNot.</p>
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button id="pivotHrClean" class="btn btn-secondary btn-sm"><i class="fa-solid fa-biohazard"></i> Check Infostealers</button>
                <button id="pivotVerifyClean" class="btn btn-secondary btn-sm"><i class="fa-solid fa-envelope-circle-check"></i> Verify Deliverability</button>
              </div>
            </div>
          </div>
        `;
        breachOutput.querySelector('#pivotHrClean')?.addEventListener('click', () => {
          switchTab('hudson-rock');
          container.querySelector('#hrEmailInput').value = report.email;
          runHrEmailCheck();
        });
        breachOutput.querySelector('#pivotVerifyClean')?.addEventListener('click', () => {
          pivotTo('email-suite', { email: report.email, autoRun: true });
        });
        return;
      }

      const riskLabel = report.risk?.risk_label || 'High';
      const riskScore = report.risk?.risk_score ?? 'N/A';

      breachOutput.innerHTML = `
        <div class="grid-3" style="margin-top:12px;">
          <div class="kpi-card" style="background:var(--bg-input);">
            <span class="kpi-label">Exposed Breaches</span>
            <span class="kpi-value" style="color:var(--accent-rose);">${report.breachCount}</span>
            <span class="kpi-sub">Distinct incidents</span>
          </div>
          <div class="kpi-card" style="background:var(--bg-input);">
            <span class="kpi-label">Risk Score</span>
            <span class="kpi-value" style="color:var(--accent-amber);">${escapeHtml(riskScore)}</span>
            <span class="kpi-sub">Severity: ${escapeHtml(riskLabel)}</span>
          </div>
          <div class="kpi-card" style="background:var(--bg-input);">
            <span class="kpi-label">Paste Exposures</span>
            <span class="kpi-value" style="color:var(--accent-cyan);">${report.pasteCount || 0}</span>
            <span class="kpi-sub">Public paste dumps</span>
          </div>
        </div>

        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
          <button id="exportBreachXlsx" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> Export XLSX</button>
          <button id="exportBreachJson" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> JSON</button>
          <button id="pushBreachGraph" class="btn btn-secondary btn-sm"><i class="fa-solid fa-diagram-project"></i> Send to Link Graph</button>
          <button id="pivotBreachHr" class="btn btn-secondary btn-sm"><i class="fa-solid fa-biohazard"></i> Check Infostealers</button>
          <button id="saveBreachCase" class="btn btn-primary btn-sm"><i class="fa-solid fa-bookmark"></i> Save Case</button>
          <button id="pivotBreachVerify" class="btn btn-secondary btn-sm"><i class="fa-solid fa-check-double"></i> Verify Email</button>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Breach Name</th>
                <th>Year / Date</th>
                <th>Industry</th>
                <th>Records</th>
                <th>Exposed Data Classes</th>
                <th>Password Risk</th>
              </tr>
            </thead>
            <tbody>
              ${report.breaches
                .map(
                  (b) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(b.name)}</strong>
                    <div class="mono" style="font-size:11px; color:var(--text-muted);">${escapeHtml(b.domain)}</div>
                  </td>
                  <td class="mono">${escapeHtml(b.date)}</td>
                  <td>${escapeHtml(b.industry)}</td>
                  <td class="mono">${Number(b.records || 0).toLocaleString()}</td>
                  <td style="font-size:12px; color:var(--text-secondary);">${escapeHtml(b.dataClasses)}</td>
                  <td><span class="badge ${String(b.passwordRisk).toLowerCase().includes('plaintext') ? 'badge-danger' : 'badge-warning'}">${escapeHtml(b.passwordRisk)}</span></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      breachOutput.querySelector('#exportBreachXlsx')?.addEventListener('click', () => {
        exporter.toXLSX(report.breaches, 'Breaches', `${report.email}-breaches.xlsx`);
      });

      breachOutput.querySelector('#exportBreachJson')?.addEventListener('click', () => {
        exporter.toJSON(lastBreachReport, `${report.email}-breaches.json`);
      });

      breachOutput.querySelector('#pushBreachGraph')?.addEventListener('click', () => {
        storage.addGraphEntity(report.email, report.email, 'email');
        report.breaches.forEach((b) => {
          const bId = `breach:${b.name}`;
          storage.addGraphEntity(bId, `${b.name} (${b.date})`, 'breach');
          storage.addGraphLink(report.email, bId, 'EXPOSED_IN');
        });
        showToast(`Added ${report.breachCount} breach links to Entity Graph.`, 'success');
      });

      breachOutput.querySelector('#pivotBreachHr')?.addEventListener('click', () => {
        switchTab('hudson-rock');
        container.querySelector('#hrEmailInput').value = report.email;
        runHrEmailCheck();
      });

      breachOutput.querySelector('#saveBreachCase')?.addEventListener('click', () => {
        storage.saveCase({
          title: `Breach Exposure: ${report.email}`,
          target: report.email,
          category: 'Breach Intel',
          severity: report.breachCount >= 3 ? 'Critical' : 'High',
          notes: `Exposed in ${report.breachCount} breach(es): ${report.breaches.map((b) => b.name).join(', ')}`,
          payload: report
        });
        showToast('Saved breach dossier to Casebook.', 'success');
      });

      breachOutput.querySelector('#pivotBreachVerify')?.addEventListener('click', () => {
        pivotTo('email-suite', { email: report.email, autoRun: true });
      });
    } catch (err) {
      breachOutput.innerHTML = `<p style="color:var(--accent-rose); margin-top:10px;"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(err.message)}</p>`;
    } finally {
      runBreachBtn.disabled = false;
    }
  }

  runBreachBtn.addEventListener('click', runEmailBreachScan);
  breachInput.addEventListener('keypress', (e) => e.key === 'Enter' && runEmailBreachScan());

  /* --- 2. Hudson Rock Cavalier Infostealers (NEW v5.0) --- */
  const hrEmailInput = container.querySelector('#hrEmailInput');
  const hrEmailOut = container.querySelector('#hrEmailOutput');
  const hrDomainInput = container.querySelector('#hrDomainInput');
  const hrDomainOut = container.querySelector('#hrDomainOutput');

  async function runHrEmailCheck() {
    const email = hrEmailInput.value.trim();
    if (!email || !email.includes('@')) return showToast('Enter a valid email.', 'warning');

    hrEmailOut.innerHTML = `<p class="card-desc" style="margin-top:8px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Querying Hudson Rock Cavalier...</p>`;
    try {
      const r = await apiManager.checkHudsonRockEmail(email);
      storage.incrementStat('breachesChecked');
      storage.addHistory('Hudson Rock Email', email, `${r.stealers.length} stealer log(s)`);

      if (!r.stealers.length) {
        hrEmailOut.innerHTML = `
          <div style="margin-top:10px;">
            <span class="badge badge-success">NO INFOSTEALER INFECTION FOUND</span>
            <p class="card-desc" style="margin-top:6px;">${escapeHtml(r.message || 'This email was not found in indexed infostealer logs.')}</p>
          </div>
        `;
        return;
      }

      hrEmailOut.innerHTML = `
        <div style="margin-top:10px; display:flex; flex-direction:column; gap:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <span class="badge badge-danger">${r.stealers.length} INFOSTEALER INFECTION(S) DETECTED</span>
            <button id="saveHrEmailCase" class="btn btn-secondary btn-xs"><i class="fa-solid fa-bookmark"></i> Save Case</button>
          </div>
          <div style="font-size:12px; color:var(--text-secondary);">
            Corporate Services Exposed: <strong>${r.totalCorporateServices}</strong> • User Services: <strong>${r.totalUserServices}</strong>
          </div>
          ${r.stealers
            .map(
              (s) => `
            <div class="code-box" style="font-size:11.5px; color:var(--text-primary);">
              <div><strong>Compromised:</strong> ${escapeHtml(s.date_compromised || 'Unknown')}</div>
              <div><strong>Machine / OS:</strong> ${escapeHtml(s.computer_name || 'Redacted')} (${escapeHtml(s.operating_system || 'Unknown OS')})</div>
              <div><strong>Malware Path:</strong> ${escapeHtml(s.malware_path || 'Redacted')}</div>
              <div><strong>IP:</strong> ${escapeHtml(s.ip || 'Redacted')} • <strong>Top Logins:</strong> ${escapeHtml((s.top_logins || []).join(', ') || 'None listed')}</div>
            </div>`
            )
            .join('')}
        </div>
      `;

      hrEmailOut.querySelector('#saveHrEmailCase')?.addEventListener('click', () => {
        storage.saveCase({
          title: `Infostealer Alert: ${email}`,
          target: email,
          category: 'Breach Intel',
          severity: 'Critical',
          notes: `Hudson Rock Cavalier detected ${r.stealers.length} stealer infection(s). Corporate services: ${r.totalCorporateServices}`,
          payload: r
        });
        showToast('Infostealer case saved.', 'success');
      });
    } catch (err) {
      hrEmailOut.innerHTML = `<p style="color:var(--accent-rose); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  }

  async function runHrDomainCheck() {
    const domain = hrDomainInput.value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (!domain || !domain.includes('.')) return showToast('Enter a valid domain.', 'warning');

    hrDomainOut.innerHTML = `<p class="card-desc" style="margin-top:8px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Checking corporate infostealer telemetry...</p>`;
    try {
      const r = await apiManager.checkHudsonRockDomain(domain);
      storage.incrementStat('breachesChecked');
      storage.addHistory('Hudson Rock Domain', domain, `Employees: ${r.employees}, Users: ${r.users}`);

      const families = Object.entries(r.stealerFamilies || {})
        .filter(([k]) => k !== 'total')
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6);

      hrDomainOut.innerHTML = `
        <div style="margin-top:10px; display:flex; flex-direction:column; gap:10px;">
          <div class="grid-3" style="margin-bottom:0; gap:8px;">
            <div class="kpi-card" style="padding:10px; background:var(--bg-surface);">
              <span class="kpi-label" style="font-size:10px;">Employees</span>
              <span class="kpi-value" style="font-size:18px; color:var(--accent-rose);">${Number(r.employees).toLocaleString()}</span>
            </div>
            <div class="kpi-card" style="padding:10px; background:var(--bg-surface);">
              <span class="kpi-label" style="font-size:10px;">Users/Clients</span>
              <span class="kpi-value" style="font-size:18px; color:var(--accent-amber);">${Number(r.users).toLocaleString()}</span>
            </div>
            <div class="kpi-card" style="padding:10px; background:var(--bg-surface);">
              <span class="kpi-label" style="font-size:10px;">3rd Parties</span>
              <span class="kpi-value" style="font-size:18px; color:var(--accent-cyan);">${Number(r.thirdParties).toLocaleString()}</span>
            </div>
          </div>

          ${
            families.length
              ? `<div><span class="form-label">Stealer Families: </span>${families
                  .map(([fam, cnt]) => `<span class="badge badge-danger" style="margin:2px;">${escapeHtml(fam)}: ${cnt}</span>`)
                  .join('')}</div>`
              : ''
          }

          ${
            r.employeesUrls.length
              ? `<div>
                  <span class="form-label">Targeted Employee Portals (${r.employeesUrls.length})</span>
                  <div class="code-box" style="margin-top:4px; max-height:120px;">${escapeHtml(
                    r.employeesUrls.slice(0, 12).map((u) => (typeof u === 'string' ? u : `${u.url} (${u.occurrence})`)).join('\n')
                  )}</div>
                </div>`
              : `<p class="card-desc">${escapeHtml(r.message || 'No employee portal URLs exposed.')}</p>`
          }

          <div style="display:flex; gap:8px;">
            <button id="exportHrDomJson" class="btn btn-secondary btn-xs"><i class="fa-solid fa-code"></i> JSON</button>
            <button id="saveHrDomCase" class="btn btn-primary btn-xs"><i class="fa-solid fa-bookmark"></i> Save Case</button>
          </div>
        </div>
      `;

      hrDomainOut.querySelector('#exportHrDomJson')?.addEventListener('click', () => {
        exporter.toJSON(r, `${domain}-hudsonrock-infostealers.json`);
      });

      hrDomainOut.querySelector('#saveHrDomCase')?.addEventListener('click', () => {
        storage.saveCase({
          title: `Domain Infostealers: ${domain}`,
          target: domain,
          category: 'Breach Intel',
          severity: r.employees > 0 ? 'Critical' : 'Medium',
          notes: `Compromised Employees: ${r.employees} | Users: ${r.users} | Third Parties: ${r.thirdParties}`,
          payload: r
        });
        showToast('Saved domain infostealer intel to Casebook.', 'success');
      });
    } catch (err) {
      hrDomainOut.innerHTML = `<p style="color:var(--accent-rose); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  }

  container.querySelector('#runHrEmailBtn').addEventListener('click', runHrEmailCheck);
  hrEmailInput.addEventListener('keypress', (e) => e.key === 'Enter' && runHrEmailCheck());
  container.querySelector('#runHrDomainBtn').addEventListener('click', runHrDomainCheck);
  hrDomainInput.addEventListener('keypress', (e) => e.key === 'Enter' && runHrDomainCheck());

  /* --- 3. HIBP Pwned Passwords --- */
  const passInput = container.querySelector('#pwnedPassInput');
  const passOutput = container.querySelector('#pwnedPassOutput');
  const togglePassBtn = container.querySelector('#togglePassVisBtn');
  const runPassBtn = container.querySelector('#runPassCheckBtn');

  togglePassBtn.addEventListener('click', () => {
    const isPwd = passInput.type === 'password';
    passInput.type = isPwd ? 'text' : 'password';
    togglePassBtn.innerHTML = isPwd ? '<i class="fa-solid fa-eye-slash"></i>' : '<i class="fa-solid fa-eye"></i>';
  });

  async function runPasswordCheck() {
    const pwd = passInput.value;
    if (!pwd) return showToast('Enter a password to check.', 'warning');

    runPassBtn.disabled = true;
    passOutput.innerHTML = `<p class="card-desc" style="margin-top:10px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Computing SHA-1 locally and querying HIBP range...</p>`;

    try {
      const res = await apiManager.checkPasswordPwned(pwd);
      storage.incrementStat('breachesChecked');
      storage.addHistory('Password Audit', `SHA1:${res.hashPrefix}...`, res.pwned ? `Exposed ${res.count.toLocaleString()} times` : 'Not found in HIBP');

      if (res.pwned) {
        passOutput.innerHTML = `
          <div class="card" style="background:var(--bg-input); border-color:rgba(244,63,94,0.4); margin-top:10px;">
            <div><span class="badge badge-danger">COMPROMISED PASSWORD</span></div>
            <p style="font-size:14px;">This password has appeared <strong style="color:var(--accent-rose);">${res.count.toLocaleString()}</strong> times in known data breaches.</p>
            <p class="card-desc">SHA-1 Prefix queried: <span class="mono">${res.hashPrefix}</span> (password was never sent over the network).</p>
          </div>
        `;
      } else {
        passOutput.innerHTML = `
          <div class="card" style="background:var(--bg-input); border-color:rgba(16,185,129,0.4); margin-top:10px;">
            <div><span class="badge badge-success">NOT FOUND IN BREACHES</span></div>
            <p style="font-size:14px;">This password was not found in the HIBP Pwned Passwords database.</p>
            <p class="card-desc">SHA-1 Prefix queried: <span class="mono">${res.hashPrefix}</span>.</p>
          </div>
        `;
      }
    } catch (err) {
      passOutput.innerHTML = `<p style="color:var(--accent-rose); margin-top:10px;">${escapeHtml(err.message)}</p>`;
    } finally {
      runPassBtn.disabled = false;
    }
  }

  runPassBtn.addEventListener('click', runPasswordCheck);
  passInput.addEventListener('keypress', (e) => e.key === 'Enter' && runPasswordCheck());

  /* --- 4. Gravatar & GitHub Identity Recon --- */
  const reconEmailInput = container.querySelector('#reconEmailInput');
  const emailReconOutput = container.querySelector('#emailReconOutput');

  async function runEmailRecon() {
    const email = reconEmailInput.value.trim();
    if (!email || !email.includes('@')) return showToast('Enter a valid email.', 'warning');

    emailReconOutput.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Checking Gravatar &amp; GitHub...</p>`;
    try {
      const [grav, ghUsers] = await Promise.all([
        apiManager.checkGravatar(email),
        apiManager.searchGitHubByEmail(email).catch(() => [])
      ]);

      storage.addHistory('Identity Recon', email, `Gravatar: ${grav.hasAvatar ? 'Yes' : 'No'}, GitHub: ${ghUsers.length}`);

      emailReconOutput.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:10px; margin-top:8px;">
          <div style="display:flex; align-items:center; gap:12px;">
            ${
              grav.hasAvatar
                ? `<img src="${grav.avatarUrl}" alt="Gravatar" style="width:54px; height:54px; border-radius:10px; border:1px solid var(--border-default);">`
                : `<div style="width:54px; height:54px; border-radius:10px; background:var(--bg-elevated); display:flex; align-items:center; justify-content:center; color:var(--text-muted);"><i class="fa-solid fa-user-slash"></i></div>`
            }
            <div>
              <div>${grav.hasAvatar ? '<span class="badge badge-success">Gravatar Found</span>' : '<span class="badge badge-info">No Gravatar</span>'}</div>
              <div class="mono" style="font-size:11px; color:var(--text-muted); margin-top:4px; word-break:break-all;">SHA256: ${grav.sha256.slice(0, 24)}...</div>
              ${grav.hasAvatar ? `<a href="${grav.profileUrl}" target="_blank" rel="noopener" style="font-size:12px;">Open Gravatar Profile &rarr;</a>` : ''}
            </div>
          </div>

          <div>
            <p class="form-label" style="margin-bottom:6px;">Linked GitHub Accounts (${ghUsers.length})</p>
            ${
              ghUsers.length
                ? ghUsers
                    .map(
                      (u) => `
                  <div style="display:flex; align-items:center; justify-content:space-between; padding:6px 8px; background:var(--bg-surface); border-radius:6px; margin-bottom:6px;">
                    <a href="${u.html_url}" target="_blank" rel="noopener" class="mono">@${escapeHtml(u.login)}</a>
                    <button class="btn btn-secondary btn-xs" data-inspect-gh="${escapeHtml(u.login)}">Extract Commit Emails</button>
                  </div>`
                    )
                    .join('')
                : `<p class="card-desc">No public GitHub user matched directly by email.</p>`
            }
          </div>
        </div>
      `;

      emailReconOutput.querySelectorAll('[data-inspect-gh]').forEach((b) => {
        b.addEventListener('click', () => {
          container.querySelector('#reconGhUserInput').value = b.dataset.inspectGh;
          runGitHubInspect();
        });
      });
    } catch (err) {
      emailReconOutput.innerHTML = `<p style="color:var(--accent-rose);">${escapeHtml(err.message)}</p>`;
    }
  }

  container.querySelector('#runEmailReconBtn').addEventListener('click', runEmailRecon);
  reconEmailInput.addEventListener('keypress', (e) => e.key === 'Enter' && runEmailRecon());

  const ghUserInput = container.querySelector('#reconGhUserInput');
  const ghUserOutput = container.querySelector('#ghUserReconOutput');

  async function runGitHubInspect() {
    const user = ghUserInput.value.trim();
    if (!user) return showToast('Enter a GitHub username.', 'warning');

    ghUserOutput.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Fetching GitHub profile &amp; public commit history...</p>`;
    try {
      const p = await apiManager.fetchGitHubProfile(user);
      storage.addHistory('GitHub Recon', p.login, `${p.publicRepos} repos, ${p.commitEmails.length} commit emails`);

      ghUserOutput.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:10px; margin-top:8px;">
          <div style="display:flex; align-items:center; gap:12px;">
            <img src="${p.avatar}" alt="Avatar" style="width:52px; height:52px; border-radius:50%; border:1px solid var(--border-default);">
            <div>
              <strong>${escapeHtml(p.name || p.login)}</strong>
              <a href="${p.url}" target="_blank" rel="noopener" class="mono" style="margin-left:6px; font-size:12px;">@${escapeHtml(p.login)}</a>
              <div class="card-desc">${escapeHtml(p.company || '')} ${p.location ? '• ' + escapeHtml(p.location) : ''}</div>
              <div style="font-size:11.5px; color:var(--text-muted);">Repos: ${p.publicRepos} • Followers: ${p.followers}</div>
            </div>
          </div>

          <div>
            <p class="form-label" style="margin-bottom:6px;">Emails Extracted from Public Commits (${p.commitEmails.length})</p>
            ${
              p.commitEmails.length
                ? p.commitEmails
                    .map(
                      (em) => `
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; padding:6px 8px; background:var(--bg-surface); border-radius:6px; margin-bottom:6px; flex-wrap:wrap;">
                    <span class="mono" style="font-size:12px;">${escapeHtml(em)}</span>
                    <div style="display:flex; gap:4px;">
                      <button class="pivot-chip" data-piv-breach="${escapeHtml(em)}"><i class="fa-solid fa-skull"></i> Breach</button>
                      <button class="pivot-chip" data-piv-verify="${escapeHtml(em)}"><i class="fa-solid fa-check"></i> Verify</button>
                    </div>
                  </div>`
                    )
                    .join('')
                : `<p class="card-desc">No non-noreply commit emails found in recent 30 public events.</p>`
            }
          </div>
        </div>
      `;

      ghUserOutput.querySelectorAll('[data-piv-breach]').forEach((btn) => {
        btn.addEventListener('click', () => {
          switchTab('email-breach');
          breachInput.value = btn.dataset.pivBreach;
          runEmailBreachScan();
        });
      });

      ghUserOutput.querySelectorAll('[data-piv-verify]').forEach((btn) => {
        btn.addEventListener('click', () => {
          pivotTo('email-suite', { email: btn.dataset.pivVerify, autoRun: true });
        });
      });
    } catch (err) {
      ghUserOutput.innerHTML = `<p style="color:var(--accent-rose);">${escapeHtml(err.message)}</p>`;
    }
  }

  container.querySelector('#runGhUserReconBtn').addEventListener('click', runGitHubInspect);
  ghUserInput.addEventListener('keypress', (e) => e.key === 'Enter' && runGitHubInspect());

  // Handle cross-module pivot params
  if (params?.tab) switchTab(params.tab);
  if (params?.email) {
    breachInput.value = params.email;
    hrEmailInput.value = params.email;
    if (params.autoRun) {
      if (params.tab === 'hudson-rock') runHrEmailCheck();
      else runEmailBreachScan();
    }
  }
  if (params?.domain) {
    switchTab('hudson-rock');
    hrDomainInput.value = params.domain;
    if (params.autoRun) runHrDomainCheck();
  }
  if (params?.githubUser) {
    switchTab('identity-recon');
    ghUserInput.value = params.githubUser;
    if (params.autoRun) runGitHubInspect();
  }
}