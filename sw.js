/* ChipIn service worker: keeps a copy of the app on the device, so it opens with no internet.

   How it works: the first online visit saves every file below. After that, the app always opens from the
   saved copy right away (even on wifi that's connected but has no internet, where requests just hang),
   and each launch quietly checks for newer files in the background. Changes you publish show up on the
   next launch after that.

   Updating: edited files update on their own. Change VERSION only when you remove or rename a file,
   so the old copy gets deleted from people's phones. Add any new file the app needs to FILES. */
const VERSION = 'chipin-v1';
const FILES = [
  './', 'index.html', 'scripts.js', 'styles.css', 'manifest.webmanifest',
  'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'fonts/inter-400.woff2', 'fonts/inter-600.woff2', 'fonts/inter-800.woff2'
];

self.addEventListener('install', e => {
  // cache: 'reload' skips the browser's own short-term cache, so the saved copy is the newest one
  e.waitUntil(caches.open(VERSION)
    .then(cache => cache.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;   // only the app's own files

  // In the background: get the newest copy (checking with the server, not the browser's short-term cache) and save it.
  const fresh = fetch(url.href, { cache: 'no-cache' })
    .then(async res => {
      if (res.ok) await (await caches.open(VERSION)).put(req, res.clone());
      return res;
    })
    .catch(() => null);   // offline: keep using the saved copy
  e.waitUntil(fresh);

  // Answer from the saved copy first; the network only if nothing is saved yet.
  e.respondWith((async () =>
    (await caches.match(req, { ignoreSearch: true })) ||
    (await fresh) ||
    (req.mode === 'navigate' && await caches.match('./')) ||   // e.g. opened from an address we didn't save
    Response.error()
  )());
});
