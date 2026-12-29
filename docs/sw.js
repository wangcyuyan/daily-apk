// 每日一思 · Service Worker v4
// 静态壳：缓存优先 + 后台刷新；data.json / archive.json：网络优先（带超时）、离线回退缓存
const CACHE = 'daily-apk-v106';
const DATA_TIMEOUT_MS = 4000;
const PRECACHE = [
  './',
  './index.html',
  './styles.css',
  './core.js',
  './app.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.allSettled(PRECACHE.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('daily-apk-') && key !== CACHE)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function cacheKey(url) {
  return new URL(url.pathname, url.origin).href;
}

function isDataRequest(url) {
  const file = url.pathname.split('/').pop();
  return file === 'data.json' || file === 'archive.json';
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

async function networkFirst(request, url) {
  const cache = await caches.open(CACHE);
  const key = cacheKey(url);
  try {
    const response = await withTimeout(fetch(request), DATA_TIMEOUT_MS);
    if (response && response.ok) {
      await cache.put(key, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(key);
    if (cached) return cached;
    return new Response(
      JSON.stringify({ error: 'offline', message: '离线且没有可用缓存' }),
      { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } },
    );
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(cacheKey(new URL(request.url)), { ignoreSearch: true });
  const refresh = fetch(request).then((response) => {
    if (response && response.ok) return cache.put(cacheKey(new URL(request.url)), response.clone()).then(() => response);
    return response;
  }).catch(() => null);
  if (cached) return cached;
  const response = await refresh;
  if (response) return response;
  return new Response('离线且没有可用缓存', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isDataRequest(url)) {
    event.respondWith(networkFirst(request, url));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(cacheKey(url), copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          return (await cache.match('./index.html', { ignoreSearch: true })) || (await cache.match('./', { ignoreSearch: true })) || Response.error();
        }),
    );
    return;
  }

  event.respondWith(cacheFirst(request));
});
