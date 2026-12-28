// Lets the app open without an internet connection once it has been visited.
// Always tries the network first so updates show up straight away.
const CACHE = 'chomp-v1';
const FILES = ['./', './index.html', './solver.js', './rules.js', './worker.js', './manifest.webmanifest',
  './icon.svg', './icon-180.png', './icon-512.png', './icon-maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  // Clear out this app's own old copies only: other apps on the same website keep theirs in the same place.
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('chomp-') && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
