import { apiManager } from '../core/apiManager.js';
import { storage } from '../core/storage.js';
import { showToast } from '../core/router.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const INDIAN_STATE_CODES = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman & Diu (Old)',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh (Old)',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
  '99': 'Centre Jurisdiction'
};

const PAN_HOLDER_TYPES = {
  P: 'Individual / Person',
  C: 'Company (Corporate)',
  H: 'Hindu Undivided Family (HUF)',
  F: 'Partnership Firm / LLP',
  A: 'Association of Persons (AOP)',
  T: 'Trust',
  B: 'Body of Individuals (BOI)',
  L: 'Local Authority',
  J: 'Artificial Juridical Person',
  G: 'Government'
};

const CIN_OWNERSHIP_TYPES = {
  PTC: 'Private Limited Company',
  PLC: 'Public Limited Company',
  OPC: 'One Person Company (OPC)',
  FTC: 'Foreign Company Subsidiary / Branch',
  NPL: 'Section 8 Non-Profit Company',
  GOI: 'Government of India Company',
  SGC: 'State Government Company',
  ULL: 'Public Limited Liability Company',
  ULT: 'Private Unlimited Company',
  GAP: 'General Association Public'
};

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function verifyGstinChecksum(gstin) {
  let factor = 2;
  let sum = 0;
  const base = gstin.slice(0, 14);
  for (let i = base.length - 1; i >= 0; i--) {
    const codePoint = GSTIN_CHARS.indexOf(base[i]);
    if (codePoint === -1) return false;
    let addend = factor * codePoint;
    factor = factor === 2 ? 1 : 2;
    addend = Math.floor(addend / 36) + (addend % 36);
    sum += addend;
  }
  const remainder = sum % 36;
  const checkCodePoint = (36 - remainder) % 36;
  return GSTIN_CHARS[checkCodePoint] === gstin[14];
}

function decodeGSTIN(raw) {
  const gstin = raw.trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) {
    throw new Error('Invalid GSTIN structure. Expected 15 characters (e.g., 24AABCU9603R1ZM).');
  }
  const stateCode = gstin.slice(0, 2);
  const pan = gstin.slice(2, 12);
  const entityChar = pan[3];
  const regIndex = gstin[12];
  const checksumValid = verifyGstinChecksum(gstin);

  return {
    gstin,
    checksumValid,
    stateCode,
    stateName: INDIAN_STATE_CODES[stateCode] || 'Unknown State Code',
    embeddedPan: pan,
    entityType: PAN_HOLDER_TYPES[entityChar] || `Code (${entityChar})`,
    nameInitial: pan[4],
    registrationNumber: regIndex
  };
}

function decodePAN(raw) {
  const pan = raw.trim().toUpperCase();
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
    throw new Error('Invalid PAN format. Expected 10 characters (e.g., AABCU9603R).');
  }
  const typeChar = pan[3];
  return {
    pan,
    holderCategory: PAN_HOLDER_TYPES[typeChar] || `Unknown (${typeChar})`,
    surnameOrEntityInitial: pan[4],
    serialDigits: pan.slice(5, 9),
    checkAlpha: pan[9]
  };
}

function decodeCIN(raw) {
  const cin = raw.trim().toUpperCase();
  if (!/^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/.test(cin)) {
    throw new Error('Invalid CIN format. Expected 21 characters (e.g., L17110MH1973PLC019786).');
  }
  const listingFlag = cin[0];
  const nicCode = cin.slice(1, 6);
  const stateAbbr = cin.slice(6, 8);
  const year = cin.slice(8, 12);
  const ownershipCode = cin.slice(12, 15);
  const rocRegNo = cin.slice(15, 21);

  return {
    cin,
    listingStatus: listingFlag === 'L' ? 'Listed on Stock Exchange' : 'Unlisted Company',
    nicCode,
    stateAbbr,
    incorporationYear: year,
    ownershipCode,
    companyClass: CIN_OWNERSHIP_TYPES[ownershipCode] || ownershipCode,
    rocRegNo
  };
}

export function renderIndiaIntel(container) {
  container.innerHTML = `
    <div class="grid-2">
      <!-- 1. GSTIN Structural Validator & Decoder -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-file-invoice" style="color:var(--accent-cyan);"></i> GSTIN Checksum Validator &amp; Decoder</div>
          <span class="badge badge-cyan">Mod-36 Offline + Pivots</span>
        </div>
        <p class="card-desc">Verify the 15-digit GSTIN check digit mathematically, extract the embedded 10-digit PAN, state jurisdiction, and entity type.</p>
        <div class="form-row">
          <input type="text" id="gstinInput" class="input mono" maxlength="15" placeholder="e.g., 24AABCU9603R1ZM" style="flex:1; text-transform:uppercase;">
          <button id="decodeGstinBtn" class="btn btn-primary"><i class="fa-solid fa-magnifying-glass"></i> Decode GSTIN</button>
        </div>
        <div id="gstinOutput"></div>
      </div>

      <!-- 2. Corporate CIN (MCA) Decoder -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-building-columns" style="color:var(--accent-amber);"></i> MCA Corporate CIN Decoder</div>
          <span class="badge badge-warning">21-Digit Structure</span>
        </div>
        <p class="card-desc">Decode any 21-character Indian Corporate Identification Number (CIN) into listing status, incorporation year, state, NIC industry code, and ROC number.</p>
        <div class="form-row">
          <input type="text" id="cinInput" class="input mono" maxlength="21" placeholder="e.g., L17110MH1973PLC019786" style="flex:1; text-transform:uppercase;">
          <button id="decodeCinBtn" class="btn btn-primary"><i class="fa-solid fa-landmark"></i> Decode CIN</button>
        </div>
        <div id="cinOutput"></div>
      </div>

      <!-- 3. Live Indian Bank IFSC Lookup -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-building-flag" style="color:var(--accent-emerald);"></i> Live RBI IFSC Bank Branch Lookup</div>
          <span class="badge badge-success">Free Live API</span>
        </div>
        <p class="card-desc">Fetch verified bank name, branch address, MICR code, district, state, and UPI/NEFT/RTGS/IMPS support for any 11-character IFSC code.</p>
        <div class="form-row">
          <input type="text" id="ifscInput" class="input mono" maxlength="11" placeholder="e.g., SBIN0000300 or HDFC0000001" style="flex:1; text-transform:uppercase;">
          <button id="lookupIfscBtn" class="btn btn-primary"><i class="fa-solid fa-search-dollar"></i> Lookup IFSC</button>
        </div>
        <div id="ifscOutput"></div>
      </div>

      <!-- 4. PAN Structure Analyzer -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-id-card" style="color:var(--accent-purple);"></i> PAN Card Structure Analyzer</div>
          <span class="badge badge-purple">Offline Entity Decoder</span>
        </div>
        <p class="card-desc">Validate any 10-character Permanent Account Number (PAN) and identify holder category (Individual, Company, Trust, LLP, Govt).</p>
        <div class="form-row">
          <input type="text" id="panInput" class="input mono" maxlength="10" placeholder="e.g., AABCU9603R" style="flex:1; text-transform:uppercase;">
          <button id="decodePanBtn" class="btn btn-primary"><i class="fa-solid fa-check"></i> Analyze PAN</button>
        </div>
        <div id="panOutput"></div>
      </div>
    </div>
  `;

  // 1. GSTIN Decoder
  const runGstin = () => {
    const out = container.querySelector('#gstinOutput');
    try {
      const d = decodeGSTIN(container.querySelector('#gstinInput').value);
      storage.addHistory('GSTIN Decode', d.gstin, `${d.stateName} • PAN: ${d.embeddedPan}`);

      out.innerHTML = `
        <div class="table-wrap" style="margin-top:8px;">
          <table class="data-table">
            <tbody>
              <tr>
                <th style="width:155px;">Checksum</th>
                <td>${d.checksumValid ? '<span class="badge badge-success">VALID MOD-36 CHECKSUM</span>' : '<span class="badge badge-danger">INVALID CHECK DIGIT</span>'}</td>
              </tr>
              <tr><th>State / UT</th><td><strong>${escapeHtml(d.stateName)}</strong> (Code ${d.stateCode})</td></tr>
              <tr><th>Embedded PAN</th><td class="mono" style="color:var(--accent-cyan);">${escapeHtml(d.embeddedPan)}</td></tr>
              <tr><th>Entity Category</th><td>${escapeHtml(d.entityType)}</td></tr>
              <tr><th>Name 5th Char</th><td class="mono">${escapeHtml(d.nameInitial)} (Registration #${escapeHtml(d.registrationNumber)})</td></tr>
            </tbody>
          </table>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
          <a href="https://www.google.com/search?q=${encodeURIComponent(`"${d.gstin}"`)}" target="_blank" rel="noopener" class="pivot-chip"><i class="fa-brands fa-google"></i> Search GSTIN</a>
          <a href="https://www.google.com/search?q=${encodeURIComponent(`"${d.embeddedPan}"`)}" target="_blank" rel="noopener" class="pivot-chip"><i class="fa-solid fa-id-card"></i> Search Embedded PAN</a>
          <a href="https://www.google.com/search?q=${encodeURIComponent(`(site:zaubacorp.com OR site:tofler.in OR site:mastersindia.co) "${d.gstin}"`)}" target="_blank" rel="noopener" class="pivot-chip"><i class="fa-solid fa-building"></i> Corporate Directories</a>
          <button id="saveGstinCase" class="btn btn-secondary btn-xs"><i class="fa-solid fa-bookmark"></i> Save Case</button>
        </div>
      `;

      out.querySelector('#saveGstinCase')?.addEventListener('click', () => {
        storage.saveCase({
          title: `GSTIN Intel: ${d.gstin}`,
          target: d.gstin,
          category: 'India Corporate & ID',
          severity: 'Low',
          notes: `State: ${d.stateName} | Embedded PAN: ${d.embeddedPan} | Type: ${d.entityType} | Checksum Valid: ${d.checksumValid}`,
          payload: d
        });
        showToast('Saved GSTIN analysis to Casebook.', 'success');
      });
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  };
  container.querySelector('#decodeGstinBtn').addEventListener('click', runGstin);
  container.querySelector('#gstinInput').addEventListener('keypress', (e) => e.key === 'Enter' && runGstin());

  // 2. CIN Decoder
  const runCin = () => {
    const out = container.querySelector('#cinOutput');
    try {
      const d = decodeCIN(container.querySelector('#cinInput').value);
      storage.addHistory('CIN Decode', d.cin, `${d.companyClass} (${d.stateAbbr}, ${d.incorporationYear})`);

      out.innerHTML = `
        <div class="table-wrap" style="margin-top:8px;">
          <table class="data-table">
            <tbody>
              <tr><th style="width:155px;">Listing Status</th><td><span class="badge ${d.listingStatus.startsWith('Listed') ? 'badge-success' : 'badge-info'}">${escapeHtml(d.listingStatus)}</span></td></tr>
              <tr><th>Company Class</th><td><strong>${escapeHtml(d.companyClass)}</strong> (${escapeHtml(d.ownershipCode)})</td></tr>
              <tr><th>Incorporation Year</th><td class="mono">${escapeHtml(d.incorporationYear)}</td></tr>
              <tr><th>State / ROC Reg</th><td class="mono">${escapeHtml(d.stateAbbr)} — Reg #${escapeHtml(d.rocRegNo)}</td></tr>
              <tr><th>NIC Industry Code</th><td class="mono">${escapeHtml(d.nicCode)}</td></tr>
            </tbody>
          </table>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
          <a href="https://www.google.com/search?q=${encodeURIComponent(`site:zaubacorp.com "${d.cin}"`)}" target="_blank" rel="noopener" class="pivot-chip">ZaubaCorp</a>
          <a href="https://www.google.com/search?q=${encodeURIComponent(`site:tofler.in "${d.cin}"`)}" target="_blank" rel="noopener" class="pivot-chip">Tofler</a>
          <a href="https://www.google.com/search?q=${encodeURIComponent(`site:mca.gov.in "${d.cin}"`)}" target="_blank" rel="noopener" class="pivot-chip">MCA Filings</a>
          <button id="saveCinCase" class="btn btn-secondary btn-xs"><i class="fa-solid fa-bookmark"></i> Save Case</button>
        </div>
      `;

      out.querySelector('#saveCinCase')?.addEventListener('click', () => {
        storage.saveCase({
          title: `MCA CIN Intel: ${d.cin}`,
          target: d.cin,
          category: 'India Corporate & ID',
          severity: 'Low',
          notes: `${d.companyClass} | State: ${d.stateAbbr} | Year: ${d.incorporationYear} | NIC: ${d.nicCode}`,
          payload: d
        });
        showToast('Saved CIN analysis to Casebook.', 'success');
      });
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  };
  container.querySelector('#decodeCinBtn').addEventListener('click', runCin);
  container.querySelector('#cinInput').addEventListener('keypress', (e) => e.key === 'Enter' && runCin());

  // 3. IFSC Lookup
  const runIfsc = async () => {
    const out = container.querySelector('#ifscOutput');
    const code = container.querySelector('#ifscInput').value.trim();
    out.innerHTML = `<p class="card-desc" style="margin-top:8px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Querying RBI IFSC directory...</p>`;

    try {
      const b = await apiManager.lookupIFSC(code);
      storage.addHistory('IFSC Lookup', b.IFSC, `${b.BANK} — ${b.BRANCH}, ${b.CITY}`);

      const rails = ['UPI', 'IMPS', 'NEFT', 'RTGS']
        .filter((k) => b[k])
        .map((k) => `<span class="badge badge-success" style="margin-right:4px;">${k}</span>`)
        .join('');

      out.innerHTML = `
        <div class="table-wrap" style="margin-top:8px;">
          <table class="data-table">
            <tbody>
              <tr><th style="width:140px;">Bank / Branch</th><td><strong>${escapeHtml(b.BANK)}</strong> — ${escapeHtml(b.BRANCH)}</td></tr>
              <tr><th>IFSC / MICR</th><td class="mono">${escapeHtml(b.IFSC)} ${b.MICR ? `• MICR: ${escapeHtml(b.MICR)}` : ''}</td></tr>
              <tr><th>City / State</th><td>${escapeHtml(b.CITY)}, ${escapeHtml(b.DISTRICT)}, ${escapeHtml(b.STATE)}</td></tr>
              <tr><th>Address</th><td style="font-size:12px; color:var(--text-secondary);">${escapeHtml(b.ADDRESS)}</td></tr>
              <tr><th>Payment Rails</th><td>${rails || 'Standard'}</td></tr>
            </tbody>
          </table>
        </div>
        <div style="margin-top:8px;">
          <button id="saveIfscCase" class="btn btn-secondary btn-xs"><i class="fa-solid fa-bookmark"></i> Save Branch Info</button>
        </div>
      `;

      out.querySelector('#saveIfscCase')?.addEventListener('click', () => {
        storage.saveCase({
          title: `Bank IFSC: ${b.IFSC} (${b.BANK})`,
          target: b.IFSC,
          category: 'India Corporate & ID',
          severity: 'Low',
          notes: `${b.BANK} - ${b.BRANCH}, ${b.CITY}, ${b.STATE} | Address: ${b.ADDRESS}`,
          payload: b
        });
        showToast('Saved IFSC details to Casebook.', 'success');
      });
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  };
  container.querySelector('#lookupIfscBtn').addEventListener('click', runIfsc);
  container.querySelector('#ifscInput').addEventListener('keypress', (e) => e.key === 'Enter' && runIfsc());

  // 4. PAN Analyzer
  const runPan = () => {
    const out = container.querySelector('#panOutput');
    try {
      const d = decodePAN(container.querySelector('#panInput').value);
      storage.addHistory('PAN Analyze', d.pan, d.holderCategory);

      out.innerHTML = `
        <div class="table-wrap" style="margin-top:8px;">
          <table class="data-table">
            <tbody>
              <tr><th style="width:155px;">Structure</th><td><span class="badge badge-success">VALID 10-CHAR PAN</span></td></tr>
              <tr><th>Holder Category</th><td><strong>${escapeHtml(d.holderCategory)}</strong></td></tr>
              <tr><th>Surname / Name Init</th><td class="mono">${escapeHtml(d.surnameOrEntityInitial)}</td></tr>
              <tr><th>Sequential Digits</th><td class="mono">${escapeHtml(d.serialDigits)} (Check: ${escapeHtml(d.checkAlpha)})</td></tr>
            </tbody>
          </table>
        </div>
        <div style="display:flex; gap:8px; margin-top:8px;">
          <a href="https://www.google.com/search?q=${encodeURIComponent(`"${d.pan}"`)}" target="_blank" rel="noopener" class="pivot-chip"><i class="fa-brands fa-google"></i> Search PAN Mentions</a>
        </div>
      `;
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose); margin-top:8px;">${escapeHtml(err.message)}</p>`;
    }
  };
  container.querySelector('#decodePanBtn').addEventListener('click', runPan);
  container.querySelector('#panInput').addEventListener('keypress', (e) => e.key === 'Enter' && runPan());
}