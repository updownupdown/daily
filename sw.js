// Daily's offline worker. Everything comes from the network first, so a reload always
// shows the newest app and the newest day; the caches are only for reading offline.
const BUILD = '__BUILD_ID__';
const SHELL = `daily-shell-${BUILD}`;
const DAYS = 'daily-days';
const SHELL_FILES = [
  './', './index.html', './manifest.webmanifest', './app/app.js', './app/weather.js', './app/wiki.js', './app/speech.js', './app/player.js', './app/build.js', './app/styles.css',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
  './fonts/outfit-latin-wght-normal.woff2', './fonts/outfit-latin-ext-wght-normal.woff2',
  './fonts/newsreader-latin-wght-normal.woff2', './fonts/newsreader-latin-ext-wght-normal.woff2',
  './fonts/newsreader-latin-wght-italic.woff2', './fonts/newsreader-latin-ext-wght-italic.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('daily-shell-') && key !== SHELL) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/version.json')) return; // always live
  if (url.pathname.includes('/audio/')) return; // audio streams straight from the network (range requests)
  const isDay = /\/days\/[^/]+\.json$/.test(url.pathname);
  event.respondWith((async () => {
    const cacheName = isDay ? DAYS : SHELL;
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) {
        const copy = res.clone();
        caches.open(cacheName).then((c) => c.put(isDay ? url.pathname : req, copy)).catch(() => {});
      }
      return res;
    } catch (err) {
      const cache = await caches.open(cacheName);
      const hit = await cache.match(isDay ? url.pathname : req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const shell = await caches.open(SHELL);
        const page = (await shell.match('./index.html')) || (await shell.match('./'));
        if (page) return page;
      }
      throw err;
    }
  })());
});
