const CACHE = 'sinetambay-shell-v3'
const APP_SHELL = [
  '/',
  '/manifest.webmanifest',
  '/icons/sinetambay.svg?v=2',
  '/icons/sinetambay-180.png?v=2',
  '/icons/sinetambay-192.png?v=2',
  '/icons/sinetambay-512.png?v=2',
  '/hero-cinema.svg',
]

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))))
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) void caches.open(CACHE).then((cache) => cache.put('/', response.clone()))
      return response
    }).catch(async () => (await caches.match(request)) || (await caches.match('/'))))
    return
  }

  const isAppAsset = url.pathname.startsWith('/assets/') || [
    '/manifest.webmanifest',
    '/icons/sinetambay.svg',
    '/icons/sinetambay-180.png',
    '/icons/sinetambay-192.png',
    '/icons/sinetambay-512.png',
    '/hero-cinema.svg',
    '/favicon.svg',
  ].includes(url.pathname)
  if (!isAppAsset) return

  event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
    if (response.ok && response.type === 'basic') void caches.open(CACHE).then((cache) => cache.put(request, response.clone()))
    return response
  })))
})
