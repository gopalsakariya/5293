/**
 * LocalStorage Persistence Engine v3.0
 * Manages Scan History, Investigation Cases (with severity/status), KPI Metrics,
 * Custom API Key Vault overrides, Entity Link Graph data, and GeoMap Pins.
 */

const KEYS = {
  HISTORY: 'gopal_osint_history_v1',
  CASES: 'gopal_osint_cases_v1',
  STATS: 'gopal_osint_stats_v1',
  CUSTOM_VAULT: 'gopal_osint_custom_vault_v3',
  GRAPH: 'gopal_osint_graph_v3',
  GEO_PINS: 'gopal_osint_geopins_v3'
};

const DEFAULT_STATS = {
  totalScans: 0,
  emailsVerified: 0,
  domainsAnalyzed: 0,
  dorksLaunched: 0,
  breachesChecked: 0,
  auditsRun: 0,
  ipsAnalyzed: 0
};

export const storage = {
  /* --- KPI Stats --- */
  getStats() {
    try {
      return { ...DEFAULT_STATS, ...(JSON.parse(localStorage.getItem(KEYS.STATS)) || {}) };
    } catch {
      return { ...DEFAULT_STATS };
    }
  },

  incrementStat(field, amount = 1) {
    const stats = this.getStats();
    stats.totalScans += amount;
    if (field && stats[field] !== undefined) {
      stats[field] += amount;
    }
    localStorage.setItem(KEYS.STATS, JSON.stringify(stats));
    return stats;
  },

  /* --- Audit History --- */
  getHistory() {
    try {
      return JSON.parse(localStorage.getItem(KEYS.HISTORY)) || [];
    } catch {
      return [];
    }
  },

  addHistory(moduleName, target, summary) {
    const history = this.getHistory();
    history.unshift({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toISOString(),
      module: moduleName,
      target,
      summary
    });
    localStorage.setItem(KEYS.HISTORY, JSON.stringify(history.slice(0, 200)));
  },

  clearHistory() {
    localStorage.removeItem(KEYS.HISTORY);
  },

  /* --- Investigation Cases --- */
  getCases() {
    try {
      return (JSON.parse(localStorage.getItem(KEYS.CASES)) || []).map((c) => ({
        severity: 'Medium',
        status: 'Open',
        ...c
      }));
    } catch {
      return [];
    }
  },

  saveCase({ title, target, category, severity = 'Medium', status = 'Open', notes = '', payload = null }) {
    const cases = this.getCases();
    const newCase = {
      id: 'CASE-' + Date.now().toString(36).toUpperCase(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      title: title || target,
      target: target || 'N/A',
      category: category || 'General OSINT',
      severity,
      status,
      notes,
      payload
    };
    cases.unshift(newCase);
    localStorage.setItem(KEYS.CASES, JSON.stringify(cases));
    return newCase;
  },

  updateCase(id, updates) {
    const cases = this.getCases().map((c) =>
      c.id === id ? { ...c, ...updates, updatedAt: new Date().toISOString() } : c
    );
    localStorage.setItem(KEYS.CASES, JSON.stringify(cases));
  },

  updateCaseNotes(id, notes) {
    this.updateCase(id, { notes });
  },

  deleteCase(id) {
    const filtered = this.getCases().filter((c) => c.id !== id);
    localStorage.setItem(KEYS.CASES, JSON.stringify(filtered));
  },

  /* --- Custom API Vault Overrides --- */
  getCustomVault() {
    try {
      return JSON.parse(localStorage.getItem(KEYS.CUSTOM_VAULT)) || {};
    } catch {
      return {};
    }
  },

  saveCustomVault(vaultObj) {
    localStorage.setItem(KEYS.CUSTOM_VAULT, JSON.stringify(vaultObj));
  },

  resetCustomVault() {
    localStorage.removeItem(KEYS.CUSTOM_VAULT);
  },

  /* --- Entity Link Graph Store --- */
  getGraphData() {
    try {
      return JSON.parse(localStorage.getItem(KEYS.GRAPH)) || { nodes: [], edges: [] };
    } catch {
      return { nodes: [], edges: [] };
    }
  },

  addGraphEntity(id, label, type = 'domain', meta = {}) {
    const graph = this.getGraphData();
    const cleanId = String(id).trim();
    if (!cleanId) return;
    if (!graph.nodes.some((n) => n.id === cleanId)) {
      graph.nodes.push({ id: cleanId, label: label || cleanId, type, meta });
      localStorage.setItem(KEYS.GRAPH, JSON.stringify(graph));
    }
  },

  addGraphLink(source, target, label = 'linked') {
    const graph = this.getGraphData();
    const s = String(source).trim();
    const t = String(target).trim();
    if (!s || !t || s === t) return;
    const edgeId = `${s}__${label}__${t}`;
    if (!graph.edges.some((e) => e.id === edgeId)) {
      graph.edges.push({ id: edgeId, source: s, target: t, label });
      localStorage.setItem(KEYS.GRAPH, JSON.stringify(graph));
    }
  },

  clearGraph() {
    localStorage.removeItem(KEYS.GRAPH);
  },

  /* --- Geospatial Map Pins Store --- */
  getGeoPins() {
    try {
      return JSON.parse(localStorage.getItem(KEYS.GEO_PINS)) || [];
    } catch {
      return [];
    }
  },

  addGeoPin({ lat, lon, label, type = 'IP', detail = '' }) {
    const numLat = Number(lat);
    const numLon = Number(lon);
    if (!Number.isFinite(numLat) || !Number.isFinite(numLon)) return;
    const pins = this.getGeoPins();
    const exists = pins.some(
      (p) => p.label === label && Math.abs(p.lat - numLat) < 0.0001 && Math.abs(p.lon - numLon) < 0.0001
    );
    if (!exists) {
      pins.unshift({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        lat: numLat,
        lon: numLon,
        label,
        type,
        detail,
        addedAt: new Date().toISOString()
      });
      localStorage.setItem(KEYS.GEO_PINS, JSON.stringify(pins.slice(0, 150)));
    }
  },

  clearGeoPins() {
    localStorage.removeItem(KEYS.GEO_PINS);
  },

  /* --- Full Workspace Backup & Restore --- */
  exportWorkspace() {
    return {
      version: '3.0.0',
      exportedAt: new Date().toISOString(),
      stats: this.getStats(),
      cases: this.getCases(),
      history: this.getHistory(),
      customVault: this.getCustomVault(),
      graph: this.getGraphData(),
      geoPins: this.getGeoPins()
    };
  },

  importWorkspace(data) {
    if (!data || typeof data !== 'object') throw new Error('Invalid workspace backup format.');
    if (data.stats) localStorage.setItem(KEYS.STATS, JSON.stringify(data.stats));
    if (Array.isArray(data.cases)) localStorage.setItem(KEYS.CASES, JSON.stringify(data.cases));
    if (Array.isArray(data.history)) localStorage.setItem(KEYS.HISTORY, JSON.stringify(data.history));
    if (data.customVault) localStorage.setItem(KEYS.CUSTOM_VAULT, JSON.stringify(data.customVault));
    if (data.graph) localStorage.setItem(KEYS.GRAPH, JSON.stringify(data.graph));
    if (Array.isArray(data.geoPins)) localStorage.setItem(KEYS.GEO_PINS, JSON.stringify(data.geoPins));
  }
};