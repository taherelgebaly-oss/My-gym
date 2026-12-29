const CACHE_NAME = 'my-gym-v4';
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone());
      if (fallbackUrl) {
        cache.put(fallbackUrl, response.clone());
      }
      return response;
    }
    throw new Error(`HTTP ${response ? response.status : 'unknown'}`);
  } catch {
    const cached =
      (await cache.match(request, { ignoreSearch: true })) ||
      (fallbackUrl ? await cache.match(fallbackUrl, { ignoreSearch: true }) : null) ||
      (await cache.match('./index.html', { ignoreSearch: true })) ||
      (await cache.match('./', { ignoreSearch: true }));

    if (cached) return cached;
    return new Response('Offline', {
      status: 503,
      statusText: 'Offline',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

async function cacheFirstWithRefresh(request, event) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: true });

  const refreshPromise = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(refreshPromise);
    return cached;
  }

  const networkResponse = await refreshPromise;
  return networkResponse || Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const accept = request.headers.get('accept') || '';
  const isHtmlRequest =
    request.mode === 'navigate' ||
    accept.includes('text/html') ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');
  const isManifest = url.pathname.endsWith('/manifest.json');

  // Network-first for HTML pages and manifest to prevent stale/blank screens after updates
  if (isHtmlRequest || isManifest) {
    event.respondWith(
      networkFirst(request, isHtmlRequest ? './index.html' : './manifest.json')
    );
    return;
  }

  // Cache-first with background refresh for static assets (icons, etc.)
  event.respondWith(cacheFirstWithRefresh(request, event));
});
