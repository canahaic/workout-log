// Offline support. The app always opens from the saved copy, so it starts
// instantly whatever the signal is like. After each start the page asks for a
// check: every file is compared with the server's, and if anything changed the
// whole set is replaced at once (never a mix of old and new files).
//
// Publishing an update needs no version change here. Only when you add or
// remove a file: update APP_FILES and raise the number in APP_CACHE.
const APP_CACHE = 'workout-log-v28';
const FONT_CACHE = 'workout-log-fonts';
const APP_FILES = [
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
  './js/records.js',
  './js/store.js',
  './js/exercises.js',
  './js/timing.js',
  './js/analysis.js',
  './js/plan.js',
  './js/recovery.js',
  './js/ui.js',
  './js/split.js',
  './js/suggest.js',
  './js/today.js',
  './js/picker.js',
  './js/rest.js',
  './js/hold.js',
  './js/log.js',
  './js/history.js',
  './js/charts.js',
  './js/setschart.js',
  './js/settings.js',
  './js/backup.js',
];
const HOME = new URL('./', self.location).pathname;

// Saved files are marked no-cache: otherwise the browser may keep using its own
// in-memory copy of one after an update and mix old files with new ones.
const forCache = (body, response) => new Response(body, {
  headers: { 'Content-Type': response.headers.get('Content-Type') || '', 'Cache-Control': 'no-cache' },
});

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    await Promise.all(APP_FILES.map(async f => {
      const response = await fetch(f, { cache: 'reload' });
      if (!response.ok) throw new Error(`${f}: ${response.status}`);
      await cache.put(f, forCache(await response.arrayBuffer(), response));
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k.startsWith('workout-log-') && k !== APP_CACHE && k !== FONT_CACHE);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    // Pages opened with the previous version's files should move on too.
    if (old.length) await tellPages();
  })());
});

const tellPages = async () => (await self.clients.matchAll()).forEach(c => c.postMessage('updated'));

const sameBytes = (a, b) => {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  return x.every((v, i) => v === y[i]);
};
async function checkForUpdate() {
  const cache = await caches.open(APP_CACHE);
  const files = await Promise.all(APP_FILES.map(async f => {
    const [fresh, saved] = await Promise.all([fetch(f, { cache: 'no-cache' }), cache.match(f)]);
    if (!fresh.ok) throw new Error(`${f}: ${fresh.status}`);
    const body = await fresh.arrayBuffer();
    return { f, copy: forCache(body, fresh), same: saved && sameBytes(body, await saved.arrayBuffer()) };
  }));
  const changed = files.filter(x => !x.same);
  if (!changed.length) return;
  await Promise.all(changed.map(x => cache.put(x.f, x.copy)));
  await tellPages();
}
let lastCheck = 0;
const check = () => {
  lastCheck = Date.now();
  return checkForUpdate().catch(() => { /* offline: next time */ });
};
self.addEventListener('message', event => {
  if (event.data === 'check-for-update') event.waitUntil(check());
});
// The page normally asks. If it hasn't soon after opening, check anyway: the
// saved copy may be an old or broken one (say, saved while an update was still
// being published), and it would never be replaced otherwise.
const checkIfNotAsked = async opened => {
  await new Promise(done => setTimeout(done, 5000));
  if (lastCheck < opened) await check();
};

// Fonts: keep a copy so the app looks the same offline, and don't let a bad
// connection hold up the page while they load.
async function font(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const load = fetch(request).then(async response => {
    if (response.ok || response.type === 'opaque') await (await caches.open(FONT_CACHE)).put(request, response.clone());
    return response;
  });
  return Promise.race([load, new Promise(done => setTimeout(() => done(Response.error()), 3000))]);
}

async function appFile(event) {
  // The tests should see the files as they are now.
  const page = event.clientId && await self.clients.get(event.clientId);
  if (page && new URL(page.url).pathname.startsWith(HOME + 'tests/')) return fetch(event.request);
  const cache = await caches.open(APP_CACHE);
  return (await cache.match(event.request, { ignoreSearch: true })) || fetch(event.request);
}

self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET') return;
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith(font(request).catch(() => Response.error()));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    if (url.pathname !== HOME && url.pathname !== HOME + 'index.html') return;
    event.waitUntil(checkIfNotAsked(Date.now()));
    event.respondWith((async () => (await (await caches.open(APP_CACHE)).match('./index.html')) || fetch(request))());
    return;
  }
  event.respondWith(appFile(event));
});
