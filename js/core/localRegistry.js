/**
 * Local Bulk Government & Leaks Registry Engine (IndexedDB v6.0)
 * - Streams large CSV, JSON, or NDJSON files in chunks to avoid browser memory spikes
 * - Persists datasets locally in IndexedDB (works on both localhost & GitHub Pages)
 * - Auto-normalizes common fields across MCA RoC, ICIJ Offshore Leaks, OpenSanctions,
 *   UK Companies House, and OpenOwnership datasets for fast unified search
 */

const DB_NAME = 'GopalIntelGovVaultV6';
const DB_VERSION = 1;
const STORE_DATASETS = 'datasets';
const STORE_RECORDS = 'records';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_DATASETS)) {
        db.createObjectStore(STORE_DATASETS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_RECORDS)) {
        const recStore = db.createObjectStore(STORE_RECORDS, { keyPath: 'uid', autoIncrement: true });
        recStore.createIndex('datasetId', 'datasetId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB unavailable'));
  });
}

/**
 * RFC 4180-compliant single CSV line parser (handles quoted commas & escaped quotes)
 */
function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Normalizes any government/leaks record into unified searchable columns
 */
function normalizeRecord(rawObj, datasetId, datasetType) {
  const getAny = (keys) => {
    for (const k of Object.keys(rawObj)) {
      const kl = k.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (keys.includes(kl) && rawObj[k] !== undefined && rawObj[k] !== null && String(rawObj[k]).trim() !== '') {
        return String(rawObj[k]).trim();
      }
    }
    return '';
  };

  const name =
    getAny(['companyname', 'name', 'legalname', 'entityname', 'caption', 'officername', 'corporatename', 'title']) ||
    Object.values(rawObj).find((v) => typeof v === 'string' && v.trim().length > 2) ||
    'Unnamed Record';

  const idCode = getAny([
    'cin', 'companynumber', 'lei', 'nodeid', 'id', 'din', 'pan', 'gstin', 'regno', 'registrationnumber', 'cik'
  ]);

  const status = getAny([
    'companystatus', 'status', 'companycategory', 'schema', 'datasets', 'sourceid', 'entitystatus'
  ]);

  const location = getAny([
    'registeredofficeaddress', 'address', 'countries', 'jurisdiction', 'jurisdictiondescription',
    'state', 'roc', 'regaddressposttown', 'country', 'city'
  ]);

  const searchBlob = Object.values(rawObj)
    .filter((v) => v !== null && v !== undefined)
    .map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v)))
    .join(' | ')
    .toLowerCase();

  return {
    datasetId,
    datasetType,
    name: String(name).slice(0, 220),
    idCode: String(idCode).slice(0, 80),
    status: String(status).slice(0, 120),
    location: String(location).slice(0, 260),
    searchBlob: searchBlob.slice(0, 2000),
    raw: rawObj
  };
}

async function insertBatch(db, records) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_RECORDS], 'readwrite');
    const store = tx.objectStore(STORE_RECORDS);
    for (const rec of records) {
      store.add(rec);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Batch write failed'));
  });
}

export const localRegistry = {
  async listDatasets() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_DATASETS], 'readonly');
      const req = tx.objectStore(STORE_DATASETS).getAll();
      req.onsuccess = () => resolve((req.result || []).sort((a, b) => b.importedAt.localeCompare(a.importedAt)));
      req.onerror = () => reject(req.error);
    });
  },

  async importFile(file, datasetType = 'MCA RoC CSV', onProgress) {
    const db = await openDB();
    const datasetId = 'DS-' + Date.now().toString(36).toUpperCase();
    const isJson = /\.jsonl?$|\.ndjson$/i.test(file.name);
    let totalRows = 0;

    if (isJson) {
      if (onProgress) onProgress(`Reading ${file.name}...`);
      const text = await file.text();
      const trimmed = text.trim();
      let items = [];

      if (trimmed.startsWith('[')) {
        items = JSON.parse(trimmed);
      } else {
        // NDJSON / JSONL (OpenSanctions / OpenOwnership BODS format)
        items = trimmed
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l) => {
            try {
              return JSON.parse(l);
            } catch {
              return null;
            }
          })
          .filter(Boolean);
      }

      const batchSize = 1500;
      for (let i = 0; i < items.length; i += batchSize) {
        const chunk = items.slice(i, i + batchSize).map((obj) => normalizeRecord(obj, datasetId, datasetType));
        await insertBatch(db, chunk);
        totalRows += chunk.length;
        if (onProgress) onProgress(`Indexed ${totalRows.toLocaleString()} / ${items.length.toLocaleString()} records...`);
      }
    } else {
      // Streaming CSV Reader (handles large 50MB–250MB government CSVs cleanly)
      const reader = file.stream().getReader();
      const decoder = new TextDecoder('utf-8');
      let leftover = '';
      let headers = null;
      let batch = [];
      let bytesRead = 0;
      const BATCH_SIZE = 1500;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytesRead += value.byteLength;
        const text = leftover + decoder.decode(value, { stream: true });
        const lines = text.split(/\r?\n/);
        leftover = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          const cols = parseCsvLine(line);
          if (!headers) {
            headers = cols.map((h, idx) => h.replace(/^\uFEFF/, '') || `col_${idx}`);
            continue;
          }
          const obj = {};
          for (let c = 0; c < headers.length; c++) {
            if (cols[c] !== undefined && cols[c] !== '') obj[headers[c]] = cols[c];
          }
          batch.push(normalizeRecord(obj, datasetId, datasetType));
          if (batch.length >= BATCH_SIZE) {
            await insertBatch(db, batch);
            totalRows += batch.length;
            batch = [];
            const pct = Math.min(99, Math.round((bytesRead / file.size) * 100));
            if (onProgress) onProgress(`Streaming CSV (${pct}%) — Indexed ${totalRows.toLocaleString()} rows...`);
          }
        }
      }

      if (leftover.trim() && headers) {
        const cols = parseCsvLine(leftover);
        const obj = {};
        for (let c = 0; c < headers.length; c++) {
          if (cols[c] !== undefined && cols[c] !== '') obj[headers[c]] = cols[c];
        }
        batch.push(normalizeRecord(obj, datasetId, datasetType));
      }

      if (batch.length) {
        await insertBatch(db, batch);
        totalRows += batch.length;
      }
    }

    const meta = {
      id: datasetId,
      fileName: file.name,
      datasetType,
      sizeBytes: file.size,
      rowCount: totalRows,
      importedAt: new Date().toISOString()
    };

    await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_DATASETS], 'readwrite');
      tx.objectStore(STORE_DATASETS).put(meta);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return meta;
  },

  async search(query, datasetIdFilter = '', limit = 80) {
    const db = await openDB();
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (!tokens.length) return [];

    return new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_RECORDS], 'readonly');
      const store = tx.objectStore(STORE_RECORDS);
      const source = datasetIdFilter ? store.index('datasetId').openCursor(IDBKeyRange.only(datasetIdFilter)) : store.openCursor();
      const matches = [];

      source.onsuccess = (e) => {
        const cursor = e.target.result;
        if (!cursor || matches.length >= limit) {
          resolve(matches);
          return;
        }
        const rec = cursor.value;
        if (tokens.every((tok) => rec.searchBlob.includes(tok))) {
          matches.push(rec);
        }
        cursor.continue();
      };
      source.onerror = () => reject(source.error);
    });
  },

  async deleteDataset(datasetId) {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_DATASETS, STORE_RECORDS], 'readwrite');
      tx.objectStore(STORE_DATASETS).delete(datasetId);
      const idx = tx.objectStore(STORE_RECORDS).index('datasetId');
      const cursorReq = idx.openCursor(IDBKeyRange.only(datasetId));
      cursorReq.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async clearAll() {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_DATASETS, STORE_RECORDS], 'readwrite');
      tx.objectStore(STORE_DATASETS).clear();
      tx.objectStore(STORE_RECORDS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
};