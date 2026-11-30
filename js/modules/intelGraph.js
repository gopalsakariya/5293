import { apiManager } from '../core/apiManager.js';
import { storage } from '../core/storage.js';
import { exporter } from '../core/export.js';
import { localBridge } from '../core/localBridge.js';
import { MACHINES, getTransformsForType } from '../core/transformEngine.js';
import { showToast, pivotTo } from '../core/router.js';

const NODE_COLORS = {
  domain: '#06b6d4',
  ip: '#3b82f6',
  email: '#10b981',
  subdomain: '#8b5cf6',
  breach: '#f43f5e',
  cve: '#f59e0b',
  phone: '#ec4899',
  company: '#14b8a6',
  person: '#a855f7',
  username: '#6366f1',
  crypto: '#eab308',
  asn: '#0ea5e9',
  location: '#22c55e',
  entity: '#94a3b8'
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function offsetLatLon(lat, lon, bearingDeg, distMeters) {
  const rad = (bearingDeg * Math.PI) / 180;
  const dLat = (distMeters * Math.cos(rad)) / 111320;
  const dLon = (distMeters * Math.sin(rad)) / (111320 * Math.cos((lat * Math.PI) / 180));
  return [lat + dLat, lon + dLon];
}

function compassDirection(deg) {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round(((deg % 360) / 22.5)) % 16];
}

function ensureDarkOsmStyle() {
  if (document.getElementById('gopal-dark-osm-style')) return;
  const style = document.createElement('style');
  style.id = 'gopal-dark-osm-style';
  style.textContent = `
    .leaflet-tile-pane .dark-osm-tiles {
      filter: invert(100%) hue-rotate(180deg) brightness(92%) contrast(90%) saturate(85%);
    }
    .leaflet-control-layers {
      background: #111622 !important;
      color: #e2e8f0 !important;
      border: 1px solid rgba(148, 163, 184, 0.25) !important;
      border-radius: 8px !important;
    }
    .leaflet-control-layers-separator {
      border-top-color: rgba(148, 163, 184, 0.2) !important;
    }
  `;
  document.head.appendChild(style);
}

export function renderIntelGraph(container, params = null) {
  let cy = null;
  let map = null;
  let pinsLayer = null;
  let overpassLayer = null;
  let sunLayer = null;
  let activeTab = params?.tab === 'map' ? 'map' : 'graph';

  const nowLocal = new Date();
  const defaultDate = nowLocal.toISOString().slice(0, 10);
  const defaultTime = `${String(nowLocal.getHours()).padStart(2, '0')}:${String(nowLocal.getMinutes()).padStart(2, '0')}`;

  ensureDarkOsmStyle();

  const entityTypeOptions = Object.keys(NODE_COLORS)
    .map((t) => `<option value="${t}">${t.charAt(0).toUpperCase() + t.slice(1)}</option>`)
    .join('');

  container.innerHTML = `
    <div class="tabs" id="visualTabs">
      <button class="tab-btn ${activeTab === 'graph' ? 'active' : ''}" data-tab="graph">
        <i class="fa-solid fa-diagram-project"></i> Maltego Transform Graph &amp; Machines
      </button>
      <button class="tab-btn ${activeTab === 'map' ? 'active' : ''}" data-tab="map">
        <i class="fa-solid fa-map-location-dot"></i> Geospatial Map, Overpass &amp; SunCalc Chronolocation
      </button>
    </div>

    <!-- 1. Maltego Transform & Machine Workbench Panel -->
    <div id="panel-graph" style="display:${activeTab === 'graph' ? 'flex' : 'none'}; flex-direction:column; gap:16px;">

      <!-- Automated Maltego Machines Bar -->
      <div class="card" style="border-color: rgba(6, 182, 212, 0.35);">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-gears" style="color:var(--accent-amber);"></i> Automated Maltego Machines (Multi-Hop Macros)</div>
          <span class="badge badge-warning">5 Built-In Machines • Browser-Native</span>
        </div>
        <div class="form-row">
          <div class="form-group" style="flex:1.4;">
            <label class="form-label">Select Machine</label>
            <select id="machineSelect" class="select">
              ${MACHINES.map((m) => `<option value="${m.id}">${escapeHtml(m.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="flex:2;">
            <label class="form-label">Seed Entity</label>
            <input type="text" id="machineSeedInput" class="input mono" placeholder="${escapeHtml(MACHINES[0].placeholder)}">
          </div>
          <button id="runMachineBtn" class="btn btn-primary"><i class="fa-solid fa-play"></i> Run Machine</button>
        </div>
        <div id="machineDescText" class="card-desc">${escapeHtml(MACHINES[0].desc)}</div>
        <div id="machineLogOut" class="code-box" style="display:none; max-height:130px; overflow-y:auto;"></div>
      </div>

      <!-- Main Graph Card -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-share-nodes" style="color:var(--accent-cyan);"></i> Interactive Entity Link Graph (<span id="graphStatsBadge">0 nodes • 0 links</span>)</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <select id="graphLayoutSelect" class="select" style="width:140px; padding:6px 10px;">
              <option value="cose">Force-Directed</option>
              <option value="breadthfirst">Hierarchy</option>
              <option value="circle">Circular</option>
              <option value="grid">Grid</option>
            </select>
            <button id="fitGraphBtn" class="btn btn-secondary btn-sm" title="Fit to Screen"><i class="fa-solid fa-expand"></i></button>
            <button id="syncCasesToGraphBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-arrows-rotate"></i> Sync Casebook</button>
            <button id="exportGraphPngBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-image"></i> PNG</button>
            <button id="exportGraphJsonBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> JSON</button>
            <button id="clearGraphBtn" class="btn btn-danger btn-sm"><i class="fa-solid fa-trash"></i> Clear</button>
          </div>
        </div>

        <!-- Manual Node & Link Creator -->
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Source Entity</label>
            <input type="text" id="gSrcInput" class="input" placeholder="e.g., razorpay.com or Infosys">
          </div>
          <div class="form-group" style="max-width:130px;">
            <label class="form-label">Source Type</label>
            <select id="gSrcType" class="select">${entityTypeOptions}</select>
          </div>
          <div class="form-group" style="max-width:135px;">
            <label class="form-label">Relationship</label>
            <input type="text" id="gRelInput" class="input" value="LINKED_TO">
          </div>
          <div class="form-group">
            <label class="form-label">Target Entity (Optional)</label>
            <input type="text" id="gDstInput" class="input" placeholder="e.g., 1.1.1.1 or ceo@corp.com">
          </div>
          <div class="form-group" style="max-width:130px;">
            <label class="form-label">Target Type</label>
            <select id="gDstType" class="select">${entityTypeOptions}</select>
          </div>
          <button id="addGraphEdgeBtn" class="btn btn-primary"><i class="fa-solid fa-plus"></i> Add</button>
        </div>

        <!-- Color Legend -->
        <div style="display:flex; gap:10px; flex-wrap:wrap; font-size:11px; color:var(--text-secondary);">
          ${Object.entries(NODE_COLORS)
            .map(
              ([k, col]) =>
                `<span style="display:inline-flex; align-items:center; gap:5px; text-transform:capitalize;"><span style="width:9px; height:9px; border-radius:50%; background:${col}; display:inline-block;"></span>${k}</span>`
            )
            .join('')}
        </div>

        <div id="cyContainer" class="graph-canvas"></div>

        <!-- Click-to-Transform Node Inspector -->
        <div id="graphNodeInspector" class="card" style="background:var(--bg-input); padding:14px;">
          <span class="card-desc">Click any node on the graph above to inspect its attributes and run live <strong>Maltego Transforms</strong> directly from the canvas.</span>
        </div>
      </div>
    </div>

    <!-- 2. Geospatial Intel Map + Overpass + SunCalc Chronolocation Panel -->
    <div id="panel-map" style="display:${activeTab === 'map' ? 'flex' : 'none'}; flex-direction:column; gap:16px;">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-earth-asia" style="color:var(--accent-emerald);"></i> Geospatial Intelligence Map (Dark OSM / Light OSM / Satellite)</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <span class="badge badge-success">Zero API Key Required</span>
            <button id="exportPinsJsonBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> Export Pins JSON</button>
            <button id="clearPinsBtn" class="btn btn-danger btn-sm"><i class="fa-solid fa-trash"></i> Clear Pins</button>
          </div>
        </div>

        <!-- Photon/Nominatim Address Search + Manual Pin -->
        <div class="form-row">
          <div class="form-group" style="flex:2;">
            <label class="form-label">Search City / Address / Landmark (Photon + Nominatim)</label>
            <div style="display:flex; gap:6px;">
              <input type="text" id="nomSearchInput" class="input" placeholder="e.g., Rajkot, Gujarat or Connaught Place, Delhi">
              <button id="runNomSearchBtn" class="btn btn-secondary"><i class="fa-solid fa-magnifying-glass"></i> Fly</button>
            </div>
          </div>
          <div class="form-group" style="max-width:130px;">
            <label class="form-label">Latitude</label>
            <input type="text" id="pinLat" class="input mono" placeholder="22.3039">
          </div>
          <div class="form-group" style="max-width:130px;">
            <label class="form-label">Longitude</label>
            <input type="text" id="pinLon" class="input mono" placeholder="70.8022">
          </div>
          <div class="form-group">
            <label class="form-label">Pin Label</label>
            <input type="text" id="pinLabel" class="input" placeholder="Target / EXIF Pin">
          </div>
          <button id="addManualPinBtn" class="btn btn-primary"><i class="fa-solid fa-location-dot"></i> Plot Pin</button>
        </div>

        <div id="mapClickCoords" class="card-desc">Tip: Click anywhere on the map to pick coordinates for Overpass Landmark Search, Reverse Geocoding, or SunCalc Shadow Chronolocation. Use the top-right map icon to switch between Dark OSM, Light OSM, and Esri Satellite imagery.</div>

        <div id="leafletMap" class="geo-map"></div>
      </div>

      <!-- GEOINT Tools Row: Overpass Landmark Finder + SunCalc Shadow Chronolocation -->
      <div class="grid-2" style="margin-bottom:0;">
        <!-- A. OpenStreetMap Overpass Landmark Finder -->
        <div class="card">
          <div class="card-header">
            <div class="card-title"><i class="fa-solid fa-binoculars" style="color:var(--accent-cyan);"></i> Overpass GEOINT Landmark Finder</div>
            <span class="badge badge-cyan">Free OSM Overpass API</span>
          </div>
          <p class="card-desc">Search around the selected Latitude/Longitude (or current map center) for exact landmark types to verify photo locations.</p>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Landmark Category</label>
              <select id="overpassPreset" class="select">
                <option value="amenity=fuel">Petrol Pumps / Fuel Stations</option>
                <option value="railway=station">Railway Stations</option>
                <option value="amenity=bank">Banks</option>
                <option value="amenity=atm">ATMs</option>
                <option value="amenity=hospital">Hospitals / Clinics</option>
                <option value="amenity=police">Police Stations</option>
                <option value="amenity=place_of_worship">Places of Worship (Temples/Mosques/Churches)</option>
                <option value="amenity=school">Schools / Colleges</option>
                <option value="man_made=tower">Telecom / Water Towers</option>
                <option value="aeroway=aerodrome">Airports / Airfields</option>
              </select>
            </div>
            <div class="form-group" style="max-width:130px;">
              <label class="form-label">Radius (meters)</label>
              <input type="number" id="overpassRadius" class="input mono" value="1000" min="100" max="5000" step="100">
            </div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="runOverpassBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-radar"></i> Search &amp; Plot Landmarks</button>
            <button id="clearOverpassBtn" class="btn btn-secondary btn-sm">Clear Overpass Layer</button>
          </div>
          <div id="overpassOutput" class="card-desc"></div>
        </div>

        <!-- B. Bellingcat-Style Sun Shadow & Chronolocation Lab -->
        <div class="card">
          <div class="card-header">
            <div class="card-title"><i class="fa-solid fa-sun" style="color:var(--accent-amber);"></i> Sun Shadow &amp; Chronolocation Lab</div>
            <span class="badge badge-warning">SunCalc.js • Map Vectors</span>
          </div>
          <p class="card-desc">Verify photo/video timestamps by calculating exact sun angle, cast shadow bearing, and shadow length ratio — drawn live on the map.</p>
          <div class="form-row">
            <div class="form-group" style="max-width:155px;">
              <label class="form-label">Date</label>
              <input type="date" id="sunDateInput" class="input mono" value="${defaultDate}">
            </div>
            <div class="form-group" style="max-width:130px;">
              <label class="form-label">Local Time</label>
              <input type="time" id="sunTimeInput" class="input mono" value="${defaultTime}">
            </div>
            <div class="form-group" style="max-width:125px;">
              <label class="form-label">Object Height (m)</label>
              <input type="number" id="sunObjHeight" class="input mono" value="10" min="0.5" step="0.5">
            </div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="runSunCalcBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-compass"></i> Calculate &amp; Draw Vectors</button>
            <button id="clearSunBtn" class="btn btn-secondary btn-sm">Clear Vectors</button>
          </div>
          <div id="sunCalcOutput"></div>
        </div>
      </div>

      <!-- Saved Geo Pins Table -->
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-map-pin" style="color:var(--accent-primary);"></i> Plotted Intel Pins</div>
        </div>
        <div class="table-wrap" style="max-height:220px; overflow-y:auto;">
          <table class="data-table">
            <thead>
              <tr><th>Type</th><th>Label</th><th>Coordinates</th><th>Detail</th><th>Action</th></tr>
            </thead>
            <tbody id="geoPinsTableBody"></tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  /* --- Tab Switching --- */
  const graphPanel = container.querySelector('#panel-graph');
  const mapPanel = container.querySelector('#panel-map');

  container.querySelectorAll('#visualTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      container.querySelectorAll('#visualTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      graphPanel.style.display = activeTab === 'graph' ? 'flex' : 'none';
      mapPanel.style.display = activeTab === 'map' ? 'flex' : 'none';

      if (activeTab === 'graph') setTimeout(() => initGraph(), 40);
      else setTimeout(() => initMap(), 40);
    });
  });

  /* --- Machine Selector & Runner --- */
  const machineSelect = container.querySelector('#machineSelect');
  const machineSeedInput = container.querySelector('#machineSeedInput');
  const machineDescText = container.querySelector('#machineDescText');
  const machineLogOut = container.querySelector('#machineLogOut');
  const runMachineBtn = container.querySelector('#runMachineBtn');

  machineSelect.addEventListener('change', () => {
    const m = MACHINES.find((x) => x.id === machineSelect.value);
    if (!m) return;
    machineSeedInput.placeholder = m.placeholder;
    machineDescText.textContent = m.desc;
  });

  async function executeSelectedMachine() {
    const m = MACHINES.find((x) => x.id === machineSelect.value);
    const seed = machineSeedInput.value.trim();
    if (!m || !seed) return showToast('Enter a seed entity for the machine.', 'warning');

    runMachineBtn.disabled = true;
    machineLogOut.style.display = 'block';
    machineLogOut.textContent = `Starting ${m.name} on "${seed}"...`;

    try {
      const logs = await m.run(seed, (prog) => {
        machineLogOut.textContent = `[Running] ${prog}`;
      });
      machineLogOut.textContent = `Completed ${m.name} on "${seed}":\n• ${logs.join('\n• ')}`;
      storage.incrementStat('totalScans');
      storage.addHistory(`Machine: ${m.name}`, seed, `${logs.length} transform step(s) executed`);
      initGraph();
      showToast(`${m.name} finished!`, 'success');
    } catch (err) {
      machineLogOut.textContent = `Machine Error: ${err.message}`;
      showToast(err.message, 'error');
    } finally {
      runMachineBtn.disabled = false;
    }
  }

  runMachineBtn.addEventListener('click', executeSelectedMachine);
  machineSeedInput.addEventListener('keypress', (e) => e.key === 'Enter' && executeSelectedMachine());

  /* --- Node Inspector & Live Maltego Transform Runner --- */
  function renderNodeInspector(nodeData) {
    const inspector = container.querySelector('#graphNodeInspector');
    const transforms = getTransformsForType(nodeData.type);

    let pivotHtml = '';
    if (nodeData.type === 'domain' || nodeData.type === 'subdomain') {
      pivotHtml += `<button class="pivot-chip" id="gPivProsp"><i class="fa-solid fa-user-tie"></i> Prospector</button>`;
      pivotHtml += `<button class="pivot-chip" id="gPivDom"><i class="fa-solid fa-globe"></i> Domain Recon</button>`;
    } else if (nodeData.type === 'ip') {
      pivotHtml += `<button class="pivot-chip" id="gPivIp"><i class="fa-solid fa-network-wired"></i> IP &amp; DNSBL</button>`;
    } else if (nodeData.type === 'email') {
      pivotHtml += `<button class="pivot-chip" id="gPivEmail"><i class="fa-solid fa-user-shield"></i> Breach Scan</button>`;
    }

    inspector.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
          <div>
            <span class="badge badge-info">${escapeHtml(nodeData.type)}</span>
            <strong class="mono" style="margin-left:8px; color:var(--text-primary);">${escapeHtml(nodeData.label)}</strong>
            <span class="mono" style="margin-left:8px; font-size:11px; color:var(--text-muted);">${escapeHtml(nodeData.id)}</span>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            ${pivotHtml}
            <button class="btn btn-danger btn-xs" id="gDeleteNodeBtn"><i class="fa-solid fa-trash"></i> Remove Node</button>
          </div>
        </div>

        <div>
          <span class="form-label" style="display:block; margin-bottom:6px;">
            Run Maltego Transform on this ${escapeHtml(nodeData.type)} (${transforms.length} available):
          </span>
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            ${
              transforms.length
                ? transforms
                    .map((t) => {
                      const disabled = t.requiresBridge && !localBridge.bridgeOnline;
                      return `
                        <button
                          class="btn ${disabled ? 'btn-secondary' : 'btn-primary'} btn-xs"
                          data-run-transform="${t.id}"
                          title="${escapeHtml(t.desc)}"
                          ${disabled ? 'disabled style="opacity:0.45;"' : ''}
                        >
                          <i class="fa-solid ${t.icon}"></i> ${escapeHtml(t.label)}
                        </button>
                      `;
                    })
                    .join('')
                : '<span class="card-desc">No automated transforms registered for this entity type.</span>'
            }
          </div>
        </div>
        <div id="transformRunLog" class="card-desc"></div>
      </div>
    `;

    inspector.querySelector('#gPivProsp')?.addEventListener('click', () => pivotTo('prospector', { domain: nodeData.id, autoRun: true }));
    inspector.querySelector('#gPivDom')?.addEventListener('click', () => pivotTo('domain-intel', { domain: nodeData.id, autoRun: true }));
    inspector.querySelector('#gPivIp')?.addEventListener('click', () => pivotTo('network-archive', { ip: nodeData.id, autoRun: true }));
    inspector.querySelector('#gPivEmail')?.addEventListener('click', () => pivotTo('breach-intel', { email: nodeData.id, autoRun: true }));

    inspector.querySelector('#gDeleteNodeBtn')?.addEventListener('click', () => {
      const g = storage.getGraphData();
      const filtered = {
        nodes: g.nodes.filter((n) => n.id !== nodeData.id),
        edges: g.edges.filter((e) => e.source !== nodeData.id && e.target !== nodeData.id)
      };
      localStorage.setItem('gopal_osint_graph_v3', JSON.stringify(filtered));
      initGraph();
      inspector.innerHTML = `<span class="card-desc">Node removed. Click another node to inspect or run transforms.</span>`;
    });

    inspector.querySelectorAll('[data-run-transform]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const t = transforms.find((x) => x.id === btn.dataset.runTransform);
        if (!t) return;
        const logEl = inspector.querySelector('#transformRunLog');
        btn.disabled = true;
        logEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Running <strong>${escapeHtml(t.label)}</strong> on <span class="mono">${escapeHtml(nodeData.label)}</span>...`;

        try {
          const msg = await t.run(nodeData);
          storage.incrementStat('totalScans');
          storage.addHistory(`Transform: ${t.id}`, nodeData.id, msg);
          initGraph();
          logEl.innerHTML = `<span class="badge badge-success">DONE</span> <span style="margin-left:6px;">${escapeHtml(msg)}</span>`;
          showToast(msg, 'success');
        } catch (err) {
          logEl.innerHTML = `<span style="color:var(--accent-rose);"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(err.message)}</span>`;
          showToast(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  /* --- Graph Renderer (Cytoscape.js) --- */
  function initGraph() {
    const cyEl = container.querySelector('#cyContainer');
    const statsBadge = container.querySelector('#graphStatsBadge');
    const data = storage.getGraphData();
    if (statsBadge) statsBadge.textContent = `${data.nodes.length} nodes • ${data.edges.length} links`;

    if (!cyEl || typeof window.cytoscape === 'undefined') {
      if (cyEl) cyEl.innerHTML = `<p class="card-desc" style="padding:30px; text-align:center;">Cytoscape.js CDN unavailable offline.</p>`;
      return;
    }

    const elements = [
      ...data.nodes.map((n) => ({
        data: { id: n.id, label: n.label, type: n.type || 'entity', color: NODE_COLORS[n.type] || NODE_COLORS.entity }
      })),
      ...data.edges.map((e) => ({
        data: { id: e.id, source: e.source, target: e.target, label: e.label || '' }
      }))
    ];

    if (cy) cy.destroy();
    const layoutName = container.querySelector('#graphLayoutSelect')?.value || 'cose';

    cy = window.cytoscape({
      container: cyEl,
      elements,
      style: [
        {
          selector: 'node',
          style: {
            'background-color': 'data(color)',
            label: 'data(label)',
            color: '#f1f5f9',
            'font-size': '11px',
            'font-family': 'Inter, sans-serif',
            'text-valign': 'bottom',
            'text-margin-y': 6,
            width: 30,
            height: 30,
            'border-width': 2,
            'border-color': '#090b10'
          }
        },
        {
          selector: 'edge',
          style: {
            width: 1.6,
            'line-color': 'rgba(148,163,184,0.45)',
            'target-arrow-color': 'rgba(148,163,184,0.65)',
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            label: 'data(label)',
            color: '#94a3b8',
            'font-size': '9px',
            'text-rotation': 'autorotate',
            'text-background-color': '#07090e',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px'
          }
        },
        {
          selector: ':selected',
          style: { 'border-width': 3, 'border-color': '#ffffff' }
        }
      ],
      layout: { name: layoutName, animate: true, padding: 36 }
    });

    cy.on('tap', 'node', (evt) => {
      renderNodeInspector(evt.target.data());
    });
  }

  function syncCasebookToGraph() {
    const cases = storage.getCases();
    let added = 0;

    cases.forEach((c) => {
      if (!c.target || c.target === 'N/A') return;
      const rootType = c.target.includes('@')
        ? 'email'
        : /^(\d{1,3}\.){3}\d{1,3}$/.test(c.target)
        ? 'ip'
        : 'domain';

      storage.addGraphEntity(c.target, c.target, rootType);
      added++;

      if (c.payload) {
        if (Array.isArray(c.payload.emails)) {
          c.payload.emails.slice(0, 15).forEach((em) => {
            storage.addGraphEntity(em, em, 'email');
            storage.addGraphLink(c.target, em, 'HAS_EMAIL');
          });
        }
        if (Array.isArray(c.payload.phones)) {
          c.payload.phones.slice(0, 10).forEach((ph) => {
            storage.addGraphEntity(ph, ph, 'phone');
            storage.addGraphLink(c.target, ph, 'HAS_PHONE');
          });
        }
        if (Array.isArray(c.payload.breaches)) {
          c.payload.breaches.slice(0, 15).forEach((b) => {
            const bid = `breach:${b.name}`;
            storage.addGraphEntity(bid, b.name, 'breach');
            storage.addGraphLink(c.target, bid, 'EXPOSED_IN');
          });
        }
        if (c.payload.dns?.A) {
          c.payload.dns.A.forEach((a) => {
            storage.addGraphEntity(a.data, a.data, 'ip');
            storage.addGraphLink(c.target, a.data, 'RESOLVES_TO');
          });
        }
      }
    });

    initGraph();
    showToast(`Synced ${added} case(s) into Entity Graph.`, 'success');
  }

  container.querySelector('#graphLayoutSelect').addEventListener('change', () => {
    if (cy) cy.layout({ name: container.querySelector('#graphLayoutSelect').value, animate: true, padding: 36 }).run();
  });

  container.querySelector('#fitGraphBtn').addEventListener('click', () => cy?.fit(undefined, 36));
  container.querySelector('#syncCasesToGraphBtn').addEventListener('click', syncCasebookToGraph);

  container.querySelector('#addGraphEdgeBtn').addEventListener('click', () => {
    const src = container.querySelector('#gSrcInput').value.trim();
    const dst = container.querySelector('#gDstInput').value.trim();
    const srcType = container.querySelector('#gSrcType').value;
    const dstType = container.querySelector('#gDstType').value;
    const rel = container.querySelector('#gRelInput').value.trim() || 'LINKED_TO';

    if (!src) return showToast('Enter at least a Source Entity.', 'warning');
    storage.addGraphEntity(src, src, srcType);
    if (dst) {
      storage.addGraphEntity(dst, dst, dstType);
      storage.addGraphLink(src, dst, rel);
    }
    container.querySelector('#gSrcInput').value = '';
    container.querySelector('#gDstInput').value = '';
    initGraph();
    showToast('Entity added. Click it to run Maltego Transforms!', 'success');
  });

  container.querySelector('#exportGraphPngBtn').addEventListener('click', () => {
    if (!cy) return;
    const png64 = cy.png({ bg: '#07090e', full: true, scale: 2 });
    const a = document.createElement('a');
    a.href = png64;
    a.download = `intel-graph-${Date.now()}.png`;
    a.click();
  });

  container.querySelector('#exportGraphJsonBtn').addEventListener('click', () => {
    exporter.toJSON(storage.getGraphData(), 'intel-entity-graph.json');
  });

  container.querySelector('#clearGraphBtn').addEventListener('click', () => {
    storage.clearGraph();
    initGraph();
    showToast('Entity graph cleared.', 'info');
  });

  /* --- Geospatial Map Renderer (Leaflet.js — Permanent Zero-Key Basemap Fix) --- */
  function refreshPinsLayer() {
    const tbody = container.querySelector('#geoPinsTableBody');
    const pins = storage.getGeoPins();

    tbody.innerHTML = pins.length
      ? pins
          .map(
            (p) => `
          <tr>
            <td><span class="badge badge-info">${escapeHtml(p.type)}</span></td>
            <td><strong>${escapeHtml(p.label)}</strong></td>
            <td class="mono" style="font-size:12px;">${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}</td>
            <td style="font-size:12px; color:var(--text-secondary);">${escapeHtml(p.detail)}</td>
            <td><button class="btn btn-secondary btn-xs" data-focus-pin="${p.lat},${p.lon}">Focus</button></td>
          </tr>`
          )
          .join('')
      : '<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">No geo-pins plotted yet. Run IP lookups, EXIF GPS extractions, or plot a pin above.</td></tr>';

    if (pinsLayer && typeof window.L !== 'undefined') {
      pinsLayer.clearLayers();
      pins.forEach((p) => {
        const marker = window.L.circleMarker([p.lat, p.lon], {
          radius: 8,
          color: '#06b6d4',
          fillColor: '#3b82f6',
          fillOpacity: 0.85,
          weight: 2
        });
        marker.bindPopup(
          `<div style="color:#0f172a; font-family:Inter,sans-serif;">
            <strong>${escapeHtml(p.label)}</strong><br>
            <span style="font-size:11px;">${escapeHtml(p.type)} • ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}</span><br>
            <span style="font-size:11px;">${escapeHtml(p.detail)}</span>
          </div>`
        );
        marker.addTo(pinsLayer);
      });
    }

    tbody.querySelectorAll('[data-focus-pin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [lat, lon] = btn.dataset.focusPin.split(',').map(Number);
        container.querySelector('#pinLat').value = lat.toFixed(6);
        container.querySelector('#pinLon').value = lon.toFixed(6);
        map?.setView([lat, lon], 14, { animate: true });
      });
    });
  }

  function initMap() {
    const mapEl = container.querySelector('#leafletMap');
    if (!mapEl || typeof window.L === 'undefined') {
      refreshPinsLayer();
      return;
    }

    if (map) {
      map.invalidateSize();
      refreshPinsLayer();
      return;
    }

    const pins = storage.getGeoPins();
    const startCenter = pins.length ? [pins[0].lat, pins[0].lon] : [22.3039, 70.8022];
    const startZoom = pins.length ? 6 : 5;

    // 3 Free Zero-Key Basemaps (Fixes CARTO "API key required" permanently)
    const darkOsm = window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
      className: 'dark-osm-tiles'
    });

    const lightOsm = window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    });

    const esriSat = window.L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri',
        maxZoom: 19
      }
    );

    map = window.L.map(mapEl, {
      center: startCenter,
      zoom: startZoom,
      layers: [darkOsm]
    });

    pinsLayer = window.L.layerGroup().addTo(map);
    overpassLayer = window.L.layerGroup().addTo(map);
    sunLayer = window.L.layerGroup().addTo(map);

    window.L.control
      .layers(
        {
          'Dark Map (OSM)': darkOsm,
          'Standard Map (OSM)': lightOsm,
          'Satellite (Esri Imagery)': esriSat
        },
        {
          'Intel Pins': pinsLayer,
          'Overpass Landmarks': overpassLayer,
          'SunCalc Vectors': sunLayer
        },
        { position: 'topright' }
      )
      .addTo(map);

    refreshPinsLayer();

    if (pins.length > 1) {
      map.fitBounds(pins.map((p) => [p.lat, p.lon]), { padding: [40, 40], maxZoom: 12 });
    }

    map.on('click', (e) => {
      const lat = e.latlng.lat.toFixed(6);
      const lon = e.latlng.lng.toFixed(6);
      container.querySelector('#pinLat').value = lat;
      container.querySelector('#pinLon').value = lon;
      const infoEl = container.querySelector('#mapClickCoords');
      infoEl.innerHTML = `
        Selected Coordinates: <strong class="mono" style="color:var(--accent-cyan);">${lat}, ${lon}</strong>
        <button id="clickRevGeoBtn" class="pivot-chip" style="margin-left:8px;"><i class="fa-solid fa-location-crosshairs"></i> Reverse Geocode Address</button>
      `;
      infoEl.querySelector('#clickRevGeoBtn')?.addEventListener('click', async () => {
        infoEl.innerHTML = `Resolving address for <span class="mono">${lat}, ${lon}</span>...`;
        try {
          const rev = await apiManager.reverseGeocodeNominatim(lat, lon);
          infoEl.innerHTML = `<strong>Address:</strong> ${escapeHtml(rev.display_name || 'No address found')} (<span class="mono">${lat}, ${lon}</span>)`;
        } catch (err) {
          infoEl.textContent = err.message;
        }
      });
    });
  }

  function getSelectedCoords() {
    const lat = parseFloat(container.querySelector('#pinLat').value);
    const lon = parseFloat(container.querySelector('#pinLon').value);
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
    if (map) {
      const c = map.getCenter();
      return { lat: c.lat, lon: c.lng };
    }
    return { lat: 22.3039, lon: 70.8022 };
  }

  const runNomSearch = async () => {
    const q = container.querySelector('#nomSearchInput').value.trim();
    if (!q) return showToast('Enter a city, address, or landmark.', 'warning');
    try {
      const hits = await apiManager.geocodeNominatim(q);
      if (!hits.length) return showToast('No location found for that query.', 'info');
      const top = hits[0];
      const lat = parseFloat(top.lat);
      const lon = parseFloat(top.lon);
      container.querySelector('#pinLat').value = lat.toFixed(6);
      container.querySelector('#pinLon').value = lon.toFixed(6);
      container.querySelector('#pinLabel').value = q;
      map?.setView([lat, lon], 14, { animate: true });
      container.querySelector('#mapClickCoords').innerHTML = `Found: <strong>${escapeHtml(top.display_name)}</strong> (<span class="mono">${lat.toFixed(5)}, ${lon.toFixed(5)}</span>)`;
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
  container.querySelector('#runNomSearchBtn').addEventListener('click', runNomSearch);
  container.querySelector('#nomSearchInput').addEventListener('keypress', (e) => e.key === 'Enter' && runNomSearch());

  container.querySelector('#addManualPinBtn').addEventListener('click', () => {
    const lat = parseFloat(container.querySelector('#pinLat').value);
    const lon = parseFloat(container.querySelector('#pinLon').value);
    const label = container.querySelector('#pinLabel').value.trim() || 'Manual Marker';
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return showToast('Enter valid numeric latitude and longitude (or click the map).', 'warning');
    }
    storage.addGeoPin({ lat, lon, label, type: 'Manual', detail: 'Analyst pin' });
    container.querySelector('#pinLabel').value = '';
    refreshPinsLayer();
    map?.setView([lat, lon], 14, { animate: true });
    showToast('Pin plotted on map.', 'success');
  });

  container.querySelector('#runOverpassBtn').addEventListener('click', async () => {
    const { lat, lon } = getSelectedCoords();
    const radius = Number(container.querySelector('#overpassRadius').value) || 1000;
    const [cat, val] = container.querySelector('#overpassPreset').value.split('=');
    const outEl = container.querySelector('#overpassOutput');
    const btn = container.querySelector('#runOverpassBtn');

    btn.disabled = true;
    outEl.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Querying OSM Overpass (${cat}=${val}, ${radius}m radius around ${lat.toFixed(4)}, ${lon.toFixed(4)})...`;

    try {
      const items = await apiManager.searchOverpassLandmarks(lat, lon, radius, cat, val);
      overpassLayer?.clearLayers();

      if (map && typeof window.L !== 'undefined') {
        window.L.circle([lat, lon], {
          radius,
          color: '#06b6d4',
          fillColor: '#06b6d4',
          fillOpacity: 0.06,
          weight: 1.5,
          dashArray: '5, 5'
        }).addTo(overpassLayer);

        items.forEach((it) => {
          const m = window.L.circleMarker([it.lat, it.lon], {
            radius: 6,
            color: '#10b981',
            fillColor: '#10b981',
            fillOpacity: 0.9,
            weight: 1.5
          });
          m.bindPopup(
            `<div style="color:#0f172a; font-family:Inter,sans-serif;">
              <strong>${escapeHtml(it.name)}</strong><br>
              <span style="font-size:11px;">${escapeHtml(cat)}=${escapeHtml(val)} • ${it.lat.toFixed(5)}, ${it.lon.toFixed(5)}</span>
            </div>`
          );
          m.addTo(overpassLayer);
        });

        map.setView([lat, lon], radius <= 1000 ? 15 : 13, { animate: true });
      }

      storage.addHistory('Overpass GEOINT', `${cat}=${val}`, `${items.length} landmarks within ${radius}m`);
      outEl.innerHTML = `
        <span class="badge badge-success">${items.length} Landmark(s) Plotted</span>
        ${
          items.length
            ? `<div style="margin-top:6px; max-height:110px; overflow-y:auto; font-size:11.5px;">${items
                .slice(0, 15)
                .map((i) => `<div>&bull; <strong>${escapeHtml(i.name)}</strong> <span class="mono" style="color:var(--text-muted);">(${i.lat.toFixed(4)}, ${i.lon.toFixed(4)})</span></div>`)
                .join('')}</div>`
            : '<div style="margin-top:4px;">Try increasing the radius or picking a different landmark type.</div>'
        }
      `;
    } catch (err) {
      outEl.innerHTML = `<span style="color:var(--accent-rose);">${escapeHtml(err.message)}</span>`;
    } finally {
      btn.disabled = false;
    }
  });

  container.querySelector('#clearOverpassBtn').addEventListener('click', () => {
    overpassLayer?.clearLayers();
    container.querySelector('#overpassOutput').textContent = 'Overpass layer cleared.';
  });

  container.querySelector('#runSunCalcBtn').addEventListener('click', () => {
    if (typeof window.SunCalc === 'undefined') {
      return showToast('SunCalc.js CDN unavailable offline.', 'error');
    }
    const { lat, lon } = getSelectedCoords();
    const dateVal = container.querySelector('#sunDateInput').value;
    const timeVal = container.querySelector('#sunTimeInput').value || '12:00';
    const objHeight = parseFloat(container.querySelector('#sunObjHeight').value) || 10;

    const dt = new Date(`${dateVal}T${timeVal}:00`);
    if (Number.isNaN(dt.getTime())) return showToast('Select a valid date and time.', 'warning');

    const pos = window.SunCalc.getPosition(dt, lat, lon);
    const times = window.SunCalc.getTimes(dt, lat, lon);

    const altDeg = (pos.altitude * 180) / Math.PI;
    const sunBearingDeg = ((pos.azimuth * 180) / Math.PI + 180 + 360) % 360;
    const shadowBearingDeg = (sunBearingDeg + 180) % 360;
    const isDaylight = altDeg > 0;
    const shadowRatio = isDaylight ? 1 / Math.tan(pos.altitude) : null;
    const shadowLenMeters = shadowRatio !== null ? objHeight * shadowRatio : null;

    sunLayer?.clearLayers();
    if (map && typeof window.L !== 'undefined' && isDaylight) {
      const sunEnd = offsetLatLon(lat, lon, sunBearingDeg, 450);
      const shadowEnd = offsetLatLon(lat, lon, shadowBearingDeg, Math.min(Math.max((shadowLenMeters || 50) * 15, 180), 600));

      window.L.circleMarker([lat, lon], { radius: 6, color: '#f59e0b', fillColor: '#f59e0b', fillOpacity: 1 }).addTo(sunLayer);

      window.L.polyline([[lat, lon], sunEnd], { color: '#f59e0b', weight: 3, dashArray: '6, 4' })
        .bindTooltip(`Sun Direction: ${sunBearingDeg.toFixed(1)}° (${compassDirection(sunBearingDeg)})`, { permanent: false })
        .addTo(sunLayer);

      window.L.polyline([[lat, lon], shadowEnd], { color: '#06b6d4', weight: 3.5 })
        .bindTooltip(`Cast Shadow Direction: ${shadowBearingDeg.toFixed(1)}° (${compassDirection(shadowBearingDeg)})`, { permanent: false })
        .addTo(sunLayer);

      map.setView([lat, lon], Math.max(map.getZoom(), 15), { animate: true });
    }

    const fmtTime = (d) => (d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'N/A');

    container.querySelector('#sunCalcOutput').innerHTML = `
      <div class="table-wrap" style="margin-top:8px;">
        <table class="data-table">
          <tbody>
            <tr><th style="width:155px;">Solar Altitude</th><td class="mono">${altDeg.toFixed(2)}° ${isDaylight ? '<span class="badge badge-success" style="margin-left:6px;">Daylight</span>' : '<span class="badge badge-danger" style="margin-left:6px;">Below Horizon (Night)</span>'}</td></tr>
            <tr><th>Sun Compass Bearing</th><td class="mono" style="color:var(--accent-amber);">${sunBearingDeg.toFixed(1)}° (${compassDirection(sunBearingDeg)}) — Amber Dashed Line</td></tr>
            <tr><th>Cast Shadow Bearing</th><td class="mono" style="color:var(--accent-cyan);">${shadowBearingDeg.toFixed(1)}° (${compassDirection(shadowBearingDeg)}) — Cyan Solid Line</td></tr>
            <tr><th>Shadow Length</th><td class="mono">${shadowLenMeters !== null ? `${shadowLenMeters.toFixed(2)} m (${shadowRatio.toFixed(2)}x height)` : 'No sunlight shadow'}</td></tr>
            <tr><th>Solar Events</th><td class="mono" style="font-size:11.5px;">Sunrise: ${fmtTime(times.sunrise)} • Noon: ${fmtTime(times.solarNoon)} • Sunset: ${fmtTime(times.sunset)}</td></tr>
          </tbody>
        </table>
      </div>
    `;

    storage.addHistory('SunCalc Chronolocation', `${lat.toFixed(4)}, ${lon.toFixed(4)}`, `Alt ${altDeg.toFixed(1)}°, Shadow ${shadowBearingDeg.toFixed(0)}°`);
  });

  container.querySelector('#clearSunBtn').addEventListener('click', () => {
    sunLayer?.clearLayers();
    container.querySelector('#sunCalcOutput').innerHTML = '';
  });

  container.querySelector('#exportPinsJsonBtn').addEventListener('click', () => {
    exporter.toJSON(storage.getGeoPins(), 'intel-geopins.json');
  });

  container.querySelector('#clearPinsBtn').addEventListener('click', () => {
    storage.clearGeoPins();
    refreshPinsLayer();
    showToast('All map pins cleared.', 'info');
  });

  // Initial Render
  if (activeTab === 'graph') {
    if (params?.syncFromCasebook) syncCasebookToGraph();
    else setTimeout(() => initGraph(), 40);
  } else {
    setTimeout(() => initMap(), 40);
  }
}