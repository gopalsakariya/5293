const CACHE_NAME = 'gopal-intel-suite-v8.0.0';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/theme.css',
  './css/layout.css',
  './css/print.css',
  './js/app.js',
  './js/config/keys.js',
  './js/config/countries.js',
  './js/core/crypto.js',
  './js/core/localBridge.js',
  './js/core/localRegistry.js',
  './js/core/transformEngine.js',
  './js/core/jobEngine.js',
  './js/core/directoryEngine.js',
  './js/core/webCrawler.js',
  './js/core/peopleEngine.js',
  './js/core/apiManager.js',
  './js/core/storage.js',
  './js/core/export.js',
  './js/core/telemetry.js',
  './js/core/router.js',
  './js/modules/dashboard.js',
  './js/modules/prospector.js',
  './js/modules/jobHunter.js',
  './js/modules/companyDirectory.js',
  './js/modules/domainIntel.js',
  './js/modules/emailSuite.js',
  './js/modules/breachIntel.js',
  './js/modules/securityAudit.js',
  './js/modules/dorkStudio.js',
  './js/modules/corpPeople.js',
  './js/modules/govRegistry.js',
  './js/modules/indiaIntel.js',
  './js/modules/phoneIntel.js',
  './js/modules/cryptoIntel.js',
  './js/modules/forensicsLab.js',
  './js/modules/networkArchive.js',
  './js/modules/localTools.js',
  './js/modules/intelGraph.js',
  './js/modules/casebook.js',
  './js/modules/settings.js',
  './data/directories/index.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-First with Offline Cache Fallback
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});