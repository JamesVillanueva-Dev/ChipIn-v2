/* ChipIn service worker: keeps a copy of the app on the device, so it opens with no internet.

   How it works: the first online visit saves every file below. After that, the app always opens from the
   saved copy right away (even on wifi that's connected but has no internet, where requests just hang),
   and each launch quietly checks for newer files in the background. Changes you publish show up on the
   next launch after that.

   Updating: edited files update on their own. Change VERSION only when you remove or rename a file,
   so the old copy gets deleted from people's phones. Add any new file the app needs to FILES.
   (tests/offline.spec.js reads both lines below, and fails if the app loads a file that isn't listed.) */

/** The name of the saved copy. A new name makes phones save a fresh copy and delete the old one. */
const VERSION = 'chipin-v1';
/** Every file the app needs to work offline, relative to this file. './' is the page itself. */
const FILES = [
  './', 'index.html', 'scripts.js', 'styles.css', 'manifest.webmanifest',
  'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'fonts/inter-400.woff2', 'fonts/inter-600.woff2', 'fonts/inter-800.woff2'
];

/**
 * First visit (or a new VERSION): saves every file, then takes over without waiting for old tabs to close.
 * @param {ExtendableEvent} event
 */
function saveApp(event) {
  // cache: 'reload' skips the browser's own short-term cache, so the saved copy is the newest one
  event.waitUntil(caches.open(VERSION)
    .then(cache => cache.addAll(FILES.map(file => new Request(file, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
}

/**
 * Once this version is in charge: deletes copies saved by other versions, and starts answering for open pages.
 * @param {ExtendableEvent} event
 */
function deleteOldCopies(event) {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => name !== VERSION).map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
}

/**
 * Every request for one of the app's own files: answers from the saved copy right away, and fetches the newest
 * copy in the background for next time ("stale while revalidate"). Other sites' requests are left alone.
 * @param {FetchEvent} event
 */
function answerFromSavedCopy(event) {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;

  // In the background: get the newest copy (checking with the server, not the browser's short-term cache) and save it.
  const fresh = fetch(url.href, { cache: 'no-cache' })
    .then(async response => {
      if (response.ok) await (await caches.open(VERSION)).put(request, response.clone());
      return response;
    })
    .catch(() => null);   // offline: keep using the saved copy
  event.waitUntil(fresh);

  // Answer from the saved copy first; the network only if nothing is saved yet.
  event.respondWith((async () =>
    (await caches.match(request, { ignoreSearch: true })) ||
    (await fresh) ||
    (request.mode === 'navigate' && await caches.match('./')) ||   // e.g. opened from an address we didn't save
    Response.error()
  )());
}

self.addEventListener('install', saveApp);
self.addEventListener('activate', deleteOldCopies);
self.addEventListener('fetch', answerFromSavedCopy);
