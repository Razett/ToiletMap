const CACHE = 'toiletmap-static-v62';
const files = [
    '/css/app.css',
    '/js/theme.js',
    '/js/app.js',
    '/js/map.js',
    '/asset/streets.svg?v=2',
    '/asset/login-pin.svg?v=2',
    '/asset/apple-icon-180x180.png?v=2',
    '/asset/offline.html',
];
self.addEventListener('install', (event) =>
    event.waitUntil(
        caches
            .open(CACHE)
            .then((cache) => cache.addAll(files))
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
        event.respondWith(fetch(req).catch(() => caches.match('/asset/offline.html')));
    } else if (files.includes(url.pathname) || files.includes(url.pathname + url.search)) {
        event.respondWith(fetch(req).catch(() => caches.match(url.pathname)));
    }
});
