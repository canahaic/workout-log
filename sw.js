// Change this version whenever you publish an app update.
const CACHE_NAME = 'workout-log-v21';
const APP_FILES = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './css/style.css',
  './css/themes.css',
  './js/theme-boot.js',
  './js/app.js',
  './js/config.js',
  './js/util.js',
  './js/library.js',
  './js/store.js',
  './js/exercises.js',
  './js/analysis.js',
  './js/ui.js',
  './js/log.js',
  './js/history.js',
  './js/charts.js',
  './js/settings.js',
  './js/backup.js',
];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_FILES);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key =>
          key.startsWith('workout-log-') &&
          key !== CACHE_NAME
        )
        .map(key => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;

  // Google Fonts: keep a copy so the app looks the same offline.
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok || response.type === 'opaque') (await caches.open(CACHE_NAME)).put(request, response.clone());
      return response;
    })());
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Always get the latest HTML when online.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, {
          cache: 'no-store'
        });
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put('./index.html', response.clone());
        }
        return response;
      } catch {
        return (await caches.match(request)) ||
               (await caches.match('./index.html')) ||
               Response.error();
      }
    })());
    return;
  }

  // Network first for other same-origin assets too.
  event.respondWith((async () => {
    try {
      const response = await fetch(request, {
        cache: 'no-store'
      });
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch {
      return (await caches.match(request)) || Response.error();
    }
  })());
});
