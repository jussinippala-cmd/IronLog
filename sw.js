const CACHE_NAME = 'rautaloki-v22';
// Exercise videos are kept over app updates. Raise this when a video changes.
const VIDEO_CACHE = 'rautaloki-videot-v1';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './logic.js', './sounds.js',
  './data.js',
  './platform.js',
  './extras.js','./settings.js',
  './app.js',
  './manifest.json',
  './icons/icon-192x192.png',
  './icons/icon-512x512.png',
  './fonts/DMSans.woff2',
  './fonts/BarlowCondensed-700.woff2',
  './fonts/BarlowCondensed-800.woff2',
  './fonts/BarlowCondensed-900.woff2'
];

// Install — cache core assets
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

// Activate — clean old caches
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME && k !== VIDEO_CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Notification click — focus the app (or open it) instead of doing nothing
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if ('focus' in c) return c.focus();
      }
      return clients.openWindow('./');
    })
  );
});

// Video — fetched whole once, then from the cache, so it also works offline.
// Browsers ask for it in parts (Range), and iPhones accept nothing else.
async function video(req) {
  const url = req.url.split('?')[0];
  const cache = await caches.open(VIDEO_CACHE);
  let res = await cache.match(url);
  if (!res) {
    res = await fetch(url);
    if (res.status !== 200) return res;
    await cache.put(url, res.clone()).catch(() => {}); // storage full: just play it
  }
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (!m || (!m[1] && !m[2])) return res;
  const data = await res.arrayBuffer(), size = data.byteLength;
  const from = m[1] ? +m[1] : Math.max(0, size - m[2]);
  const to = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(data.slice(from, to + 1), { status: 206, headers: {
    'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes',
    'Content-Range': `bytes ${from}-${to}/${size}`, 'Content-Length': String(to - from + 1)
  } });
}

// Fetch — network first, fall back to cache
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (/\.webm(\?|$)/.test(e.request.url)) { e.respondWith(video(e.request)); return; }
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(e.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
