/* Mi cargador: funciona sin conexión. Archivos propios: se sirven de caché y se actualizan por detrás. */
const CACHE = 'mi-cargador-v7';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'cargadores.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url), own = url.origin === location.origin, font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname), pdf = url.hostname === 'cdnjs.cloudflare.com';
  if (!own && !font && !pdf) return;
  if (own && /\/(api|v2c|ocpp)\//.test(url.pathname)) return; // datos en directo: nunca de caché
  const work = caches.open(CACHE).then(async c => {
    const hit = await c.match(req, { ignoreSearch: own });
    const net = fetch(req).then(r => { if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; })
      .catch(() => hit || (req.mode === 'navigate' ? c.match('index.html') : Response.error()));
    return { hit, net };
  });
  e.respondWith(work.then(({ hit, net }) => hit || net));
  e.waitUntil(work.then(({ net }) => net.catch(() => {})));
});
