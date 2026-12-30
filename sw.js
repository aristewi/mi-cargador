/* Mi cargador: funciona sin conexión. Archivos propios: se sirven de caché y se actualizan por detrás. */
const CACHE = 'mi-cargador-v10';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'cargadores.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'compartido').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method === 'POST' && new URL(req.url).pathname.endsWith('/compartir')) { e.respondWith(compartir(req)); return; }
  if (req.method !== 'GET') return;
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
/* Archivos compartidos desde otra app: se guardan aquí hasta que la app los lee. No salen del móvil. */
async function compartir(req) {
  try { const fs = (await req.formData()).getAll('archivos').filter(f => f && f.size); await caches.delete('compartido'); const c = await caches.open('compartido');
    for (const [i, f] of fs.entries()) await c.put('compartido/' + String(i).padStart(3, '0'), new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-nombre': encodeURIComponent(f.name || 'factura') } })); } catch (e) { }
  return Response.redirect('./?compartido=1', 303);
}
