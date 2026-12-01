// Bloom service worker: makes the app open offline and shows reminder notifications.
const CACHE = 'bloom-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/apple-touch-icon.png', '/icons/icon.svg'];

// Cache the app shell plus the built JS, CSS and fonts it points to, so the app opens offline.
async function precache() {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL);
  const html = await (await cache.match('/')).text();
  const assets = [...html.matchAll(/\/assets\/[^"' )]+/g)].map(m => m[0]);
  await cache.addAll(assets);
  for (const css of assets.filter(a => a.endsWith('.css'))) {
    const text = await (await cache.match(css)).text();
    const fonts = [...text.matchAll(/\/assets\/[^"' )]+latin-wght[^"' )]*\.woff2/g)].map(m => m[0]);
    await cache.addAll(fonts);
  }
}

self.addEventListener('install', event => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  // Pages: try the network so updates arrive, fall back to the cached app when offline.
  if (req.mode === 'navigate') {
    // Give a slow connection four seconds before opening the saved copy instead.
    const net = fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put('/', copy)); }
      return res;
    });
    const fallback = new Promise(resolve => setTimeout(resolve, 4000)).then(() => caches.match('/'));
    event.respondWith(
      Promise.race([net, fallback])
        .then(res => res || net)
        .catch(() => caches.match('/')),
    );
    return;
  }

  // Built files have a hash in their name, so a cached copy never goes stale.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      })),
    );
    return;
  }

  // Everything else: serve from cache if there, refresh in the background.
  event.respondWith(
    caches.match(req).then(hit => {
      const net = fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      });
      return hit || net;
    }),
  );
});

self.addEventListener('push', event => {
  let msg = { title: 'Bloom', body: 'You have a reminder from Bloom.' };
  try { msg = Object.assign(msg, event.data.json()); } catch (_) { /* keep defaults */ }
  event.waitUntil(self.registration.showNotification(msg.title, {
    body: msg.body,
    tag: msg.tag,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: msg.url || '/' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if ('focus' in c) { if (target !== '/' && 'navigate' in c) await c.navigate(target); return c.focus(); }
    }
    return self.clients.openWindow(target);
  })());
});
