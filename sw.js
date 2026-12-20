/* MD Pins service worker - offline first with automatic update.
   Strategy: serve from cache instantly; in the background fetch the new version,
   and when its content changed, replace the cache and tell the page to reload. */
var CACHE = 'mdpins-v1.5.5';
var CORE = ['./', 'index.html', 'p.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(CORE.map(function (u) { return c.add(new Request(u, { cache: 'reload' })).catch(function () { }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('mdpins-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function notify() {
  self.clients.matchAll({ type: 'window' }).then(function (cs) { cs.forEach(function (c) { c.postMessage({ type: 'UPDATED' }); }); });
}

function refresh(req, cache) {
  return fetch(new Request(req.url, { cache: 'no-cache' })).then(function (res) {
    if (!res || !res.ok) return null;
    var copy = res.clone();
    return cache.match(req, { ignoreSearch: true }).then(function (old) {
      if (!old) return cache.put(req, copy);
      return Promise.all([old.clone().text(), res.clone().text()]).then(function (t) {
        return cache.put(req, copy).then(function () { if (t[0] !== t[1]) notify(); });
      });
    });
  }).catch(function () { return null; });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return; // never cache maps/cloud/other origins
  e.respondWith(caches.open(CACHE).then(function (cache) {
    var key = req.mode === 'navigate' && !/p\.html$/.test(url.pathname) ? new Request('index.html') : req;
    return cache.match(key, { ignoreSearch: true }).then(function (hit) {
      var net = refresh(key, cache);
      if (hit) { e.waitUntil(net); return hit; }
      return net.then(function () { return cache.match(key, { ignoreSearch: true }); }).then(function (r) {
        return r || fetch(req);
      });
    });
  }));
});
