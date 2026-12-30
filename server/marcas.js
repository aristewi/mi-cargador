/* Adaptadores de marcas con API en la nube. Todos dan la misma forma de datos a la app:
     devices  → [{ id, name }]
     status   → { online, st, locked, amps, maxA, kw, kwh, secs }   st: libre | enchufado | espera | cargando | pausa | fin | error
     sessions → [{ id, s, e, kwh, pts? }]   s/e en ISO con zona; pts: [[ISO, kWh acumulados]]
   Las credenciales llegan en cada petición y no se guardan aquí. `tok` es el token de la marca: vuelve a la app para no iniciar sesión cada vez.
   Wallbox no publica su API: los datos salen de la librería abierta github.com/cliviu74/wallbox y puede cambiar sin aviso. */
export class GwErr extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

async function req(url, o = {}) {
  let r; try { r = await fetch(url, { ...o, signal: AbortSignal.timeout(20000) }); } catch (e) { throw new GwErr('marca_caida', e.message); }
  const t = await r.text();
  if (r.status === 401 || r.status === 403) throw new GwErr('auth', 'HTTP ' + r.status);
  if (r.status === 429) throw new GwErr('limite', 'HTTP 429');
  if (!r.ok) throw new GwErr(r.status >= 500 ? 'marca_caida' : 'marca_error', 'HTTP ' + r.status + ' ' + t.slice(0, 160));
  if (!t) return null; try { return JSON.parse(t); } catch { return t; }
}
const J = { 'content-type': 'application/json', accept: 'application/json', 'user-agent': 'mi-cargador/1.0' };
const bearer = tok => ({ ...J, authorization: 'Bearer ' + tok.a });
const need = (c, ...ks) => { for (const k of ks) if (!String(c?.[k] ?? '').trim()) throw new GwErr('auth', 'Falta ' + k); };
const idOk = id => { if (!/^[\w-]{1,64}$/.test(String(id))) throw new GwErr('peticion', 'Identificador no válido'); return encodeURIComponent(id); };
const ampOk = v => { const n = Math.round(+v); if (!(n >= 6 && n <= 32)) throw new GwErr('peticion', 'La intensidad va de 6 a 32 A'); return n; };
const n = v => (isFinite(+v) ? +v : 0);
const iso = v => { const d = typeof v === 'number' || /^\d{9,13}$/.test(String(v)) ? new Date(+v * (+v < 1e11 ? 1000 : 1)) : new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? v : v + 'Z'); return isNaN(d) ? '' : d.toISOString(); };
/* Lee una propiedad sin importar mayúsculas (Zaptec mezcla PascalCase y camelCase) */
const ci = (o, k) => { if (!o || typeof o !== 'object') return undefined; const x = Object.keys(o).find(y => y.toLowerCase() === k.toLowerCase()); return x === undefined ? undefined : o[x]; };

/* ---------- Wallbox ---------- */
const WB = 'https://api.wall-box.com/';
const WB_ST = [['cargando', [193, 194, 195, 196]], ['pausa', [178, 182]], ['espera', [177, 179, 164, 180, 181, 183, 184, 185, 186, 187, 188, 189]], ['libre', [161, 162, 209]], ['enchufado', [210]], ['error', [14, 15]]];
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const wallbox = {
  async login(c) { need(c, 'user', 'pass');
    const r = await req('https://user-api.wall-box.com/users/signin', { headers: { ...J, Partner: 'wallbox', authorization: 'Basic ' + b64(c.user + ':' + c.pass) } });
    const a = r?.data?.attributes; if (!a?.token) throw new GwErr('auth', 'Wallbox no devolvió sesión'); return { a: a.token, exp: +a.ttl || Date.now() + 6e5 }; },
  async devices(t) { const r = await req(WB + 'v3/chargers/groups', { headers: bearer(t) }); return (r?.result?.groups || []).flatMap(g => g.chargers || []).map(c => ({ id: String(c.id), name: c.name || 'Wallbox ' + c.id })); },
  async status(t, id) { const s = await req(WB + 'chargers/status/' + idOk(id), { headers: bearer(t) }), c = s?.config_data || {}, sid = +s?.status_id;
    const off = !sid || sid === 163;
    return { online: !off, st: (WB_ST.find(x => x[1].includes(sid)) || ['libre'])[0], locked: [165, 209, 210].includes(sid) || +c.locked === 1, amps: n(c.max_charging_current), maxA: n(c.max_available_current ?? s?.max_available_power) || 32, kw: n(s?.charging_power), kwh: n(s?.added_energy), secs: n(s?.charging_time) }; },
  async sessions(t, id, from, to) { const r = await req(WB + 'v4/sessions/stats?' + new URLSearchParams({ charger: idOk(id), start_date: Math.floor(from / 1000), end_date: Math.floor(to / 1000) }), { headers: bearer(t) });
    return (r?.data || []).map(x => { const a = x.attributes || x, s = iso(a.start), e = iso(a.end); let k = n(a.energy);
      // La unidad no está documentada: si en kWh saldría más potencia de la que da un cargador doméstico, son Wh.
      const h = Math.max((n(a.charging_time) || (new Date(e) - new Date(s)) / 1000) / 3600, 1 / 60); if (/^wh$/i.test(a.energy_unit || '') || (!a.energy_unit && k / h > 30)) k /= 1000;
      return { id: String(x.id ?? a.id ?? s), s, e, kwh: k }; }); },
  start: (t, id) => req(WB + `v3/chargers/${idOk(id)}/remote-action`, { method: 'POST', headers: bearer(t), body: '{"action":1}' }),
  stop: (t, id) => req(WB + `v3/chargers/${idOk(id)}/remote-action`, { method: 'POST', headers: bearer(t), body: '{"action":2}' }),
  lock: (t, id, v) => req(WB + 'v2/charger/' + idOk(id), { method: 'PUT', headers: bearer(t), body: JSON.stringify({ locked: v ? 1 : 0 }) }),
  amps: (t, id, v) => req(WB + 'v2/charger/' + idOk(id), { method: 'PUT', headers: bearer(t), body: JSON.stringify({ maxChargingCurrent: ampOk(v) }) })
};

/* ---------- Easee ---------- */
const EA = 'https://api.easee.com/api/';
const EA_ST = { 1: 'libre', 2: 'espera', 3: 'cargando', 4: 'fin', 5: 'error', 6: 'enchufado', 7: 'espera', 8: 'espera' };
const easee = {
  async login(c) { need(c, 'user', 'pass'); let r;
    try { r = await req(EA + 'accounts/login', { method: 'POST', headers: J, body: JSON.stringify({ userName: c.user, password: c.pass }) }); } catch (e) { if (e.code === 'marca_error' && /HTTP 400/.test(e.message)) throw new GwErr('auth', e.message); throw e; }
    if (!r?.accessToken) throw new GwErr('auth', 'Easee no devolvió sesión'); return { a: r.accessToken, exp: Date.now() + (n(r.expiresIn) || 3600) * 1000 }; },
  async devices(t) { return (await req(EA + 'chargers', { headers: bearer(t) }) || []).map(c => ({ id: c.id, name: c.name || c.id })); },
  async status(t, id) { const u = EA + 'chargers/' + idOk(id), [s, c] = await Promise.all([req(u + '/state', { headers: bearer(t) }), req(u + '/config', { headers: bearer(t) })]), m = +s?.chargerOpMode;
    return { online: s?.isOnline !== false && m !== 0, st: EA_ST[m] || (m >= 100 && m < 157 ? 'espera' : m >= 157 ? 'error' : 'libre'), locked: c?.isEnabled === false, amps: n(c?.maxChargerCurrent ?? s?.dynamicChargerCurrent), maxA: 32, kw: n(s?.totalPower), kwh: n(s?.sessionEnergy), secs: 0 }; },
  async sessions(t, id, from, to) { const r = await req(EA + `sessions/charger/${idOk(id)}/sessions/${new Date(from).toISOString()}/${new Date(to).toISOString()}`, { headers: bearer(t) });
    return (r || []).map(x => ({ id: String(x.sessionId ?? x.id ?? x.carConnected), s: iso(x.firstEnergyTransferPeriodStart || x.carConnected), e: iso(x.lastEnergyTransferPeriodEnd || x.carDisconnected || ''), kwh: n(x.kiloWattHours) })); },
  async start(t, id) { const u = EA + 'chargers/' + idOk(id) + '/commands/'; const s = await req(EA + 'chargers/' + idOk(id) + '/state', { headers: bearer(t) }); return req(u + (+s?.chargerOpMode === 7 ? 'start_charging' : 'resume_charging'), { method: 'POST', headers: bearer(t) }); },
  stop: (t, id) => req(EA + 'chargers/' + idOk(id) + '/commands/pause_charging', { method: 'POST', headers: bearer(t) }),
  lock: (t, id, v) => req(EA + 'chargers/' + idOk(id) + '/settings', { method: 'POST', headers: bearer(t), body: JSON.stringify({ enabled: !v }) }),
  amps: (t, id, v) => req(EA + 'chargers/' + idOk(id) + '/settings', { method: 'POST', headers: bearer(t), body: JSON.stringify({ maxChargerCurrent: ampOk(v) }) })
};

/* ---------- Zaptec ---------- */
const ZA = 'https://api.zaptec.com/';
const ZA_ST = { 1: 'libre', 2: 'espera', 3: 'cargando', 5: 'fin' };
const zaptec = {
  async login(c) { need(c, 'user', 'pass'); let r;
    try { r = await req(ZA + 'oauth/token', { method: 'POST', headers: { ...J, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'password', username: c.user, password: c.pass }).toString() }); } catch (e) { if (/HTTP 400/.test(e.message)) throw new GwErr('auth', e.message); throw e; }
    if (!r?.access_token) throw new GwErr('auth', 'Zaptec no devolvió sesión'); return { a: r.access_token, exp: Date.now() + (n(r.expires_in) || 3600) * 1000 }; },
  async devices(t) { const r = await req(ZA + 'api/chargers', { headers: bearer(t) }); return (ci(r, 'data') || []).map(c => ({ id: String(ci(c, 'id')), name: ci(c, 'name') || ci(c, 'deviceId') })); },
  async status(t, id) { const r = await req(ZA + `api/chargers/${idOk(id)}/state`, { headers: bearer(t) }), o = {}; for (const x of r || []) o[ci(x, 'stateId')] = ci(x, 'valueAsString');
    const m = +o[710], paused = m === 5 && /^(1|true)$/i.test(o[718] || '');
    return { online: !/^(0|false)$/i.test(o[-2] ?? '1'), st: paused ? 'pausa' : ZA_ST[m] || 'libre', locked: null, amps: n(o[510]), maxA: 32, kw: n(o[513]) / 1000, kwh: n(o[553]), secs: 0 }; },
  async sessions(t, id, from, to) { const out = []; let cursor = '';
    for (let i = 0; i < 10; i++) { const q = { ChargerId: idOk(id), From: new Date(from).toISOString(), To: new Date(to).toISOString(), PageSize: 200 }; if (cursor) q.Cursor = cursor;
      const r = await req(ZA + 'api/sessions/archived?' + new URLSearchParams(q), { headers: bearer(t) }); out.push(...(Array.isArray(r) ? r : Object.values(r || {}).find(Array.isArray) || []));
      cursor = ci(r, 'cursor') || ''; if (!ci(r, 'hasMore') || !cursor) break; }
    return out.filter(x => !ci(x, 'voided')).map(x => ({ id: String(ci(x, 'id')), s: iso(ci(x, 'startDateTime')), e: iso(ci(x, 'endDateTime') || ''), kwh: n(ci(x, 'energy')), pts: (ci(x, 'energyDetails') || []).map(p => [iso(ci(p, 'timestamp')), n(ci(p, 'energy'))]) })); },
  start: (t, id) => req(ZA + `api/chargers/${idOk(id)}/sendCommand/507`, { method: 'POST', headers: bearer(t) }),
  stop: (t, id) => req(ZA + `api/chargers/${idOk(id)}/sendCommand/506`, { method: 'POST', headers: bearer(t) }),
  amps: (t, id, v) => req(ZA + `api/chargers/${idOk(id)}/update`, { method: 'POST', headers: bearer(t), body: JSON.stringify({ maxChargeCurrent: ampOk(v) }) })
};

/* ---------- go-e (API en la nube v2) ---------- */
const goUrl = (id, p) => { if (!/^\d{4,10}$/.test(String(id))) throw new GwErr('peticion', 'El número de serie de go-e son solo cifras'); return `https://${id}.api.v3.go-e.io/api/${p}`; };
const GO_ST = { 1: 'libre', 2: 'cargando', 3: 'espera', 4: 'fin', 5: 'error' };
const goe = {
  async login(c) { need(c, 'serial', 'token'); return { a: c.token, sn: String(c.serial).trim(), exp: Date.now() + 864e5 }; },
  async devices(t) { const r = await req(goUrl(t.sn, 'status?filter=fna,car'), { headers: bearer(t) }); return [{ id: t.sn, name: r?.fna || 'go-e ' + t.sn }]; },
  async status(t, id) { const r = await req(goUrl(id, 'status?filter=car,amp,ama,frc,wh,nrg'), { headers: bearer(t) }), st = GO_ST[+r?.car] || 'libre';
    return { online: true, st: +r?.frc === 1 && st !== 'libre' ? 'pausa' : st, locked: null, amps: n(r?.amp), maxA: n(r?.ama) || 32, kw: n(r?.nrg?.[11]) / 1000, kwh: n(r?.wh) / 1000, secs: 0 }; },
  start: (t, id) => req(goUrl(id, 'set?frc=2'), { headers: bearer(t) }),
  stop: (t, id) => req(goUrl(id, 'set?frc=1'), { headers: bearer(t) }),
  amps: (t, id, v) => req(goUrl(id, 'set?amp=' + ampOk(v)), { headers: bearer(t) })
};

export const MARCAS = { wallbox, easee, zaptec, goe };

/* Punto de entrada: hace una operación, iniciando sesión solo si hace falta */
export async function operar(marca, op, { cred, tok, id, value, from, to }) {
  const m = MARCAS[marca]; if (!m) throw new GwErr('peticion', 'Marca desconocida');
  if (!['devices', 'status', 'sessions', 'start', 'stop', 'lock', 'amps'].includes(op) || !m[op]) throw new GwErr('no_disponible', 'Esta marca no permite esa acción');
  const run = t => op === 'devices' ? m.devices(t) : op === 'sessions' ? m.sessions(t, id, +from || Date.now() - 90 * 864e5, +to || Date.now()) : m[op](t, id, value);
  let fresh = false, t = tok && tok.a && tok.exp > Date.now() + 60000 ? tok : null; if (!t) { t = await m.login(cred || {}); fresh = true; }
  let data; try { data = await run(t); } catch (e) { if (e.code !== 'auth' || fresh) throw e; t = await m.login(cred || {}); fresh = true; data = await run(t); }
  return { data: ['start', 'stop', 'lock', 'amps'].includes(op) ? true : data, ...(fresh ? { tok: t } : {}) };
}
