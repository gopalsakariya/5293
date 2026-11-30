import { localBridge } from '../core/localBridge.js';
import { extractEmailsFromText, extractPhonesFromText } from '../core/webCrawler.js';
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

const CLI_TOOLS_CATALOG = [
  {
    id: 'holehe',
    name: 'Holehe (Email → 120+ Accounts)',
    targetPlaceholder: 'target@company.com',
    extraPlaceholder: '(Optional — unused)',
    installHint: 'pip install holehe'
  },
  {
    id: 'maigret',
    name: 'Maigret (Username → Top 100–500 Sites)',
    targetPlaceholder: 'username',
    extraPlaceholder: 'Top N sites (default: 100)',
    installHint: 'pip install maigret'
  },
  {
    id: 'sherlock',
    name: 'Sherlock (Username Across Socials)',
    targetPlaceholder: 'username',
    extraPlaceholder: '(Optional — unused)',
    installHint: 'pip install sherlock-project'
  },
  {
    id: 'theHarvester',
    name: 'theHarvester (Domain Emails & Subdomains)',
    targetPlaceholder: 'example.com',
    extraPlaceholder: 'Sources (default: crtsh,duckduckgo,hackertarget,rapiddns)',
    installHint: 'pip install git+https://github.com/laramies/theHarvester.git'
  },
  {
    id: 'subfinder',
    name: 'Subfinder (Fast Passive Subdomains)',
    targetPlaceholder: 'example.com',
    extraPlaceholder: '(Optional — unused)',
    installHint: 'go install -v github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest'
  },
  {
    id: 'httpx',
    name: 'httpx (Live HTTP Probe & Tech Detect)',
    targetPlaceholder: 'https://example.com',
    extraPlaceholder: '(Optional — unused)',
    installHint: 'go install -v github.com/projectdiscovery/httpx/cmd/httpx@latest'
  },
  {
    id: 'exiftool',
    name: 'ExifTool (Local File Path Deep Metadata)',
    targetPlaceholder: 'C:\\Users\\You\\Desktop\\sample.pdf',
    extraPlaceholder: '(Optional — unused)',
    installHint: 'Install ExifTool and add exiftool.exe to PATH'
  }
];

const PYODIDE_PRESETS = {
  clean_contacts: `# Clean, deduplicate & sort mixed emails/phones from raw text
import re

raw = """
Contact: Sales@Acme.IN, john.doe@acme.in, info@acme.in
Call +91-98765-43210 or 9876543210 or +1 415 555 0199
Duplicate: sales@acme.in
"""

emails = sorted(set(e.lower() for e in re.findall(r'[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}', raw)))
phones = sorted(set(re.sub(r'\\D', '', p) for p in re.findall(r'(?:\\+?\\d[\\d\\s.-]{8,14}\\d)', raw)))

print(f"Unique Emails ({len(emails)}):")
for e in emails:
    print("  -", e)

print(f"\\nNormalized Phones ({len(phones)}):")
for p in phones:
    print("  -", p)
`,
  entropy_check: `# Shannon Entropy Analyzer — detect API keys, secrets, or obfuscated payloads
import math
from collections import Counter

samples = [
    "hello_world_normal_string",
    "874cf91f48msh72d3cf537e719b4p1ce71djsn2f0d442fc3ac",
    "AKIAIOSFODNN7EXAMPLE"
]

def shannon_entropy(s):
    counts = Counter(s)
    total = len(s)
    return -sum((c / total) * math.log2(c / total) for c in counts.values())

for s in samples:
    ent = shannon_entropy(s)
    flag = "HIGH (Likely Secret/Key)" if ent > 3.8 else "Normal"
    print(f"{ent:.2f} bits | {flag:26s} | {s}")
`,
  cidr_expand: `# Expand IPv4 CIDR Subnet into Host Ranges (stdlib ipaddress)
import ipaddress

cidr = "192.168.10.0/28"
net = ipaddress.ip_network(cidr, strict=False)
print(f"Network:   {net.network_address}")
print(f"Broadcast: {net.broadcast_address}")
print(f"Netmask:   {net.netmask}")
print(f"Total IPs: {net.num_addresses}")
print("Hosts:")
for ip in list(net.hosts())[:20]:
    print(" ", ip)
`
};

let pyodideInstance = null;

async function loadPyodideRuntime(statusEl) {
  if (pyodideInstance) return pyodideInstance;
  if (typeof window.loadPyodide === 'undefined') {
    statusEl.textContent = 'Downloading Pyodide WASM loader (~10 MB on first load)...';
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('Failed to load Pyodide CDN.'));
      document.head.appendChild(s);
    });
  }
  statusEl.textContent = 'Initializing CPython WebAssembly interpreter in browser...';
  pyodideInstance = await window.loadPyodide();
  return pyodideInstance;
}

export function renderLocalTools(container) {
  let lastCliOutput = null;

  container.innerHTML = `
    <!-- Companion Status Strip -->
    <div class="grid-2" style="margin-bottom:18px;">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-brands fa-chrome" style="color:var(--accent-cyan);"></i> Chrome / Edge Companion Extension</div>
          <span id="extStatusBadge" class="badge badge-warning">Checking...</span>
        </div>
        <p class="card-desc">
          Unlocks <strong>Zero-CORS website crawling</strong> and <strong>1-click extraction from open LinkedIn tabs</strong> on both <code>localhost</code> and live GitHub Pages.
        </p>
        <div class="code-box" style="font-size:11.5px;">chrome://extensions → Developer Mode ON → Load Unpacked → select /extension/</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button id="recheckExtBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-rotate"></i> Ping Extension</button>
          <button id="grabLinkedInTabBtn" class="btn btn-primary btn-sm"><i class="fa-brands fa-linkedin"></i> Pull Open LinkedIn Tab Now</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-brands fa-python" style="color:var(--accent-amber);"></i> Local Python Companion Bridge</div>
          <span id="bridgeStatusBadge" class="badge badge-warning">Checking...</span>
        </div>
        <p class="card-desc">
          Runs locally on your PC (<code>localhost:8787</code>) to execute <strong>Playwright JS crawling, direct SMTP checks, Holehe, Maigret, Sherlock, theHarvester, Subfinder &amp; ExifTool</strong>.
        </p>
        <div class="code-box" style="font-size:11.5px;">python companion/bridge.py</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
          <button id="recheckBridgeBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-heart-pulse"></i> Check Bridge</button>
          <span id="bridgeToolsList" class="card-desc"></span>
        </div>
      </div>
    </div>

    <div class="tabs" id="localToolsTabs">
      <button class="tab-btn active" data-tab="cli"><i class="fa-solid fa-terminal"></i> Local CLI OSINT Runner</button>
      <button class="tab-btn" data-tab="smtp-pw"><i class="fa-solid fa-spider"></i> Local SMTP &amp; Playwright Crawler</button>
      <button class="tab-btn" data-tab="pyodide"><i class="fa-brands fa-python"></i> In-Browser Python Sandbox (WASM)</button>
    </div>

    <!-- TAB 1: CLI OSINT Tool Runner -->
    <div id="ltab-cli" class="card">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-terminal" style="color:var(--accent-emerald);"></i> Local Open-Source OSINT CLI Runner</div>
        <div style="display:flex; gap:8px;">
          <button id="exportCliTxtBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-download"></i> Export Output</button>
          <button id="saveCliCaseBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-bookmark"></i> Save to Casebook</button>
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Select OSINT Tool</label>
          <select id="cliToolSelect" class="select">
            ${CLI_TOOLS_CATALOG.map((t) => `<option value="${t.id}">${t.name}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Target (Email, Username, Domain, or File Path)</label>
          <input type="text" id="cliTargetInput" class="input" placeholder="target@company.com">
        </div>
        <div class="form-group">
          <label class="form-label">Extra Option (Optional)</label>
          <input type="text" id="cliExtraInput" class="input" placeholder="(Optional)">
        </div>
        <button id="runCliToolBtn" class="btn btn-primary"><i class="fa-solid fa-play"></i> Execute Tool</button>
      </div>
      <div id="cliInstallHint" class="card-desc">Install command: <code>pip install holehe</code></div>
      <pre id="cliTerminalOut" class="code-box" style="min-height:240px; max-height:460px; overflow-y:auto; color:#e2e8f0;">Ready. Start python companion/bridge.py on your PC and run any installed OSINT tool above.</pre>
    </div>

    <!-- TAB 2: Direct Local SMTP Verifier & Playwright JS Crawler -->
    <div id="ltab-smtp-pw" class="grid-2" style="display:none;">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-envelope-circle-check" style="color:var(--accent-emerald);"></i> Zero-Key Direct SMTP Verifier</div>
          <span class="badge badge-success">Requires Local Bridge</span>
        </div>
        <p class="card-desc">Performs live MX lookup + direct SMTP <code>RCPT TO</code> handshake from your PC without consuming any third-party API credits.</p>
        <div class="form-row">
          <input type="text" id="localSmtpEmail" class="input" placeholder="e.g., ceo@company.com" style="flex:1;">
          <button id="runLocalSmtpBtn" class="btn btn-primary"><i class="fa-solid fa-check"></i> Check SMTP</button>
        </div>
        <div id="localSmtpOut"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-window-maximize" style="color:var(--accent-purple);"></i> Headless Playwright JS Page Crawler</div>
          <span class="badge badge-purple">Full React/Angular DOM</span>
        </div>
        <p class="card-desc">Renders JavaScript-heavy SPA sites using headless Chromium via the Local Bridge and extracts all emails &amp; phone numbers.</p>
        <div class="form-row">
          <input type="text" id="pwUrlInput" class="input" placeholder="https://company.com/contact" style="flex:1;">
          <button id="runPwCrawlBtn" class="btn btn-primary"><i class="fa-solid fa-spider"></i> Render &amp; Extract</button>
        </div>
        <div id="pwCrawlOut"></div>
      </div>
    </div>

    <!-- TAB 3: In-Browser Python OSINT Sandbox (Pyodide WASM — works on GitHub Pages!) -->
    <div id="ltab-pyodide" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-brands fa-python" style="color:var(--accent-cyan);"></i> In-Browser Python OSINT Sandbox (Pyodide WebAssembly)</div>
        <span class="badge badge-success">100% Static • Works on GitHub Pages</span>
      </div>
      <p class="card-desc">Runs real CPython 3 directly inside your browser via WebAssembly — zero server or local Python required. Ideal for cleaning CSVs, analyzing entropy, regex extraction, and subnet math.</p>

      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
        <button class="btn btn-secondary btn-xs" data-py-preset="clean_contacts">Preset: Contact Deduplicator</button>
        <button class="btn btn-secondary btn-xs" data-py-preset="entropy_check">Preset: Secret Entropy Analyzer</button>
        <button class="btn btn-secondary btn-xs" data-py-preset="cidr_expand">Preset: CIDR Subnet Expander</button>
        <button id="runPyodideBtn" class="btn btn-primary btn-sm" style="margin-left:auto;"><i class="fa-solid fa-play"></i> Run Python in Browser</button>
      </div>

      <textarea id="pyodideCodeInput" class="textarea" style="min-height:210px;">${escapeHtml(PYODIDE_PRESETS.clean_contacts)}</textarea>
      <div id="pyodideStatus" class="card-desc">Runtime idle (loads on first Run click).</div>
      <pre id="pyodideOutput" class="code-box" style="min-height:130px; max-height:300px; overflow-y:auto; color:#a7f3d0;">Output will appear here...</pre>
    </div>
  `;

  /* --- Refresh Status Badges --- */
  async function refreshStatus() {
    localBridge.pingExtension();
    const extBadge = container.querySelector('#extStatusBadge');
    const bridgeBadge = container.querySelector('#bridgeStatusBadge');
    const toolsListEl = container.querySelector('#bridgeToolsList');

    setTimeout(() => {
      if (localBridge.extensionDetected) {
        extBadge.className = 'badge badge-success';
        extBadge.textContent = `Connected v${localBridge.extensionVersion}`;
      } else {
        extBadge.className = 'badge badge-warning';
        extBadge.textContent = 'Not Loaded';
      }
    }, 150);

    const status = await localBridge.checkPythonBridge();
    if (status.online) {
      bridgeBadge.className = 'badge badge-success';
      bridgeBadge.textContent = `Online (Py ${status.python || '3'})`;
      toolsListEl.textContent = status.tools.length
        ? `Detected: ${status.tools.join(', ')}`
        : 'Bridge active (stdlib mode — install CLI tools for extra power)';
    } else {
      bridgeBadge.className = 'badge badge-danger';
      bridgeBadge.textContent = 'Offline';
      toolsListEl.textContent = 'Run "python companion/bridge.py" in Git Bash to connect.';
    }
  }

  refreshStatus();

  container.querySelector('#recheckExtBtn').addEventListener('click', refreshStatus);
  container.querySelector('#recheckBridgeBtn').addEventListener('click', refreshStatus);

  // Pull open LinkedIn Tab via Extension
  container.querySelector('#grabLinkedInTabBtn').addEventListener('click', async () => {
    try {
      const res = await localBridge.extScrapeOpenLinkedInTab();
      const count = res.profiles?.length || 0;
      if (!count) return showToast('No LinkedIn profiles found on the active LinkedIn tab. Scroll down to load cards first.', 'warning');
      await navigator.clipboard.writeText(JSON.stringify(res.profiles, null, 2));
      showToast(`Extracted ${count} LinkedIn profiles & copied JSON! Opening Prospector...`, 'success');
      pivotTo('prospector');
    } catch (err) {
      showToast(err.message, 'warning');
    }
  });

  /* --- Tab Switching --- */
  const lPanels = {
    cli: container.querySelector('#ltab-cli'),
    'smtp-pw': container.querySelector('#ltab-smtp-pw'),
    pyodide: container.querySelector('#ltab-pyodide')
  };

  container.querySelectorAll('#localToolsTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('#localToolsTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      Object.entries(lPanels).forEach(([k, el]) => {
        el.style.display = k === btn.dataset.tab ? (k === 'smtp-pw' ? 'grid' : 'flex') : 'none';
      });
    });
  });

  /* --- TAB 1: CLI Runner --- */
  const toolSel = container.querySelector('#cliToolSelect');
  const targetIn = container.querySelector('#cliTargetInput');
  const extraIn = container.querySelector('#cliExtraInput');
  const hintEl = container.querySelector('#cliInstallHint');
  const termOut = container.querySelector('#cliTerminalOut');

  toolSel.addEventListener('change', () => {
    const meta = CLI_TOOLS_CATALOG.find((t) => t.id === toolSel.value);
    if (!meta) return;
    targetIn.placeholder = meta.targetPlaceholder;
    extraIn.placeholder = meta.extraPlaceholder;
    hintEl.innerHTML = `Install command: <code>${escapeHtml(meta.installHint)}</code>`;
  });

  container.querySelector('#runCliToolBtn').addEventListener('click', async () => {
    const tool = toolSel.value;
    const target = targetIn.value.trim();
    const extra = extraIn.value.trim();
    if (!target) return showToast('Enter a target first.', 'warning');

    const btn = container.querySelector('#runCliToolBtn');
    btn.disabled = true;
    termOut.textContent = `Running ${tool} against "${target}" via Local Python Bridge...\n(This may take 10–60 seconds depending on the tool)`;

    try {
      const res = await localBridge.bridgeRunTool(tool, target, extra);
      lastCliOutput = res;
      storage.incrementStat('totalScans');
      storage.addHistory(`CLI: ${tool}`, target, res.ok ? 'Completed successfully' : `Exit code ${res.returncode}`);
      termOut.textContent = `$ ${res.command}\n\n${res.stdout || '(No stdout)'}${res.stderr ? '\n\n[stderr]\n' + res.stderr : ''}`;
      showToast(`${tool} finished.`, res.ok ? 'success' : 'info');
    } catch (err) {
      termOut.textContent = `Error: ${err.message}\n\nMake sure "python companion/bridge.py" is running and "${tool}" is installed.`;
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  container.querySelector('#exportCliTxtBtn').addEventListener('click', () => {
    if (!lastCliOutput) return showToast('Run a CLI tool first.', 'info');
    exporter.toJSON(lastCliOutput, `cli-${lastCliOutput.tool}-${Date.now()}.json`);
  });

  container.querySelector('#saveCliCaseBtn').addEventListener('click', () => {
    if (!lastCliOutput) return showToast('Run a CLI tool first.', 'info');
    storage.saveCase({
      title: `CLI ${lastCliOutput.tool}: ${lastCliOutput.target}`,
      target: lastCliOutput.target,
      category: 'Local CLI OSINT',
      severity: 'Medium',
      notes: (lastCliOutput.stdout || '').slice(0, 1200),
      payload: lastCliOutput
    });
    showToast('CLI output saved to Casebook.', 'success');
  });

  /* --- TAB 2: Local SMTP & Playwright --- */
  container.querySelector('#runLocalSmtpBtn').addEventListener('click', async () => {
    const email = container.querySelector('#localSmtpEmail').value.trim();
    const out = container.querySelector('#localSmtpOut');
    if (!email || !email.includes('@')) return showToast('Enter a valid email.', 'warning');

    out.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Running MX + SMTP RCPT handshake via local bridge...</p>`;
    try {
      const r = await localBridge.bridgeSmtpVerify(email);
      storage.incrementStat('emailsVerified');
      storage.addHistory('Local SMTP', email, `${r.status} (Code ${r.smtpCode})`);
      const badgeCls = r.status === 'VALID' ? 'badge-success' : r.status === 'INVALID' ? 'badge-danger' : 'badge-warning';
      out.innerHTML = `
        <div class="table-wrap" style="margin-top:10px;">
          <table class="data-table">
            <tbody>
              <tr><th style="width:120px;">Status</th><td><span class="badge ${badgeCls}">${escapeHtml(r.status)}</span> (SMTP ${r.smtpCode})</td></tr>
              <tr><th>MX Host</th><td class="mono">${escapeHtml(r.mxHost || 'None')}</td></tr>
              <tr><th>Server Reply</th><td class="mono" style="font-size:12px;">${escapeHtml(r.detail)}</td></tr>
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  });

  container.querySelector('#runPwCrawlBtn').addEventListener('click', async () => {
    let url = container.querySelector('#pwUrlInput').value.trim();
    const out = container.querySelector('#pwCrawlOut');
    if (!url) return showToast('Enter a target URL.', 'warning');
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;

    out.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Rendering JS DOM via Playwright Chromium...</p>`;
    try {
      const r = await localBridge.bridgeCrawl(url, true);
      const emails = extractEmailsFromText(r.content || '');
      const phones = extractPhonesFromText(r.content || '');
      storage.addHistory('Playwright Crawl', url, `${emails.length} emails, ${phones.length} phones (${r.engine})`);

      out.innerHTML = `
        <div class="card" style="background:var(--bg-input); margin-top:10px;">
          <div>
            <span class="badge badge-info">HTTP ${r.status}</span>
            <span class="badge badge-purple" style="margin-left:6px;">${escapeHtml(r.engine)}</span>
          </div>
          <p class="form-label" style="margin-top:8px;">Emails Found (${emails.length})</p>
          <div class="code-box">${escapeHtml(emails.join('\n') || 'None')}</div>
          <p class="form-label" style="margin-top:8px;">Phones Found (${phones.length})</p>
          <div class="code-box">${escapeHtml(phones.join('\n') || 'None')}</div>
        </div>
      `;
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  });

  /* --- TAB 3: In-Browser Pyodide Sandbox --- */
  const pyCode = container.querySelector('#pyodideCodeInput');
  const pyStatus = container.querySelector('#pyodideStatus');
  const pyOut = container.querySelector('#pyodideOutput');

  container.querySelectorAll('[data-py-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pyCode.value = PYODIDE_PRESETS[btn.dataset.pyPreset] || '';
    });
  });

  container.querySelector('#runPyodideBtn').addEventListener('click', async () => {
    const btn = container.querySelector('#runPyodideBtn');
    btn.disabled = true;
    try {
      const py = await loadPyodideRuntime(pyStatus);
      pyStatus.textContent = 'CPython WASM Ready — executing script...';
      const logs = [];
      py.setStdout({ batched: (line) => logs.push(line) });
      py.setStderr({ batched: (line) => logs.push('[stderr] ' + line) });
      const ret = await py.runPythonAsync(pyCode.value);
      if (ret !== undefined && ret !== null) logs.push(String(ret));
      pyOut.textContent = logs.join('\n') || '(Executed cleanly — no output)';
      pyStatus.textContent = 'Execution complete (100% browser-local WASM).';
    } catch (err) {
      pyOut.textContent = `Python Error:\n${err.message}`;
      pyStatus.textContent = 'Execution error.';
    } finally {
      btn.disabled = false;
    }
  });
}