/* Central OCPP 1.6J: el cargador se conecta aquí por WebSocket, sin pasar por la nube de su marca.
   Un Durable Object por clave: guarda el estado y las cargas de los cargadores que usan esa clave.
   Pausar y "solo horas baratas" bajan el límite a 0 A sin cortar la sesión; si el cargador no admite perfiles, se para la carga. */
import { GwErr } from './marcas.js';
const SUB = 'ocpp1.6', TAG = 'MICARGADOR';
const ST = { Available: 'libre', Preparing: 'enchufado', Charging: 'cargando', SuspendedEV: 'fin', SuspendedEVSE: 'espera', Finishing: 'fin', Reserved: 'espera', Unavailable: 'libre', Faulted: 'error' };

/* Horas valle de la 2.0TD, en hora peninsular */
const FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' });
const FEST = new Set(['01-01', '01-06', '05-01', '08-15', '10-12', '11-01', '12-06', '12-08', '12-25']);
function viernesSanto(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1 - 2)).toISOString().slice(5, 10); }
export function esValle(t) { const p = Object.fromEntries(FMT.formatToParts(new Date(t)).map(x => [x.type, x.value])), md = p.month + '-' + p.day;
  return +p.hour < 8 || p.weekday === 'Sat' || p.weekday === 'Sun' || FEST.has(md) || md === viernesSanto(+p.year); }

export class Central {
  constructor(ctx) { this.ctx = ctx; this.sql = ctx.storage.sql; this.wait = new Map();
    this.sql.exec('CREATE TABLE IF NOT EXISTS cp(id TEXT PRIMARY KEY, d TEXT)'); this.sql.exec('CREATE TABLE IF NOT EXISTS ses(id INTEGER PRIMARY KEY, cp TEXT, s INTEGER, d TEXT)'); }
  get(id) { const r = this.sql.exec('SELECT d FROM cp WHERE id=?', id).toArray()[0]; return r ? JSON.parse(r.d) : null; }
  put(id, d) { this.sql.exec('INSERT OR REPLACE INTO cp VALUES(?,?)', id, JSON.stringify(d)); }
  upd(id, o) { const d = Object.assign(this.get(id) || { st: 'Available', amps: 32 }, o); this.put(id, d); return d; }
  sock(id) { return this.ctx.getWebSockets(id).filter(w => w.readyState === 1).pop(); }

  async fetch(q) {
    const u = new URL(q.url);
    if (q.headers.get('Upgrade') === 'websocket') {
      const id = u.searchParams.get('id'); for (const w of this.ctx.getWebSockets(id)) try { w.close(1000, 'reconectado'); } catch { }
      const [cli, srv] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(srv, [id]); this.upd(id, { seen: Date.now() });
      return new Response(null, { status: 101, webSocket: cli, headers: { 'Sec-WebSocket-Protocol': SUB } });
    }
    try { return Response.json({ data: await this.op(u.pathname.slice(1), await q.json()) }); }
    catch (e) { return Response.json({ error: e.code || 'interno', msg: e.message }, { status: 400 }); }
  }

  async op(op, { id, value, from, to }) {
    if (op === 'devices') return this.sql.exec('SELECT id,d FROM cp').toArray().map(r => { const d = JSON.parse(r.d); return { id: r.id, name: [d.vendor, d.model].filter(Boolean).join(' ') || r.id }; });
    const d = this.get(id); if (!d) throw new GwErr('no_disponible', 'Ese cargador aún no se ha conectado');
    if (op === 'status') { const paused = d.tx && this.target(d) === 0;
      return { online: !!this.sock(id), st: paused ? (d.paused ? 'pausa' : 'espera') : ST[d.st] || 'libre', locked: !!d.locked, amps: d.amps, maxA: 32, kw: d.st === 'Charging' && !paused ? d.kw || 0 : 0, kwh: d.tx ? d.tx.kwh : 0, secs: d.tx ? Math.round((Date.now() - d.tx.s) / 1000) : 0, valle: !!d.valle, tope: d.tope || 0 }; }
    if (op === 'sessions') return this.sql.exec('SELECT id,d FROM ses WHERE cp=? AND s>=? AND s<=? ORDER BY s', id, +from || 0, +to || Date.now()).toArray().map(r => ({ id: String(r.id), ...JSON.parse(r.d) }));
    if (!this.sock(id)) throw new GwErr('sin_conexion', 'El cargador no está conectado');
    if (op === 'start') { this.upd(id, { paused: false, boost: true }); if (!d.tx) await this.must(id, 'RemoteStartTransaction', { connectorId: 1, idTag: TAG }); else await this.apply(id, true); return true; }
    if (op === 'stop') { if (!d.tx) throw new GwErr('peticion', 'Ahora no está cargando'); this.upd(id, { paused: true, boost: false }); await this.apply(id, true); return true; }
    if (op === 'lock') { const r = await this.call(id, 'ChangeAvailability', { connectorId: 0, type: value ? 'Inoperative' : 'Operative' }); if (r.status === 'Rejected') throw new GwErr('rechazado', 'El cargador no aceptó el bloqueo'); this.upd(id, { locked: !!value }); return true; }
    if (op === 'amps') { const a = Math.round(+value); if (!(a >= 6 && a <= 32)) throw new GwErr('peticion', 'La intensidad va de 6 a 32 A'); const old = d.amps; this.upd(id, { amps: a });
      if (this.target(this.get(id)) !== 0 && !await this.limit(id, a)) { this.upd(id, { amps: old }); throw new GwErr('rechazado', 'El cargador no permite cambiar la intensidad por OCPP'); } return true; }
    if (op === 'until') { const k = +value; if (!(k >= 0 && k <= 200)) throw new GwErr('peticion', 'Pon entre 0 y 200 kWh'); this.upd(id, { tope: k }); return true; }
    if (op === 'schedule') { this.upd(id, { valle: !!value, boost: false }); await this.clock(); await this.apply(id, true); return true; }
    throw new GwErr('no_disponible', 'Acción desconocida');
  }

  /* 0 = no debe cargar ahora */
  target(d) { return d.paused || (d.valle && !d.boost && !esValle(Date.now())) ? 0 : d.amps; }
  async limit(id, A) {
    for (const p of ['TxDefaultProfile', 'ChargePointMaxProfile']) {
      const r = await this.call(id, 'SetChargingProfile', { connectorId: 0, csChargingProfiles: { chargingProfileId: p === 'TxDefaultProfile' ? 1 : 2, stackLevel: 0, chargingProfilePurpose: p, chargingProfileKind: 'Absolute', chargingSchedule: { startSchedule: new Date(Date.now() - 6e4).toISOString(), chargingRateUnit: 'A', chargingSchedulePeriod: [{ startPeriod: 0, limit: A }] } } }).catch(e => { if (e.code === 'sin_respuesta') throw e; return {}; });
      if (r.status === 'Accepted') return true;
    } return false;
  }
  async apply(id, loud) {
    try { const d = this.get(id), A = this.target(d); if (await this.limit(id, A)) return;
      const cur = this.get(id); if (A === 0 && cur.tx) await this.must(id, 'RemoteStopTransaction', { transactionId: cur.tx.id });
      else if (A > 0 && !cur.tx && ['Preparing', 'Finishing', 'SuspendedEVSE'].includes(cur.st)) await this.must(id, 'RemoteStartTransaction', { connectorId: 1, idTag: TAG });
    } catch (e) { if (loud) throw e; }
  }
  /* Despierta a cada hora en punto mientras algún cargador use "solo horas baratas" */
  async clock() { const on = this.sql.exec('SELECT d FROM cp').toArray().some(r => JSON.parse(r.d).valle); if (on) await this.ctx.storage.setAlarm(Math.floor(Date.now() / 36e5) * 36e5 + 36e5 + 5000); else await this.ctx.storage.deleteAlarm(); }
  async alarm() { const now = Date.now(); for (const r of this.sql.exec('SELECT id,d FROM cp').toArray()) if (JSON.parse(r.d).valle && esValle(now) !== esValle(now - 36e5) && this.sock(r.id)) await this.apply(r.id); await this.clock(); }

  call(id, action, payload) { const w = this.sock(id); if (!w) return Promise.reject(new GwErr('sin_conexion', 'El cargador no está conectado'));
    const uid = crypto.randomUUID(); return new Promise((ok, ko) => { const t = setTimeout(() => { this.wait.delete(uid); ko(new GwErr('sin_respuesta', 'El cargador no contestó')); }, 15000); this.wait.set(uid, { ok, ko, t }); w.send(JSON.stringify([2, uid, action, payload])); }); }
  async must(id, a, p) { const r = await this.call(id, a, p); if (r.status !== 'Accepted') throw new GwErr('rechazado', 'El cargador rechazó la orden'); return r; }

  async webSocketMessage(w, raw) {
    const id = this.ctx.getTags(w)[0]; let m; try { m = JSON.parse(raw); } catch { return; } if (!Array.isArray(m)) return;
    if (m[0] === 3 || m[0] === 4) { const p = this.wait.get(m[1]); if (p) { clearTimeout(p.t); this.wait.delete(m[1]); m[0] === 3 ? p.ok(m[2] || {}) : p.ko(new GwErr('rechazado', String(m[3] || m[2]))); } return; }
    if (m[0] !== 2) return;
    try { const r = this.on(id, m[2], m[3] || {}); w.send(JSON.stringify(r ? [3, m[1], r] : [4, m[1], 'NotImplemented', '', {}])); } catch (e) { w.send(JSON.stringify([4, m[1], 'InternalError', '', {}])); return; }
    // Las órdenes propias van después de contestar
    if (m[2] === 'BootNotification') this.ctx.waitUntil(this.setup(id)); if (m[2] === 'StartTransaction') this.ctx.waitUntil(this.apply(id));
  }
  async setup(id) { for (const [key, value] of [['MeterValueSampleInterval', '60'], ['MeterValuesSampledData', 'Energy.Active.Import.Register,Power.Active.Import']]) await this.call(id, 'ChangeConfiguration', { key, value }).catch(() => { }); await this.apply(id); }
  webSocketClose(w) { try { w.close(); } catch { } }
  webSocketError() { }

  on(id, a, p) {
    const d = this.get(id) || this.upd(id, {}), now = new Date(), at = v => { const t = Date.parse(v); return isFinite(t) && t > 1.6e12 ? t : +now; };
    if (now - (d.seen || 0) > 6e4) this.upd(id, { seen: +now });
    switch (a) {
      case 'BootNotification': this.upd(id, { vendor: p.chargePointVendor, model: p.chargePointModel, fw: p.firmwareVersion }); return { currentTime: now.toISOString(), interval: 300, status: 'Accepted' };
      case 'Heartbeat': return { currentTime: now.toISOString() };
      case 'StatusNotification': if (p.connectorId !== 0) this.upd(id, { st: p.status, err: p.errorCode, ...(p.status === 'Available' ? { paused: false, boost: false } : {}) }); return {};
      case 'Authorize': return { idTagInfo: { status: d.locked ? 'Blocked' : 'Accepted' } };
      case 'StartTransaction': { const s = at(p.timestamp), same = d.tx && d.tx.s === s && d.tx.m0 === +p.meterStart; // un reintento del cargador no abre otra carga
        if (!same) { const seq = (d.seq || Math.floor(+now / 1000)) + 1; this.upd(id, { seq, paused: false, tx: { id: seq, s, m0: +p.meterStart || 0, m: +p.meterStart || 0, kwh: 0, h: [] } }); }
        return { transactionId: this.get(id).tx.id, idTagInfo: { status: d.locked ? 'Blocked' : 'Accepted' } }; }
      case 'MeterValues': this.meter(id, p.meterValue, at); if (this.lleno(id)) this.ctx.waitUntil(this.apply(id)); return {};
      case 'StopTransaction': { this.meter(id, p.transactionData, at); const c = this.get(id), tx = c.tx;
        if (tx && tx.id === p.transactionId) { this.reading(tx, +p.meterStop, at(p.timestamp)); const e = at(p.timestamp);
          if (tx.kwh > 0) this.sql.exec('INSERT OR REPLACE INTO ses VALUES(?,?,?,?)', tx.id, id, tx.s, JSON.stringify({ s: new Date(tx.s).toISOString(), e: new Date(e).toISOString(), kwh: Math.round(tx.kwh * 1000) / 1000, h: tx.h }));
          this.upd(id, { tx: null, kw: 0, paused: false, boost: false }); }
        return { idTagInfo: { status: 'Accepted' } }; }
      case 'DataTransfer': return { status: 'UnknownVendorId' };
      case 'FirmwareStatusNotification': case 'DiagnosticsStatusNotification': return {};
      default: return null;
    }
  }
  /* Llegó a los kWh pedidos: se pausa una vez */
  lleno(id) { const d = this.get(id); if (!(d?.tx && d.tope > 0 && d.tx.kwh >= d.tope)) return false; this.upd(id, { paused: true, boost: false, tope: 0 }); return true; }
  reading(tx, wh, t) { if (!isFinite(wh) || wh <= tx.m) return; const i = Math.max(0, Math.floor(t / 36e5) - Math.floor(tx.s / 36e5)); if (i > 200) return; while (tx.h.length <= i) tx.h.push(0); tx.h[i] = Math.round((tx.h[i] + (wh - tx.m) / 1000) * 1e4) / 1e4; tx.m = wh; tx.kwh = (wh - tx.m0) / 1000; }
  meter(id, mv, at) { const d = this.get(id); if (!d?.tx || !Array.isArray(mv)) return; let kw = d.kw;
    for (const x of mv) for (const v of x.sampledValue || []) { if (v.phase) continue; const k = /^k/i.test(v.unit || '') ? 1000 : 1, q = v.measurand || 'Energy.Active.Import.Register';
      if (q === 'Energy.Active.Import.Register') this.reading(d.tx, +v.value * k, at(x.timestamp)); else if (q === 'Power.Active.Import') kw = +v.value * k / 1000; }
    this.upd(id, { tx: d.tx, kw }); }
}
