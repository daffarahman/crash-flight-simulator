// The production build supplies SHELL, FILES and PACKS with content revisions.
// Cloudflare redirects /index.html to /. A redirected response cannot satisfy
// a browser navigation from the service worker, even when its status is 200.
const shellPath = (path) => (path === '/index.html' ? '/' : path)
const shellPaths = FILES.map(shellPath)
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL)
      await cache.addAll(shellPaths.map((url) => new Request(url, { cache: 'reload' })))
      // Recover broken installs even if the game can't open its update menu.
      // Healthy installs still choose when to apply updates during play.
      if ((await caches.match('/index.html'))?.redirected) await self.skipWaiting()
    })(),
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
      // Keep existing offline downloads through the aircraft rename. Match
      // the complete revision URL, including its path or query-string hash.
      const renamed = new Map()
      for (const url of activePacks) {
        const previous = url.replace(/\/[a-z]+(\d{3}\.(?:bin|json))(?=\?|$)/, '/$1')
        if (previous !== url) renamed.set(previous, url)
      }
      for (const request of await cache.keys()) {
        if (activePacks.has(request.url)) continue
        const next = renamed.get(request.url)
        if (next && !(await cache.match(next))) {
          const data = await cache.match(request)
          if (data) await cache.put(next, data).catch(() => {})
        }
        await cache.delete(request)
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
  const path = shellPath(url.pathname)
  // The game streams and verifies large assets directly through Cache Storage.
  if (!shellPaths.includes(path)) return
  event.respondWith(caches.open(SHELL).then(async (cache) => (await cache.match(path)) ?? fetch(request)))
})
