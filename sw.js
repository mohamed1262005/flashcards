/* flashcards: the app shell and the word list stay available with no internet.
   The shell is served from the cache first and refreshed in the background;
   the word list tries the network first so a new version lands, and falls
   back to the cached copy when there is none. */
var CACHE = 'flashcards-v14';
var FONTS = 'flashcards-fonts-v1';
var PIC_CACHE = 'flashcards-pics-v1';
var PIC_MAX = 600;   /* the pictures he has seen, capped so the phone never fills up */
var SHELL = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];
var DATA = ['./cards.json'];

/* keep the picture cache bounded: the oldest entries go first */
function trimPics(c) {
  c.keys().then(function (keys) {
    var over = keys.length - PIC_MAX;
    if (over <= 0) return;
    for (var i = 0; i < over; i++) c.delete(keys[i]);
  }).catch(function () {});
}

function put(req, res) {
  if (!res || !res.ok) return;
  caches.open(CACHE).then(function (c) { c.put(req, res); }).catch(function () {});
}

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return c.addAll(SHELL).then(function () {
        return c.addAll(DATA).catch(function () {});
      });
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== FONTS && k !== PIC_CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  /* the pictures live on Wikimedia. once a card with a picture has been
     opened that picture stays on the device, so it still shows with no
     internet instead of turning into an empty box */
  if (url.hostname === 'upload.wikimedia.org') {
    e.respondWith(
      caches.open(PIC_CACHE).then(function (c) {
        return c.match(req).then(function (hit) {
          if (hit) return hit;
          return fetch(req).then(function (res) {
            if (res && (res.ok || res.type === 'opaque')) {
              c.put(req, res.clone()).then(function () { trimPics(c); }).catch(function () {});
            }
            return res;
          });
        });
      })
    );
    return;
  }

  /* the typeface comes from Google: once it is on the device the page keeps
    the same look with no signal, and it never waits on the network */
 if (/(^|\.)fonts\.googleapis\.com$/.test(url.hostname) || /(^|\.)fonts\.gstatic\.com$/.test(url.hostname)) {
 e.respondWith(
 caches.open(FONTS).then(function (c) {
 return c.match(req).then(function (hit) {
 if (hit) return hit;
 return fetch(req).then(function (res) { if (res) { c.put(req, res.clone()).catch(function () {}); } return res; })
 .catch(function () { return hit || Response.error(); });
 });
 })
 );
 return;
 }
 if (url.origin !== location.origin) return;

  /* the worker itself and the page are always asked for fresh: a deploy has
     to reach him on the next load, not on the one after a cache window */
  if (url.pathname.slice(-6) === 'sw.js') {
    e.respondWith(fetch(req, {cache: 'no-store'}).catch(function () { return caches.match(req); }));
    return;
  }

  var isDoc = req.mode === 'navigate' || (req.headers.get('accept') || '').indexOf('text/html') >= 0;
  if (isDoc) {
    e.respondWith(
      /* no-store: the browser's own ten-minute cache must never hand him a
         page that is older than the one on the server */
      fetch(req, { cache: 'no-store' }).then(function (res) { put(req, res.clone()); return res; })
        .catch(function () {
          return caches.match('./index.html').then(function (hit) {
            return hit || caches.match('./');
          });
        })
    );
    return;
  }

  if (url.pathname.slice(-10) === 'cards.json') {
    e.respondWith(
      fetch(req, { cache: 'no-store' }).then(function (res) { put(req, res.clone()); return res; })
        .catch(function () { return caches.match(req); })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) { put(req, res.clone()); return res; }).catch(function () { return hit; });
      return hit || net;
    })
  );
});
