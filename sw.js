const CACHE_NAME = 'msg-gen-v1';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json'
];

// Install: cache core assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_TO_CACHE))
  );
  self.skipWaiting();
});

// Activate: clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Fetch: handle share target POST and cache-first for assets
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Handle Share Target: intercept POST to /share.html
  if (event.request.method === 'POST' && url.pathname.endsWith('/share.html')) {
    event.respondWith(
      (async () => {
        const formData = await event.request.formData();
        const imageFile = formData.get('image');

        // Store the shared image in a temporary cache
        if (imageFile) {
          const cache = await caches.open('shared-images');
          await cache.put('/shared-image', new Response(imageFile, {
            headers: {
              'Content-Type': imageFile.type,
              'X-Filename': imageFile.name
            }
          }));
        }

        // Redirect to the main page with a flag
        return Response.redirect('./index.html?shared=1', 303);
      })()
    );
    return;
  }

  // Cache-first strategy for GET requests
  if (event.request.method === 'GET') {
    event.respondWith(
      caches.match(event.request).then((cached) => cached || fetch(event.request))
    );
  }
});
