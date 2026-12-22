/* Proxy mínimo para usar la API de V2C Cloud desde la web de Mi cargador (Cloudflare Workers).
   - Solo reenvía a https://v2c.cloud/kong/v2c_service y solo desde los orígenes permitidos.
   - No guarda nada: la clave API viaja en cada petición desde tu navegador.
   Variables (opcionales): ALLOWED_ORIGINS = "https://tu-usuario.github.io,http://localhost:8080" */
const TARGET = 'https://v2c.cloud/kong/v2c_service';
export default {
  async fetch(req, env) {
    const allowed = (env.ALLOWED_ORIGINS || 'https://aristewi.github.io').split(',').map(s => s.trim());
    const origin = req.headers.get('Origin') || '';
    const cors = { 'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0], 'Access-Control-Allow-Headers': 'apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!allowed.includes(origin)) return new Response('Origen no permitido', { status: 403, headers: cors });
    if (!['GET', 'POST'].includes(req.method)) return new Response('Método no permitido', { status: 405, headers: cors });
    const u = new URL(req.url);
    if (!/^\/(pairings|device|thirdparty|stadistic|version)(\/|$)/.test(u.pathname)) return new Response('Ruta no permitida', { status: 404, headers: cors });
    const r = await fetch(TARGET + u.pathname + u.search, { method: req.method, headers: { apikey: req.headers.get('apikey') || '', 'content-type': 'application/json' }, body: req.method === 'POST' ? await req.text() : undefined });
    const h = new Headers(cors); h.set('content-type', r.headers.get('content-type') || 'application/json');
    for (const k of ['RateLimit-Limit', 'RateLimit-Remaining']) if (r.headers.get(k)) h.set(k, r.headers.get(k));
    return new Response(r.body, { status: r.status, headers: h });
  }
};
