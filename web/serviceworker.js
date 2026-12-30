const CACHE = 'toiletmap-static-v273';
const files = [
    '/css/core/base.css',
    '/css/core/corners.css?v=261',
    '/css/core/dialog.css?v=262',
    '/css/core/glass-buttons.css?v=261',
    '/css/core/layout.css',
    '/css/core/map.css?v=272',
    '/css/core/search.css?v=247',
    '/css/core/sheet.css?v=261',
    '/css/domains/toilet/card.css',
    '/css/domains/toilet/editor.css?v=261',
    '/css/domains/toilet/reports.css?v=261',
    '/css/pages/login.css?v=229',
    '/css/pages/map.css?v=261',
    '/css/pages/status.css',
    '/js/core/api/endpoints.js',
    '/js/core/api/mapper.js',
    '/js/core/api/service.js',
    '/js/core/common.js',
    '/js/core/http.js',
    '/js/core/location.js',
    '/js/core/map.js?v=273',
    '/js/core/search.js',
    '/js/core/sheet.js',
    '/js/core/theme.js',
    '/js/domains/toilet/api/endpoints.js',
    '/js/domains/toilet/api/mapper.js',
    '/js/domains/toilet/api/place.js',
    '/js/domains/toilet/api/report.js',
    '/js/domains/toilet/card.js',
    '/js/domains/toilet/index.js',
    '/js/pages/login.js',
    '/js/pages/map.js?v=273',
    '/asset/streets.svg?v=2',
    '/asset/login-pin.svg?v=2',
    '/asset/apple-icon-180x180.png?v=2',
    '/asset/route-naver.png',
    '/asset/route-kakao.png',
    '/asset/route-google.png',
    '/asset/offline.html',
];
self.addEventListener('install', (event) =>
    event.waitUntil(
        caches
            .open(CACHE)
            .then((cache) => cache.addAll(files.map(path => new Request(path, { cache: 'reload' }))))
            .then(() => self.skipWaiting())
    )
);
self.addEventListener('activate', (event) =>
    event.waitUntil(
        (async () => {
            for (const key of await caches.keys()) {
                if (key === 'Maptrips-cache-v1.0.0' || (key.startsWith('toiletmap-static-') && key !== CACHE))
                    await caches.delete(key);
            }
            await self.clients.claim();
        })()
    )
);
self.addEventListener('fetch', (event) => {
    const req = event.request,
        url = new URL(req.url);
    if (req.method !== 'GET' || url.origin !== location.origin) return;
    if (req.mode === 'navigate') {
        event.respondWith(fetch(req).catch(() => caches.match('/asset/offline.html', { cacheName: CACHE })));
    } else if (files.includes(url.pathname) || files.includes(url.pathname + url.search)) {
        event.respondWith(fetch(req).catch(() => caches.match(req, { cacheName: CACHE, ignoreSearch: true })));
    }
});
