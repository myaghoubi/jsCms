/* Service Worker — کش آفلاین + مدیریت نسخه برنامه */
importScripts('./version.js');

const CACHE = 'jcms-app-v' + self.APP_VERSION;
const EXT_CACHE = 'jcms-ext-v1'; // کتابخانه‌های خارجی (TinyMCE از cdnjs)

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './version.js',
  './css/app.css',
  './js/db.js',
  './js/store.js',
  './js/ui.js',
  './js/blocks.js',
  './js/app.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (e) => {
  // عمداً skipWaiting نمی‌زنیم؛ کاربر با زدن «به‌روزرسانی» فعال‌سازی را تأیید می‌کند.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== EXT_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
  if (e.data === 'GET_VERSION' && e.source) e.source.postMessage({ type: 'VERSION', version: self.APP_VERSION });
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.match(req, { ignoreSearch: true }).then(
        (hit) =>
          hit ||
          fetch(req).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))
      )
    );
    return;
  }

  // کتابخانه‌های خارجی: stale-while-revalidate
  if (url.hostname === 'cdnjs.cloudflare.com') {
    e.respondWith(
      caches.open(EXT_CACHE).then((cache) =>
        cache.match(req).then((hit) => {
          const net = fetch(req)
            .then((res) => {
              if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
              return res;
            })
            .catch(() => hit);
          return hit || net;
        })
      )
    );
  }
});
