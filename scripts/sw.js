// The production build supplies SHELL, FILES and PACKS with content revisions.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' })))),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('flight-shell-') && key !== SHELL) await caches.delete(key)
      }
      // Scenery survives code-only updates. Only discard obsolete file revisions.
      const cache = await caches.open('flight-assets')
      const activePacks = new Set(PACKS.map((url) => new URL(url, self.location.origin).href))
      for (const request of await cache.keys()) {
        if (!activePacks.has(request.url)) await cache.delete(request)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'apply-update') event.waitUntil(self.skipWaiting())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin) return
  const path = url.pathname === '/' ? '/index.html' : url.pathname
  // The game streams and verifies large assets directly through Cache Storage.
  if (!FILES.includes(path)) return
  event.respondWith(caches.open(SHELL).then(async (cache) => (await cache.match(path)) ?? fetch(request)))
})
