/* GuardAnvil App — offline-first service worker. (c) Tom Coady — All Rights Reserved. */
const VERSION = "guardanvil-app-v10";
const PRECACHE = [
  "/app/", "/app/index.html", "/app/app.js", "/app/styles.css", "/app/manifest.webmanifest",
  "/app/icons/icon-192.png", "/app/icons/icon-512.png", "/app/icons/icon-maskable-512.png", "/app/icons/apple-touch-icon.png"
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k.startsWith("guardanvil-app-")).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/app/")) return;
  if (req.mode === "navigate") {
    // Network first for the page shell, fall back to cached app when offline.
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone(); caches.open(VERSION).then((c) => c.put("/app/index.html", copy)); return res;
    }).catch(() => caches.match("/app/index.html").then((r) => r || caches.match("/app/"))));
    return;
  }
  // Cache first for static assets, refresh in the background.
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((cached) => {
    const net = fetch(req).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => cached);
    return cached || net;
  }));
});
