// Minimal Service Worker so browsers recognize the controller as an installable PWA.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  // Always network-first for live local development & room connectivity
  event.respondWith(fetch(event.request));
});
