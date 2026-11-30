import { storage } from '../core/storage.js';
import { exporter } from '../core/export.js';
import { showToast } from '../core/router.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const REGION_NAMES = new Intl.DisplayNames(['en'], { type: 'region' });

function getRegionLabel(code) {
  if (!code) return 'Unknown';
  try {
    return `${REGION_NAMES.of(code)} (${code})`;
  } catch {
    return code;
  }
}

function buildDorkFormats(parsed) {
  const e164 = parsed.number; // +919876543210
  const nationalDigits = parsed.nationalNumber; // 9876543210
  const intlFormatted = parsed.formatInternational(); // +91 98765 43210
  const natFormatted = parsed.formatNational(); // 098765 43210
  const hyphen10 =
    nationalDigits.length === 10
      ? `${nationalDigits.slice(0, 3)}-${nationalDigits.slice(3, 6)}-${nationalDigits.slice(6)}`
      : null;

  const variants = [...new Set([e164, intlFormatted, natFormatted, nationalDigits, hyphen10].filter(Boolean))];
  return {
    variants,
    combinedDork: variants.map((v) => `"${v}"`).join(' OR ')
  };
}

function parseSingleNumber(rawInput, defaultCountry = 'IN') {
  const lib = window.libphonenumber;
  if (!lib || typeof lib.parsePhoneNumberFromString !== 'function') {
    throw new Error('libphonenumber-js CDN is unavailable offline.');
  }

  const cleaned = rawInput.trim();
  const parsed = lib.parsePhoneNumberFromString(cleaned, defaultCountry);
  if (!parsed) {
    throw new Error(`Could not parse "${cleaned}" as a phone number.`);
  }

  const lineType = typeof parsed.getType === 'function' ? parsed.getType() : null;
  const dorks = buildDorkFormats(parsed);

  return {
    input: cleaned,
    valid: parsed.isValid(),
    possible: parsed.isPossible(),
    country: parsed.country || defaultCountry,
    countryName: getRegionLabel(parsed.country || defaultCountry),
    callingCode: `+${parsed.countryCallingCode}`,
    nationalNumber: parsed.nationalNumber,
    e164: parsed.number,
    international: parsed.formatInternational(),
    national: parsed.formatNational(),
    rfc3966: parsed.getURI(),
    lineType: lineType || (parsed.nationalNumber.length === 10 && /^[6-9]/.test(parsed.nationalNumber) && parsed.country === 'IN' ? 'MOBILE' : 'STANDARD / UNSPECIFIED'),
    variants: dorks.variants,
    combinedDork: dorks.combinedDork
  };
}

export function renderPhoneIntel(container, params = null) {
  let lastParsed = null;
  let bulkResults = [];

  container.innerHTML = `
    <div class="tabs" id="phoneTabs">
      <button class="tab-btn active" data-tab="single"><i class="fa-solid fa-mobile-screen-button"></i> Single Number Intel</button>
      <button class="tab-btn" data-tab="bulk"><i class="fa-solid fa-table-list"></i> Bulk Telecom Parser</button>
    </div>

    <!-- 1. Single Number Panel -->
    <div id="phoneSinglePanel" class="card">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-phone-volume" style="color:var(--accent-cyan);"></i> Phone &amp; Telecom OSINT Parser</div>
        <span class="badge badge-success">Offline libphonenumber-js + Dork Pivots</span>
      </div>
      <p class="card-desc">Validate any Indian or international phone number, generate E.164/RFC3966 formats, and launch 1-click messaging &amp; multi-format Google Dork pivots.</p>
      <div class="form-row">
        <div class="form-group" style="flex:2;">
          <label class="form-label">Phone Number</label>
          <input type="text" id="phoneInput" class="input" placeholder="e.g., +91 98765 43210 or 9876543210">
        </div>
        <div class="form-group" style="max-width:210px;">
          <label class="form-label">Default Country (if no +code)</label>
          <select id="phoneCountrySelect" class="select">
            <option value="IN" selected>India (+91)</option>
            <option value="US">United States (+1)</option>
            <option value="GB">United Kingdom (+44)</option>
            <option value="AE">UAE (+971)</option>
            <option value="SG">Singapore (+65)</option>
            <option value="AU">Australia (+61)</option>
            <option value="CA">Canada (+1)</option>
            <option value="DE">Germany (+49)</option>
            <option value="FR">France (+33)</option>
            <option value="RU">Russia (+7)</option>
          </select>
        </div>
        <button id="analyzePhoneBtn" class="btn btn-primary"><i class="fa-solid fa-magnifying-glass"></i> Analyze</button>
      </div>
      <div id="phoneSingleOutput"></div>
    </div>

    <!-- 2. Bulk Phone Parser Panel -->
    <div id="phoneBulkPanel" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-layer-group" style="color:var(--accent-purple);"></i> Bulk Phone Number Normalizer &amp; Validator</div>
        <div style="display:flex; gap:8px;">
          <button id="exportPhoneBulkXlsx" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-excel"></i> Export XLSX</button>
          <button id="exportPhoneBulkCsv" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-csv"></i> CSV</button>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group" style="flex:3;">
          <label class="form-label">Paste Numbers (one per line or comma-separated)</label>
          <textarea id="phoneBulkInput" class="textarea" placeholder="+91 98200 12345&#10;+1 415 555 2671&#10;9876543210"></textarea>
        </div>
        <div class="form-group" style="max-width:200px;">
          <label class="form-label">Fallback Country</label>
          <select id="phoneBulkCountry" class="select">
            <option value="IN" selected>India (+91)</option>
            <option value="US">United States (+1)</option>
            <option value="GB">United Kingdom (+44)</option>
            <option value="AE">UAE (+971)</option>
          </select>
          <button id="runPhoneBulkBtn" class="btn btn-primary" style="margin-top:10px;"><i class="fa-solid fa-play"></i> Parse All</button>
        </div>
      </div>
      <div class="table-wrap" style="max-height:360px; overflow-y:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Input</th>
              <th>Status</th>
              <th>Country</th>
              <th>E.164 Format</th>
              <th>International</th>
              <th>Quick Pivot</th>
            </tr>
          </thead>
          <tbody id="phoneBulkBody">
            <tr><td colspan="6" style="text-align:center; color:var(--text-muted);">No batch numbers parsed yet.</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  // Tab switching
  const singlePanel = container.querySelector('#phoneSinglePanel');
  const bulkPanel = container.querySelector('#phoneBulkPanel');
  container.querySelectorAll('#phoneTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('#phoneTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      const isSingle = btn.dataset.tab === 'single';
      singlePanel.style.display = isSingle ? 'flex' : 'none';
      bulkPanel.style.display = isSingle ? 'none' : 'flex';
    });
  });

  // Single Parser
  const phoneInput = container.querySelector('#phoneInput');
  const countrySel = container.querySelector('#phoneCountrySelect');
  const singleOut = container.querySelector('#phoneSingleOutput');

  function runSinglePhone() {
    const raw = phoneInput.value.trim();
    if (!raw) return showToast('Enter a phone number.', 'warning');

    try {
      const r = parseSingleNumber(raw, countrySel.value);
      lastParsed = r;
      storage.incrementStat('totalScans');
      storage.addHistory('Phone Intel', r.e164, `${r.countryName} • ${r.valid ? 'Valid' : 'Invalid'}`);

      const waDigits = r.e164.replace(/\D/g, '');
      const googleAllUrl = `https://www.google.com/search?q=${encodeURIComponent(r.combinedDork)}`;
      const socialDorkUrl = `https://www.google.com/search?q=${encodeURIComponent(
        `(site:facebook.com OR site:linkedin.com OR site:instagram.com OR site:x.com) (${r.combinedDork})`
      )}`;
      const docDorkUrl = `https://www.google.com/search?q=${encodeURIComponent(
        `(filetype:pdf OR filetype:xls OR filetype:xlsx OR filetype:csv) (${r.combinedDork})`
      )}`;
      const truecallerDork = `https://www.google.com/search?q=${encodeURIComponent(`site:truecaller.com "${r.nationalNumber}" OR "${r.e164}"`)}`;

      singleOut.innerHTML = `
        <div class="grid-2" style="margin-top:12px; margin-bottom:0;">
          <div class="table-wrap">
            <table class="data-table">
              <tbody>
                <tr>
                  <th style="width:150px;">Validity</th>
                  <td>
                    ${r.valid ? '<span class="badge badge-success">VALID NUMBER</span>' : '<span class="badge badge-danger">INVALID NUMBER</span>'}
                    ${r.possible ? '<span class="badge badge-info" style="margin-left:6px;">POSSIBLE LENGTH</span>' : ''}
                  </td>
                </tr>
                <tr><th>Country / Region</th><td>${escapeHtml(r.countryName)} (${escapeHtml(r.callingCode)})</td></tr>
                <tr><th>E.164 Standard</th><td class="mono" style="color:var(--accent-cyan);">${escapeHtml(r.e164)}</td></tr>
                <tr><th>International</th><td class="mono">${escapeHtml(r.international)}</td></tr>
                <tr><th>National Format</th><td class="mono">${escapeHtml(r.national)}</td></tr>
                <tr><th>RFC 3966 URI</th><td class="mono">${escapeHtml(r.rfc3966)}</td></tr>
                <tr><th>Line Classification</th><td><span class="badge badge-purple">${escapeHtml(r.lineType)}</span></td></tr>
              </tbody>
            </table>
          </div>

          <div class="card" style="background:var(--bg-input);">
            <div class="card-title" style="font-size:13.5px;"><i class="fa-solid fa-bolt" style="color:var(--accent-amber);"></i> 1-Click Messaging &amp; OSINT Pivots</div>
            <div style="display:flex; flex-wrap:wrap; gap:8px;">
              <a href="https://wa.me/${waDigits}" target="_blank" rel="noopener" class="btn btn-success btn-sm"><i class="fa-brands fa-whatsapp"></i> WhatsApp Check</a>
              <a href="https://t.me/+${waDigits}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm"><i class="fa-brands fa-telegram"></i> Telegram Link</a>
              <a href="${googleAllUrl}" target="_blank" rel="noopener" class="btn btn-primary btn-sm"><i class="fa-brands fa-google"></i> Multi-Format Dork</a>
              <a href="${socialDorkUrl}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm"><i class="fa-solid fa-share-nodes"></i> Social Media Mentions</a>
              <a href="${docDorkUrl}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm"><i class="fa-solid fa-file-lines"></i> Leaked Docs/Sheets</a>
              <a href="${truecallerDork}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm"><i class="fa-solid fa-address-book"></i> Directory Dork</a>
            </div>

            <div style="margin-top:8px;">
              <span class="form-label">Auto-Generated Multi-Format Dork</span>
              <div class="code-box" style="margin-top:4px;">${escapeHtml(r.combinedDork)}</div>
            </div>

            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px;">
              <button id="copyPhoneDork" class="btn btn-secondary btn-xs"><i class="fa-solid fa-copy"></i> Copy Dork</button>
              <button id="pushPhoneGraph" class="btn btn-secondary btn-xs"><i class="fa-solid fa-diagram-project"></i> Add to Graph</button>
              <button id="savePhoneCase" class="btn btn-primary btn-xs"><i class="fa-solid fa-bookmark"></i> Save Case</button>
            </div>
          </div>
        </div>
      `;

      singleOut.querySelector('#copyPhoneDork')?.addEventListener('click', async () => {
        await navigator.clipboard.writeText(r.combinedDork);
        showToast('Multi-format phone dork copied.', 'success');
      });

      singleOut.querySelector('#pushPhoneGraph')?.addEventListener('click', () => {
        storage.addGraphEntity(r.e164, r.international, 'phone');
        showToast('Phone entity added to Link Graph.', 'success');
      });

      singleOut.querySelector('#savePhoneCase')?.addEventListener('click', () => {
        storage.saveCase({
          title: `Phone Intel: ${r.international}`,
          target: r.e164,
          category: 'Phone & Telecom',
          severity: 'Low',
          notes: `Country: ${r.countryName} | Valid: ${r.valid} | Type: ${r.lineType}`,
          payload: lastParsed
        });
        showToast('Saved phone intelligence to Casebook.', 'success');
      });
    } catch (err) {
      singleOut.innerHTML = `<p style="color:var(--accent-rose); margin-top:10px;"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(err.message)}</p>`;
    }
  }

  container.querySelector('#analyzePhoneBtn').addEventListener('click', runSinglePhone);
  phoneInput.addEventListener('keypress', (e) => e.key === 'Enter' && runSinglePhone());

  // Bulk Parser
  const bulkBody = container.querySelector('#phoneBulkBody');
  container.querySelector('#runPhoneBulkBtn').addEventListener('click', () => {
    const raw = container.querySelector('#phoneBulkInput').value;
    const defCountry = container.querySelector('#phoneBulkCountry').value;
    const lines = [...new Set(raw.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean))];
    if (!lines.length) return showToast('Paste at least one phone number.', 'warning');

    bulkResults = lines.map((line) => {
      try {
        return parseSingleNumber(line, defCountry);
      } catch {
        return {
          input: line,
          valid: false,
          countryName: 'Unrecognized',
          e164: '—',
          international: '—',
          lineType: 'ERROR'
        };
      }
    });

    storage.addHistory('Bulk Phone', `${lines.length} numbers`, `${bulkResults.filter((r) => r.valid).length} valid`);

    bulkBody.innerHTML = bulkResults
      .map((r) => {
        const wa = r.e164 !== '—' ? r.e164.replace(/\D/g, '') : '';
        return `
          <tr>
            <td class="mono" style="font-size:12px;">${escapeHtml(r.input)}</td>
            <td>${r.valid ? '<span class="badge badge-success">VALID</span>' : '<span class="badge badge-danger">INVALID</span>'}</td>
            <td>${escapeHtml(r.countryName)}</td>
            <td class="mono" style="color:var(--accent-cyan); font-size:12px;">${escapeHtml(r.e164)}</td>
            <td class="mono" style="font-size:12px;">${escapeHtml(r.international)}</td>
            <td>
              ${
                wa
                  ? `<a href="https://wa.me/${wa}" target="_blank" rel="noopener" class="pivot-chip"><i class="fa-brands fa-whatsapp"></i> WA</a>`
                  : '—'
              }
            </td>
          </tr>
        `;
      })
      .join('');
    showToast(`Parsed ${bulkResults.length} phone numbers.`, 'success');
  });

  container.querySelector('#exportPhoneBulkXlsx').addEventListener('click', () => {
    if (!bulkResults.length) return showToast('No parsed phone numbers to export.', 'info');
    exporter.toXLSX(
      bulkResults.map((r) => ({
        Input: r.input,
        Valid: r.valid ? 'Yes' : 'No',
        Country: r.countryName,
        E164: r.e164,
        International: r.international,
        Type: r.lineType
      })),
      'Phones',
      'bulk-phone-intel.xlsx'
    );
  });

  container.querySelector('#exportPhoneBulkCsv').addEventListener('click', () => {
    if (!bulkResults.length) return showToast('No parsed phone numbers to export.', 'info');
    exporter.toCSV(
      bulkResults.map((r) => ({
        Input: r.input,
        Valid: r.valid ? 'Yes' : 'No',
        Country: r.countryName,
        E164: r.e164,
        International: r.international
      })),
      'bulk-phone-intel.csv'
    );
  });

  // Handle cross-module pivot params
  if (params?.phone) {
    phoneInput.value = params.phone;
    if (params.autoRun) runSinglePhone();
  }
}