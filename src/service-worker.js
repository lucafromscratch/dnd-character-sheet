// The production build supplies the version and integrity of every static file.
const prefix = 'scheda-5e:' + self.registration.scope + ':'
const cacheName = prefix + '__OFFLINE_VERSION__'
const manifest = __OFFLINE_ASSETS__
const url = file => new URL(file, self.registration.scope).href
const assets = new Map(manifest.map(([file, integrity]) => [url(file), integrity]))

self.addEventListener('install', event => {
  // addAll is atomic. A partial deploy must never replace a usable offline copy.
  // Leave an update waiting while a tab still depends on the previous chunks.
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    const requests = Array.from(assets, ([href, integrity]) => new Request(href, {
      integrity,
      cache: href.startsWith(url('assets/')) ? 'default' : 'no-cache',
    }))
    try {
      await cache.addAll(requests)
    } catch (error) {
      await caches.delete(cacheName)
      throw error
    }
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName)
      .map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || request.headers.has('range')) return
  const target = new URL(request.url)
  if (request.mode === 'navigate') target.search = ''
  const key = target.href === self.registration.scope ? url('index.html') : target.href
  if (!assets.has(key)) return

  // Never add runtime requests, imported files or user data to this cache.
  event.respondWith(caches.match(key, { cacheName }).catch(() => undefined)
    .then(hit => hit || fetch(request)))
})
