// WiserFiles Service Worker — caches the app shell for offline access.
// Bump CACHE_NAME on every deploy so existing clients drop the old cache
// (activate deletes anything that isn't the current name).
const CACHE_NAME = "wiserfiles-v2";

const APP_SHELL = [
  "/",
  "/faq",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/sample.pdf",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(APP_SHELL);
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  // Only handle same-origin GET requests.
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API requests or Clerk auth.
  if (url.pathname.startsWith("/api/")) return;
  if (url.pathname.includes("clerk")) return;

  // Network-first: always fetch fresh pages and /_next/static JS/CSS so a
  // deploy's new bundles are picked up on the next normal reload. Only fall
  // back to the cache when the network is unavailable (offline), so a stale
  // page/JS chunk is never served while we have connectivity.
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // Cache successful same-origin responses for offline use.
        if (response && response.status === 200 && response.type === "basic") {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, clone);
          });
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
