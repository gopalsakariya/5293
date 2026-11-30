import { apiManager } from '../core/apiManager.js';
import { cryptoUtils } from '../core/crypto.js';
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

function isPrivateIP(ip) {
  return /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(ip);
}

function extractXmlTagMap(xmlString) {
  const map = {};
  if (!xmlString) return map;
  const doc = new DOMParser().parseFromString(xmlString, 'application/xml');
  const walk = (node) => {
    Array.from(node.children || []).forEach((child) => {
      if (child.children && child.children.length > 0) {
        walk(child);
      } else {
        const val = (child.textContent || '').trim();
        if (val) {
          const key = child.localName || child.tagName;
          map[key] = map[key] ? `${map[key]}, ${val}` : val;
        }
      }
    });
  };
  if (doc.documentElement) walk(doc.documentElement);
  return map;
}

export function renderForensicsLab(container) {
  container.innerHTML = `
    <div class="tabs" id="forensicsTabs">
      <button class="tab-btn active" data-tab="headers"><i class="fa-solid fa-envelope-open"></i> Email Headers</button>
      <button class="tab-btn" data-tab="exif"><i class="fa-solid fa-camera-retro"></i> Image EXIF &amp; GPS</button>
      <button class="tab-btn" data-tab="office"><i class="fa-solid fa-file-word"></i> Office Metadata (FOCA)</button>
      <button class="tab-btn" data-tab="ocr"><i class="fa-solid fa-eye"></i> Local OCR (Tesseract)</button>
      <button class="tab-btn" data-tab="ela"><i class="fa-solid fa-wand-sparkles"></i> Image ELA &amp; Reverse</button>
      <button class="tab-btn" data-tab="ioc"><i class="fa-solid fa-filter"></i> IOC &amp; CyberChef</button>
      <button class="tab-btn" data-tab="hasher"><i class="fa-solid fa-fingerprint"></i> File Hasher</button>
    </div>

    <!-- 1. Email Header Forensics -->
    <div id="fpanel-headers" class="card">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-route" style="color:var(--accent-cyan);"></i> Email Header Tracer &amp; Auth Inspector</div>
        <span class="badge badge-cyan">100% Client-Side + IP Enrichment</span>
      </div>
      <p class="card-desc">Paste raw email headers ("Show Original" / <code>.eml</code>) to inspect SPF/DKIM/DMARC verdicts, trace every <code>Received:</code> server hop, and enrich external hop IPs.</p>
      <textarea id="rawHeaderInput" class="textarea" style="min-height:150px;" placeholder="Paste full raw email headers here..."></textarea>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button id="analyzeHeaderBtn" class="btn btn-primary"><i class="fa-solid fa-microscope"></i> Analyze Headers</button>
        <button id="enrichHopsBtn" class="btn btn-secondary" style="display:none;"><i class="fa-solid fa-globe"></i> Enrich External Hop IPs &amp; Plot Map</button>
      </div>
      <div id="headerAnalysisOut"></div>
    </div>

    <!-- 2. Local Image EXIF & GPS Extractor -->
    <div id="fpanel-exif" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-image" style="color:var(--accent-emerald);"></i> Local Image EXIF &amp; GPS Metadata Forensics</div>
        <span class="badge badge-success">Never Uploaded • Browser-Local</span>
      </div>
      <p class="card-desc">Drop any JPEG, PNG, TIFF, or HEIC photo to extract camera model, editing software, timestamps, and GPS coordinates locally.</p>
      <div id="exifDropzone" class="dropzone">
        <i class="fa-solid fa-cloud-arrow-up fa-2x" style="color:var(--accent-primary); margin-bottom:10px;"></i>
        <p style="font-weight:600;">Drag &amp; Drop an Image Here or Click to Browse</p>
        <p class="card-desc">Processed 100% inside your browser via exifr</p>
        <input type="file" id="exifFileInput" accept="image/*,.heic,.tif,.tiff" style="display:none;">
      </div>
      <div id="exifOutput"></div>
    </div>

    <!-- 3. FOCA-Style Office Document Metadata Extractor (NEW v5.0) -->
    <div id="fpanel-office" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-file-word" style="color:var(--accent-primary);"></i> FOCA-Style Office Metadata Extractor (DOCX / XLSX / PPTX / ODT)</div>
        <span class="badge badge-success">100% Browser-Local (JSZip)</span>
      </div>
      <p class="card-desc">Unzips Office &amp; OpenDocument packages locally to reveal real author names, usernames, last modifiers, company name, software version, revision counts, and embedded emails/phones.</p>
      <div id="officeDropzone" class="dropzone">
        <i class="fa-solid fa-file-zipper fa-2x" style="color:var(--accent-primary); margin-bottom:10px;"></i>
        <p style="font-weight:600;">Drop any .docx, .xlsx, .pptx, .odt, .ods, or .odp File Here</p>
        <p class="card-desc">Extracts docProps/core.xml, app.xml, custom properties &amp; embedded contacts</p>
        <input type="file" id="officeFileInput" accept=".docx,.xlsx,.pptx,.odt,.ods,.odp,.docm,.xlsm,.pptm" style="display:none;">
      </div>
      <div id="officeOutput"></div>
    </div>

    <!-- 4. Local Screenshot & Document OCR Engine (NEW v5.0) -->
    <div id="fpanel-ocr" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-eye" style="color:var(--accent-amber);"></i> Local Screenshot &amp; Document OCR Engine (Tesseract WASM)</div>
        <span class="badge badge-warning">Supports Ctrl+V Paste • Browser-Local</span>
      </div>
      <p class="card-desc">Drop or paste (<code>Ctrl + V</code>) screenshots of LinkedIn profiles, visiting cards, invoices, or scanned documents to extract text &amp; auto-detect emails, phones, and URLs locally.</p>
      <div class="form-row">
        <div class="form-group" style="max-width:220px;">
          <label class="form-label">OCR Language</label>
          <select id="ocrLangSelect" class="select">
            <option value="eng" selected>English (eng)</option>
            <option value="hin">Hindi / Devanagari (hin)</option>
            <option value="eng+hin">English + Hindi (eng+hin)</option>
          </select>
        </div>
        <div class="form-group" style="flex:1;">
          <label class="form-label">Status</label>
          <div id="ocrProgressBar" class="input" style="color:var(--text-secondary);">Waiting for image drop or Ctrl+V paste...</div>
        </div>
      </div>
      <div id="ocrDropzone" class="dropzone">
        <i class="fa-solid fa-expand fa-2x" style="color:var(--accent-amber); margin-bottom:10px;"></i>
        <p style="font-weight:600;">Drop an Image, Click to Browse, or Press Ctrl + V to Paste Screenshot</p>
        <input type="file" id="ocrFileInput" accept="image/*" style="display:none;">
      </div>
      <div id="ocrOutput"></div>
    </div>

    <!-- 5. Image ELA Tampering Lab, Strings & Reverse Image Hub (NEW v5.0) -->
    <div id="fpanel-ela" style="display:none; flex-direction:column; gap:18px;">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-wand-sparkles" style="color:var(--accent-rose);"></i> Image Tampering &amp; Error Level Analysis (ELA) Lab</div>
          <span class="badge badge-danger">FotoForensics-Style • Local Canvas</span>
        </div>
        <p class="card-desc">Detects photoshopped IDs, edited invoices, and spliced screenshots by re-compressing the image at a controlled JPEG level and amplifying pixel differences. Brighter anomalous patches indicate potential edits.</p>

        <div id="elaDropzone" class="dropzone" style="padding:20px;">
          <i class="fa-solid fa-magnifying-glass-plus fa-2x" style="color:var(--accent-rose); margin-bottom:8px;"></i>
          <p style="font-weight:600;">Drop a JPEG/PNG Image Here or Click to Inspect</p>
          <input type="file" id="elaFileInput" accept="image/*" style="display:none;">
        </div>

        <div id="elaControls" style="display:none; flex-direction:column; gap:14px;">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">JPEG Re-save Quality: <strong id="elaQualVal">90%</strong></label>
              <input type="range" id="elaQualityRange" min="50" max="98" value="90" style="width:100%;">
            </div>
            <div class="form-group">
              <label class="form-label">Error Scale (Amplification): <strong id="elaScaleVal">15x</strong></label>
              <input type="range" id="elaScaleRange" min="5" max="40" value="15" style="width:100%;">
            </div>
            <div class="form-group" style="max-width:190px;">
              <label class="form-label">Inspection Mode</label>
              <select id="elaModeSelect" class="select">
                <option value="ela">Error Level Analysis (ELA)</option>
                <option value="red">Red Channel Isolation</option>
                <option value="green">Green Channel Isolation</option>
                <option value="blue">Blue Channel Isolation</option>
                <option value="luma">High-Contrast Luminance</option>
              </select>
            </div>
            <button id="downloadElaBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-download"></i> Save ELA PNG</button>
          </div>

          <div class="grid-2" style="margin-bottom:0;">
            <div>
              <p class="form-label" style="margin-bottom:6px;">Original Image</p>
              <canvas id="elaOrigCanvas" style="width:100%; max-height:360px; object-fit:contain; background:#05070b; border:1px solid var(--border-subtle); border-radius:6px;"></canvas>
            </div>
            <div>
              <p class="form-label" style="margin-bottom:6px;">Forensic Analysis Output</p>
              <canvas id="elaDiffCanvas" style="width:100%; max-height:360px; object-fit:contain; background:#05070b; border:1px solid var(--border-subtle); border-radius:6px;"></canvas>
            </div>
          </div>

          <div>
            <p class="form-label" style="margin-bottom:6px;">Embedded ASCII Strings / Editing Software Signatures</p>
            <div id="elaStringsOut" class="code-box" style="max-height:170px; overflow-y:auto;"></div>
          </div>
        </div>
      </div>

      <!-- Visual Reverse Image Pivot Hub -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-images" style="color:var(--accent-cyan);"></i> Visual Reverse Image Search Pivot Hub</div>
          <span class="badge badge-cyan">Google Lens • Yandex • TinEye • Bing • PimEyes</span>
        </div>
        <p class="card-desc">Paste a direct image URL for instant 1-click reverse image lookups, or open any upload portal directly for local files.</p>
        <div class="form-row">
          <input type="text" id="revImgUrlInput" class="input" placeholder="https://example.com/photo.jpg" style="flex:1;">
          <button id="genRevImgPivotsBtn" class="btn btn-primary btn-sm">Generate URL Pivots</button>
        </div>
        <div id="revImgPivotsOut" style="display:flex; flex-wrap:wrap; gap:8px;">
          <a href="https://lens.google.com/" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Google Lens Upload</a>
          <a href="https://yandex.com/images/" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Yandex Images (Best for Faces/Places)</a>
          <a href="https://tineye.com/" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">TinEye Reverse Search</a>
          <a href="https://www.bing.com/visualsearch" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Bing Visual Search</a>
          <a href="https://pimeyes.com/" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">PimEyes Face Search</a>
        </div>
      </div>
    </div>

    <!-- 6. IOC Extractor & Mini-CyberChef -->
    <div id="fpanel-ioc" style="display:none; flex-direction:column; gap:18px;">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-filter" style="color:var(--accent-amber);"></i> Automated IOC Extractor &amp; Defanger</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="defangBtn" class="btn btn-secondary btn-sm">Defang [.]</button>
            <button id="refangBtn" class="btn btn-secondary btn-sm">Refang</button>
            <button id="extractIocBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-bolt"></i> Extract IOCs</button>
          </div>
        </div>
        <textarea id="iocRawInput" class="textarea" placeholder="Paste threat reports, chat logs, phishing emails, or server logs here..."></textarea>
        <div id="iocResultsOut"></div>
      </div>

      <div class="grid-2" style="margin-bottom:0;">
        <div class="card">
          <div class="card-header">
            <div class="card-title"><i class="fa-solid fa-code" style="color:var(--accent-purple);"></i> Encoder / Decoder (Base64, URL, Hex)</div>
          </div>
          <textarea id="chefInput" class="textarea" style="min-height:85px;" placeholder="Enter text, Base64, URL-encoded string, or Hex..."></textarea>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button class="btn btn-secondary btn-xs" data-chef="b64e">Base64 Encode</button>
            <button class="btn btn-secondary btn-xs" data-chef="b64d">Base64 Decode</button>
            <button class="btn btn-secondary btn-xs" data-chef="urle">URL Encode</button>
            <button class="btn btn-secondary btn-xs" data-chef="urld">URL Decode</button>
            <button class="btn btn-secondary btn-xs" data-chef="hexe">To Hex</button>
            <button class="btn btn-secondary btn-xs" data-chef="hexd">From Hex</button>
          </div>
          <div id="chefOutput" class="code-box" style="min-height:48px;">Output will appear here...</div>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="card-title"><i class="fa-solid fa-key" style="color:var(--accent-rose);"></i> JWT Token Inspector</div>
          </div>
          <textarea id="jwtInput" class="textarea" style="min-height:85px;" placeholder="Paste eyJhbGciOi... JWT token to decode Header & Payload"></textarea>
          <div>
            <button id="decodeJwtBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-unlock"></i> Decode JWT</button>
          </div>
          <div id="jwtOutput" class="code-box" style="min-height:48px;">Decoded JWT payload will appear here...</div>
        </div>
      </div>
    </div>

    <!-- 7. Local File Hasher -->
    <div id="fpanel-hasher" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-fingerprint" style="color:var(--accent-cyan);"></i> Cryptographic File Hasher (SHA-1 / SHA-256 / SHA-512)</div>
        <span class="badge badge-info">Web Crypto API • Local</span>
      </div>
      <p class="card-desc">Compute local forensic checksums for any suspicious document, binary, or attachment and pivot directly to VirusTotal.</p>
      <div id="hashDropzone" class="dropzone">
        <i class="fa-solid fa-file-shield fa-2x" style="color:var(--accent-cyan); margin-bottom:10px;"></i>
        <p style="font-weight:600;">Drop Any File Here or Click to Hash Locally</p>
        <input type="file" id="hashFileInput" style="display:none;">
      </div>
      <div id="hashOutput"></div>
    </div>
  `;

  // Tab switching
  let currentTab = 'headers';
  const fPanels = {
    headers: container.querySelector('#fpanel-headers'),
    exif: container.querySelector('#fpanel-exif'),
    office: container.querySelector('#fpanel-office'),
    ocr: container.querySelector('#fpanel-ocr'),
    ela: container.querySelector('#fpanel-ela'),
    ioc: container.querySelector('#fpanel-ioc'),
    hasher: container.querySelector('#fpanel-hasher')
  };

  function switchTab(tabId) {
    currentTab = tabId;
    container.querySelectorAll('#forensicsTabs .tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
    Object.entries(fPanels).forEach(([k, el]) => {
      el.style.display = k === tabId ? 'flex' : 'none';
    });
  }

  container.querySelectorAll('#forensicsTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  function wireDropzone(dropEl, inputEl, onFile) {
    dropEl.addEventListener('click', () => inputEl.click());
    dropEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropEl.classList.add('dragover');
    });
    dropEl.addEventListener('dragleave', () => dropEl.classList.remove('dragover'));
    dropEl.addEventListener('drop', (e) => {
      e.preventDefault();
      dropEl.classList.remove('dragover');
      if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]);
    });
    inputEl.addEventListener('change', (e) => {
      if (e.target.files[0]) onFile(e.target.files[0]);
    });
  }

  /* =========================================================
     1. EMAIL HEADER FORENSICS
     ========================================================= */
  let parsedExternalIPs = [];
  const analyzeHeaderBtn = container.querySelector('#analyzeHeaderBtn');
  const enrichHopsBtn = container.querySelector('#enrichHopsBtn');
  const headerOut = container.querySelector('#headerAnalysisOut');

  analyzeHeaderBtn.addEventListener('click', () => {
    const raw = container.querySelector('#rawHeaderInput').value;
    if (!raw.trim()) return showToast('Paste raw email headers first.', 'warning');

    const unfolded = raw.replace(/\r?\n[ \t]+/g, ' ');
    const lines = unfolded.split(/\r?\n/);

    const getHeader = (name) => {
      const re = new RegExp(`^${name}:\\s*(.+)$`, 'i');
      const match = lines.find((l) => re.test(l));
      return match ? match.replace(re, '$1').trim() : 'N/A';
    };

    const from = getHeader('From');
    const to = getHeader('To');
    const subject = getHeader('Subject');
    const date = getHeader('Date');
    const returnPath = getHeader('Return-Path');
    const authResults = lines.filter((l) => /^Authentication-Results:/i.test(l)).join(' | ') || 'Not present';
    const receivedLines = lines.filter((l) => /^Received:/i.test(l)).reverse();

    const extractVerdict = (mech) => {
      const m = authResults.match(new RegExp(`${mech}=(pass|fail|softfail|neutral|none|temperror|permerror)`, 'i'));
      return m ? m[1].toUpperCase() : 'UNKNOWN';
    };

    const spf = extractVerdict('spf');
    const dkim = extractVerdict('dkim');
    const dmarc = extractVerdict('dmarc');

    const ipRegex = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
    const hops = receivedLines.map((line, idx) => {
      const ips = [...new Set(line.match(ipRegex) || [])];
      const extIps = ips.filter((ip) => !isPrivateIP(ip));
      const tsMatch = line.match(/;\s*(.+)$/);
      return {
        hop: idx + 1,
        raw: line.replace(/^Received:\s*/i, ''),
        ips,
        extIps,
        timestamp: tsMatch ? tsMatch[1].trim() : 'Unknown'
      };
    });

    parsedExternalIPs = [...new Set(hops.flatMap((h) => h.extIps))];
    enrichHopsBtn.style.display = parsedExternalIPs.length ? 'inline-flex' : 'none';

    const vBadge = (v) =>
      v === 'PASS'
        ? `<span class="badge badge-success">${v}</span>`
        : v === 'UNKNOWN'
        ? `<span class="badge badge-info">${v}</span>`
        : `<span class="badge badge-danger">${v}</span>`;

    storage.addHistory('Header Forensics', from.slice(0, 40), `${hops.length} hops, SPF:${spf} DKIM:${dkim} DMARC:${dmarc}`);

    headerOut.innerHTML = `
      <div class="grid-3" style="margin-top:12px;">
        <div class="kpi-card" style="background:var(--bg-input);"><span class="kpi-label">SPF Verdict</span><div style="margin-top:4px;">${vBadge(spf)}</div></div>
        <div class="kpi-card" style="background:var(--bg-input);"><span class="kpi-label">DKIM Verdict</span><div style="margin-top:4px;">${vBadge(dkim)}</div></div>
        <div class="kpi-card" style="background:var(--bg-input);"><span class="kpi-label">DMARC Verdict</span><div style="margin-top:4px;">${vBadge(dmarc)}</div></div>
      </div>

      <div class="table-wrap" style="margin-bottom:14px;">
        <table class="data-table">
          <tbody>
            <tr><th style="width:150px;">From</th><td class="mono">${escapeHtml(from)}</td></tr>
            <tr><th>Return-Path</th><td class="mono">${escapeHtml(returnPath)}</td></tr>
            <tr><th>To</th><td class="mono">${escapeHtml(to)}</td></tr>
            <tr><th>Subject</th><td>${escapeHtml(subject)}</td></tr>
            <tr><th>Date</th><td class="mono">${escapeHtml(date)}</td></tr>
          </tbody>
        </table>
      </div>

      <p class="form-label" style="margin-bottom:6px;">Delivery Hop Trace (${hops.length} Hops — Origin to Recipient)</p>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Hop</th><th>External IP(s)</th><th>Timestamp</th><th>Received Chain</th></tr></thead>
          <tbody>
            ${hops
              .map(
                (h) => `
              <tr>
                <td><span class="badge badge-info">#${h.hop}</span></td>
                <td class="mono" style="font-size:12px;">${h.extIps.length ? escapeHtml(h.extIps.join(', ')) : '<span style="color:var(--text-muted);">Internal</span>'}</td>
                <td class="mono" style="font-size:11.5px;">${escapeHtml(h.timestamp)}</td>
                <td style="font-size:11.5px; color:var(--text-secondary); word-break:break-all;">${escapeHtml(h.raw)}</td>
              </tr>`
              )
              .join('') || '<tr><td colspan="4">No Received headers found.</td></tr>'}
          </tbody>
        </table>
      </div>
      <div id="hopEnrichOut" style="margin-top:12px;"></div>
    `;
  });

  enrichHopsBtn.addEventListener('click', async () => {
    if (!parsedExternalIPs.length) return;
    const out = headerOut.querySelector('#hopEnrichOut');
    enrichHopsBtn.disabled = true;
    out.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Enriching ${parsedExternalIPs.length} external hop IP(s) via GeoIP &amp; Shodan InternetDB...</p>`;

    const enriched = await Promise.all(
      parsedExternalIPs.slice(0, 6).map(async (ip) => {
        const [geo, shodan] = await Promise.all([
          apiManager.lookupIP(ip).catch(() => null),
          apiManager.fetchShodanInternetDB(ip).catch(() => null)
        ]);
        if (geo && geo.lat && geo.lon) {
          storage.addGeoPin({
            lat: geo.lat,
            lon: geo.lon,
            label: `Email Hop: ${ip}`,
            type: 'Email Hop',
            detail: `${geo.city}, ${geo.country} (${geo.asn})`
          });
        }
        return { ip, geo, shodan };
      })
    );

    out.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <p class="form-label">Enriched External Hop IPs (Auto-Plotted to Geo Map)</p>
        <button id="openMapFromHops" class="btn btn-secondary btn-xs"><i class="fa-solid fa-map"></i> View on Map</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>IP</th><th>Location</th><th>ASN / ISP</th><th>Shodan Ports</th></tr></thead>
          <tbody>
            ${enriched
              .map(
                (e) => `
              <tr>
                <td class="mono">${escapeHtml(e.ip)}</td>
                <td>${e.geo ? escapeHtml(`${e.geo.city}, ${e.geo.country}`) : 'Lookup failed'}</td>
                <td class="mono" style="font-size:12px;">${e.geo ? escapeHtml(`${e.geo.asn} ${e.geo.isp}`) : '—'}</td>
                <td class="mono" style="font-size:12px;">${e.shodan?.ports?.length ? e.shodan.ports.join(', ') : 'None'}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    out.querySelector('#openMapFromHops')?.addEventListener('click', () => pivotTo('intel-graph', { tab: 'map' }));
    enrichHopsBtn.disabled = false;
  });

  /* =========================================================
     2. LOCAL IMAGE EXIF & GPS EXTRACTOR
     ========================================================= */
  const exifOut = container.querySelector('#exifOutput');
  wireDropzone(container.querySelector('#exifDropzone'), container.querySelector('#exifFileInput'), async (file) => {
    if (typeof window.exifr === 'undefined') {
      exifOut.innerHTML = `<p style="color:var(--accent-rose);">exifr library unavailable offline.</p>`;
      return;
    }

    exifOut.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Parsing local image metadata for ${escapeHtml(file.name)}...</p>`;

    try {
      const [meta, gps] = await Promise.all([
        window.exifr.parse(file, true).catch(() => null),
        window.exifr.gps(file).catch(() => null)
      ]);

      storage.addHistory('EXIF Forensics', file.name, gps ? `GPS Found (${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)})` : 'Parsed metadata');

      if (!meta && !gps) {
        exifOut.innerHTML = `<div class="card" style="background:var(--bg-input);"><p class="card-desc">No EXIF/XMP/IPTC metadata found in <strong>${escapeHtml(file.name)}</strong> (metadata may have been stripped).</p></div>`;
        return;
      }

      const entries = Object.entries(meta || {}).filter(([, v]) => (v !== null && v !== undefined && typeof v !== 'object') || v instanceof Date);

      let gpsHtml = '';
      if (gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude)) {
        storage.addGeoPin({
          lat: gps.latitude,
          lon: gps.longitude,
          label: `Photo EXIF: ${file.name}`,
          type: 'EXIF GPS',
          detail: `${meta?.Make || ''} ${meta?.Model || ''}`.trim() || 'Camera GPS'
        });

        gpsHtml = `
          <div class="card" style="background:var(--bg-input); border-color:rgba(16,185,129,0.4); margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
              <div>
                <span class="badge badge-success">GPS COORDINATES FOUND</span>
                <div class="mono" style="margin-top:6px; font-size:14px;">Lat: ${gps.latitude.toFixed(6)}, Lon: ${gps.longitude.toFixed(6)}</div>
              </div>
              <div style="display:flex; gap:8px;">
                <button id="viewExifOnMap" class="btn btn-primary btn-sm"><i class="fa-solid fa-map-location-dot"></i> View &amp; Chronolocate on Map</button>
                <a href="https://www.google.com/maps?q=${gps.latitude},${gps.longitude}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Google Maps</a>
              </div>
            </div>
          </div>
        `;
      }

      exifOut.innerHTML = `
        ${gpsHtml}
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <strong class="mono">${escapeHtml(file.name)} (${(file.size / 1024).toFixed(1)} KB)</strong>
          <button id="exportExifJson" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> Export Metadata JSON</button>
        </div>
        <div class="table-wrap" style="max-height:360px; overflow-y:auto;">
          <table class="data-table">
            <thead><tr><th>Metadata Tag</th><th>Value</th></tr></thead>
            <tbody>
              ${entries
                .map(
                  ([k, v]) => `
                <tr>
                  <td class="mono" style="color:var(--accent-cyan); font-size:12px;">${escapeHtml(k)}</td>
                  <td class="mono" style="font-size:12px; word-break:break-all;">${escapeHtml(v instanceof Date ? v.toISOString() : v)}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      exifOut.querySelector('#viewExifOnMap')?.addEventListener('click', () => pivotTo('intel-graph', { tab: 'map' }));
      exifOut.querySelector('#exportExifJson')?.addEventListener('click', () => {
        exporter.toJSON({ file: file.name, gps, metadata: meta }, `${file.name}-exif.json`);
      });
    } catch (err) {
      exifOut.innerHTML = `<p style="color:var(--accent-rose);">${escapeHtml(err.message)}</p>`;
    }
  });

  /* =========================================================
     3. FOCA-STYLE OFFICE METADATA EXTRACTOR (NEW v5.0)
     ========================================================= */
  const officeOut = container.querySelector('#officeOutput');
  wireDropzone(container.querySelector('#officeDropzone'), container.querySelector('#officeFileInput'), async (file) => {
    if (typeof window.JSZip === 'undefined') {
      officeOut.innerHTML = `<p style="color:var(--accent-rose);">JSZip library unavailable offline.</p>`;
      return;
    }

    officeOut.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Unpacking ${escapeHtml(file.name)} locally...</p>`;
    try {
      const zip = await window.JSZip.loadAsync(file);
      const [coreXml, appXml, odfMetaXml] = await Promise.all([
        zip.file('docProps/core.xml')?.async('string') || Promise.resolve(''),
        zip.file('docProps/app.xml')?.async('string') || Promise.resolve(''),
        zip.file('meta.xml')?.async('string') || Promise.resolve('')
      ]);

      const metaMap = {
        ...extractXmlTagMap(coreXml),
        ...extractXmlTagMap(appXml),
        ...extractXmlTagMap(odfMetaXml)
      };

      // Scan document body XMLs for embedded emails & phone numbers
      let bodyText = '';
      const contentTargets = Object.keys(zip.files).filter((p) =>
        /^(word\/document\.xml|xl\/sharedStrings\.xml|ppt\/slides\/slide\d+\.xml|content\.xml)$/i.test(p)
      );
      for (const path of contentTargets.slice(0, 30)) {
        const xml = await zip.file(path).async('string');
        bodyText += ' ' + xml.replace(/<[^>]+>/g, ' ');
      }

      const emails = extractEmailsFromText(bodyText);
      const phones = extractPhonesFromText(bodyText);
      const entries = Object.entries(metaMap);

      storage.addHistory(
        'Office Metadata',
        file.name,
        `Author: ${metaMap.creator || 'Unknown'} • ${emails.length} email(s)`
      );

      officeOut.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin:8px 0;">
          <div>
            <strong class="mono">${escapeHtml(file.name)}</strong>
            <span class="badge badge-info" style="margin-left:6px;">${Object.keys(zip.files).length} internal XML/assets</span>
          </div>
          <div style="display:flex; gap:8px;">
            <button id="exportOfficeJson" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> JSON</button>
            <button id="saveOfficeCase" class="btn btn-primary btn-sm"><i class="fa-solid fa-bookmark"></i> Save Case</button>
          </div>
        </div>

        <div class="grid-2" style="margin-bottom:0;">
          <div class="table-wrap" style="max-height:340px; overflow-y:auto;">
            <table class="data-table">
              <thead><tr><th>Document Property</th><th>Extracted Value</th></tr></thead>
              <tbody>
                ${entries.length
                  ? entries
                      .map(
                        ([k, v]) => `
                      <tr>
                        <td class="mono" style="color:var(--accent-cyan); font-size:12px;">${escapeHtml(k)}</td>
                        <td class="mono" style="font-size:12px; word-break:break-all;">${escapeHtml(v)}</td>
                      </tr>`
                      )
                      .join('')
                  : '<tr><td colspan="2" style="text-align:center;">No standard XML metadata properties found.</td></tr>'}
              </tbody>
            </table>
          </div>

          <div class="card" style="background:var(--bg-input);">
            <div class="card-title" style="font-size:13.5px;">Embedded Contacts Inside Document Text</div>
            <div>
              <span class="form-label">Emails (${emails.length})</span>
              <div class="code-box" style="margin-top:4px; max-height:110px;">${escapeHtml(emails.join('\n') || 'None')}</div>
            </div>
            <div>
              <span class="form-label">Phone Numbers (${phones.length})</span>
              <div class="code-box" style="margin-top:4px; max-height:110px;">${escapeHtml(phones.join('\n') || 'None')}</div>
            </div>
          </div>
        </div>
      `;

      const reportObj = { file: file.name, metadata: metaMap, emails, phones };
      officeOut.querySelector('#exportOfficeJson')?.addEventListener('click', () => {
        exporter.toJSON(reportObj, `${file.name}-foca-metadata.json`);
      });
      officeOut.querySelector('#saveOfficeCase')?.addEventListener('click', () => {
        storage.saveCase({
          title: `Office Forensics: ${file.name}`,
          target: file.name,
          category: 'Forensics',
          severity: 'Low',
          notes: `Creator: ${metaMap.creator || 'N/A'} | Last Modified By: ${metaMap.lastModifiedBy || 'N/A'} | Company: ${metaMap.Company || 'N/A'} | App: ${metaMap.Application || 'N/A'}`,
          payload: reportObj
        });
        showToast('Saved document forensics to Casebook.', 'success');
      });
    } catch (err) {
      officeOut.innerHTML = `<p style="color:var(--accent-rose);">Failed to unpack document: ${escapeHtml(err.message)}</p>`;
    }
  });

  /* =========================================================
     4. LOCAL SCREENSHOT & DOCUMENT OCR (TESSERACT.JS — NEW v5.0)
     ========================================================= */
  const ocrOut = container.querySelector('#ocrOutput');
  const ocrProg = container.querySelector('#ocrProgressBar');

  async function runLocalOcr(file) {
    if (typeof window.Tesseract === 'undefined') {
      ocrProg.textContent = 'Tesseract.js CDN unavailable offline.';
      return;
    }

    const lang = container.querySelector('#ocrLangSelect').value;
    ocrProg.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Initializing Tesseract WASM (${lang})...`;
    ocrOut.innerHTML = '';

    try {
      const res = await window.Tesseract.recognize(file, lang, {
        logger: (m) => {
          if (m.status) {
            const pct = typeof m.progress === 'number' ? ` ${Math.round(m.progress * 100)}%` : '';
            ocrProg.textContent = `${m.status}${pct}`;
          }
        }
      });

      const text = (res.data?.text || '').trim();
      const conf = Math.round(res.data?.confidence || 0);
      const emails = extractEmailsFromText(text);
      const phones = extractPhonesFromText(text);
      const urls = [...new Set(text.match(/https?:\/\/[^\s"'<>]+/gi) || [])];

      ocrProg.textContent = `OCR Complete — Confidence: ${conf}% (${text.length} chars extracted)`;
      storage.addHistory('Local OCR', file.name || 'Pasted Screenshot', `${text.length} chars, ${emails.length} emails, ${phones.length} phones`);

      ocrOut.innerHTML = `
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin:10px 0;">
          <span class="badge badge-success">Confidence: ${conf}%</span>
          <span class="badge badge-info">Emails: ${emails.length}</span>
          <span class="badge badge-warning">Phones: ${phones.length}</span>
          <button id="copyOcrTextBtn" class="btn btn-secondary btn-xs"><i class="fa-solid fa-copy"></i> Copy Text</button>
          <button id="sendOcrToIocBtn" class="btn btn-primary btn-xs"><i class="fa-solid fa-filter"></i> Send to IOC Extractor</button>
        </div>
        <textarea id="ocrResultTextarea" class="textarea" style="min-height:170px;">${escapeHtml(text)}</textarea>
        ${
          emails.length || phones.length || urls.length
            ? `<div class="code-box" style="margin-top:8px;"><strong>Auto-Detected Indicators:</strong>\nEmails: ${escapeHtml(emails.join(', ') || 'None')}\nPhones: ${escapeHtml(phones.join(', ') || 'None')}\nURLs: ${escapeHtml(urls.join(', ') || 'None')}</div>`
            : ''
        }
      `;

      ocrOut.querySelector('#copyOcrTextBtn')?.addEventListener('click', async () => {
        await navigator.clipboard.writeText(text);
        showToast('OCR text copied to clipboard.', 'success');
      });

      ocrOut.querySelector('#sendOcrToIocBtn')?.addEventListener('click', () => {
        container.querySelector('#iocRawInput').value = text;
        switchTab('ioc');
        container.querySelector('#extractIocBtn').click();
      });
    } catch (err) {
      ocrProg.textContent = `OCR Error: ${err.message}`;
    }
  }

  wireDropzone(container.querySelector('#ocrDropzone'), container.querySelector('#ocrFileInput'), runLocalOcr);

  // Support Ctrl+V pasting a screenshot directly when on the OCR tab
  const onPasteHandler = (e) => {
    if (currentTab !== 'ocr' || !document.body.contains(container)) return;
    const items = e.clipboardData?.items || [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          showToast('Screenshot pasted! Running local OCR...', 'info');
          runLocalOcr(file);
          break;
        }
      }
    }
  };
  window.addEventListener('paste', onPasteHandler);

  /* =========================================================
     5. IMAGE ELA TAMPERING LAB, STRINGS & REVERSE IMAGE (NEW v5.0)
     ========================================================= */
  let elaLoadedImg = null;
  const elaControls = container.querySelector('#elaControls');
  const origCanvas = container.querySelector('#elaOrigCanvas');
  const diffCanvas = container.querySelector('#elaDiffCanvas');
  const qualRange = container.querySelector('#elaQualityRange');
  const scaleRange = container.querySelector('#elaScaleRange');
  const modeSel = container.querySelector('#elaModeSelect');

  function renderElaAnalysis() {
    if (!elaLoadedImg) return;
    const quality = Number(qualRange.value) / 100;
    const scale = Number(scaleRange.value);
    const mode = modeSel.value;

    container.querySelector('#elaQualVal').textContent = `${qualRange.value}%`;
    container.querySelector('#elaScaleVal').textContent = `${scale}x`;

    const maxW = 900;
    const ratio = elaLoadedImg.width > maxW ? maxW / elaLoadedImg.width : 1;
    const w = Math.max(1, Math.round(elaLoadedImg.width * ratio));
    const h = Math.max(1, Math.round(elaLoadedImg.height * ratio));

    origCanvas.width = w;
    origCanvas.height = h;
    diffCanvas.width = w;
    diffCanvas.height = h;

    const origCtx = origCanvas.getContext('2d', { willReadFrequently: true });
    const diffCtx = diffCanvas.getContext('2d', { willReadFrequently: true });

    origCtx.drawImage(elaLoadedImg, 0, 0, w, h);
    const origData = origCtx.getImageData(0, 0, w, h);

    if (mode !== 'ela') {
      const out = diffCtx.createImageData(w, h);
      const src = origData.data;
      const dst = out.data;
      for (let i = 0; i < src.length; i += 4) {
        if (mode === 'red') {
          dst[i] = src[i];
          dst[i + 1] = 0;
          dst[i + 2] = 0;
        } else if (mode === 'green') {
          dst[i] = 0;
          dst[i + 1] = src[i + 1];
          dst[i + 2] = 0;
        } else if (mode === 'blue') {
          dst[i] = 0;
          dst[i + 1] = 0;
          dst[i + 2] = src[i + 2];
        } else {
          const l = Math.min(255, Math.round((0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]) * 1.25));
          dst[i] = dst[i + 1] = dst[i + 2] = l;
        }
        dst[i + 3] = 255;
      }
      diffCtx.putImageData(out, 0, 0);
      return;
    }

    // Re-compress original canvas as JPEG at target quality and compute amplified RGB error diff
    const recompressedUrl = origCanvas.toDataURL('image/jpeg', quality);
    const recompImg = new Image();
    recompImg.onload = () => {
      const tmp = document.createElement('canvas');
      tmp.width = w;
      tmp.height = h;
      const tmpCtx = tmp.getContext('2d', { willReadFrequently: true });
      tmpCtx.drawImage(recompImg, 0, 0, w, h);
      const compData = tmpCtx.getImageData(0, 0, w, h);

      const out = diffCtx.createImageData(w, h);
      const a = origData.data;
      const b = compData.data;
      const d = out.data;

      for (let i = 0; i < a.length; i += 4) {
        d[i] = Math.min(255, Math.abs(a[i] - b[i]) * scale);
        d[i + 1] = Math.min(255, Math.abs(a[i + 1] - b[i + 1]) * scale);
        d[i + 2] = Math.min(255, Math.abs(a[i + 2] - b[i + 2]) * scale);
        d[i + 3] = 255;
      }
      diffCtx.putImageData(out, 0, 0);
    };
    recompImg.src = recompressedUrl;
  }

  wireDropzone(container.querySelector('#elaDropzone'), container.querySelector('#elaFileInput'), async (file) => {
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      elaLoadedImg = img;
      elaControls.style.display = 'flex';
      renderElaAnalysis();
      URL.revokeObjectURL(objUrl);
    };
    img.src = objUrl;

    // Extract embedded ASCII strings & software fingerprints from raw bytes
    const buf = new Uint8Array(await file.arrayBuffer());
    const slice = buf.slice(0, 260000);
    let ascii = '';
    for (let i = 0; i < slice.length; i++) {
      const c = slice[i];
      ascii += c >= 32 && c <= 126 ? String.fromCharCode(c) : '\n';
    }
    const strings = [...new Set(ascii.split('\n').map((s) => s.trim()).filter((s) => s.length >= 6))];
    const interesting = strings.filter((s) =>
      /adobe|photoshop|gimp|canva|lightroom|exif|icc_profile|xmp|c2pa|samsung|apple|iphone|android|whatsapp|http|@|software|creator/i.test(s)
    );
    const displayList = interesting.length ? interesting.slice(0, 45) : strings.slice(0, 35);

    container.querySelector('#elaStringsOut').textContent =
      displayList.length
        ? displayList.join('\n')
        : 'No readable ASCII software signatures found in image header bytes.';

    storage.addHistory('Image ELA Lab', file.name, `${interesting.length} signature string(s)`);
  });

  qualRange.addEventListener('input', renderElaAnalysis);
  scaleRange.addEventListener('input', renderElaAnalysis);
  modeSel.addEventListener('change', renderElaAnalysis);

  container.querySelector('#downloadElaBtn').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = diffCanvas.toDataURL('image/png');
    a.download = `ela-analysis-${Date.now()}.png`;
    a.click();
  });

  container.querySelector('#genRevImgPivotsBtn').addEventListener('click', () => {
    const url = container.querySelector('#revImgUrlInput').value.trim();
    if (!url) return showToast('Enter a direct image URL.', 'warning');
    const enc = encodeURIComponent(url);
    container.querySelector('#revImgPivotsOut').innerHTML = `
      <a href="https://lens.google.com/uploadbyurl?url=${enc}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Google Lens (URL)</a>
      <a href="https://yandex.com/images/search?rpt=imageview&url=${enc}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Yandex Reverse (URL)</a>
      <a href="https://tineye.com/search?url=${enc}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">TinEye (URL)</a>
      <a href="https://www.bing.com/images/search?view=detailv2&iss=sbi&q=imgurl:${enc}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Bing Visual (URL)</a>
      <a href="https://pimeyes.com/" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">PimEyes Face Portal</a>
    `;
  });

  /* =========================================================
     6. IOC EXTRACTOR, DEFANGER & MINI-CYBERCHEF
     ========================================================= */
  const iocInput = container.querySelector('#iocRawInput');
  const iocOut = container.querySelector('#iocResultsOut');

  container.querySelector('#defangBtn').addEventListener('click', () => {
    iocInput.value = iocInput.value
      .replace(/https?:\/\//gi, (m) => m.replace(/http/i, 'hxxp'))
      .replace(/\./g, '[.]')
      .replace(/@/g, '[@]');
    showToast('Indicators defanged safely.', 'success');
  });

  container.querySelector('#refangBtn').addEventListener('click', () => {
    iocInput.value = iocInput.value
      .replace(/hxxps?:\/\//gi, (m) => m.replace(/hxxp/i, 'http'))
      .replace(/\[\.\]/g, '.')
      .replace(/\[@\]/g, '@');
    showToast('Indicators refanged.', 'info');
  });

  container.querySelector('#extractIocBtn').addEventListener('click', () => {
    const clean = iocInput.value
      .replace(/hxxps?:\/\//gi, (m) => m.replace(/hxxp/i, 'http'))
      .replace(/\[\.\]/g, '.')
      .replace(/\[@\]/g, '@');

    if (!clean.trim()) return showToast('Paste text to extract IOCs.', 'warning');

    const uniq = (arr) => [...new Set(arr || [])];
    const iocs = {
      IPv4: uniq(clean.match(/\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g)),
      Emails: uniq(clean.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g)),
      URLs: uniq(clean.match(/https?:\/\/[^\s"'<>]+/gi)),
      CVEs: uniq(clean.match(/CVE-\d{4}-\d{4,7}/gi)),
      SHA256: uniq(clean.match(/\b[a-fA-F0-9]{64}\b/g)),
      MD5: uniq(clean.match(/\b[a-fA-F0-9]{32}\b/g)),
      BTC_ETH: uniq([
        ...(clean.match(/\b0x[a-fA-F0-9]{40}\b/g) || []),
        ...(clean.match(/\b(?:bc1|[13])[a-zA-HJ-NP-Z0-9]{25,39}\b/g) || [])
      ])
    };

    const total = Object.values(iocs).reduce((s, a) => s + a.length, 0);
    storage.addHistory('IOC Extractor', `${total} IOCs`, Object.entries(iocs).filter(([, a]) => a.length).map(([k, a]) => `${k}:${a.length}`).join(', '));

    iocOut.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin:10px 0;">
        <span class="badge badge-success">${total} Unique Indicators Extracted</span>
        <button id="exportIocXlsx" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> Export XLSX</button>
      </div>
      <div class="grid-3" style="margin-bottom:0;">
        ${Object.entries(iocs)
          .map(
            ([type, list]) => `
          <div class="card" style="background:var(--bg-input); padding:14px;">
            <div class="card-title" style="font-size:13px;">${type} (${list.length})</div>
            ${
              list.length
                ? `<div style="max-height:150px; overflow-y:auto; display:flex; flex-direction:column; gap:4px;">${list
                    .map((item) => `<span class="mono" style="font-size:11.5px; word-break:break-all;">${escapeHtml(item)}</span>`)
                    .join('')}</div>`
                : `<span class="card-desc">None</span>`
            }
          </div>`
          )
          .join('')}
      </div>
    `;

    iocOut.querySelector('#exportIocXlsx')?.addEventListener('click', () => {
      const rows = Object.entries(iocs).flatMap(([Type, list]) => list.map((Indicator) => ({ Type, Indicator })));
      if (!rows.length) return showToast('No IOCs to export.', 'info');
      exporter.toXLSX(rows, 'IOCs', 'extracted-iocs.xlsx');
    });
  });

  // Mini-CyberChef operations
  const chefInput = container.querySelector('#chefInput');
  const chefOut = container.querySelector('#chefOutput');

  container.querySelectorAll('[data-chef]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = chefInput.value;
      const op = btn.dataset.chef;
      try {
        if (op === 'b64e') chefOut.textContent = btoa(unescape(encodeURIComponent(val)));
        else if (op === 'b64d') chefOut.textContent = decodeURIComponent(escape(atob(val.trim())));
        else if (op === 'urle') chefOut.textContent = encodeURIComponent(val);
        else if (op === 'urld') chefOut.textContent = decodeURIComponent(val);
        else if (op === 'hexe')
          chefOut.textContent = [...new TextEncoder().encode(val)]
            .map((b) => b.toString(16).padStart(2, '0'))
            .join(' ');
        else if (op === 'hexd') {
          const hex = val.replace(/[^0-9a-fA-F]/g, '');
          const bytes = new Uint8Array(hex.match(/.{1,2}/g).map((b) => parseInt(b, 16)));
          chefOut.textContent = new TextDecoder().decode(bytes);
        }
      } catch (err) {
        chefOut.textContent = `Decode Error: ${err.message}`;
      }
    });
  });

  // JWT Inspector
  container.querySelector('#decodeJwtBtn').addEventListener('click', () => {
    const token = container.querySelector('#jwtInput').value.trim();
    const out = container.querySelector('#jwtOutput');
    try {
      const parts = token.split('.');
      if (parts.length < 2) throw new Error('Invalid JWT format (expected header.payload.signature)');
      const b64Decode = (s) => JSON.parse(atob(s.replace(/-/g, '+').replace(/_/g, '/')));
      const header = b64Decode(parts[0]);
      const payload = b64Decode(parts[1]);
      if (payload.exp) payload._expReadable = new Date(payload.exp * 1000).toISOString();
      if (payload.iat) payload._iatReadable = new Date(payload.iat * 1000).toISOString();
      out.textContent = JSON.stringify({ header, payload }, null, 2);
    } catch (err) {
      out.textContent = `JWT Error: ${err.message}`;
    }
  });

  /* =========================================================
     7. LOCAL FILE HASHER
     ========================================================= */
  const hashOut = container.querySelector('#hashOutput');
  wireDropzone(container.querySelector('#hashDropzone'), container.querySelector('#hashFileInput'), async (file) => {
    hashOut.innerHTML = `<p class="card-desc"><i class="fa-solid fa-circle-notch fa-spin"></i> Computing cryptographic hashes locally...</p>`;
    try {
      const h = await cryptoUtils.hashFile(file);
      storage.addHistory('File Hasher', h.name, `SHA256: ${h.sha256.slice(0, 16)}...`);

      hashOut.innerHTML = `
        <div class="table-wrap" style="margin-top:10px;">
          <table class="data-table">
            <tbody>
              <tr><th style="width:130px;">File Name</th><td class="mono">${escapeHtml(h.name)} (${(h.size / 1024).toFixed(2)} KB)</td></tr>
              <tr><th>MIME Type</th><td class="mono">${escapeHtml(h.type)}</td></tr>
              <tr><th>SHA-1</th><td class="mono" style="font-size:12px; word-break:break-all;">${h.sha1}</td></tr>
              <tr><th>SHA-256</th><td class="mono" style="font-size:12px; word-break:break-all; color:var(--accent-emerald);">${h.sha256}</td></tr>
              <tr><th>SHA-512</th><td class="mono" style="font-size:11.5px; word-break:break-all;">${h.sha512}</td></tr>
            </tbody>
          </table>
        </div>
        <div style="display:flex; gap:8px; margin-top:10px; flex-wrap:wrap;">
          <a href="https://www.virustotal.com/gui/file/${h.sha256}" target="_blank" rel="noopener" class="btn btn-danger btn-sm"><i class="fa-solid fa-shield-virus"></i> Check SHA-256 on VirusTotal</a>
          <a href="https://bazaar.abuse.ch/browse.php?search=sha256%3A${h.sha256}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">MalwareBazaar Lookup</a>
          <button id="copySha256Btn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-copy"></i> Copy SHA-256</button>
        </div>
      `;

      hashOut.querySelector('#copySha256Btn')?.addEventListener('click', async () => {
        await navigator.clipboard.writeText(h.sha256);
        showToast('SHA-256 copied to clipboard.', 'success');
      });
    } catch (err) {
      hashOut.innerHTML = `<p style="color:var(--accent-rose);">${escapeHtml(err.message)}</p>`;
    }
  });
}