/* Soumya Smart School ERP — Admin Mobile App Service Worker (Android & iOS) */
const ADMIN_CACHE = "soumya-admin-app-v10";
const SHELL = [
  "./admin-app.html",
  "./admin-manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-512-maskable.png",
  "./apple-touch-icon.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(ADMIN_CACHE).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== ADMIN_CACHE && k.startsWith("soumya-admin-")).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = req.url || "";
  if (u.includes("script.google.com") || u.includes("script.googleusercontent.com")) return;
  if (new URL(u).origin === self.location.origin) {
    e.respondWith(
      fetch(req, { cache: "no-cache" }).then((r) => {
        if (r && r.status === 200) {
          const cp = r.clone();
          caches.open(ADMIN_CACHE).then((c) => c.put(req, cp)).catch(() => {});
        }
        return r;
      }).catch(() => caches.match(req).then((m) => m || caches.match("./admin-app.html")))
    );
  }
});
