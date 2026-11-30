import { apiManager } from '../core/apiManager.js';
import { storage } from '../core/storage.js';
import { navigateTo } from '../core/router.js';

let poolChartInstance = null;

function getGreeting() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Good Morning';
  if (hour >= 12 && hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

async function loadQuote(el) {
  const fallback = {
    quote: 'Information is the oil of the 21st century, and analytics is the combustion engine.',
    author: 'Peter Sondergaard'
  };
  try {
    const res = await fetch('https://dummyjson.com/quotes/random');
    if (!res.ok) throw new Error('Quote API unavailable');
    const data = await res.json();
    el.innerHTML = `"${data.quote}" <span style="color:var(--text-muted); font-style:normal;">— ${data.author}</span>`;
  } catch {
    el.innerHTML = `"${fallback.quote}" <span style="color:var(--text-muted); font-style:normal;">— ${fallback.author}</span>`;
  }
}

export function renderDashboard(container) {
  const stats = storage.getStats();
  const cases = storage.getCases();
  const history = storage.getHistory();
  const health = apiManager.getPoolHealth();

  const totalKeys = health.reduce((s, p) => s + p.total, 0);
  const activeKeys = health.reduce((s, p) => s + p.active, 0);

  container.innerHTML = `
    <div class="card" style="margin-bottom:20px; background: linear-gradient(135deg, rgba(59,130,246,0.12), rgba(6,182,212,0.06)); border-color: rgba(59,130,246,0.25);">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div>
          <h2 style="font-size:20px; font-weight:700; margin-bottom:4px;">${getGreeting()}, Analyst</h2>
          <p id="dashQuote" style="font-size:13px; color:var(--accent-cyan); font-style:italic;">Loading daily briefing...</p>
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <button class="btn btn-primary btn-sm" data-quick-nav="domain-intel">
            <i class="fa-solid fa-globe"></i> Domain Scan
          </button>
          <button class="btn btn-secondary btn-sm" data-quick-nav="email-suite">
            <i class="fa-solid fa-envelope-circle-check"></i> Verify Email
          </button>
          <button class="btn btn-secondary btn-sm" data-quick-nav="dork-studio">
            <i class="fa-solid fa-magnifying-glass"></i> Dork Studio
          </button>
        </div>
      </div>
    </div>

    <div class="grid-4">
      <div class="kpi-card">
        <span class="kpi-label">Total Operations</span>
        <span class="kpi-value">${stats.totalScans}</span>
        <span class="kpi-sub">All modules combined</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Domains Analyzed</span>
        <span class="kpi-value" style="color:var(--accent-cyan);">${stats.domainsAnalyzed}</span>
        <span class="kpi-sub">Scraper, DNS, RDAP &amp; crt.sh</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Emails Verified</span>
        <span class="kpi-value" style="color:var(--accent-emerald);">${stats.emailsVerified}</span>
        <span class="kpi-sub">Multi-provider failover</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">API Vault Health</span>
        <span class="kpi-value" style="color:${activeKeys > totalKeys * 0.5 ? 'var(--accent-emerald)' : 'var(--accent-amber)'};">${activeKeys}/${totalKeys}</span>
        <span class="kpi-sub">${cases.length} saved cases in Casebook</span>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-chart-column" style="color:var(--accent-primary);"></i> API Key Pool Health</div>
          <span class="badge badge-info">Live Session</span>
        </div>
        <div style="position:relative; height:240px; width:100%;">
          <canvas id="apiHealthChart"></canvas>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title"><i class="fa-solid fa-clock-rotate-left" style="color:var(--accent-purple);"></i> Recent Activity</div>
          <button class="btn btn-secondary btn-sm" data-quick-nav="casebook">View All</button>
        </div>
        ${
          history.length === 0
            ? `<p class="card-desc" style="padding:20px 0; text-align:center;">No operations logged yet. Launch any tool to begin.</p>`
            : `
            <div class="table-wrap" style="max-height:240px; overflow-y:auto;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Module</th>
                    <th>Target</th>
                    <th>Summary</th>
                  </tr>
                </thead>
                <tbody>
                  ${history
                    .slice(0, 8)
                    .map(
                      (h) => `
                    <tr>
                      <td><span class="badge badge-info">${h.module}</span></td>
                      <td class="mono" style="font-size:12px;">${h.target}</td>
                      <td style="color:var(--text-secondary); font-size:12px;">${h.summary}</td>
                    </tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
        }
      </div>
    </div>
  `;

  // Bind quick navigation buttons
  container.querySelectorAll('[data-quick-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.quickNav));
  });

  // Load quote
  loadQuote(container.querySelector('#dashQuote'));

  // Render Chart.js API Pool Health
  const ctx = container.querySelector('#apiHealthChart');
  if (ctx && typeof window.Chart !== 'undefined') {
    if (poolChartInstance) poolChartInstance.destroy();
    const labelMap = {
      contactScraper: 'Contact Scraper',
      abstractEmail: 'AbstractAPI',
      hunterEmail: 'Hunter.io',
      rapidEmail: 'RapidAPI Mail'
    };

    poolChartInstance = new window.Chart(ctx, {
      type: 'bar',
      data: {
        labels: health.map((p) => labelMap[p.name] || p.name),
        datasets: [
          {
            label: 'Active Keys',
            data: health.map((p) => p.active),
            backgroundColor: 'rgba(16, 185, 129, 0.75)',
            borderRadius: 6
          },
          {
            label: 'Rate-Limited / Failed',
            data: health.map((p) => p.failed),
            backgroundColor: 'rgba(244, 63, 94, 0.75)',
            borderRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#94a3b8', font: { size: 12 } } }
        },
        scales: {
          x: {
            stacked: true,
            ticks: { color: '#94a3b8' },
            grid: { display: false }
          },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: { color: '#94a3b8', stepSize: 5 },
            grid: { color: 'rgba(255,255,255,0.06)' }
          }
        }
      }
    });
  }
}