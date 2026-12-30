/* Servidor de Mi cargador (Cloudflare Workers, plan gratuito).
     /            la app
     /api/…       pasarela a Wallbox, Easee, Zaptec y go-e, y mando de los cargadores OCPP
     /ocpp/CLAVE/ID   WebSocket al que se conecta el cargador (OCPP 1.6J)
     /v2c/…       API de V2C Cloud
   No guarda claves de las marcas: viajan en cada petición. Variables opcionales:
     ALLOWED_ORIGINS  otras webs que pueden usarlo, separadas por comas
     OCPP_KEY         si existe, es la única clave OCPP válida */
import { operar, GwErr } from './marcas.js';
export { Central } from './ocpp.js';
const V2C = 'https://v2c.cloud/kong/v2c_service';
const claveOk = (k, env) => /^[A-Za-z0-9]{20,64}$/.test(k || '') && (!env.OCPP_KEY || env.OCPP_KEY === k);
const central = (env, k) => env.CENTRAL.get(env.CENTRAL.idFromName(k));

export default {
  async fetch(q, env) {
    const u = new URL(q.url), seg = u.pathname.split('/').filter(Boolean);
    if (seg[0] === 'ocpp') {
      if (q.headers.get('Upgrade') !== 'websocket') return new Response('Aquí se conecta el cargador por WebSocket (OCPP 1.6J).', { status: 426 });
      let id = ''; try { id = decodeURIComponent(seg[2] || ''); } catch { }
      if (!claveOk(seg[1], env) || !/^[\w.:-]{1,48}$/.test(id)) return new Response('Clave o identificador no válidos', { status: 403 });
      if (!(q.headers.get('Sec-WebSocket-Protocol') || '').split(',').some(x => x.trim() === 'ocpp1.6')) return new Response('Solo OCPP 1.6J', { status: 400 });
      return central(env, seg[1]).fetch(new Request('https://central/?id=' + encodeURIComponent(id), q));
    }
    if (seg[0] === 'compartir') return Response.redirect(u.origin + '/?compartido=1', 303); // solo si aún no está el service worker
    if (seg[0] !== 'api' && seg[0] !== 'v2c') return env.ASSETS.fetch(q);

    const origin = q.headers.get('Origin') || '', ok = !origin || origin === u.origin || (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).includes(origin);
    const H = { ...(origin && ok ? { 'Access-Control-Allow-Origin': origin } : {}), 'Access-Control-Allow-Headers': 'apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', Vary: 'Origin', 'Cache-Control': 'no-store' };
    const out = (o, status = 200) => Response.json(o, { status, headers: H });
    if (!ok) return out({ error: 'origen', msg: 'Origen no permitido' }, 403);
    if (q.method === 'OPTIONS') return new Response(null, { status: 204, headers: H });

    if (seg[0] === 'v2c') {
      const path = '/' + seg.slice(1).join('/');
      if (!['GET', 'POST'].includes(q.method) || !/^\/(pairings|device|thirdparty|stadistic|version)(\/|$)/.test(path)) return out({ error: 'peticion' }, 404);
      const r = await fetch(V2C + path + u.search, { method: q.method, headers: { apikey: q.headers.get('apikey') || '', 'content-type': 'application/json' }, body: q.method === 'POST' ? await q.text() : undefined });
      return new Response(r.body, { status: r.status, headers: { ...H, 'content-type': r.headers.get('content-type') || 'application/json' } });
    }
    if (seg[1] === 'ping') return out({ app: 'mi-cargador', v: 1 });
    if (q.method !== 'POST' || seg.length !== 3 || !/^application\/json/.test(q.headers.get('content-type') || '')) return out({ error: 'peticion' }, 404);
    try {
      const b = await q.json();
      if (seg[1] === 'ocpp') { if (!claveOk(b.cred?.key, env)) throw new GwErr('auth', 'Clave OCPP no válida');
        const r = await central(env, b.cred.key).fetch('https://central/' + encodeURIComponent(seg[2]), { method: 'POST', body: JSON.stringify(b) }); return out(await r.json(), r.status); }
      return out(await operar(seg[1], seg[2], b));
    } catch (e) { return out({ error: e.code || 'interno', msg: e.code ? e.message : 'Error interno' }, e.code === 'auth' ? 401 : 400); }
  }
};
