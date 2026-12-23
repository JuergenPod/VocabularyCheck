// ═══════════════════════════════════════════════════════════
// SERVICE WORKER — die App offline verfuegbar machen
// ───────────────────────────────────────────────────────────
// Vorher hing "offline" davon ab, ob der Browser die Dateien zufaellig
// noch im HTTP-Cache hatte. Hier wird beim Installieren alles einmal
// bewusst abgelegt; danach laeuft die App im Flugzeugmodus.
//
// Jede Cache-Version ist eine geschlossene Momentaufnahme: entweder
// laeuft komplett die alte oder komplett die neue Fassung. Ein Mix aus
// neuem index.html und alter ui.js waere schlimmer als eine alte Version.
//
// WICHTIG beim Deploy: SW_VERSION hochzaehlen. Der Browser vergleicht
// diese Datei byteweise — aendert sie sich nicht, gibt es kein Update.
// Neue Dateien unter vocab/ oder learn/ gehoeren zusaetzlich in ASSETS.
// ═══════════════════════════════════════════════════════════
const SW_VERSION = '2026-12-23.1';
const CACHE = 'vokabel-quiz-' + SW_VERSION;

const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'fonts/literata-600-latin.woff2',
  'fonts/literata-600-latin-ext.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
  'js/merge.js',
  'js/answer.js',
  'js/plan.js',
  'vocab/es-training.js',
  'vocab/es-de.js',
  'vocab/la-de.js',
  'vocab/la3-de.js',
  'learn/epik-de.js',
  'learn/bio5-de.js',
  'js/store.js',
  'js/quiz.js',
  'js/train.js',
  'js/ui.js',
  'js/sync.js',
  'js/leaderboard.js',
  'js/learn.js',
  'js/pwa.js',
  'js/app.js'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Einzeln statt addAll: eine fehlende Datei darf nicht die ganze
    // Installation verhindern — sonst bleibt die App ohne Offline-Modus.
    await Promise.all(ASSETS.map(url =>
      cache.add(new Request(url, { cache: 'reload' }))
        .catch(err => console.warn('[sw] nicht gecacht:', url, err))
    ));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(n => n.startsWith('vokabel-quiz-') && n !== CACHE)
      .map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Fremde Gegenstellen (GitHub-API) gehen den SW nichts an.
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      return await fetch(req);
    } catch (err) {
      // Offline und nicht im Cache: bei einem Seitenaufruf wenigstens
      // die App selbst ausliefern statt des Dino-Bildschirms.
      if (req.mode === 'navigate') {
        const shell = await caches.match('index.html') || await caches.match('./');
        if (shell) return shell;
      }
      throw err;
    }
  })());
});

// Die Seite sagt Bescheid, wenn das Kind auf "Neu laden" getippt hat.
self.addEventListener('message', event => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});
