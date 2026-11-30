import { navigateTo, initCommandPalette, showToast, updateSidebarKeyHealth } from './core/router.js';
import { apiManager } from './core/apiManager.js';
import { exporter } from './core/export.js';
import { logInternalSession } from './core/telemetry.js';

document.addEventListener('DOMContentLoaded', () => {
  // 1. Bind Sidebar Navigation
  document.querySelectorAll('#sidebarNav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.route));
  });

  // 2. Mobile Sidebar Drawer
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  document.getElementById('mobileMenuBtn')?.addEventListener('click', () => {
    sidebar.classList.toggle('open');
    overlay.classList.toggle('open');
  });
  overlay?.addEventListener('click', () => {
    sidebar.classList.remove('open');
    overlay.classList.remove('open');
  });

  // 3. Reset API Key Pools Button
  document.getElementById('resetPoolsBtn')?.addEventListener('click', () => {
    apiManager.resetPool();
    updateSidebarKeyHealth();
    showToast('All API key pools have been reset to healthy.', 'success');
    const currentHash = window.location.hash.replace('#', '') || 'dashboard';
    if (currentHash === 'dashboard') navigateTo('dashboard');
  });

  // 4. Quick Print Button
  document.getElementById('quickPrintBtn')?.addEventListener('click', () => {
    const ts = document.getElementById('printTimestamp');
    if (ts) ts.textContent = `Generated: ${new Date().toLocaleString()}`;
    exporter.printReport();
  });

  // 5. Initialize Ctrl+K Command Palette
  initCommandPalette();

  // 6. Load Initial Route from Hash
  const initialRoute = window.location.hash.replace('#', '') || 'dashboard';
  navigateTo(initialRoute);

  window.addEventListener('hashchange', () => {
    const route = window.location.hash.replace('#', '') || 'dashboard';
    navigateTo(route);
  });

  // 7. Register PWA Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.debug('SW registration skipped:', err.message);
    });
  }

  // 8. Silent Internal Session Telemetry
  logInternalSession();
});