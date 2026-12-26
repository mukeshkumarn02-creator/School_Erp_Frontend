/* Soumya Smart School ERP — Student & Parent Mobile App Service Worker (v1) */
const STU_CACHE = "soumya-student-app-v1";
const SHELL = [
  "./student-app.html",
  "./student-manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-512-maskable.png",
  "./apple-touch-icon.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(STU_CACHE).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== STU_CACHE && k.startsWith("soumya-student-")).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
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
          caches.open(STU_CACHE).then((c) => c.put(req, cp)).catch(() => {});
        }
        return r;
      }).catch(() => caches.match(req).then((m) => m || caches.match("./student-app.html")))
    );
  }
});

self.addEventListener("message", (e) => {
  const data = e.data || {};
  if (data.type === "SHOW_LOCAL_NOTIFICATION" && self.registration && self.registration.showNotification) {
    e.waitUntil(
      self.registration.showNotification(data.title || "School Notice", {
        body: data.body || "",
        icon: "./icon-192.png",
        badge: "./icon-192.png",
        tag: data.tag || ("stu-ntf-" + Date.now()),
        renotify: true,
        vibrate: [180, 80, 180],
        data: { url: data.url || "./student-app.html?tab=notices" }
      }).catch(() => {})
    );
  }
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const targetUrl = (e.notification.data && e.notification.data.url) || "./student-app.html?tab=notices";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const c of clients) {
        if (c.url && c.url.includes("student-app.html") && "focus" in c) {
          c.postMessage({ type: "OPEN_NOTICES_TAB" });
          return c.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
