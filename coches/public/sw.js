/* Pages always come from the network and are never stored: their header can show the name of the person logged in.
   Only versioned static files and public photos are cached. */
const VERSION = "v1", STATIC = `static-${VERSION}`, MEDIA = `media-${VERSION}`, OFFLINE = "/offline.html", LIMIT = { [STATIC]: 200, [MEDIA]: 150 };
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.add(new Request(OFFLINE, { cache: "reload" }))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== STATIC && k !== MEDIA).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
async function cacheFirst(req, name) {
  const cache = await caches.open(name), hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === "basic") {
    const copy = res.clone();
    cache.put(req, copy).then(async () => {
      const keys = (await cache.keys()).filter((k) => new URL(k.url).pathname !== OFFLINE);
      await Promise.all(keys.slice(0, Math.max(0, keys.length - LIMIT[name])).map((k) => cache.delete(k)));
    }).catch(() => {});
  }
  return res;
}
self.addEventListener("fetch", (e) => {
  const { request: r } = e, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== self.location.origin) return;
  if (r.mode === "navigate") {
    if (u.pathname.startsWith("/api/")) return;
    e.respondWith(fetch(r).catch(async () => (await caches.match(OFFLINE)) || Response.error()));
  } else if (u.pathname.startsWith("/_next/static/")) e.respondWith(cacheFirst(r, STATIC));
  else if (u.pathname.startsWith("/media/") && !r.headers.has("range")) e.respondWith(cacheFirst(r, MEDIA));
});
