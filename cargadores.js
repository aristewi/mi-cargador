'use strict';
/* Cargadores: qué sabe hacer cada marca y cómo se le habla. Sin pantalla: app.js pinta lo que sale de aquí.
   Todas las conexiones dan las mismas funciones: devices, status, sessions y las órdenes que diga `caps`.
   Estado común: { online, st, locked, amps, maxA, kw, kwh, secs, valle?, sched? } (ver server/marcas.js) */
const Cargadores = (() => {
  class ApiErr extends Error { constructor(code, msg) { super(msg); this.code = code; } }
  const UP = [['user', 'Correo de tu cuenta', 'email'], ['pass', 'Contraseña', 'password']];
  const MARCAS = {
    wallbox: { n: 'Wallbox', caps: ['start', 'stop', 'lock', 'amps', 'sessions'], f: UP, nota: 'Usa el correo y la contraseña de la app de Wallbox. Si entras con Google o Apple, crea antes una contraseña en su web. Wallbox no publica esta conexión: puede dejar de funcionar si la cambian.' },
    easee: { n: 'Easee', caps: ['start', 'stop', 'lock', 'amps', 'sessions'], f: [['user', 'Teléfono (+34…) o correo', 'text'], UP[1]], nota: 'Los mismos datos con los que entras en la app de Easee.' },
    zaptec: { n: 'Zaptec', caps: ['start', 'stop', 'amps', 'sessions'], f: UP, nota: 'Los datos de portal.zaptec.com. Tu usuario tiene que ser propietario de la instalación.' },
    goe: { n: 'go-e', caps: ['start', 'stop', 'amps'], f: [['serial', 'Número de serie', 'text'], ['token', 'Clave API', 'password']], nota: 'En la app de go-e: Internet → Ajustes avanzados → activa la API en la nube y copia la clave. go-e no da el historial por aquí: impórtalo en CSV.' },
    ocpp: { n: 'Otro cargador (OCPP)', src: 'OCPP', caps: ['start', 'stop', 'lock', 'amps', 'schedule', 'until', 'sessions'], f: [], nota: 'Vale para casi cualquier cargador con wifi o cable de red que tenga OCPP 1.6: Circutor, Orbis, Circontrol, ABB, Schneider, Autel…' }
  };
  const pick = (o, ks) => { for (const k of ks) if (o && o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]; };

  /* ----- V2C: estado de su API al estado común ----- */
  const p2 = n => String(n).padStart(2, '0');
  function v2cEstado(raw, cur) {
    const s = [raw && raw.reported, raw && raw.state, raw && raw.data].find(x => x && typeof x === 'object') || raw || {}, is = (k, v) => String(s[k]) === v;
    const tm = i => { const dw = String(s['daysofweek_0' + i] || '8'); if (dw === '8') return '';
      const d = dw === '1234567' ? 'Todos los días' : dw === '12345' ? 'Lunes a viernes' : dw === '67' ? 'Sábado y domingo' : 'Días ' + dw.split('').map(n => ['', 'L', 'M', 'X', 'J', 'V', 'S', 'D'][n]).join(' ');
      return d + ' de ' + p2(s['hourstart_0' + i]) + ':' + p2(s['minutestart_0' + i]) + ' a ' + p2(s['hourend_0' + i]) + ':' + p2(s['minuteend_0' + i]); };
    const t = is('programed', '1') ? [tm(0), tm(1)].filter(Boolean) : [];
    return { online: !is('connected', '0'), locked: is('locked', '1'), st: is('pause', '1') ? 'pausa' : is('charge_state', '2') ? 'cargando' : is('charge_state', '1') ? (is('programed', '1') ? 'espera' : 'enchufado') : 'libre',
      amps: +s.max_car_int || +s.intensity || 16, maxA: +s.max_car_int_fb || 32, kw: +(cur && cur.power) || 0, kwh: +(cur && cur.energy) || 0, secs: +(cur && cur.seconds) || 0, prog: t.length > 0, sched: t.join(' y ') || 'Sin horario: carga en cuanto enchufas' };
  }
  const v2cSes = a => (a || []).filter(s => s && s.finished !== false).map(s => ({ id: pick(s, ['id', 'idCharge']), raw: s, s: pick(s, ['startChargeDate', 'start', 'datetime']), e: pick(s, ['endChargeDate', 'end']), kwh: +pick(s, ['energy', 'kwh']) || 0, h: String(s.energyByHour || '').split('|').map(Number).filter(x => isFinite(x)) }));

  /* V2C dentro de Claude, con el conector */
  function v2cMcp(mcp) {
    const call = async (tool, input) => { const r = await mcp.callTool('V2C', tool, input); let p = r && r.payload; if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { } } return p; };
    const tm = (d, id, days, a, b, on) => call('set_charging_schedule', { deviceId: d, timerId: id, daysOfWeek: days, timeStart: a, timeEnd: b, enable: on });
    return { id: 'v2c', n: 'V2C', src: 'V2C', caps: ['lock', 'amps', 'schedule', 'sessions'],
      devices: async () => (((await call('list_chargers', {})) || {}).chargers || []).map(d => ({ id: d.deviceId, name: d.tag || d.deviceId })),
      async status(d) { const s = await call('get_charger_status', { deviceId: d }), e = v2cEstado(s); return e.st === 'cargando' ? v2cEstado(s, await call('get_current_charge_session', { deviceId: d })) : e; },
      async sessions(d) { let off = 0, got = []; for (let i = 0; i < 20; i++) { const r = await call('get_charger_statistics', { deviceIds: [d], limit: 50, offset: off }), a = (r && r.sessions) || []; got = got.concat(a); if (!r || !r.hasMore || !a.length) break; off += a.length; } return v2cSes(got); },
      lock: (d, on) => call(on ? 'lock_charger' : 'unlock_charger', { deviceId: d }),
      amps: (d, A) => call('set_charge_intensity', { deviceId: d, maxCarIntensity: A }),
      schedule: async (d, valle) => { if (valle) { await tm(d, '0', '12345', '00:00', '08:00', true); await tm(d, '1', '67', '00:00', '23:59', true); } else { await tm(d, '0', '1234567', '00:00', '23:59', true); await tm(d, '1', '8', '00:00', '00:00', false); } } };
  }
  /* V2C con tu clave API, directa o a través del servidor */
  function v2cApi(key, base, ymd) {
    async function api(method, path, params) {
      const qs = new URLSearchParams(params || {}).toString(); let r;
      try { r = await fetch(base + path + (qs ? '?' + qs : ''), { method, headers: { apikey: key } }); } catch (e) { throw new ApiErr('api_net', e.message); }
      if (r.status === 401 || r.status === 403) throw new ApiErr('auth', 'HTTP ' + r.status); if (r.status === 429) throw new ApiErr('api_limit', 'HTTP 429');
      const t = await r.text(); if (!r.ok) throw new ApiErr('marca_error', 'HTTP ' + r.status + ' ' + t.slice(0, 120)); try { return JSON.parse(t); } catch (e) { return t; }
    }
    return { id: 'v2c', n: 'V2C', src: 'V2C', caps: ['start', 'stop', 'lock', 'amps', 'until', 'sessions'],
      async devices() { const r = await api('GET', '/pairings/me'), a = Array.isArray(r) ? r : (r && (r.pairings || r.data || r.devices)) || [];
        return a.map(p => ({ id: String(pick(p, ['deviceId', 'device_id', 'id']) || ''), name: pick(p, ['tag', 'name', 'alias']) || 'V2C' })).filter(p => p.id); },
      async status(d) { const s = await api('GET', '/device/reported', { deviceId: d }), e = v2cEstado(s); return e.st === 'cargando' ? v2cEstado(s, await api('POST', '/thirdparty/device/currentstatecharge', { deviceId: d })) : e; },
      async sessions(d, first) { // la API da 5 sesiones por consulta: se pide semana a semana, 12 la primera vez y 2 después
        const out = [], now = Date.now(); for (let w = 0; w < (first ? 12 : 2); w++) { const b = new Date(now - w * 7 * 864e5), a = new Date(b - 7 * 864e5), r = await api('GET', '/stadistic/device', { deviceId: d, chargeDateStart: ymd(a), chargeDateEnd: ymd(b) }); out.push(...(Array.isArray(r) ? r : (r && (r.sessions || r.data)) || [])); } return v2cSes(out); },
      start: d => api('POST', '/device/startcharge', { deviceId: d }), stop: d => api('POST', '/device/pausecharge', { deviceId: d }),
      lock: (d, on) => api('POST', '/device/locked', { deviceId: d, value: on ? 1 : 0 }), amps: (d, A) => api('POST', '/device/max_car_int', { deviceId: d, value: A }),
      until: (d, k) => api('POST', '/device/charger_until_energy', { deviceId: d, value: k }) };
  }

  /* El resto de marcas, a través del servidor (server/) */
  async function post(gw, path, body) {
    let r, o; try { r = await fetch(gw + 'api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch (e) { throw new ApiErr('gw_net', e.message); }
    try { o = await r.json(); } catch (e) { throw new ApiErr('gw_net', 'HTTP ' + r.status); } if (o.error) throw new ApiErr(o.error, o.msg || ''); return o;
  }
  function pasarela(conn, gw, onTok) {
    const m = MARCAS[conn.marca], op = async (o, x) => { const r = await post(gw, conn.marca + '/' + o, { cred: conn.cred, tok: conn.tok, ...x }); if (r.tok) { conn.tok = r.tok; onTok(); } return r.data; };
    const d = { id: conn.id, n: m.n, src: m.src || m.n, caps: m.caps, devices: () => op('devices'), status: id => op('status', { id }),
      async sessions(id, first) { return (await op('sessions', { id, from: Date.now() - (first ? 365 : 21) * 864e5, to: Date.now() + 6e4 })).map(s => ({ ...s, h: s.h || horas(s) })); } };
    for (const k of ['start', 'stop', 'lock', 'amps', 'schedule', 'until']) if (m.caps.includes(k)) d[k] = (id, value) => op(k, { id, value });
    return d;
  }
  /* Lecturas acumuladas → kWh de cada hora desde la hora de inicio */
  function horas(s) { if (!s.pts || s.pts.length < 2) return []; const h0 = Math.floor(Date.parse(s.s) / 36e5), h = []; let last = 0;
    for (const [t, k] of s.pts) { const i = Math.floor((Date.parse(t) - 1) / 36e5) - h0; if (!(k > last) || i > 200) continue; const j = Math.max(0, i); while (h.length <= j) h.push(0); h[j] += k - last; last = k; } return h; }
  async function buscar(base) { try { const r = await fetch(base + 'api/ping', { cache: 'no-store' }); const o = await r.json(); return o.app === 'mi-cargador'; } catch (e) { return false; } }

  /* Cargador de mentira para la demostración */
  function demo() { const s = { online: true, st: 'cargando', locked: false, amps: 16, maxA: 32, kw: 3.6, kwh: 5.2, secs: 5200, valle: false }, w = async () => { s.kw = s.st === 'cargando' ? s.amps * .23 : 0; return true; };
    return { id: 'demo', n: 'Demostración', src: 'V2C', caps: ['start', 'stop', 'lock', 'amps', 'schedule', 'until'], devices: async () => [{ id: 'd1', name: 'Garaje' }], status: async () => ({ ...s }), sessions: async () => [],
      start: async () => { s.st = 'cargando'; return w(); }, stop: async () => { s.st = 'pausa'; return w(); }, lock: async (d, v) => { s.locked = v; return w(); }, amps: async (d, v) => { s.amps = v; return w(); }, schedule: async (d, v) => { s.valle = v; return w(); }, until: async () => true }; }
  return { ApiErr, MARCAS, v2cMcp, v2cApi, pasarela, buscar, demo, v2cEstado, horas };
})();
if (typeof module !== 'undefined') module.exports = Cargadores;
