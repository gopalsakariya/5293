import { apiManager } from '../core/apiManager.js';
import { storage } from '../core/storage.js';
import { exporter } from '../core/export.js';
import { showToast, updateSidebarKeyHealth, pivotTo } from '../core/router.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderDomainIntel(container, params = null) {
  let lastScrapeData = null;
  let lastSubdomains = [];
  let lastFullDossier = null;

  container.innerHTML = `
    <div class="card" style="margin-bottom:18px;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-crosshairs" style="color:var(--accent-cyan);"></i> Target Domain Reconnaissance</div>
        <span class="badge badge-cyan">1-Click Full Recon + Cross-Module Pivots</span>
      </div>
      <div class="form-row">
        <input type="text" id="domainTargetInput" class="input" placeholder="e.g., example.com" style="flex:1;">
        <button id="runDomainActionBtn" class="btn btn-primary">
          <i class="fa-solid fa-radar"></i> Run Active Tab
        </button>
        <button id="runFullReconBtn" class="btn btn-success">
          <i class="fa-solid fa-bolt"></i> Run Full Recon (All)
        </button>
      </div>
    </div>

    <div class="tabs" id="domainTabs">
      <button class="tab-btn active" data-tab="contacts"><i class="fa-solid fa-address-book"></i> Contact Scraper (17 Keys)</button>
      <button class="tab-btn" data-tab="dns"><i class="fa-solid fa-server"></i> Live DNS (DoH)</button>
      <button class="tab-btn" data-tab="rdap"><i class="fa-solid fa-id-card"></i> RDAP WHOIS</button>
      <button class="tab-btn" data-tab="subdomains"><i class="fa-solid fa-sitemap"></i> Subdomains (crt.sh)</button>
      <button class="tab-btn" data-tab="full-dossier"><i class="fa-solid fa-file-shield"></i> Full Dossier</button>
    </div>

    <div id="domainTabOutput" class="card">
      <p class="card-desc" style="text-align:center; padding:30px 0;">
        Enter a domain above and click <strong>Run Active Tab</strong> or <strong>Run Full Recon (All)</strong>.
      </p>
    </div>
  `;

  let activeTab = 'contacts';
  const input = container.querySelector('#domainTargetInput');
  const output = container.querySelector('#domainTabOutput');
  const runBtn = container.querySelector('#runDomainActionBtn');
  const fullReconBtn = container.querySelector('#runFullReconBtn');

  function setActiveTab(tabId) {
    activeTab = tabId;
    container.querySelectorAll('#domainTabs .tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabId);
    });
  }

  container.querySelectorAll('#domainTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      setActiveTab(btn.dataset.tab);
      if (btn.dataset.tab === 'full-dossier' && lastFullDossier) {
        renderFullDossierView(lastFullDossier);
        return;
      }
      if (input.value.trim()) {
        if (activeTab === 'full-dossier') runFullRecon();
        else executeActiveTab();
      }
    });
  });

  runBtn.addEventListener('click', () => {
    if (activeTab === 'full-dossier') runFullRecon();
    else executeActiveTab();
  });
  fullReconBtn.addEventListener('click', runFullRecon);
  input.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      if (activeTab === 'full-dossier') runFullRecon();
      else executeActiveTab();
    }
  });

  async function executeActiveTab() {
    const domain = input.value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (!domain) {
      showToast('Please enter a valid domain name.', 'warning');
      return;
    }

    output.innerHTML = `<div style="text-align:center; padding:36px 0; color:var(--text-secondary);"><i class="fa-solid fa-circle-notch fa-spin fa-2x" style="color:var(--accent-primary); margin-bottom:12px;"></i><p id="domainProgressMsg">Querying ${escapeHtml(domain)}...</p></div>`;
    const progressMsg = () => output.querySelector('#domainProgressMsg');

    try {
      if (activeTab === 'contacts') {
        const data = await apiManager.scrapeDomainContacts(domain, (msg) => {
          if (progressMsg()) progressMsg().textContent = msg;
        });
        lastScrapeData = data;
        updateSidebarKeyHealth();
        storage.incrementStat('domainsAnalyzed');
        storage.addHistory('Domain Scraper', domain, `${data.emails.length} emails, ${data.phones.length} phones`);
        renderContactsView(data);
      } else if (activeTab === 'dns') {
        const records = await apiManager.fetchDNS(domain);
        storage.incrementStat('domainsAnalyzed');
        storage.addHistory('DNS Lookup', domain, 'Fetched A, AAAA, MX, TXT, NS, CAA');
        renderDNSView(domain, records);
      } else if (activeTab === 'rdap') {
        const rdap = await apiManager.fetchRDAP(domain);
        storage.incrementStat('domainsAnalyzed');
        storage.addHistory('RDAP WHOIS', domain, rdap.ldhName || domain);
        renderRDAPView(domain, rdap);
      } else if (activeTab === 'subdomains') {
        const subs = await apiManager.fetchSubdomains(domain);
        lastSubdomains = subs;
        storage.incrementStat('domainsAnalyzed');
        storage.addHistory('Subdomains', domain, `${subs.length} unique subdomains`);
        renderSubdomainsView(domain, subs);
      }
    } catch (err) {
      updateSidebarKeyHealth();
      output.innerHTML = `<div style="padding:20px; color:var(--accent-rose);"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(err.message)}</div>`;
    }
  }

  /* --- 1-Click Full Recon Mode --- */
  async function runFullRecon() {
    const domain = input.value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (!domain) return showToast('Enter a domain for Full Recon.', 'warning');

    setActiveTab('full-dossier');
    fullReconBtn.disabled = true;
    runBtn.disabled = true;
    output.innerHTML = `<div style="text-align:center; padding:36px 0; color:var(--text-secondary);"><i class="fa-solid fa-circle-notch fa-spin fa-2x" style="color:var(--accent-emerald); margin-bottom:12px;"></i><p>Running parallel Full Recon on <strong class="mono">${escapeHtml(domain)}</strong> (Contacts + DNS + RDAP + Subdomains + SPF/DMARC Audit)...</p></div>`;

    const [contactsRes, dnsRes, rdapRes, subsRes, secRes] = await Promise.allSettled([
      apiManager.scrapeDomainContacts(domain),
      apiManager.fetchDNS(domain),
      apiManager.fetchRDAP(domain),
      apiManager.fetchSubdomains(domain),
      apiManager.auditEmailSecurity(domain)
    ]);

    updateSidebarKeyHealth();

    const dossier = {
      domain,
      generatedAt: new Date().toISOString(),
      contacts: contactsRes.status === 'fulfilled' ? contactsRes.value : { domain, emails: [], phones: [], socials: {}, error: contactsRes.reason?.message },
      dns: dnsRes.status === 'fulfilled' ? dnsRes.value : {},
      rdap: rdapRes.status === 'fulfilled' ? rdapRes.value : null,
      subdomains: subsRes.status === 'fulfilled' ? subsRes.value : [],
      security: secRes.status === 'fulfilled' ? secRes.value : null
    };

    lastFullDossier = dossier;
    lastScrapeData = dossier.contacts;
    lastSubdomains = dossier.subdomains;

    storage.incrementStat('domainsAnalyzed');
    storage.addHistory(
      'Full Recon',
      domain,
      `${dossier.contacts.emails.length} emails, ${dossier.subdomains.length} subs, Sec Grade: ${dossier.security?.grade || 'N/A'}`
    );

    renderFullDossierView(dossier);
    fullReconBtn.disabled = false;
    runBtn.disabled = false;
  }

  function renderFullDossierView(d) {
    const aRecords = (d.dns?.A || []).map((a) => a.data);
    const grade = d.security?.grade || 'N/A';
    const gradeColor =
      (d.security?.score ?? 0) >= 85
        ? 'var(--accent-emerald)'
        : (d.security?.score ?? 0) >= 55
        ? 'var(--accent-amber)'
        : 'var(--accent-rose)';

    output.innerHTML = `
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-file-shield" style="color:var(--accent-emerald);"></i> Unified Domain Dossier — <span class="mono" style="color:var(--accent-cyan);">${escapeHtml(d.domain)}</span></div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button id="dossierGraphBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-diagram-project"></i> Push to Graph</button>
          <button id="dossierJsonBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> Export JSON</button>
          <button id="dossierSaveCaseBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-bookmark"></i> Save Full Case</button>
        </div>
      </div>

      <div class="grid-4" style="margin-bottom:6px;">
        <div class="kpi-card" style="background:var(--bg-input);">
          <span class="kpi-label">Emails / Phones</span>
          <span class="kpi-value">${d.contacts.emails.length} / ${d.contacts.phones.length}</span>
          <span class="kpi-sub">${d.contacts.error ? 'Scraper rate-limited' : 'Extracted contacts'}</span>
        </div>
        <div class="kpi-card" style="background:var(--bg-input);">
          <span class="kpi-label">Resolved IPv4s</span>
          <span class="kpi-value" style="color:var(--accent-cyan);">${aRecords.length}</span>
          <span class="kpi-sub">${aRecords[0] || 'No A record'}</span>
        </div>
        <div class="kpi-card" style="background:var(--bg-input);">
          <span class="kpi-label">Subdomains</span>
          <span class="kpi-value" style="color:var(--accent-purple);">${d.subdomains.length}</span>
          <span class="kpi-sub">via crt.sh CT logs</span>
        </div>
        <div class="kpi-card" style="background:var(--bg-input);">
          <span class="kpi-label">Email Security Grade</span>
          <span class="kpi-value" style="color:${gradeColor};">${grade}</span>
          <span class="kpi-sub">${d.security ? `${d.security.score}/100 SPF/DMARC` : 'Audit unavailable'}</span>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:0;">
        <div class="card" style="background:var(--bg-input);">
          <div class="card-title" style="font-size:13.5px;">Scraped Emails (${d.contacts.emails.length})</div>
          ${
            d.contacts.emails.length
              ? d.contacts.emails
                  .map(
                    (em) => `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; padding:4px 0; border-bottom:1px solid var(--border-subtle);">
                  <span class="mono" style="font-size:12px;">${escapeHtml(em)}</span>
                  <div style="display:flex; gap:4px;">
                    <button class="pivot-chip" data-piv-verify="${escapeHtml(em)}"><i class="fa-solid fa-check"></i> Verify</button>
                    <button class="pivot-chip" data-piv-breach="${escapeHtml(em)}"><i class="fa-solid fa-skull"></i> Breach</button>
                  </div>
                </div>`
                  )
                  .join('')
              : `<p class="card-desc">No emails extracted.</p>`
          }
        </div>

        <div class="card" style="background:var(--bg-input);">
          <div class="card-title" style="font-size:13.5px;">IPv4 Infrastructure &amp; Security Findings</div>
          ${
            aRecords.length
              ? aRecords
                  .map(
                    (ip) => `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; padding:4px 0; border-bottom:1px solid var(--border-subtle);">
                  <span class="mono" style="color:var(--accent-cyan); font-size:12.5px;">${escapeHtml(ip)}</span>
                  <div style="display:flex; gap:4px;">
                    <button class="pivot-chip" data-piv-shodan="${escapeHtml(ip)}"><i class="fa-solid fa-bug"></i> Ports/CVEs</button>
                    <button class="pivot-chip" data-piv-ip="${escapeHtml(ip)}"><i class="fa-solid fa-network-wired"></i> IP/BGP</button>
                  </div>
                </div>`
                  )
                  .join('')
              : `<p class="card-desc">No A records resolved.</p>`
          }
          ${
            d.security?.findings?.length
              ? `<div style="margin-top:8px; display:flex; flex-direction:column; gap:4px;">${d.security.findings
                  .map((f) => `<div style="font-size:12px; color:var(--text-secondary);"><strong>${f.area}:</strong> ${escapeHtml(f.msg)}</div>`)
                  .join('')}</div>`
              : ''
          }
        </div>
      </div>
    `;

    bindCrossPivots(output);

    output.querySelector('#dossierGraphBtn')?.addEventListener('click', () => {
      storage.addGraphEntity(d.domain, d.domain, 'domain');
      d.contacts.emails.slice(0, 15).forEach((em) => {
        storage.addGraphEntity(em, em, 'email');
        storage.addGraphLink(d.domain, em, 'HAS_EMAIL');
      });
      d.contacts.phones.slice(0, 10).forEach((ph) => {
        storage.addGraphEntity(ph, ph, 'phone');
        storage.addGraphLink(d.domain, ph, 'HAS_PHONE');
      });
      aRecords.forEach((ip) => {
        storage.addGraphEntity(ip, ip, 'ip');
        storage.addGraphLink(d.domain, ip, 'RESOLVES_TO');
      });
      d.subdomains.slice(0, 15).forEach((s) => {
        storage.addGraphEntity(s, s, 'subdomain');
        storage.addGraphLink(d.domain, s, 'SUBDOMAIN');
      });
      showToast('Full Recon entities pushed to Link Graph.', 'success');
    });

    output.querySelector('#dossierJsonBtn')?.addEventListener('click', () => {
      exporter.toJSON(d, `${d.domain}-full-recon-dossier.json`);
    });

    output.querySelector('#dossierSaveCaseBtn')?.addEventListener('click', () => {
      storage.saveCase({
        title: `Full Domain Dossier: ${d.domain}`,
        target: d.domain,
        category: 'Domain Intel',
        severity: (d.security?.score ?? 100) < 55 ? 'High' : 'Medium',
        notes: `Emails: ${d.contacts.emails.length}, Phones: ${d.contacts.phones.length}, IPs: ${aRecords.join(', ')}, Subdomains: ${d.subdomains.length}, Security Grade: ${grade}`,
        payload: {
          emails: d.contacts.emails,
          phones: d.contacts.phones,
          socials: d.contacts.socials,
          dns: d.dns,
          security: d.security,
          subdomainsCount: d.subdomains.length
        }
      });
      showToast('Full Dossier saved to Casebook!', 'success');
    });
  }

  function bindCrossPivots(root) {
    root.querySelectorAll('[data-piv-verify]').forEach((btn) => {
      btn.addEventListener('click', () => pivotTo('email-suite', { email: btn.dataset.pivVerify, autoRun: true }));
    });
    root.querySelectorAll('[data-piv-breach]').forEach((btn) => {
      btn.addEventListener('click', () => pivotTo('breach-intel', { email: btn.dataset.pivBreach, autoRun: true }));
    });
    root.querySelectorAll('[data-piv-phone]').forEach((btn) => {
      btn.addEventListener('click', () => pivotTo('phone-intel', { phone: btn.dataset.pivPhone, autoRun: true }));
    });
    root.querySelectorAll('[data-piv-ip]').forEach((btn) => {
      btn.addEventListener('click', () => pivotTo('network-archive', { ip: btn.dataset.pivIp, autoRun: true }));
    });
    root.querySelectorAll('[data-piv-shodan]').forEach((btn) => {
      btn.addEventListener('click', () => pivotTo('security-audit', { ip: btn.dataset.pivShodan, tab: 'shodan-surface', autoRun: true }));
    });
  }

  function renderContactsView(data) {
    const socialEntries = Object.entries(data.socials).filter(([, val]) => Boolean(val));

    output.innerHTML = `
      <div class="card-header">
        <div class="card-title">Extracted Contacts — <span class="mono" style="color:var(--accent-cyan);">${escapeHtml(data.domain)}</span></div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button id="exportContactsXlsx" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> XLSX</button>
          <button id="exportContactsJson" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> JSON</button>
          <button id="pushContactsGraph" class="btn btn-secondary btn-sm"><i class="fa-solid fa-diagram-project"></i> Graph</button>
          <button id="saveContactsCase" class="btn btn-primary btn-sm"><i class="fa-solid fa-bookmark"></i> Save Case</button>
        </div>
      </div>

      <div class="grid-3" style="margin-bottom:0;">
        <div class="card" style="background:var(--bg-input);">
          <div class="card-title"><i class="fa-solid fa-envelope" style="color:var(--accent-emerald);"></i> Emails (${data.emails.length})</div>
          ${
            data.emails.length
              ? `<div style="display:flex; flex-direction:column; gap:8px;">${data.emails
                  .map(
                    (e) => `
                  <div style="display:flex; flex-direction:column; gap:4px; padding-bottom:6px; border-bottom:1px solid var(--border-subtle);">
                    <span class="mono" style="font-size:12px; word-break:break-all;">${escapeHtml(e)}</span>
                    <div style="display:flex; gap:4px;">
                      <button class="pivot-chip" data-piv-verify="${escapeHtml(e)}"><i class="fa-solid fa-check"></i> Verify</button>
                      <button class="pivot-chip" data-piv-breach="${escapeHtml(e)}"><i class="fa-solid fa-skull"></i> Breaches</button>
                    </div>
                  </div>`
                  )
                  .join('')}</div>`
              : `<p class="card-desc">No emails found.</p>`
          }
        </div>

        <div class="card" style="background:var(--bg-input);">
          <div class="card-title"><i class="fa-solid fa-phone" style="color:var(--accent-amber);"></i> Phone Numbers (${data.phones.length})</div>
          ${
            data.phones.length
              ? `<div style="display:flex; flex-direction:column; gap:8px;">${data.phones
                  .map(
                    (p) => `
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; padding-bottom:6px; border-bottom:1px solid var(--border-subtle);">
                    <span class="mono" style="font-size:12.5px;">${escapeHtml(p)}</span>
                    <button class="pivot-chip" data-piv-phone="${escapeHtml(p)}"><i class="fa-solid fa-phone-volume"></i> Telecom</button>
                  </div>`
                  )
                  .join('')}</div>`
              : `<p class="card-desc">No 10-digit phone numbers found.</p>`
          }
        </div>

        <div class="card" style="background:var(--bg-input);">
          <div class="card-title"><i class="fa-solid fa-share-nodes" style="color:var(--accent-purple);"></i> Social Profiles (${socialEntries.length})</div>
          ${
            socialEntries.length
              ? `<ul style="list-style:none; display:flex; flex-direction:column; gap:8px;">${socialEntries
                  .map(
                    ([net, url]) =>
                      `<li><span class="badge badge-purple" style="margin-right:6px;">${escapeHtml(net)}</span><a href="${escapeHtml(url)}" target="_blank" rel="noopener" style="font-size:12.5px; word-break:break-all;">${escapeHtml(url)}</a></li>`
                  )
                  .join('')}</ul>`
              : `<p class="card-desc">No social profiles found.</p>`
          }
        </div>
      </div>
    `;

    bindCrossPivots(output);

    output.querySelector('#exportContactsXlsx')?.addEventListener('click', () => {
      const rows = [
        ...data.emails.map((v) => ({ Domain: data.domain, Type: 'Email', Value: v })),
        ...data.phones.map((v) => ({ Domain: data.domain, Type: 'Phone', Value: v })),
        ...socialEntries.map(([k, v]) => ({ Domain: data.domain, Type: `Social (${k})`, Value: v }))
      ];
      if (!rows.length) return showToast('Nothing to export.', 'info');
      exporter.toXLSX(rows, 'Contacts', `${data.domain}-contacts.xlsx`);
    });

    output.querySelector('#exportContactsJson')?.addEventListener('click', () => {
      exporter.toJSON(lastScrapeData, `${data.domain}-contacts.json`);
    });

    output.querySelector('#pushContactsGraph')?.addEventListener('click', () => {
      storage.addGraphEntity(data.domain, data.domain, 'domain');
      data.emails.forEach((e) => {
        storage.addGraphEntity(e, e, 'email');
        storage.addGraphLink(data.domain, e, 'HAS_EMAIL');
      });
      data.phones.forEach((p) => {
        storage.addGraphEntity(p, p, 'phone');
        storage.addGraphLink(data.domain, p, 'HAS_PHONE');
      });
      showToast('Contacts added to Entity Graph.', 'success');
    });

    output.querySelector('#saveContactsCase')?.addEventListener('click', () => {
      storage.saveCase({
        title: `Domain Contacts: ${data.domain}`,
        target: data.domain,
        category: 'Domain Intel',
        notes: `Emails: ${data.emails.length}, Phones: ${data.phones.length}`,
        payload: data
      });
      showToast('Saved to Casebook!', 'success');
    });
  }

  function renderDNSView(domain, records) {
    const types = Object.keys(records);
    output.innerHTML = `
      <div class="card-header">
        <div class="card-title">Live DNS Records (Google DoH) — <span class="mono" style="color:var(--accent-cyan);">${escapeHtml(domain)}</span></div>
        <button id="pivSecAuditBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-shield-halved"></i> Grade SPF/DMARC</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Type</th>
              <th>TTL</th>
              <th>Record Data</th>
              <th>Pivots</th>
            </tr>
          </thead>
          <tbody>
            ${types
              .flatMap((t) =>
                records[t].map((r) => {
                  const isIPv4 = t === 'A' && /^(\d{1,3}\.){3}\d{1,3}$/.test(r.data);
                  return `
                <tr>
                  <td><span class="badge badge-info">${t}</span></td>
                  <td class="mono">${r.ttl}s</td>
                  <td class="mono" style="font-size:12.5px; word-break:break-all;">${escapeHtml(r.data)}</td>
                  <td>
                    ${
                      isIPv4
                        ? `<button class="pivot-chip" data-piv-shodan="${escapeHtml(r.data)}"><i class="fa-solid fa-bug"></i> Ports/CVEs</button>
                           <button class="pivot-chip" data-piv-ip="${escapeHtml(r.data)}"><i class="fa-solid fa-network-wired"></i> IP/BGP</button>`
                        : '—'
                    }
                  </td>
                </tr>`;
                })
              )
              .join('') || '<tr><td colspan="4" style="text-align:center; color:var(--text-muted);">No DNS records returned.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;

    bindCrossPivots(output);
    output.querySelector('#pivSecAuditBtn')?.addEventListener('click', () => {
      pivotTo('security-audit', { domain, tab: 'email-sec', autoRun: true });
    });
  }

  function renderRDAPView(domain, rdap) {
    const events = (rdap.events || [])
      .map((e) => `<tr><td style="text-transform:capitalize;">${escapeHtml(e.eventAction)}</td><td class="mono">${new Date(e.eventDate).toLocaleString()}</td></tr>`)
      .join('');
    const nameservers = (rdap.nameservers || []).map((n) => n.ldhName).join(', ') || 'N/A';
    const statuses = (rdap.status || []).map((s) => `<span class="badge badge-info" style="margin:2px;">${escapeHtml(s)}</span>`).join(' ');

    output.innerHTML = `
      <div class="card-header">
        <div class="card-title">Official RDAP WHOIS — <span class="mono" style="color:var(--accent-cyan);">${escapeHtml(domain)}</span></div>
        <button id="exportRdapJson" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> Raw JSON</button>
      </div>
      <div class="grid-2" style="margin-bottom:0;">
        <div>
          <p class="form-label" style="margin-bottom:6px;">Domain Status</p>
          <div style="margin-bottom:14px;">${statuses || 'N/A'}</div>
          <p class="form-label" style="margin-bottom:6px;">Nameservers</p>
          <p class="mono" style="font-size:12.5px; color:var(--text-secondary);">${escapeHtml(nameservers)}</p>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Lifecycle Event</th><th>Timestamp</th></tr></thead>
            <tbody>${events || '<tr><td colspan="2">No lifecycle dates listed.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;

    output.querySelector('#exportRdapJson')?.addEventListener('click', () => {
      exporter.toJSON(rdap, `${domain}-rdap.json`);
    });
  }

  function renderSubdomainsView(domain, subs) {
    output.innerHTML = `
      <div class="card-header">
        <div class="card-title">Passive Subdomains (${subs.length}) — <span class="mono" style="color:var(--accent-cyan);">${escapeHtml(domain)}</span></div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <input type="text" id="subFilterInput" class="input" placeholder="Filter subdomains..." style="width:200px; padding:6px 10px;">
          <button id="exportSubXlsx" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> XLSX</button>
        </div>
      </div>
      <div class="table-wrap" style="max-height:380px; overflow-y:auto;">
        <table class="data-table">
          <thead><tr><th>#</th><th>Subdomain</th><th>Actions</th></tr></thead>
          <tbody id="subTableBody"></tbody>
        </table>
      </div>
    `;

    const tbody = output.querySelector('#subTableBody');
    const renderRows = (list) => {
      tbody.innerHTML = list.length
        ? list
            .map(
              (s, i) => `
            <tr>
              <td style="color:var(--text-muted);">${i + 1}</td>
              <td class="mono" style="font-size:12.5px;">${escapeHtml(s)}</td>
              <td style="display:flex; gap:6px;">
                <a href="https://${escapeHtml(s)}" target="_blank" rel="noopener" class="pivot-chip">Open <i class="fa-solid fa-arrow-up-right-from-square"></i></a>
                <button class="pivot-chip" data-piv-shodan="${escapeHtml(s)}"><i class="fa-solid fa-bug"></i> Surface</button>
              </td>
            </tr>`
            )
            .join('')
        : '<tr><td colspan="3" style="text-align:center; color:var(--text-muted);">No matching subdomains.</td></tr>';
      bindCrossPivots(tbody);
    };

    renderRows(subs);

    output.querySelector('#subFilterInput')?.addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      renderRows(subs.filter((s) => s.includes(q)));
    });

    output.querySelector('#exportSubXlsx')?.addEventListener('click', () => {
      if (!lastSubdomains.length) return showToast('No subdomains to export.', 'info');
      exporter.toXLSX(
        lastSubdomains.map((s) => ({ RootDomain: domain, Subdomain: s })),
        'Subdomains',
        `${domain}-subdomains.xlsx`
      );
    });
  }

  // Handle cross-module pivot params
  if (params?.domain) {
    input.value = params.domain;
    if (params.autoRun) runFullRecon();
  }
}