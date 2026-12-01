// Minimal service worker so browsers offer "Install app". Network first, falling back to the last copy when offline.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  // .bin = encrypted art/audio: js/assets.js keeps its own decrypted copies, so a second (ciphertext) copy here would only take space
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin) || /\.bin$/.test(new URL(e.request.url).pathname)) return;
  // cache: 'no-cache' asks the server whether each file changed (a cheap 304 when it hasn't), so after an update every file is the new
  // one: a fresh app.js next to a stale game.js from the browser's 10-minute HTTP cache crashed the game. Page loads (mode 'navigate')
  // can't take an init with the Request itself, so those are fetched by URL.
  e.respondWith(fetch(e.request.mode === 'navigate' ? e.request.url : e.request, { cache: 'no-cache' }).then(r => { const copy = r.clone(); caches.open('tism').then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request)));
});
