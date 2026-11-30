import { apiManager } from '../core/apiManager.js';
import { storage } from '../core/storage.js';
import { exporter } from '../core/export.js';
import { showToast, updateSidebarKeyHealth, pivotTo } from '../core/router.js';

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function statusBadge(status) {
  if (status === 'VALID') return '<span class="badge badge-success">VALID</span>';
  if (status === 'INVALID') return '<span class="badge badge-danger">INVALID</span>';
  if (status === 'RISKY') return '<span class="badge badge-warning">RISKY</span>';
  return '<span class="badge badge-info">UNKNOWN</span>';
}

export function renderEmailSuite(container, params = null) {
  let bulkResults = [];

  container.innerHTML = `
    <div class="tabs" id="emailTabs">
      <button class="tab-btn active" data-tab="single"><i class="fa-solid fa-envelope-open-text"></i> Single Verification</button>
      <button class="tab-btn" data-tab="bulk"><i class="fa-solid fa-list-check"></i> Bulk Batch Verifier</button>
    </div>

    <!-- Single Verification Panel -->
    <div id="singleEmailPanel" class="card">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-shield-check" style="color:var(--accent-emerald);"></i> Single Email Verifier</div>
        <span class="badge badge-info">33-Key Failover Pool + Breach Toggle</span>
      </div>
      <div class="form-row">
        <div class="form-group" style="flex:2;">
          <label class="form-label">Email Address</label>
          <input type="text" id="singleEmailInput" class="input" placeholder="e.g., contact@company.com">
        </div>
        <div class="form-group">
          <label class="form-label">Provider Strategy</label>
          <select id="singleProviderSelect" class="select">
            <option value="auto">Auto Failover (Abstract → Hunter → RapidAPI)</option>
            <option value="abstractEmail">AbstractAPI Only (7 Keys)</option>
            <option value="hunterEmail">Hunter.io Only (13 Keys)</option>
            <option value="rapidEmail">RapidAPI Validator Only (13 Keys)</option>
          </select>
        </div>
      </div>
      <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
        <label class="checkbox-label">
          <input type="checkbox" id="singleIncludeBreach" checked>
          <span>Also run live XposedOrNot Breach Check &amp; Gravatar lookup</span>
        </label>
        <button id="verifySingleBtn" class="btn btn-primary">
          <i class="fa-solid fa-check-double"></i> Verify Email
        </button>
      </div>
      <div id="singleEmailResult" style="margin-top:10px;"></div>
    </div>

    <!-- Bulk Verification Panel -->
    <div id="bulkEmailPanel" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-layer-group" style="color:var(--accent-purple);"></i> Bulk Email Batch Verifier</div>
        <div style="display:flex; gap:8px;">
          <button id="exportBulkXlsx" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> Export XLSX</button>
          <button id="exportBulkCsv" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-csv"></i> CSV</button>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Paste Emails (one per line or comma-separated)</label>
        <textarea id="bulkEmailInput" class="textarea" placeholder="alice@example.com&#10;bob@company.org&#10;info@domain.in"></textarea>
      </div>
      <div style="display:flex; align-items:center; gap:16px; flex-wrap:wrap;">
        <button id="runBulkBtn" class="btn btn-primary"><i class="fa-solid fa-play"></i> Start Batch Verification</button>
        <label class="checkbox-label">
          <input type="checkbox" id="bulkIncludeBreach">
          <span>Include XposedOrNot breach count per email</span>
        </label>
        <span id="bulkProgressLabel" class="card-desc"></span>
      </div>
      <div class="table-wrap" style="margin-top:12px;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Email</th>
              <th>Status</th>
              <th>Deliverability</th>
              <th>Breaches</th>
              <th>Score</th>
              <th>Provider</th>
            </tr>
          </thead>
          <tbody id="bulkResultsBody">
            <tr><td colspan="6" style="text-align:center; color:var(--text-muted);">No batch results yet.</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  // Tab switching
  const singlePanel = container.querySelector('#singleEmailPanel');
  const bulkPanel = container.querySelector('#bulkEmailPanel');
  container.querySelectorAll('#emailTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('#emailTabs .tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const isSingle = btn.dataset.tab === 'single';
      singlePanel.style.display = isSingle ? 'flex' : 'none';
      bulkPanel.style.display = isSingle ? 'none' : 'flex';
    });
  });

  // Single Verification Logic
  const singleInput = container.querySelector('#singleEmailInput');
  const singleResult = container.querySelector('#singleEmailResult');
  const verifySingleBtn = container.querySelector('#verifySingleBtn');

  async function runSingle() {
    const email = singleInput.value.trim();
    const provider = container.querySelector('#singleProviderSelect').value;
    const includeBreach = container.querySelector('#singleIncludeBreach').checked;

    if (!EMAIL_REGEX.test(email)) {
      showToast('Please enter a valid email address.', 'warning');
      return;
    }

    verifySingleBtn.disabled = true;
    verifySingleBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Verifying...';
    singleResult.innerHTML = `<p class="card-desc" id="singleProg">Connecting to verification pool...</p>`;

    try {
      const [verifyRes, breachRes, gravRes] = await Promise.all([
        apiManager.verifyEmail(email, provider, (msg) => {
          const el = singleResult.querySelector('#singleProg');
          if (el) el.textContent = msg;
        }),
        includeBreach ? apiManager.checkEmailBreaches(email).catch(() => null) : Promise.resolve(null),
        includeBreach ? apiManager.checkGravatar(email).catch(() => null) : Promise.resolve(null)
      ]);

      updateSidebarKeyHealth();
      storage.incrementStat('emailsVerified');
      if (breachRes) storage.incrementStat('breachesChecked');

      const breachText = !includeBreach
        ? '<span class="card-desc">Skipped</span>'
        : !breachRes
        ? '<span class="badge badge-warning">API Err</span>'
        : breachRes.breached
        ? `<span class="badge badge-danger">${breachRes.breachCount} Breach(es)</span>`
        : '<span class="badge badge-success">0 Breaches</span>';

      storage.addHistory(
        'Email Verify',
        email,
        `${verifyRes.status} (${verifyRes.provider})${breachRes?.breached ? ` • ${breachRes.breachCount} breaches` : ''}`
      );

      singleResult.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Status</th>
                <th>Deliverability</th>
                <th>Breaches</th>
                <th>Score</th>
                <th>Provider</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td class="mono">
                  <div style="display:flex; align-items:center; gap:8px;">
                    ${gravRes?.hasAvatar ? `<img src="${gravRes.avatarUrl}" alt="Avatar" style="width:24px; height:24px; border-radius:50%;">` : ''}
                    <span>${escapeHtml(verifyRes.email)}</span>
                  </div>
                </td>
                <td>${statusBadge(verifyRes.status)}</td>
                <td class="mono">${escapeHtml(verifyRes.detail)}</td>
                <td>${breachText}</td>
                <td class="mono">${escapeHtml(verifyRes.score)}</td>
                <td>${escapeHtml(verifyRes.provider)}</td>
                <td style="display:flex; gap:5px; flex-wrap:wrap;">
                  <button id="pivotEmailBreachBtn" class="pivot-chip"><i class="fa-solid fa-skull"></i> Details</button>
                  <button id="saveEmailCaseBtn" class="btn btn-secondary btn-xs"><i class="fa-solid fa-bookmark"></i> Save</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      `;

      singleResult.querySelector('#pivotEmailBreachBtn')?.addEventListener('click', () => {
        pivotTo('breach-intel', { email: verifyRes.email, autoRun: true });
      });

      singleResult.querySelector('#saveEmailCaseBtn')?.addEventListener('click', () => {
        storage.saveCase({
          title: `Email Check: ${verifyRes.email}`,
          target: verifyRes.email,
          category: 'Email Verification',
          severity: breachRes?.breached ? 'High' : 'Low',
          notes: `Status: ${verifyRes.status} (${verifyRes.detail}) via ${verifyRes.provider}. Breaches: ${breachRes ? breachRes.breachCount : 'Not checked'}`,
          payload: { verification: verifyRes, breaches: breachRes?.breaches || [] }
        });
        showToast('Saved to Casebook!', 'success');
      });
    } catch (err) {
      updateSidebarKeyHealth();
      singleResult.innerHTML = `<div style="color:var(--accent-rose);"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(err.message)}</div>`;
    } finally {
      verifySingleBtn.disabled = false;
      verifySingleBtn.innerHTML = '<i class="fa-solid fa-check-double"></i> Verify Email';
    }
  }

  verifySingleBtn.addEventListener('click', runSingle);
  singleInput.addEventListener('keypress', (e) => e.key === 'Enter' && runSingle());

  // Bulk Verification Logic
  const runBulkBtn = container.querySelector('#runBulkBtn');
  const bulkBody = container.querySelector('#bulkResultsBody');
  const bulkLabel = container.querySelector('#bulkProgressLabel');

  runBulkBtn.addEventListener('click', async () => {
    const raw = container.querySelector('#bulkEmailInput').value;
    const includeBreach = container.querySelector('#bulkIncludeBreach').checked;
    const emails = [
      ...new Set(
        raw
          .split(/[\n,;]+/)
          .map((e) => e.trim())
          .filter((e) => EMAIL_REGEX.test(e))
      )
    ];

    if (!emails.length) {
      showToast('No valid email addresses found in the input.', 'warning');
      return;
    }

    bulkResults = [];
    bulkBody.innerHTML = '';
    runBulkBtn.disabled = true;

    for (let i = 0; i < emails.length; i++) {
      const email = emails[i];
      bulkLabel.textContent = `Processing ${i + 1} of ${emails.length}: ${email}`;
      try {
        const [res, breach] = await Promise.all([
          apiManager.verifyEmail(email, 'auto'),
          includeBreach ? apiManager.checkEmailBreaches(email).catch(() => null) : Promise.resolve(null)
        ]);
        const breachCount = includeBreach ? (breach ? breach.breachCount : 'Err') : 'N/A';
        bulkResults.push({ ...res, breaches: breachCount });
        storage.incrementStat('emailsVerified');

        bulkBody.insertAdjacentHTML(
          'beforeend',
          `<tr>
            <td class="mono">${escapeHtml(res.email)}</td>
            <td>${statusBadge(res.status)}</td>
            <td class="mono">${escapeHtml(res.detail)}</td>
            <td>${
              !includeBreach
                ? '<span style="color:var(--text-muted);">—</span>'
                : typeof breachCount === 'number' && breachCount > 0
                ? `<span class="badge badge-danger">${breachCount}</span>`
                : `<span class="badge badge-success">${breachCount}</span>`
            }</td>
            <td class="mono">${escapeHtml(res.score)}</td>
            <td>${escapeHtml(res.provider)}</td>
          </tr>`
        );
      } catch (err) {
        bulkResults.push({ email, status: 'ERROR', detail: err.message, breaches: 'N/A', score: 'N/A', provider: 'None' });
        bulkBody.insertAdjacentHTML(
          'beforeend',
          `<tr>
            <td class="mono">${escapeHtml(email)}</td>
            <td><span class="badge badge-danger">ERROR</span></td>
            <td colspan="4" style="color:var(--accent-rose);">${escapeHtml(err.message)}</td>
          </tr>`
        );
      }
      updateSidebarKeyHealth();
    }

    storage.addHistory('Bulk Email', `${emails.length} addresses`, 'Completed batch verification');
    bulkLabel.textContent = `Completed ${emails.length} verifications.`;
    runBulkBtn.disabled = false;
    showToast(`Bulk verification finished (${emails.length} emails).`, 'success');
  });

  container.querySelector('#exportBulkXlsx')?.addEventListener('click', () => {
    if (!bulkResults.length) return showToast('No bulk results to export.', 'info');
    exporter.toXLSX(bulkResults, 'EmailVerification', 'bulk-email-verification.xlsx');
  });

  container.querySelector('#exportBulkCsv')?.addEventListener('click', () => {
    if (!bulkResults.length) return showToast('No bulk results to export.', 'info');
    exporter.toCSV(bulkResults, 'bulk-email-verification.csv');
  });

  // Handle cross-module pivot params
  if (params?.email) {
    singleInput.value = params.email;
    if (params.autoRun) runSingle();
  }
}