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

function severityBadge(sev) {
  if (sev === 'Critical') return '<span class="badge badge-danger">Critical</span>';
  if (sev === 'High') return '<span class="badge badge-warning">High</span>';
  if (sev === 'Medium') return '<span class="badge badge-info">Medium</span>';
  return '<span class="badge badge-success">Low</span>';
}

export function renderCasebook(container) {
  const allCases = storage.getCases();
  const history = storage.getHistory();

  container.innerHTML = `
    <div class="tabs" id="caseTabs">
      <button class="tab-btn active" data-tab="cases"><i class="fa-solid fa-briefcase"></i> Saved Cases (${allCases.length})</button>
      <button class="tab-btn" data-tab="history"><i class="fa-solid fa-clock-rotate-left"></i> Session History (${history.length})</button>
    </div>

    <!-- Saved Cases Panel -->
    <div id="casesPanel" style="display:flex; flex-direction:column; gap:18px;">
      <div class="card no-print">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-plus-circle" style="color:var(--accent-primary);"></i> Create Investigation Case</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="syncAllGraphBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-diagram-project"></i> Visualize All in Graph</button>
            <button id="exportCasesXlsx" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> XLSX</button>
            <button id="exportCasesJson" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> JSON</button>
            <button id="printCasesBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-print"></i> Print PDF Report</button>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Case Title</label>
            <input type="text" id="newCaseTitle" class="input" placeholder="e.g., Vendor Due Diligence — Acme Corp">
          </div>
          <div class="form-group">
            <label class="form-label">Target Identifier</label>
            <input type="text" id="newCaseTarget" class="input" placeholder="e.g., acme.com or suspect@mail.com">
          </div>
          <div class="form-group" style="max-width:170px;">
            <label class="form-label">Category</label>
            <select id="newCaseCat" class="select">
              <option value="General OSINT">General OSINT</option>
              <option value="Domain Intel">Domain Intel</option>
              <option value="Email Verification">Email Verification</option>
              <option value="Breach Intel">Breach Intel</option>
              <option value="Attack Surface">Attack Surface</option>
              <option value="Network Intel">Network Intel</option>
              <option value="Phone & Telecom">Phone &amp; Telecom</option>
            </select>
          </div>
          <div class="form-group" style="max-width:140px;">
            <label class="form-label">Severity</label>
            <select id="newCaseSev" class="select">
              <option value="Low">Low</option>
              <option value="Medium" selected>Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Analyst Notes</label>
          <textarea id="newCaseNotes" class="textarea" style="min-height:65px;" placeholder="Add findings, evidence summary, or follow-up actions..."></textarea>
        </div>
        <div>
          <button id="createCaseBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-floppy-disk"></i> Save New Case</button>
        </div>
      </div>

      <!-- Search & Filter Bar -->
      <div class="card no-print" style="padding:14px 18px;">
        <div class="form-row">
          <input type="text" id="caseSearchInput" class="input" placeholder="Search cases by title, target, ID, or notes..." style="flex:2;">
          <select id="caseFilterSev" class="select" style="max-width:160px;">
            <option value="">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <select id="caseFilterStatus" class="select" style="max-width:160px;">
            <option value="">All Statuses</option>
            <option value="Open">Open</option>
            <option value="In Review">In Review</option>
            <option value="Closed">Closed</option>
          </select>
        </div>
      </div>

      <div id="casesList" style="display:flex; flex-direction:column; gap:14px;"></div>
    </div>

    <!-- Session History Panel -->
    <div id="historyPanel" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-list-ul" style="color:var(--accent-purple);"></i> Full Session Audit Log</div>
        <div style="display:flex; gap:8px;">
          <button id="exportHistoryCsv" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-csv"></i> Export CSV</button>
          <button id="clearHistoryBtn" class="btn btn-danger btn-sm"><i class="fa-solid fa-trash"></i> Clear Log</button>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Module</th>
              <th>Target</th>
              <th>Summary</th>
            </tr>
          </thead>
          <tbody>
            ${
              history.length
                ? history
                    .map(
                      (h) => `
                  <tr>
                    <td class="mono" style="font-size:11.5px; color:var(--text-muted);">${new Date(h.timestamp).toLocaleString()}</td>
                    <td><span class="badge badge-info">${escapeHtml(h.module)}</span></td>
                    <td class="mono" style="font-size:12.5px;">${escapeHtml(h.target)}</td>
                    <td style="font-size:12.5px; color:var(--text-secondary);">${escapeHtml(h.summary)}</td>
                  </tr>`
                    )
                    .join('')
                : '<tr><td colspan="4" style="text-align:center; color:var(--text-muted); padding:20px;">No session history recorded yet.</td></tr>'
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  const casesListEl = container.querySelector('#casesList');

  function renderCasesList() {
    const q = container.querySelector('#caseSearchInput').value.trim().toLowerCase();
    const sevF = container.querySelector('#caseFilterSev').value;
    const statusF = container.querySelector('#caseFilterStatus').value;

    const filtered = storage.getCases().filter((c) => {
      if (sevF && c.severity !== sevF) return false;
      if (statusF && c.status !== statusF) return false;
      if (q) {
        const hay = `${c.id} ${c.title} ${c.target} ${c.category} ${c.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      casesListEl.innerHTML = `<div class="card"><p class="card-desc" style="text-align:center; padding:24px 0;">No matching cases found.</p></div>`;
      return;
    }

    casesListEl.innerHTML = filtered
      .map(
        (c) => `
      <div class="card" data-case-id="${c.id}">
        <div class="card-header">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="badge badge-info">${escapeHtml(c.id)}</span>
            ${severityBadge(c.severity)}
            <span class="badge badge-purple">${escapeHtml(c.category)}</span>
            <strong style="font-size:15px;">${escapeHtml(c.title)}</strong>
          </div>
          <div class="no-print" style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
            <select class="select" data-case-sev="${c.id}" style="width:110px; padding:5px 8px; font-size:12px;">
              ${['Low', 'Medium', 'High', 'Critical']
                .map((s) => `<option value="${s}" ${c.severity === s ? 'selected' : ''}>${s}</option>`)
                .join('')}
            </select>
            <select class="select" data-case-status="${c.id}" style="width:115px; padding:5px 8px; font-size:12px;">
              ${['Open', 'In Review', 'Closed']
                .map((s) => `<option value="${s}" ${c.status === s ? 'selected' : ''}>${s}</option>`)
                .join('')}
            </select>
            <button class="btn btn-secondary btn-sm" data-graph-case="${c.id}" title="Send to Entity Graph"><i class="fa-solid fa-diagram-project"></i></button>
            <button class="btn btn-secondary btn-sm" data-save-note="${c.id}"><i class="fa-solid fa-check"></i> Save</button>
            <button class="btn btn-danger btn-sm" data-del-case="${c.id}"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>
        <div style="font-size:12px; color:var(--text-muted);">
          Target: <span class="mono" style="color:var(--accent-cyan);">${escapeHtml(c.target)}</span> &bull;
          Status: <strong>${escapeHtml(c.status)}</strong> &bull;
          Created: ${new Date(c.createdAt).toLocaleString()}
        </div>
        <textarea class="textarea" data-note-input="${c.id}" style="min-height:64px;">${escapeHtml(c.notes)}</textarea>
        ${
          c.payload
            ? `<details style="font-size:12px; color:var(--text-secondary);">
                <summary style="cursor:pointer; color:var(--accent-primary);">View Attached Raw Intel Payload</summary>
                <pre style="margin-top:8px; padding:10px; background:var(--bg-input); border-radius:6px; overflow-x:auto; max-height:220px;">${escapeHtml(JSON.stringify(c.payload, null, 2))}</pre>
              </details>`
            : ''
        }
      </div>
    `
      )
      .join('');

    // Bind case item actions
    casesListEl.querySelectorAll('[data-save-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.saveNote;
        const notes = casesListEl.querySelector(`[data-note-input="${id}"]`).value;
        const severity = casesListEl.querySelector(`[data-case-sev="${id}"]`).value;
        const status = casesListEl.querySelector(`[data-case-status="${id}"]`).value;
        storage.updateCase(id, { notes, severity, status });
        showToast('Case updated.', 'success');
        renderCasesList();
      });
    });

    casesListEl.querySelectorAll('[data-del-case]').forEach((btn) => {
      btn.addEventListener('click', () => {
        storage.deleteCase(btn.dataset.delCase);
        showToast('Case deleted.', 'info');
        renderCasebook(container);
      });
    });

    casesListEl.querySelectorAll('[data-graph-case]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = storage.getCases().find((x) => x.id === btn.dataset.graphCase);
        if (!c) return;
        const rootType = c.target.includes('@')
          ? 'email'
          : /^(\d{1,3}\.){3}\d{1,3}$/.test(c.target)
          ? 'ip'
          : 'domain';
        storage.addGraphEntity(c.target, c.target, rootType);
        if (Array.isArray(c.payload?.emails)) {
          c.payload.emails.forEach((em) => {
            storage.addGraphEntity(em, em, 'email');
            storage.addGraphLink(c.target, em, 'HAS_EMAIL');
          });
        }
        if (Array.isArray(c.payload?.breaches)) {
          c.payload.breaches.forEach((b) => {
            const bid = `breach:${b.name}`;
            storage.addGraphEntity(bid, b.name, 'breach');
            storage.addGraphLink(c.target, bid, 'EXPOSED_IN');
          });
        }
        pivotTo('intel-graph', { tab: 'graph' });
      });
    });
  }

  renderCasesList();

  // Search & Filter listeners
  container.querySelector('#caseSearchInput').addEventListener('input', renderCasesList);
  container.querySelector('#caseFilterSev').addEventListener('change', renderCasesList);
  container.querySelector('#caseFilterStatus').addEventListener('change', renderCasesList);

  // Tab switching
  const casesPanel = container.querySelector('#casesPanel');
  const historyPanel = container.querySelector('#historyPanel');
  container.querySelectorAll('#caseTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('#caseTabs .tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const isCases = btn.dataset.tab === 'cases';
      casesPanel.style.display = isCases ? 'flex' : 'none';
      historyPanel.style.display = isCases ? 'none' : 'flex';
    });
  });

  // Create Case
  container.querySelector('#createCaseBtn')?.addEventListener('click', () => {
    const title = container.querySelector('#newCaseTitle').value.trim();
    const target = container.querySelector('#newCaseTarget').value.trim();
    const category = container.querySelector('#newCaseCat').value;
    const severity = container.querySelector('#newCaseSev').value;
    const notes = container.querySelector('#newCaseNotes').value.trim();
    if (!title && !target) return showToast('Enter a case title or target.', 'warning');
    storage.saveCase({ title: title || target, target: target || 'N/A', category, severity, notes });
    showToast('Case saved.', 'success');
    renderCasebook(container);
  });

  // Visualize All in Graph
  container.querySelector('#syncAllGraphBtn')?.addEventListener('click', () => {
    pivotTo('intel-graph', { tab: 'graph', syncFromCasebook: true });
  });

  // Export & Print Actions
  container.querySelector('#exportCasesXlsx')?.addEventListener('click', () => {
    const cases = storage.getCases();
    if (!cases.length) return showToast('No cases to export.', 'info');
    const rows = cases.map((c) => ({
      CaseID: c.id,
      Created: c.createdAt,
      Severity: c.severity,
      Status: c.status,
      Category: c.category,
      Title: c.title,
      Target: c.target,
      Notes: c.notes
    }));
    exporter.toXLSX(rows, 'Cases', 'intel-casebook.xlsx');
  });

  container.querySelector('#exportCasesJson')?.addEventListener('click', () => {
    const cases = storage.getCases();
    if (!cases.length) return showToast('No cases to export.', 'info');
    exporter.toJSON(cases, 'intel-casebook.json');
  });

  container.querySelector('#printCasesBtn')?.addEventListener('click', () => {
    const ts = document.getElementById('printTimestamp');
    if (ts) ts.textContent = `Generated: ${new Date().toLocaleString()}`;
    exporter.printReport();
  });

  container.querySelector('#exportHistoryCsv')?.addEventListener('click', () => {
    if (!history.length) return showToast('No history to export.', 'info');
    exporter.toCSV(history, 'osint-session-history.csv');
  });

  container.querySelector('#clearHistoryBtn')?.addEventListener('click', () => {
    storage.clearHistory();
    showToast('Session history cleared.', 'info');
    renderCasebook(container);
  });
}