/* Penderie hors ligne. Le code : réseau d'abord. Le modèle de détourage et le moteur : une fois téléchargés, gardés. */
const VERSION = "penderie-3", LOURD = "penderie-lourd-1";
const BASE = ["./", "index.html", "style.css", "manifest.webmanifest", "js/app.js", "js/store.js", "js/scene.js", "js/image.js", "js/boutique.js", "js/catalogue.js", "js/icones.js", "js/decoupe-worker.js", "js/essayeur.js", "js/essai-worker.js", "js/moteur.js", "icons/icon-192.png", "icons/apple-touch-icon.png", "demo/affiche.webp"];
self.addEventListener("install", e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("penderie-") && x !== VERSION && x !== LOURD).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || !u.pathname.startsWith(new URL("./", location).pathname)) return;
  if (/\/(vendor|modele)\//.test(u.pathname)) return e.respondWith(caches.open(LOURD).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(VERSION).then(c => c.put(e.request, k)); } return r; }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === "navigate" ? caches.match("index.html") : Response.error())));
});
