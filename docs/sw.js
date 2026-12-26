// 每日一思 · Service Worker
// 静态壳缓存优先；data.json / archive.json 网络优先、离线回退缓存（忽略时间戳查询串）
const CACHE = 'daily-apk-v3';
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
      .then((cache) => cache.addAll(PRECACHE))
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

function cacheKey(url) {
  return new URL(url.pathname, url.origin).href;
}

function isDataRequest(url) {
  const file = url.pathname.split('/').pop();
  return file === 'data.json' || file === 'archive.json';
}

async function networkFirst(request, url) {
  const cache = await caches.open(CACHE);
  const key = cacheKey(url);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(key, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(key);
    if (cached) return cached;
    return new Response(
      JSON.stringify({ error: 'offline', message: '离线且没有可用缓存' }),
      { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
    );
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) {
    await cache.put(request, response.clone());
  }
  return response;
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
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }),
    );
    return;
  }

  event.respondWith(cacheFirst(request));
});
