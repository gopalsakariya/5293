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

function generateTyposquatCandidates(domain) {
  const clean = domain.toLowerCase().replace(/^www\./, '');
  const parts = clean.split('.');
  if (parts.length < 2) return [];
  const sld = parts[0];
  const tld = parts.slice(1).join('.');
  const set = new Set();

  // 1. High-value TLD swaps
  ['com', 'in', 'co.in', 'net', 'org', 'co', 'io', 'info', 'biz', 'xyz'].forEach((alt) => {
    if (alt !== tld) set.add(`${sld}.${alt}`);
  });

  // 2. Corporate phishing prefixes / suffixes
  ['login', 'secure', 'portal', 'mail', 'support', 'verify', 'auth'].forEach((kw) => {
    set.add(`${sld}-${kw}.${tld}`);
    set.add(`${kw}-${sld}.${tld}`);
  });

  // 3. Single character omission (up to 4)
  for (let i = 0; i < Math.min(sld.length, 4); i++) {
    if (sld.length > 3) set.add(`${sld.slice(0, i)}${sld.slice(i + 1)}.${tld}`);
  }

  // 4. Adjacent character transposition (up to 4)
  for (let i = 0; i < Math.min(sld.length - 1, 4); i++) {
    if (sld[i] !== sld[i + 1]) {
      const swapped = sld.slice(0, i) + sld[i + 1] + sld[i] + sld.slice(i + 2);
      set.add(`${swapped}.${tld}`);
    }
  }

  // 5. Common homoglyph substitutions
  const homoglyphs = [
    ['o', '0'],
    ['l', '1'],
    ['i', '1'],
    ['m', 'rn'],
    ['e', '3']
  ];
  homoglyphs.forEach(([from, to]) => {
    if (sld.includes(from)) set.add(`${sld.replace(from, to)}.${tld}`);
  });

  set.delete(clean);
  return [...set].slice(0, 32);
}

export function renderSecurityAudit(container, params = null) {
  let activeTab = 'email-sec';

  container.innerHTML = `
    <div class="card" style="margin-bottom:18px;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-shield-halved" style="color:var(--accent-emerald);"></i> Target Domain or IPv4</div>
        <span class="card-desc">Audit SPF/DMARC spoofing defenses, scan open ports &amp; CVEs via Shodan InternetDB, or hunt typosquatting domains</span>
      </div>
      <div class="form-row">
        <input type="text" id="auditTargetInput" class="input" placeholder="e.g., company.com or 1.1.1.1" style="flex:1;">
        <button id="runAuditBtn" class="btn btn-primary"><i class="fa-solid fa-play"></i> Run Active Audit</button>
      </div>
    </div>

    <div class="tabs" id="auditTabs">
      <button class="tab-btn active" data-tab="email-sec"><i class="fa-solid fa-envelope-open-text"></i> SPF / DMARC / DKIM Grader</button>
      <button class="tab-btn" data-tab="shodan-surface"><i class="fa-solid fa-bug"></i> Ports &amp; CVEs (Shodan InternetDB)</button>
      <button class="tab-btn" data-tab="typosquat"><i class="fa-solid fa-mask"></i> Brand Typosquatting Detector</button>
    </div>

    <div id="auditOutput" class="card">
      <p class="card-desc" style="text-align:center; padding:30px 0;">Enter a domain or IP above and click <strong>Run Active Audit</strong>.</p>
    </div>
  `;

  const input = container.querySelector('#auditTargetInput');
  const output = container.querySelector('#auditOutput');
  const runBtn = container.querySelector('#runAuditBtn');

  function switchTab(tabId) {
    activeTab = tabId;
    container.querySelectorAll('#auditTabs .tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabId);
    });
  }

  container.querySelectorAll('#auditTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
      if (input.value.trim()) executeAudit();
    });
  });

  runBtn.addEventListener('click', executeAudit);
  input.addEventListener('keypress', (e) => e.key === 'Enter' && executeAudit());

  async function executeAudit() {
    const raw = input.value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (!raw) return showToast('Enter a target domain or IP.', 'warning');

    runBtn.disabled = true;
    output.innerHTML = `<div style="text-align:center; padding:32px 0; color:var(--text-secondary);"><i class="fa-solid fa-circle-notch fa-spin fa-2x" style="color:var(--accent-primary); margin-bottom:10px;"></i><p id="auditProg">Running ${activeTab} on ${escapeHtml(raw)}...</p></div>`;

    try {
      if (activeTab === 'email-sec') {
        const report = await apiManager.auditEmailSecurity(raw);
        storage.incrementStat('auditsRun');
        storage.addHistory('Email Sec Audit', raw, `Grade ${report.grade} (${report.score}/100)`);
        renderEmailSecReport(report);
      } else if (activeTab === 'shodan-surface') {
        await runShodanSurface(raw);
      } else if (activeTab === 'typosquat') {
        await runTyposquatScan(raw);
      }
    } catch (err) {
      output.innerHTML = `<p style="color:var(--accent-rose);"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(err.message)}</p>`;
    } finally {
      runBtn.disabled = false;
    }
  }

  function renderEmailSecReport(r) {
    const gradeColor =
      r.score >= 85 ? 'var(--accent-emerald)' : r.score >= 55 ? 'var(--accent-amber)' : 'var(--accent-rose)';

    const sevBadge = (s) => {
      if (s === 'Pass') return '<span class="badge badge-success">PASS</span>';
      if (s === 'High') return '<span class="badge badge-danger">HIGH RISK</span>';
      if (s === 'Medium') return '<span class="badge badge-warning">MEDIUM</span>';
      return '<span class="badge badge-info">LOW</span>';
    };

    output.innerHTML = `
      <div class="card-header">
        <div style="display:flex; align-items:center; gap:16px;">
          <div class="grade-circle" style="color:${gradeColor}; border-color:${gradeColor};">${r.grade}</div>
          <div>
            <h3 style="font-size:17px;">Email Security &amp; Spoofing Posture — <span class="mono" style="color:var(--accent-cyan);">${escapeHtml(r.domain)}</span></h3>
            <p class="card-desc">Composite Score: <strong>${r.score} / 100</strong> • MX Records: ${r.mxRecords.length} • DNSSEC: ${r.dnssec ? 'Validated' : 'Unverified'}</p>
          </div>
        </div>
        <div style="display:flex; gap:8px;">
          <button id="exportAuditJson" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> JSON</button>
          <button id="saveAuditCase" class="btn btn-primary btn-sm"><i class="fa-solid fa-bookmark"></i> Save Case</button>
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Control</th><th>Status</th><th>Finding</th></tr></thead>
          <tbody>
            ${r.findings
              .map(
                (f) => `
              <tr>
                <td><strong>${escapeHtml(f.area)}</strong></td>
                <td>${sevBadge(f.severity)}</td>
                <td>${escapeHtml(f.msg)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="grid-2" style="margin-top:8px; margin-bottom:0;">
        <div>
          <p class="form-label" style="margin-bottom:6px;">Raw SPF Record</p>
          <div class="code-box">${escapeHtml(r.spfRecord || 'Not Configured')}</div>
        </div>
        <div>
          <p class="form-label" style="margin-bottom:6px;">Raw DMARC Record (_dmarc.${escapeHtml(r.domain)})</p>
          <div class="code-box">${escapeHtml(r.dmarcRecord || 'Not Configured')}</div>
        </div>
      </div>
    `;

    output.querySelector('#exportAuditJson')?.addEventListener('click', () => {
      exporter.toJSON(r, `${r.domain}-email-security-audit.json`);
    });

    output.querySelector('#saveAuditCase')?.addEventListener('click', () => {
      storage.saveCase({
        title: `Email Security Audit: ${r.domain} (Grade ${r.grade})`,
        target: r.domain,
        category: 'Attack Surface',
        severity: r.score < 55 ? 'High' : r.score < 85 ? 'Medium' : 'Low',
        notes: r.findings.map((f) => `[${f.area}: ${f.severity}] ${f.msg}`).join('\n'),
        payload: r
      });
      showToast('Audit saved to Casebook.', 'success');
    });
  }

  async function runShodanSurface(target) {
    const isIP = /^(\d{1,3}\.){3}\d{1,3}$/.test(target);
    let ips = [];

    if (isIP) {
      ips = [target];
    } else {
      const dnsA = await apiManager.fetchDNSRecord(target, 'A');
      ips = dnsA.answers.map((a) => a.data).filter((d) => /^(\d{1,3}\.){3}\d{1,3}$/.test(d));
    }

    if (!ips.length) {
      output.innerHTML = `<p class="card-desc">No IPv4 (A) records resolved for <span class="mono">${escapeHtml(target)}</span>.</p>`;
      return;
    }

    const hostReports = await Promise.all(ips.map((ip) => apiManager.fetchShodanInternetDB(ip)));
    const totalPorts = hostReports.reduce((s, h) => s + (h.ports?.length || 0), 0);
    const totalVulns = hostReports.reduce((s, h) => s + (h.vulns?.length || 0), 0);

    storage.incrementStat('auditsRun');
    storage.addHistory('Shodan Surface', target, `${ips.length} IP(s), ${totalPorts} ports, ${totalVulns} CVEs`);

    output.innerHTML = `
      <div class="card-header">
        <div class="card-title">Shodan InternetDB Attack Surface — <span class="mono" style="color:var(--accent-cyan);">${escapeHtml(target)}</span></div>
        <div style="display:flex; gap:8px;">
          <button id="pushShodanGraph" class="btn btn-secondary btn-sm"><i class="fa-solid fa-diagram-project"></i> Send to Graph</button>
          <button id="exportShodanXlsx" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> Export XLSX</button>
        </div>
      </div>

      ${hostReports
        .map(
          (h) => `
        <div class="card" style="background:var(--bg-input);">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div>
              <strong class="mono" style="font-size:15px; color:var(--accent-cyan);">${escapeHtml(h.ip)}</strong>
              ${h.tags?.map((t) => `<span class="badge badge-purple" style="margin-left:6px;">${escapeHtml(t)}</span>`).join('') || ''}
            </div>
            <button class="btn btn-secondary btn-xs" data-piv-ip="${escapeHtml(h.ip)}"><i class="fa-solid fa-network-wired"></i> Full IP &amp; BGP Lookup</button>
          </div>

          ${
            h.notFound
              ? `<p class="card-desc">No open ports or vulnerabilities indexed in Shodan InternetDB for this IP.</p>`
              : `
            <div>
              <span class="form-label">Open Ports (${h.ports?.length || 0}): </span>
              ${
                h.ports?.length
                  ? h.ports.map((p) => `<span class="badge badge-info" style="margin:2px;">${p}</span>`).join('')
                  : '<span class="card-desc">None indexed</span>'
              }
            </div>
            <div>
              <span class="form-label">Known CVEs (${h.vulns?.length || 0}): </span>
              ${
                h.vulns?.length
                  ? h.vulns
                      .map(
                        (v) =>
                          `<a href="https://nvd.nist.gov/vuln/detail/${encodeURIComponent(v)}" target="_blank" rel="noopener" class="badge badge-danger" style="margin:2px;">${escapeHtml(v)}</a>`
                      )
                      .join('')
                  : '<span class="badge badge-success">0 Known CVEs</span>'
              }
            </div>
            ${
              h.cpes?.length
                ? `<div><span class="form-label">Software Fingerprints (CPEs): </span><div class="code-box" style="margin-top:6px;">${escapeHtml(h.cpes.join('\n'))}</div></div>`
                : ''
            }
            ${
              h.hostnames?.length
                ? `<div class="card-desc">Hostnames: <span class="mono">${escapeHtml(h.hostnames.join(', '))}</span></div>`
                : ''
            }
          `
          }
        </div>
      `
        )
        .join('')}
    `;

    output.querySelectorAll('[data-piv-ip]').forEach((btn) => {
      btn.addEventListener('click', () => pivotTo('network-archive', { ip: btn.dataset.pivIp, autoRun: true }));
    });

    output.querySelector('#pushShodanGraph')?.addEventListener('click', () => {
      if (!isIP) storage.addGraphEntity(target, target, 'domain');
      hostReports.forEach((h) => {
        storage.addGraphEntity(h.ip, h.ip, 'ip');
        if (!isIP) storage.addGraphLink(target, h.ip, 'RESOLVES_TO');
        (h.vulns || []).slice(0, 10).forEach((cve) => {
          storage.addGraphEntity(cve, cve, 'cve');
          storage.addGraphLink(h.ip, cve, 'VULNERABLE_TO');
        });
      });
      showToast('Added hosts & CVEs to Entity Graph.', 'success');
    });

    output.querySelector('#exportShodanXlsx')?.addEventListener('click', () => {
      const rows = hostReports.map((h) => ({
        Target: target,
        IP: h.ip,
        Ports: (h.ports || []).join(', '),
        CVEs: (h.vulns || []).join(', '),
        CPEs: (h.cpes || []).join('; '),
        Hostnames: (h.hostnames || []).join(', '),
        Tags: (h.tags || []).join(', ')
      }));
      exporter.toXLSX(rows, 'ShodanSurface', `${target}-shodan-surface.xlsx`);
    });
  }

  async function runTyposquatScan(domain) {
    const candidates = generateTyposquatCandidates(domain);
    if (!candidates.length) {
      output.innerHTML = `<p class="card-desc">Enter a valid root domain (e.g., <span class="mono">company.com</span>) to scan lookalike permutations.</p>`;
      return;
    }

    const prog = output.querySelector('#auditProg');
    const results = [];

    // Process in parallel batches of 8 to stay fast & respectful to DoH
    for (let i = 0; i < candidates.length; i += 8) {
      const batch = candidates.slice(i, i + 8);
      if (prog) prog.textContent = `Checking ${Math.min(i + 8, candidates.length)} of ${candidates.length} lookalike domains via DoH...`;

      const batchRes = await Promise.all(
        batch.map(async (cand) => {
          try {
            const r = await apiManager.fetchDNSRecord(cand, 'A');
            const ips = r.answers.map((a) => a.data).filter((d) => /^(\d{1,3}\.){3}\d{1,3}$/.test(d));
            return { domain: cand, live: ips.length > 0, ips };
          } catch {
            return { domain: cand, live: false, ips: [] };
          }
        })
      );
      results.push(...batchRes);
    }

    const liveHits = results.filter((r) => r.live);
    storage.incrementStat('auditsRun');
    storage.addHistory('Typosquat Scan', domain, `${liveHits.length}/${results.length} active lookalikes`);

    output.innerHTML = `
      <div class="card-header">
        <div class="card-title">Typosquatting &amp; Lookalike Scan — <span class="mono" style="color:var(--accent-cyan);">${escapeHtml(domain)}</span></div>
        <div style="display:flex; gap:8px; align-items:center;">
          <span class="badge ${liveHits.length ? 'badge-warning' : 'badge-success'}">${liveHits.length} Active / ${results.length} Checked</span>
          <button id="exportTypoXlsx" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> XLSX</button>
        </div>
      </div>

      <div class="table-wrap" style="max-height:420px; overflow-y:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Lookalike Domain</th>
              <th>DNS Status</th>
              <th>Resolved IP(s)</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${results
              .sort((a, b) => Number(b.live) - Number(a.live))
              .map(
                (r) => `
              <tr>
                <td class="mono" style="font-size:12.5px;">${escapeHtml(r.domain)}</td>
                <td>${r.live ? '<span class="badge badge-danger">REGISTERED / LIVE</span>' : '<span class="badge badge-info">UNRESOLVED</span>'}</td>
                <td class="mono" style="font-size:12px;">${r.ips.length ? escapeHtml(r.ips.join(', ')) : '—'}</td>
                <td>
                  ${
                    r.live
                      ? `<button class="pivot-chip" data-piv-shodan="${escapeHtml(r.ips[0])}"><i class="fa-solid fa-bug"></i> Shodan</button>
                         <button class="pivot-chip" data-piv-dom="${escapeHtml(r.domain)}"><i class="fa-solid fa-globe"></i> Recon</button>`
                      : '<span style="color:var(--text-muted); font-size:11px;">Available / Inactive</span>'
                  }
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    output.querySelectorAll('[data-piv-shodan]').forEach((btn) => {
      btn.addEventListener('click', () => {
        input.value = btn.dataset.pivShodan;
        switchTab('shodan-surface');
        executeAudit();
      });
    });

    output.querySelectorAll('[data-piv-dom]').forEach((btn) => {
      btn.addEventListener('click', () => pivotTo('domain-intel', { domain: btn.dataset.pivDom, autoRun: true }));
    });

    output.querySelector('#exportTypoXlsx')?.addEventListener('click', () => {
      exporter.toXLSX(
        results.map((r) => ({ BaseDomain: domain, Candidate: r.domain, Live: r.live ? 'Yes' : 'No', IPs: r.ips.join(', ') })),
        'Typosquatting',
        `${domain}-typosquatting.xlsx`
      );
    });
  }

  // Handle cross-module pivot params
  if (params?.tab) switchTab(params.tab);
  if (params?.domain || params?.ip) {
    input.value = params.domain || params.ip;
    if (params.autoRun) executeAudit();
  }
}