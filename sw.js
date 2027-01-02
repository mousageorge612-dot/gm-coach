/* GM Coach service worker: app shell network-first, fonts/images cache-first, API never cached. */
var V = 'gmc-v57', IMG = 'gmc-img-v1', M3D = 'gmc-3d-v1';
var SHELL = ['./', 'index.html', 'assets/styles.css?v=6', 'assets/core.js?v=6', 'assets/app.js?v=52', 'assets/app2.css?v=14', 'assets/foods.js?v=1', 'assets/body.js?v=1', 'assets/img/logo.png', 'assets/img/icon-192.png',
  'assets/fonts/cairo-arabic-400-normal.woff2', 'assets/fonts/cairo-arabic-700-normal.woff2', 'assets/fonts/cairo-arabic-900-normal.woff2', 'assets/fonts/sf-sports-night.woff2'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(V).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== V && k !== IMG && k !== M3D; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (u.pathname.indexOf('/object/authenticated/') >= 0) return;
  /* 3D explanations: big files that never change for a given ?v, so cache-first in their own cache (kept across app updates) */
  if (u.origin === location.origin && (u.pathname.indexOf('/assets/3d/') >= 0 || u.pathname.indexOf('/assets/gm3d.js') >= 0)) {
    e.respondWith(caches.open(M3D).then(function (c) { return c.match(r).then(function (hit) { return hit || fetch(r).then(function (res) { if (res.ok) c.put(r, res.clone()); return res; }); }); }));
    return;
  }
  if (u.pathname.indexOf('/storage/v1/object/public/') >= 0 || /\.(woff2|png|webp|jpg)$/.test(u.pathname)) {
    e.respondWith(caches.open(IMG).then(function (c) { return c.match(r).then(function (hit) { return hit || fetch(r).then(function (res) { if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res; }); }); }));
    return;
  }
  if (u.origin !== location.origin || u.pathname.indexOf('/admin') === 0) return;
  /* Network first, but on weak internet (no answer in 3 s) serve the saved copy so the app never sits on a black screen. */
  var net = fetch(r).then(function (res) { if (res.ok) { var cp = res.clone(); caches.open(V).then(function (c) { c.put(r, cp); }); } return res; });
  var saved = function () { return caches.match(r).then(function (hit) { return hit || caches.match('index.html'); }); };
  e.respondWith(new Promise(function (ok) {
    var done = false, t = setTimeout(function () { saved().then(function (hit) { if (hit && !done) { done = true; ok(hit); } }); }, 3000);
    net.then(function (res) { if (!done) { done = true; clearTimeout(t); ok(res); } })
      .catch(function () { saved().then(function (hit) { if (!done) { done = true; clearTimeout(t); ok(hit || Response.error()); } }); });
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) if (cs[i].url.indexOf(self.registration.scope) === 0 && 'focus' in cs[i]) return cs[i].focus();
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || './');
  }));
});
self.addEventListener('push', function (e) {
  var d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'GM Coach', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'GM Coach', { body: d.body || '', icon: 'assets/img/icon-192.png', badge: 'assets/img/icon-192.png',
    tag: d.tag || 'gmc', renotify: true, vibrate: [200, 100, 200], data: { url: d.url || './' } }));
});
