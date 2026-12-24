// Version and asset paths come from the production build. Cache only app files.
self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(assets)));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('respira-') && name !== version) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.search) return;
  const navigate = request.mode === 'navigate';
  if (!navigate && !assets.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    if (navigate) {
      try {
        const response = await fetch(request);
        if (response.ok || response.status < 500) return response;
      } catch { /* Offline launch */ }
      return (await cache.match('/index.html')) || Response.error();
    }
    return (await cache.match(url.pathname)) || fetch(request);
  })());
});
