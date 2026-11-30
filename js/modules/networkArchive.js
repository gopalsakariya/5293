import { apiManager } from '../core/apiManager.js';
import { storage } from '../core/storage.js';
import { showToast, pivotTo } from '../core/router.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderNetworkArchive(container, params = null) {
  container.innerHTML = `
    <div class="grid-2">
      <!-- 1. Deep IP / ASN / BGP / Shodan Intelligence -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-server" style="color:var(--accent-cyan);"></i> Deep IP, BGP &amp; Port Intelligence</div>
          <span class="badge badge-info">GeoIP + RIPEstat + Shodan</span>
        </div>
        <p class="card-desc">Inspect any IPv4/IPv6 for geolocation, BGP routing prefix, abuse contact, open ports, and CVEs. Automatically plots coordinates to the Intel Map.</p>
        <div class="form-row">
          <input type="text" id="ipTargetInput" class="input" placeholder="e.g., 8.8.8.8 (or leave blank for My IP)" style="flex:1;">
          <button id="runIpLookupBtn" class="btn btn-primary"><i class="fa-solid fa-satellite-dish"></i> Deep Lookup</button>
        </div>
        <div id="ipLookupResult"></div>
      </div>

      <!-- 2. Wayback Machine Time Machine -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-clock-rotate-left" style="color:var(--accent-amber);"></i> Wayback Time Machine</div>
          <span class="badge badge-warning">Archive.org API</span>
        </div>
        <p class="card-desc">Check the latest available snapshot date via Archive.org API or browse the full calendar history.</p>
        <div class="form-row">
          <input type="text" id="waybackInput" class="input" placeholder="e.g., example.com" style="flex:1;">
          <button id="checkWaybackBtn" class="btn btn-primary"><i class="fa-solid fa-hourglass-half"></i> Check Snapshot</button>
        </div>
        <div id="waybackResult"></div>
      </div>
    </div>

    <!-- NEW v5.0 Row: 10-List DNSBL DoH Blacklist + Abuse.ch URLhaus & OTX -->
    <div class="grid-2">
      <!-- 3. 10-List DNSBL IP Blacklist Scanner -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-ban" style="color:var(--accent-rose);"></i> 10-List DNSBL Spam &amp; IP Blacklist Scanner</div>
          <span class="badge badge-danger">Zero-Key Google DoH</span>
        </div>
        <p class="card-desc">Reverses IPv4 octets and checks 10 global RBLs (Spamhaus, SpamCop, Barracuda, CBL, SORBS, UCEPROTECT, Mailspike, etc.) directly from the browser.</p>
        <div class="form-row">
          <input type="text" id="dnsblIpInput" class="input mono" placeholder="e.g., 185.220.101.1" style="flex:1;">
          <button id="runDnsblBtn" class="btn btn-primary"><i class="fa-solid fa-shield-virus"></i> Scan 10 RBLs</button>
        </div>
        <div id="dnsblOutput"></div>
      </div>

      <!-- 4. Abuse.ch URLhaus & Optional AlienVault OTX -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-radiation" style="color:var(--accent-purple);"></i> Malware &amp; Threat Feed Scanner</div>
          <span class="badge badge-purple">Abuse.ch URLhaus + OTX</span>
        </div>
        <p class="card-desc">Query Abuse.ch URLhaus for malware-hosting domains, IPs, or full URLs (plus AlienVault OTX threat pulses if an optional OTX key is set in Settings).</p>
        <div class="form-row">
          <input type="text" id="urlhausInput" class="input mono" placeholder="e.g., suspicious-domain.com, IP, or https://..." style="flex:1;">
          <button id="runUrlhausBtn" class="btn btn-primary"><i class="fa-solid fa-radar"></i> Check Feeds</button>
        </div>
        <div id="urlhausOutput"></div>
      </div>
    </div>

    <!-- 5. 1-Click Threat Intelligence Pivots -->
    <div class="card">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-shield-halved" style="color:var(--accent-rose);"></i> Threat Intelligence Pivot Bar</div>
        <span class="badge badge-danger">1-Click Pivots</span>
      </div>
      <p class="card-desc">Enter any domain or IP address to launch instant threat reputation checks across top security engines.</p>
      <div class="form-row">
        <input type="text" id="threatTargetInput" class="input" placeholder="e.g., suspicious-domain.com or 1.1.1.1" style="flex:1;">
        <button id="genThreatPivotsBtn" class="btn btn-primary"><i class="fa-solid fa-bolt"></i> Load Threat Pivots</button>
      </div>
      <div id="threatPivotsOut" style="display:flex; flex-wrap:wrap; gap:10px; margin-top:6px;"></div>
    </div>
  `;

  // 1. Deep IP Lookup
  const ipInput = container.querySelector('#ipTargetInput');
  const runIpLookup = async () => {
    const ip = ipInput.value.trim();
    const out = container.querySelector('#ipLookupResult');
    out.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Running GeoIP, RIPEstat BGP, and Shodan InternetDB lookups...</p>`;

    try {
      const geo = await apiManager.lookupIP(ip);
      const [ripe, shodan] = await Promise.all([
        apiManager.fetchRIPEstat(geo.ip).catch(() => null),
        apiManager.fetchShodanInternetDB(geo.ip).catch(() => null)
      ]);

      if (geo.lat && geo.lon) {
        storage.addGeoPin({
          lat: geo.lat,
          lon: geo.lon,
          label: geo.ip,
          type: 'IP Intel',
          detail: `${geo.city}, ${geo.country} (${geo.asn} • ${geo.isp})`
        });
      }

      storage.incrementStat('ipsAnalyzed');
      storage.addHistory(
        'IP Deep Lookup',
        geo.ip,
        `${geo.city}, ${geo.country} | Ports: ${shodan?.ports?.length || 0} | CVEs: ${shodan?.vulns?.length || 0}`
      );

      out.innerHTML = `
        <div class="table-wrap" style="margin-top:8px;">
          <table class="data-table">
            <tbody>
              <tr><th style="width:140px;">IP Address</th><td class="mono">${escapeHtml(geo.ip)} (${escapeHtml(geo.type)})</td></tr>
              <tr><th>Location</th><td>${escapeHtml(geo.city)}, ${escapeHtml(geo.region)}, ${escapeHtml(geo.country)} <span class="mono" style="color:var(--text-muted);">(${geo.lat}, ${geo.lon})</span></td></tr>
              <tr><th>ASN / ISP</th><td class="mono">${escapeHtml(geo.asn)} — ${escapeHtml(geo.isp)}</td></tr>
              <tr><th>BGP Prefix</th><td class="mono">${escapeHtml(ripe?.prefix || 'N/A')} ${ripe?.announced ? '<span class="badge badge-success" style="margin-left:6px;">Announced</span>' : ''}</td></tr>
              <tr><th>Abuse Contact</th><td class="mono" style="color:var(--accent-amber);">${ripe?.abuseContacts?.length ? escapeHtml(ripe.abuseContacts.join(', ')) : 'Not listed in RIPEstat'}</td></tr>
              <tr><th>Open Ports</th><td>${
                shodan?.ports?.length
                  ? shodan.ports.map((p) => `<span class="badge badge-info" style="margin:2px;">${p}</span>`).join('')
                  : '<span class="card-desc">None indexed</span>'
              }</td></tr>
              <tr><th>Known CVEs</th><td>${
                shodan?.vulns?.length
                  ? shodan.vulns
                      .slice(0, 8)
                      .map((v) => `<a href="https://nvd.nist.gov/vuln/detail/${encodeURIComponent(v)}" target="_blank" rel="noopener" class="badge badge-danger" style="margin:2px;">${escapeHtml(v)}</a>`)
                      .join('')
                  : '<span class="badge badge-success">0 Indexed CVEs</span>'
              }</td></tr>
            </tbody>
          </table>
        </div>
        <div id="ipReverseGeoOut" class="card-desc" style="margin-top:6px;"></div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
          <button id="openIpOnMapBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-map-location-dot"></i> View on Intel Map</button>
          <button id="pivIpDnsblBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-ban"></i> Check 10 DNSBLs</button>
          <button id="ipRevGeoBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-location-dot"></i> Reverse Geocode</button>
          <button id="pushIpGraphBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-diagram-project"></i> Graph</button>
          <button id="saveIpCaseBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-bookmark"></i> Save Case</button>
        </div>
      `;

      out.querySelector('#openIpOnMapBtn')?.addEventListener('click', () => pivotTo('intel-graph', { tab: 'map' }));

      out.querySelector('#pivIpDnsblBtn')?.addEventListener('click', () => {
        container.querySelector('#dnsblIpInput').value = geo.ip;
        runDnsblScan();
      });

      out.querySelector('#ipRevGeoBtn')?.addEventListener('click', async () => {
        const revEl = out.querySelector('#ipReverseGeoOut');
        revEl.textContent = 'Resolving nearest street address via Nominatim...';
        try {
          const rev = await apiManager.reverseGeocodeNominatim(geo.lat, geo.lon);
          revEl.innerHTML = `<strong>Approx Geo Address:</strong> ${escapeHtml(rev.display_name || 'Unavailable')}`;
        } catch (err) {
          revEl.textContent = err.message;
        }
      });

      out.querySelector('#pushIpGraphBtn')?.addEventListener('click', () => {
        storage.addGraphEntity(geo.ip, geo.ip, 'ip');
        (shodan?.vulns || []).slice(0, 8).forEach((v) => {
          storage.addGraphEntity(v, v, 'cve');
          storage.addGraphLink(geo.ip, v, 'VULNERABLE_TO');
        });
        showToast('IP & CVEs added to Entity Graph.', 'success');
      });

      out.querySelector('#saveIpCaseBtn')?.addEventListener('click', () => {
        storage.saveCase({
          title: `IP Deep Intel: ${geo.ip}`,
          target: geo.ip,
          category: 'Network Intel',
          severity: (shodan?.vulns?.length || 0) > 0 ? 'High' : 'Low',
          notes: `${geo.city}, ${geo.country} | ${geo.asn} (${geo.isp}) | Prefix: ${ripe?.prefix || 'N/A'} | Ports: ${(shodan?.ports || []).join(', ')}`,
          payload: { geo, ripe, shodan }
        });
        showToast('Saved IP intel to Casebook.', 'success');
      });
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose);"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(err.message)}</p>`;
    }
  };

  container.querySelector('#runIpLookupBtn').addEventListener('click', runIpLookup);
  ipInput.addEventListener('keypress', (e) => e.key === 'Enter' && runIpLookup());

  // 2. Wayback Machine
  const runWayback = async () => {
    const target = container.querySelector('#waybackInput').value.trim();
    if (!target) return showToast('Enter a website URL or domain.', 'warning');
    const out = container.querySelector('#waybackResult');
    out.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Checking Archive.org availability...</p>`;

    try {
      const snap = await apiManager.checkWayback(target);
      const calendarUrl = `https://web.archive.org/web/*/${encodeURIComponent(target)}`;
      storage.incrementStat('domainsAnalyzed');
      storage.addHistory('Wayback Check', target, snap ? `Latest: ${snap.timestamp}` : 'Opened calendar');

      if (snap && snap.available) {
        const ts = snap.timestamp;
        const formatted = `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)} ${ts.slice(8, 10)}:${ts.slice(10, 12)} UTC`;
        out.innerHTML = `
          <div class="card" style="background:var(--bg-input); margin-top:8px;">
            <div><span class="badge badge-success">Snapshot Found</span> <span class="mono" style="margin-left:8px; font-size:12px;">${formatted}</span></div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px;">
              <a href="${escapeHtml(snap.url)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm"><i class="fa-solid fa-arrow-up-right-from-square"></i> Open Latest Snapshot</a>
              <a href="${calendarUrl}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm"><i class="fa-solid fa-calendar-days"></i> Full Timeline</a>
            </div>
          </div>
        `;
      } else {
        out.innerHTML = `
          <div class="card" style="background:var(--bg-input); margin-top:8px;">
            <p class="card-desc">No instant snapshot returned by API. You can still inspect the full archive calendar directly:</p>
            <a href="${calendarUrl}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm" style="width:fit-content;">Open Archive.org Calendar</a>
          </div>
        `;
      }
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose);">${escapeHtml(err.message)}</p>`;
    }
  };

  container.querySelector('#checkWaybackBtn').addEventListener('click', runWayback);
  container.querySelector('#waybackInput').addEventListener('keypress', (e) => e.key === 'Enter' && runWayback());

  // 3. 10-List DNSBL Blacklist Scanner (NEW v5.0)
  const runDnsblScan = async () => {
    const ip = container.querySelector('#dnsblIpInput').value.trim();
    const out = container.querySelector('#dnsblOutput');
    if (!ip) return showToast('Enter an IPv4 address.', 'warning');

    out.innerHTML = `<p class="card-desc" style="margin-top:8px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Querying 10 DNSBL zones via Google DoH...</p>`;
    try {
      const r = await apiManager.checkDNSBL(ip);
      storage.incrementStat('ipsAnalyzed');
      storage.addHistory('DNSBL Check', r.ip, `Listed on ${r.listedCount}/${r.totalChecked} RBLs`);

      const statusPill = (s) => {
        if (s === 'LISTED') return '<span class="badge badge-danger">LISTED</span>';
        if (s === 'CLEAN') return '<span class="badge badge-success">CLEAN</span>';
        if (s === 'QUERY_BLOCKED') return '<span class="badge badge-warning">PUBLIC DNS BLOCKED</span>';
        return '<span class="badge badge-info">ERROR</span>';
      };

      out.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin:8px 0;">
          <span class="badge ${r.listedCount > 0 ? 'badge-danger' : 'badge-success'}">
            ${r.listedCount > 0 ? `BLACKLISTED ON ${r.listedCount} RBL(S)` : 'CLEAN ACROSS CHECKED RBLs'}
          </span>
          <button id="saveDnsblCase" class="btn btn-secondary btn-xs"><i class="fa-solid fa-bookmark"></i> Save Case</button>
        </div>
        <div class="table-wrap" style="max-height:260px; overflow-y:auto;">
          <table class="data-table">
            <thead><tr><th>Blacklist</th><th>Status</th><th>Return Code</th></tr></thead>
            <tbody>
              ${r.checks
                .map(
                  (c) => `
                <tr>
                  <td><strong>${escapeHtml(c.name)}</strong><div class="mono" style="font-size:10.5px; color:var(--text-muted);">${escapeHtml(c.zone)}</div></td>
                  <td>${statusPill(c.status)}</td>
                  <td class="mono" style="font-size:11.5px;">${c.codes.length ? escapeHtml(c.codes.join(', ')) : '—'}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      out.querySelector('#saveDnsblCase')?.addEventListener('click', () => {
        storage.saveCase({
          title: `DNSBL Blacklist Scan: ${r.ip}`,
          target: r.ip,
          category: 'Network Intel',
          severity: r.listedCount > 0 ? 'High' : 'Low',
          notes: `Listed on ${r.listedCount}/${r.totalChecked} blacklists: ${r.checks.filter((c) => c.status === 'LISTED').map((c) => c.name).join(', ') || 'None'}`,
          payload: r
        });
        showToast('Saved DNSBL scan to Casebook.', 'success');
      });
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  };

  container.querySelector('#runDnsblBtn').addEventListener('click', runDnsblScan);
  container.querySelector('#dnsblIpInput').addEventListener('keypress', (e) => e.key === 'Enter' && runDnsblScan());

  // 4. Abuse.ch URLhaus + Optional AlienVault OTX (NEW v5.0)
  const runUrlhaus = async () => {
    const raw = container.querySelector('#urlhausInput').value.trim();
    const out = container.querySelector('#urlhausOutput');
    if (!raw) return showToast('Enter a domain, IP, or full URL.', 'warning');

    out.innerHTML = `<p class="card-desc" style="margin-top:8px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Checking Abuse.ch URLhaus &amp; OTX threat feeds...</p>`;
    try {
      const cleanHost = raw.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
      const isIP = /^(\d{1,3}\.){3}\d{1,3}$/.test(cleanHost);

      const [uh, otx] = await Promise.all([
        apiManager.checkUrlhaus(raw).catch((e) => ({ error: e.message })),
        apiManager.checkAlienVaultOTX(cleanHost, isIP ? 'ip' : 'domain').catch(() => null)
      ]);

      const uhHit = uh && uh.query_status === 'ok';
      const otxPulses = otx?.pulse_info?.count ?? null;
      storage.addHistory('Threat Feeds', raw, `URLhaus: ${uhHit ? 'MATCH' : 'Clean'}${otxPulses !== null ? ` • OTX Pulses: ${otxPulses}` : ''}`);

      out.innerHTML = `
        <div class="card" style="background:var(--bg-input); margin-top:8px;">
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            ${
              uh.error
                ? `<span class="badge badge-warning">URLhaus Error: ${escapeHtml(uh.error)}</span>`
                : uhHit
                ? `<span class="badge badge-danger">URLHAUS MALWARE MATCH (${uh.url_count ?? 1} URL(s))</span>`
                : '<span class="badge badge-success">URLHAUS: CLEAN</span>'
            }
            ${
              otxPulses !== null
                ? `<span class="badge ${otxPulses > 0 ? 'badge-danger' : 'badge-success'}">AlienVault OTX: ${otxPulses} Pulse(s)</span>`
                : '<span class="badge badge-info">OTX: Add optional key in Settings</span>'
            }
          </div>

          ${
            uhHit && Array.isArray(uh.urls) && uh.urls.length
              ? `<div class="table-wrap" style="margin-top:8px; max-height:190px; overflow-y:auto;">
                  <table class="data-table">
                    <thead><tr><th>Threat</th><th>Status</th><th>Tags</th><th>Date Added</th></tr></thead>
                    <tbody>
                      ${uh.urls
                        .slice(0, 10)
                        .map(
                          (u) => `
                        <tr>
                          <td><strong style="color:var(--accent-rose);">${escapeHtml(u.threat || 'malware')}</strong></td>
                          <td><span class="badge badge-warning">${escapeHtml(u.url_status)}</span></td>
                          <td class="mono" style="font-size:11px;">${escapeHtml((u.tags || []).join(', ') || '—')}</td>
                          <td class="mono" style="font-size:11px;">${escapeHtml(u.date_added)}</td>
                        </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`
              : uhHit && uh.threat
              ? `<div class="card-desc" style="margin-top:6px;">Threat: <strong>${escapeHtml(uh.threat)}</strong> • Status: ${escapeHtml(uh.url_status)} • Tags: ${escapeHtml((uh.tags || []).join(', '))}</div>`
              : ''
          }
        </div>
      `;
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  };

  container.querySelector('#runUrlhausBtn').addEventListener('click', runUrlhaus);
  container.querySelector('#urlhausInput').addEventListener('keypress', (e) => e.key === 'Enter' && runUrlhaus());

  // 5. Threat Intelligence Pivots
  const loadPivots = () => {
    const raw = container.querySelector('#threatTargetInput').value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (!raw) return showToast('Enter a domain or IP address.', 'warning');
    const t = encodeURIComponent(raw);
    const isIP = /^(\d{1,3}\.){3}\d{1,3}$/.test(raw);

    const pivots = [
      { name: 'VirusTotal', url: isIP ? `https://www.virustotal.com/gui/ip-address/${t}` : `https://www.virustotal.com/gui/domain/${t}` },
      { name: 'Shodan', url: isIP ? `https://www.shodan.io/host/${t}` : `https://www.shodan.io/search?query=${t}` },
      { name: 'URLScan.io', url: `https://urlscan.io/search/#${t}` },
      { name: 'Censys', url: isIP ? `https://search.censys.io/hosts/${t}` : `https://search.censys.io/search?resource=hosts&q=${t}` },
      { name: 'SecurityTrails', url: `https://securitytrails.com/domain/${t}/dns` },
      { name: 'AbuseIPDB', url: `https://www.abuseipdb.com/check/${t}` },
      { name: 'GreyNoise', url: `https://viz.greynoise.io/ip/${t}` }
    ];

    container.querySelector('#threatPivotsOut').innerHTML = pivots
      .map(
        (p) => `
      <a href="${p.url}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">
        <i class="fa-solid fa-shield-halved" style="color:var(--accent-rose);"></i> ${p.name}
      </a>
    `
      )
      .join('');

    storage.incrementStat('dorksLaunched');
    storage.addHistory('Threat Pivots', raw, 'Loaded 7 reputation engines');
  };

  container.querySelector('#genThreatPivotsBtn').addEventListener('click', loadPivots);
  container.querySelector('#threatTargetInput').addEventListener('keypress', (e) => e.key === 'Enter' && loadPivots());

  // Handle cross-module pivot params
  if (params?.ip) {
    ipInput.value = params.ip;
    if (params.autoRun) runIpLookup();
  }
}