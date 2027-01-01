/* Soumya Smart School ERP — Instant Cache + Fresh Update Service Worker */
const CACHE_NAME = "soumya-erp-pwa-v64";
const APP_SHELL = [
  "./",
  "./index.html",
  "./barcode_attendance.js",
  "./manifest.json",
  "./login-banner.jpg",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-512-maskable.png",
  "./apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          APP_SHELL.map((u) =>
            fetch(new Request(u, { cache: "reload" }))
              .then((res) => (res && res.status === 200 ? cache.put(u, res) : null))
              .catch(() => {})
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = req.url || "";
  if (url.includes("script.google.com") || url.includes("script.googleusercontent.com")) return;

  const parsed = new URL(url);
  if (parsed.origin !== self.location.origin) return;

  // Never serve stale sw.js
  if (parsed.pathname.endsWith("/sw.js")) {
    event.respondWith(fetch(req, { cache: "no-store" }));
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req, { ignoreSearch: true }).then((cached) => {
        const networkFetch = fetch(req, { cache: "no-store" })
          .then((res) => {
            if (res && res.status === 200) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached || cache.match("./index.html"));

        // Serve cached shell immediately (<30ms) while refreshing cache silently in background
        if (cached) {
          event.waitUntil(networkFetch.catch(() => {}));
          return cached;
        }
        return networkFetch;
      })
    )
  );
});
