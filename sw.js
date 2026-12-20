// FitLog Service Worker v2 (React/Vite Assets + Offline Cache + Push)
const SHELL_CACHE = 'fitlog-shell-v2';
const ASSETS_CACHE = 'fitlog-assets-v1';
const MEDIA_CACHE = 'fitlog-media-v1';
const MAX_ASSET_CACHE_ENTRIES = 60;
const MAX_MEDIA_CACHE_ENTRIES = 80;

async function trimCache(cache, maxEntries) {
  try {
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const excess = keys.length - maxEntries;
    await Promise.all(keys.slice(0, excess).map(k => cache.delete(k)));
  } catch (e) {}
}

const APP_SHELL_URLS = [
  './',
  './index.html',
  './manifest.json',
  './icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.allSettled(
        APP_SHELL_URLS.map(u => cache.add(new Request(u, { cache: 'reload' })))
      );
    } catch (e) {}
    self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter(k => k !== SHELL_CACHE && k !== ASSETS_CACHE && k !== MEDIA_CACHE).map(k => caches.delete(k))
      );
    } catch (e) {}
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // Не перехватываем динамические API-запросы Supabase Auth / REST / Edge Functions
  if (url.hostname.endsWith('.supabase.co')) {
    if (url.pathname.includes('/storage/v1/object/public/')) {
      event.respondWith((async () => {
        const cache = await caches.open(MEDIA_CACHE);
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res && res.ok) {
            cache.put(req, res.clone()).then(() => trimCache(cache, MAX_MEDIA_CACHE_ENTRIES)).catch(() => {});
          }
          return res;
        } catch (e) {
          return new Response('', { status: 504 });
        }
      })());
    }
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Хэшированные ассеты сборки Vite (/assets/...) неизменны — Cache-First с ограничением размера
  if (url.pathname.includes('/assets/') && /\.(?:js|css|woff2?|svg|png)$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(ASSETS_CACHE);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          cache.put(req, res.clone()).then(() => trimCache(cache, MAX_ASSET_CACHE_ENTRIES)).catch(() => {});
        }
        return res;
      } catch (e) {
        return new Response('', { status: 504 });
      }
    })());
    return;
  }

  // index.html и остальные ресурсы: Network-First с fallback в кеш
  event.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    try {
      const res = await fetch(req);
      if (res && res.ok) {
        cache.put(req, res.clone()).catch(() => {});
      }
      return res;
    } catch (e) {
      const exact = await cache.match(req);
      if (exact) return exact;
      const noQuery = await cache.match(req, { ignoreSearch: true });
      if (noQuery) return noQuery;
      if (req.mode === 'navigate') {
        const shell = await cache.match('./index.html', { ignoreSearch: true });
        if (shell) return shell;
      }
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    }
  })());
});

self.addEventListener('push', event => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json() || {};
    } catch (e) {
      const text = event.data.text ? event.data.text() : '';
      payload = { body: text };
    }
  }

  const title = payload.title || 'FitLog · Время тренировки';
  const body = payload.body || 'Пора на тренировку! Открой FitLog и отметь подходы.';
  const page = payload.page || 'workouts';
  const day = payload.day || null;
  const url = payload.url || `./index.html?page=${encodeURIComponent(page)}${day ? `&day=${encodeURIComponent(day)}` : ''}`;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './icon.png',
      badge: './icon.png',
      tag: payload.tag || 'fitlog-workout-reminder',
      renotify: true,
      data: { page, day, url }
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data || {};
  const page = data.page || 'workouts';
  const day = data.day || null;
  const relativeUrl = data.url || `./index.html?page=${encodeURIComponent(page)}${day ? `&day=${encodeURIComponent(day)}` : ''}`;
  const fullUrl = new URL(relativeUrl, self.location.href).href;
  const scopePrefix = new URL('./', self.location.href).href;

  event.waitUntil((async () => {
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windowClients) {
      try {
        if (client.url.startsWith(scopePrefix)) {
          await client.focus();
          client.postMessage({
            type: 'FITLOG_NAVIGATE',
            page,
            day
          });
          return;
        }
      } catch (e) {}
    }
    if (self.clients.openWindow) {
      await self.clients.openWindow(fullUrl);
    }
  })());
});
