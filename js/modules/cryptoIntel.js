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

export function renderCryptoIntel(container) {
  let lastWalletData = null;

  container.innerHTML = `
    <div class="tabs" id="cryptoTabs">
      <button class="tab-btn active" data-tab="btc"><i class="fa-brands fa-bitcoin"></i> Bitcoin Wallet &amp; Fund-Flow Tracer</button>
      <button class="tab-btn" data-tab="sanctions"><i class="fa-solid fa-scale-balanced"></i> Sanctions &amp; PEP Watchlist Screening</button>
      <button class="tab-btn" data-tab="wikidata"><i class="fa-solid fa-diagram-next"></i> Wikidata Corporate Knowledge Graph</button>
    </div>

    <!-- 1. Bitcoin Wallet Tracer -->
    <div id="ctab-btc" class="card">
      <div class="card-header">
        <div class="card-title"><i class="fa-brands fa-bitcoin" style="color:var(--accent-amber);"></i> Bitcoin Wallet &amp; Transaction Tracer</div>
        <span class="badge badge-warning">Mempool.space Live API • Free, No Key</span>
      </div>
      <p class="card-desc">Inspect live BTC balances, total received/spent funds, UTXOs, and recent transaction counterparties — then plot the fund flow directly onto the Entity Link Graph.</p>
      <div class="form-row">
        <input type="text" id="btcAddressInput" class="input mono" placeholder="Enter BTC address (Legacy 1..., SegWit 3..., or Bech32 bc1...)" style="flex:1;">
        <button id="traceBtcBtn" class="btn btn-primary"><i class="fa-solid fa-magnifying-glass-dollar"></i> Trace Wallet</button>
      </div>
      <div id="btcOutput"></div>

      <!-- Multi-Chain Explorer Pivots -->
      <div style="border-top:1px solid var(--border-subtle); padding-top:12px; margin-top:6px;">
        <p class="form-label" style="margin-bottom:6px;">Multi-Chain Quick Explorer Pivots (BTC / ETH / EVM / TRON / SOL)</p>
        <div class="form-row">
          <input type="text" id="multiChainInput" class="input mono" placeholder="Paste any 0x... (ETH/BSC/Polygon), T... (TRON), or Solana address" style="flex:1;">
          <button id="genChainPivotsBtn" class="btn btn-secondary btn-sm">Load Explorers</button>
        </div>
        <div id="multiChainPivotsOut" style="display:flex; flex-wrap:wrap; gap:8px; margin-top:8px;"></div>
      </div>
    </div>

    <!-- 2. OpenSanctions & PEP Screening -->
    <div id="ctab-sanctions" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-gavel" style="color:var(--accent-rose);"></i> Global Sanctions, PEP &amp; Watchlist Screening</div>
        <span class="badge badge-danger">OpenSanctions / Local Yente / OFAC / UN</span>
      </div>
      <p class="card-desc">Screen individuals or organizations against 1.8M+ global sanctions, Politically Exposed Persons (PEPs), and regulatory watchlists. Uses your local Yente server or OpenSanctions API key if configured in Vault &amp; Settings, with free public portal pivots as fallback.</p>
      <div class="form-row">
        <input type="text" id="sanctionsQueryInput" class="input" placeholder="Enter person or organization name..." style="flex:1;">
        <button id="runSanctionsBtn" class="btn btn-primary"><i class="fa-solid fa-shield-halved"></i> Screen Entity</button>
      </div>
      <div id="sanctionsOutput"></div>
    </div>

    <!-- 3. Wikidata Corporate Knowledge Graph -->
    <div id="ctab-wikidata" class="card" style="display:none;">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-globe" style="color:var(--accent-cyan);"></i> Wikidata Structured Entity &amp; Subsidiary Lookup</div>
        <span class="badge badge-cyan">Wikimedia Open API • Free</span>
      </div>
      <p class="card-desc">Query Wikidata's open knowledge graph for verified organization Q-IDs, corporate descriptions, parent organizations, and official references.</p>
      <div class="form-row">
        <input type="text" id="wikidataQueryInput" class="input" placeholder="e.g., Tata Consultancy Services, Reliance Industries" style="flex:1;">
        <button id="runWikidataBtn" class="btn btn-primary"><i class="fa-solid fa-search"></i> Search Wikidata</button>
      </div>
      <div id="wikidataOutput"></div>
    </div>
  `;

  // Tab switching
  const cPanels = {
    btc: container.querySelector('#ctab-btc'),
    sanctions: container.querySelector('#ctab-sanctions'),
    wikidata: container.querySelector('#ctab-wikidata')
  };

  container.querySelectorAll('#cryptoTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('#cryptoTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      Object.entries(cPanels).forEach(([k, el]) => {
        el.style.display = k === btn.dataset.tab ? 'flex' : 'none';
      });
    });
  });

  /* --- 1. Bitcoin Wallet Tracer --- */
  const btcInput = container.querySelector('#btcAddressInput');
  const btcOut = container.querySelector('#btcOutput');

  async function runBtcTrace() {
    const addr = btcInput.value.trim();
    if (!addr) return showToast('Enter a Bitcoin address.', 'warning');

    btcOut.innerHTML = `<p class="card-desc" style="margin-top:10px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Querying Mempool.space blockchain ledger...</p>`;

    try {
      const w = await apiManager.fetchBitcoinWallet(addr);
      lastWalletData = w;
      storage.incrementStat('totalScans');
      storage.addHistory('BTC Tracer', addr.slice(0, 18) + '...', `Bal: ${w.balanceBtc.toFixed(6)} BTC • ${w.txCount} txs`);

      btcOut.innerHTML = `
        <div class="grid-4" style="margin-top:12px;">
          <div class="kpi-card" style="background:var(--bg-input);">
            <span class="kpi-label">Current Balance</span>
            <span class="kpi-value" style="color:var(--accent-emerald); font-size:20px;">${w.balanceBtc.toFixed(6)} BTC</span>
            <span class="kpi-sub">${w.utxoCount} active UTXO(s)</span>
          </div>
          <div class="kpi-card" style="background:var(--bg-input);">
            <span class="kpi-label">Total Received</span>
            <span class="kpi-value" style="color:var(--accent-cyan); font-size:20px;">${w.totalReceivedBtc.toFixed(6)} BTC</span>
            <span class="kpi-sub">All-time inbound</span>
          </div>
          <div class="kpi-card" style="background:var(--bg-input);">
            <span class="kpi-label">Total Spent</span>
            <span class="kpi-value" style="color:var(--accent-amber); font-size:20px;">${w.totalSpentBtc.toFixed(6)} BTC</span>
            <span class="kpi-sub">All-time outbound</span>
          </div>
          <div class="kpi-card" style="background:var(--bg-input);">
            <span class="kpi-label">Transactions</span>
            <span class="kpi-value" style="font-size:20px;">${w.txCount.toLocaleString()}</span>
            <span class="kpi-sub">Showing latest ${w.txs.length}</span>
          </div>
        </div>

        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
          <button id="graphBtcFlowBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-diagram-project"></i> Trace Fund Flow in Link Graph</button>
          <a href="https://mempool.space/address/${encodeURIComponent(w.address)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Mempool.space</a>
          <a href="https://www.breadcrumbs.app/reports/${encodeURIComponent(w.address)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Breadcrumbs Visual</a>
          <button id="exportBtcJsonBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-code"></i> JSON</button>
          <button id="saveBtcCaseBtn" class="btn btn-secondary btn-sm"><i class="fa-solid fa-bookmark"></i> Save Case</button>
        </div>

        <div class="table-wrap" style="max-height:360px; overflow-y:auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Transaction ID</th>
                <th>Status</th>
                <th>Timestamp</th>
                <th>Net Change (BTC)</th>
                <th>Link</th>
              </tr>
            </thead>
            <tbody>
              ${w.txs
                .map((tx) => {
                  const received = (tx.vout || [])
                    .filter((o) => o.scriptpubkey_address === w.address)
                    .reduce((s, o) => s + (o.value || 0), 0);
                  const sent = (tx.vin || [])
                    .filter((i) => i.prevout?.scriptpubkey_address === w.address)
                    .reduce((s, i) => s + (i.prevout?.value || 0), 0);
                  const netBtc = (received - sent) / 1e8;
                  const timeStr = tx.status?.block_time
                    ? new Date(tx.status.block_time * 1000).toLocaleString()
                    : 'Unconfirmed (Mempool)';

                  return `
                    <tr>
                      <td class="mono" style="font-size:11.5px;">${escapeHtml(tx.txid.slice(0, 22))}...</td>
                      <td>${tx.status?.confirmed ? '<span class="badge badge-success">Confirmed</span>' : '<span class="badge badge-warning">Mempool</span>'}</td>
                      <td class="mono" style="font-size:11.5px;">${escapeHtml(timeStr)}</td>
                      <td class="mono" style="color:${netBtc >= 0 ? 'var(--accent-emerald)' : 'var(--accent-rose)'};">
                        ${netBtc >= 0 ? '+' : ''}${netBtc.toFixed(6)}
                      </td>
                      <td><a href="https://mempool.space/tx/${encodeURIComponent(tx.txid)}" target="_blank" rel="noopener" class="pivot-chip">Tx</a></td>
                    </tr>
                  `;
                })
                .join('') || '<tr><td colspan="5" style="text-align:center;">No transactions found.</td></tr>'}
            </tbody>
          </table>
        </div>
      `;

      btcOut.querySelector('#graphBtcFlowBtn')?.addEventListener('click', () => {
        const rootLabel = `${w.address.slice(0, 10)}...${w.address.slice(-6)}`;
        storage.addGraphEntity(w.address, rootLabel, 'entity');

        let linksAdded = 0;
        w.txs.slice(0, 12).forEach((tx) => {
          (tx.vin || []).forEach((inp) => {
            const fromAddr = inp.prevout?.scriptpubkey_address;
            if (fromAddr && fromAddr !== w.address && linksAdded < 25) {
              storage.addGraphEntity(fromAddr, `${fromAddr.slice(0, 8)}...${fromAddr.slice(-4)}`, 'entity');
              storage.addGraphLink(fromAddr, w.address, 'SENT_BTC');
              linksAdded++;
            }
          });
          (tx.vout || []).forEach((outp) => {
            const toAddr = outp.scriptpubkey_address;
            if (toAddr && toAddr !== w.address && linksAdded < 25) {
              storage.addGraphEntity(toAddr, `${toAddr.slice(0, 8)}...${toAddr.slice(-4)}`, 'entity');
              storage.addGraphLink(w.address, toAddr, 'SENT_BTC');
              linksAdded++;
            }
          });
        });

        showToast(`Mapped ${linksAdded} BTC counterparty flows in Link Graph.`, 'success');
        pivotTo('intel-graph', { tab: 'graph' });
      });

      btcOut.querySelector('#exportBtcJsonBtn')?.addEventListener('click', () => {
        exporter.toJSON(lastWalletData, `btc-${w.address.slice(0, 12)}.json`);
      });

      btcOut.querySelector('#saveBtcCaseBtn')?.addEventListener('click', () => {
        storage.saveCase({
          title: `BTC Wallet Trace: ${w.address.slice(0, 16)}...`,
          target: w.address,
          category: 'Crypto & Financial',
          severity: 'Medium',
          notes: `Balance: ${w.balanceBtc.toFixed(6)} BTC | Received: ${w.totalReceivedBtc.toFixed(6)} BTC | Txs: ${w.txCount}`,
          payload: w
        });
        showToast('Saved BTC wallet dossier to Casebook.', 'success');
      });
    } catch (err) {
      btcOut.innerHTML = `<p style="color:var(--accent-rose); margin-top:10px;">${escapeHtml(err.message)}</p>`;
    }
  }

  container.querySelector('#traceBtcBtn').addEventListener('click', runBtcTrace);
  btcInput.addEventListener('keypress', (e) => e.key === 'Enter' && runBtcTrace());

  // Multi-chain explorer pivots
  container.querySelector('#genChainPivotsBtn').addEventListener('click', () => {
    const addr = container.querySelector('#multiChainInput').value.trim();
    if (!addr) return showToast('Enter a wallet address.', 'warning');
    const a = encodeURIComponent(addr);
    const links = [
      { name: 'Etherscan (ETH)', url: `https://etherscan.io/address/${a}` },
      { name: 'BscScan (BNB)', url: `https://bscscan.com/address/${a}` },
      { name: 'PolygonScan', url: `https://polygonscan.com/address/${a}` },
      { name: 'TronScan (TRC20)', url: `https://tronscan.org/#/address/${a}` },
      { name: 'Solscan (Solana)', url: `https://solscan.io/account/${a}` },
      { name: 'Arkham Intel', url: `https://platform.arkhamintelligence.com/explorer/address/${a}` },
      { name: 'Blockchair Multi', url: `https://blockchair.com/search?q=${a}` }
    ];
    container.querySelector('#multiChainPivotsOut').innerHTML = links
      .map((l) => `<a href="${l.url}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">${l.name}</a>`)
      .join('');
  });

  /* --- 2. OpenSanctions & PEP Screening --- */
  const runSanctions = async () => {
    const q = container.querySelector('#sanctionsQueryInput').value.trim();
    const out = container.querySelector('#sanctionsOutput');
    if (!q) return showToast('Enter a person or entity name.', 'warning');

    out.innerHTML = `<p class="card-desc" style="margin-top:10px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Screening "${escapeHtml(q)}" against global watchlists...</p>`;
    try {
      const res = await apiManager.searchOpenSanctions(q);
      storage.addHistory('Sanctions Screen', q, `${res.source} (${res.results.length} hits)`);

      if (res.needsKeyOrYente) {
        const p = res.portalUrls;
        out.innerHTML = `
          <div class="card" style="background:var(--bg-input); margin-top:10px;">
            <p class="card-desc">
              For live inline JSON results, add either a free local <strong>Yente server URL</strong> or an <strong>OpenSanctions API key</strong> in <strong>Vault &amp; Settings</strong>. Or run 1-click official watchlist searches below:
            </p>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px;">
              <a href="${p.openSanctions}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">OpenSanctions (1.8M+ PEP/Sanctions)</a>
              <a href="${p.ofacSdn}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">US OFAC SDN Search</a>
              <a href="${p.unSanctions}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">UN Sanctions Dork</a>
              <a href="${p.interpolRed}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Interpol Red Notices</a>
              <a href="${p.sebiDebarred}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">India SEBI Watchlist</a>
            </div>
          </div>
        `;
        return;
      }

      out.innerHTML = `
        <div class="card-header" style="margin-top:10px;">
          <span class="badge badge-info">Source: ${escapeHtml(res.source)} (${res.total} matches)</span>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Entity Name</th><th>Schema</th><th>Datasets / Lists</th><th>Countries</th></tr></thead>
            <tbody>
              ${res.results
                .map(
                  (r) => `
                <tr>
                  <td><strong>${escapeHtml(r.caption)}</strong></td>
                  <td><span class="badge badge-purple">${escapeHtml(r.schema)}</span></td>
                  <td style="font-size:12px;">${escapeHtml((r.datasets || []).join(', '))}</td>
                  <td class="mono">${escapeHtml((r.properties?.country || []).join(', ') || '—')}</td>
                </tr>`
                )
                .join('') || '<tr><td colspan="4" style="text-align:center;">No watchlist matches found.</td></tr>'}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose); margin-top:10px;">${escapeHtml(err.message)}</p>`;
    }
  };

  container.querySelector('#runSanctionsBtn').addEventListener('click', runSanctions);
  container.querySelector('#sanctionsQueryInput').addEventListener('keypress', (e) => e.key === 'Enter' && runSanctions());

  /* --- 3. Wikidata Corporate Knowledge Graph --- */
  const runWikidata = async () => {
    const q = container.querySelector('#wikidataQueryInput').value.trim();
    const out = container.querySelector('#wikidataOutput');
    if (!q) return showToast('Enter an organization or entity name.', 'warning');

    out.innerHTML = `<p class="card-desc" style="margin-top:10px;"><i class="fa-solid fa-circle-notch fa-spin"></i> Querying Wikidata knowledge base...</p>`;
    try {
      const items = await apiManager.searchWikidataCompany(q);
      storage.addHistory('Wikidata Recon', q, `${items.length} entity matches`);

      out.innerHTML = `
        <div class="table-wrap" style="margin-top:10px;">
          <table class="data-table">
            <thead><tr><th>Q-ID</th><th>Entity Label</th><th>Description</th><th>Link</th></tr></thead>
            <tbody>
              ${items
                .map(
                  (it) => `
                <tr>
                  <td class="mono" style="color:var(--accent-cyan);">${escapeHtml(it.id)}</td>
                  <td><strong>${escapeHtml(it.label)}</strong></td>
                  <td style="font-size:12.5px; color:var(--text-secondary);">${escapeHtml(it.description || '—')}</td>
                  <td><a href="${escapeHtml(it.url)}" target="_blank" rel="noopener" class="pivot-chip">Wikidata</a></td>
                </tr>`
                )
                .join('') || '<tr><td colspan="4" style="text-align:center;">No Wikidata entries found.</td></tr>'}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      out.innerHTML = `<p style="color:var(--accent-rose); margin-top:10px;">${escapeHtml(err.message)}</p>`;
    }
  };

  container.querySelector('#runWikidataBtn').addEventListener('click', runWikidata);
  container.querySelector('#wikidataQueryInput').addEventListener('keypress', (e) => e.key === 'Enter' && runWikidata());
}