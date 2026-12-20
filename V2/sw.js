const CACHE_NAME = 'oxford5000-hig-pwa-v44';
const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './design-system.css',
  './app.js',
  './vendor/ts-fsrs.js',
  './fsrs-scheduler.js',
  './fsrs-review-log.js',
  './fsrs-optimizer.js',
  './fsrs-optimizer-worker.js',
  './fsrs-config.json',
  './streak-service.js',
  './segmented-slider.js',
  './haptics-service.js',
  './retrieval-tempo.js',
  './retrieval-scaffolding.js',
  './lemma-service.js',
  './keyboard-compat.js',
  './reader-research.js',
  './visual-feedback-mode.js',
  './sweet-spot.js',
  './folder-tree.js',
  './synonym-branches.js',
  './entitlement-service.js',
  './languages/registry.js',
  './languages/grammar-registry.js',
  './packs/pack-loader.js',
  './packs/catalog.json',
  './gemini-client.js',
  './ai-router.js',
  './audio-engine.js',
  './anti-shelf-help.js',
  './french-abitur-data.js',
  './french-grammar.js',
  './feed-schema-data.js',
  './feed-recommender.js',
  './dopamine-feed.js',
  './daily-loop.js',
  './cross-translate.js',
  './vocab-calendar.js',
  './book-reader.js',
  './vocab-podcast.js',
  './podcast-studio.js',
  './backup-sync.js',
  './quick-share.js',
  './nas-sync.js',
  './ux-assistant.js',
  './firebase-config.js',
  './abitur.js',
  './grammar-tracker.js',
  './grammar-dashboard.js',
  './grammar-submissions.js',
  './grammar-chapters.js',
  './grammar-compass.js',
  './grammar-vault.js',
  './example-translator.js',
  './daily-dose-overlay.js',
  './learner-profile.js',
  './exam-plan.js',
  './exam-autopilot-ui.js',
  './oral-exam.js',
  './word-upgrade.js',
  './widget-bridge.js',
  './importers/deck-importer.js',
  './importers/deck-workshop.js',
  './importers/deck-sources.js',
  './grammar-rules.json',
  './manifest.webmanifest',
  './data/folders.json',
  './data/oxford-index.json',
  './data/oxford-a1.json',
  './data/oxford-a2.json',
  './data/oxford-b1.json',
  './data/oxford-b2.json',
  './data/oxford-c1.json',
  './data/vocab.json',
  './data/french-vocab.json',
  './data/settings.json',
  './data/grammar-chapters.json',
  './abitur-tasks.json',
  './icons/app-icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './assets/icon-fixed.png',
  './assets/icon-variants/variant-1.jpg',
  './assets/icon-variants/variant-2.jpg',
  './assets/icon-variants/variant-3.jpg',
  './assets/icon-variants/variant-4.png',
  './assets/icon-variants/variant-5.png',
  './assets/icon-variants/variant-6.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(APP_SHELL.map((asset) => cache.add(new Request(asset, { cache: 'reload' }))))
      )
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .catch(() => {})
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  event.respondWith(
    (async () => {
      const normalizedKey = `${url.origin}${url.pathname === '/' ? '/index.html' : url.pathname}`;
      try {
        // Never pass init options to a `mode: 'navigate'` Request (throws TypeError in Chromium).
        const networkRes =
          req.mode === 'navigate'
            ? await fetch(req)
            : await fetch(req.url, { cache: 'no-store', credentials: 'same-origin' });
        if (networkRes && networkRes.ok && networkRes.type !== 'opaqueredirect') {
          try {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(normalizedKey, networkRes.clone());
          } catch {
            // Ignore cache storage errors in restricted iframe/private modes
          }
        }
        return networkRes;
      } catch {
        try {
          const cache = await caches.open(CACHE_NAME);
          const cached =
            (await cache.match(normalizedKey)) ||
            (await cache.match(req, { ignoreSearch: true })) ||
            (req.mode === 'navigate' ? await cache.match('./index.html') : undefined);
          if (cached) return cached;
        } catch {
          // Ignore cache read failures
        }
        return new Response('Offline — bitte erneut verbinden', { status: 503 });
      }
    })()
  );
});
