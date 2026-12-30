'use strict';
/* Mi cargador — coste real de cargar el coche eléctrico, en casa y fuera.
   Funciona como página estática (GitHub Pages: datos en este navegador) y como
   artifact de Claude (datos en tu cuenta, V2C en directo, lectura de facturas). */
{
/* ---------- Constantes ---------- */
const TAX = 1.0511 * 1.21;              // impuesto eléctrico + IVA (península)
const CONTADOR = 0.02663, BONO = 0.024688; // €/día sin IVA / sin impuestos
const V2C = 'V2C';
const PRESETS = {
  mia:     { n: 'Mi tarifa', tx: false, e: { p: .15, l: .15, v: .15 }, pt: { p1: .1, p2: .1 }, d: 0 },
  iber:    { n: 'Iberdrola Especial Plus', tx: false, e: { p: .168625, l: .168625, v: .168625 }, pt: { p1: .106822, p2: .106822 }, d: 15 },
  repsol:  { n: 'Repsol Vehículo Eléctrico', tx: true, e: { p: .215, l: .151, v: .127 }, pt: { p1: .104, p2: .104 }, d: 0 },
  visalia: { n: 'Visalia Luz 3 periodos', tx: false, e: { p: .208, l: .125, v: .097 }, pt: { p1: .076, p2: .002 }, d: 0 },
  total:   { n: 'TotalEnergies Programa Tu Ahorro', tx: false, e: { p: .164, l: .094, v: .066 }, pt: { p1: .086, p2: .086 }, d: 0 },
  octopus: { n: 'Octopus Go', tx: true, e: { p: .382, l: .382, v: .139 }, pt: { p1: .1184, p2: .0986 }, d: 0 }
};
const PROVS = ['Zunder', 'Tesla Supercharger', 'Ionity', 'Iberdrola', 'Endesa X Way', 'Repsol (Waylet)', 'Plenitude', 'Wenea', 'Acciona Recarga', 'Electromaps', 'Atlante', 'Fastned', 'Powerdot', 'Moeve', 'Shell Recharge', 'Electrolinera / otro'];
const HOME_APPS = ['V2C', 'Wallbox', 'Easee', 'Zaptec', 'Ohme', 'Tesla Wall Connector', 'Pod Point', 'Circontrol', 'go-e', 'OCPP', 'Otro cargador'];
const DEF_CFG = () => ({ act: 'mia', t: JSON.parse(JSON.stringify(PRESETS)), kw1: 3.45, kw2: 3.45, ext: 0, ini: '', solo: false, cons: 16, fuel: { type: 'gasolina', l100: 6.5, eur: 1.44 }, v2c: { dev: '', key: '', proxy: '' }, ai: { key: '', model: 'claude-sonnet-5-5' }, hide: [], gw: '', conns: [], dev: '' });
const FUEL = { gasolina: { n: 'gasolina', l100: 6.5, eur: 1.44 }, diesel: { n: 'diésel', l100: 5.5, eur: 1.61 } };

/* ---------- Utilidades ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (x, d = 2) => (isFinite(x) ? x : 0).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
const eur = (x, d = 2) => nf(x, d) + ' €';
const p2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const lstr = d => ymd(d) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes());
const ld = s => { const m = String(s || '').match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d))?/); return m ? new Date(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : new Date(NaN); };
const hm = d => p2(d.getHours()) + ':' + p2(d.getMinutes());
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const fday = d => DIA[d.getDay()] + ' ' + d.getDate() + ' ' + MES[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '');
const mk = d => d.getFullYear() + '-' + p2(d.getMonth() + 1);
const mName = k => { const [y, m] = k.split('-'); return MES[m - 1] + ' ' + y; };
const num = v => { if (typeof v === 'number') return v; let s = String(v ?? '').replace(/[^\d,.\-]/g, ''); if (!s) return NaN;
  const c = s.lastIndexOf(','), p = s.lastIndexOf('.');
  if (c > -1 && p > -1) s = c > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c > -1) s = s.replace(/\./g, '').replace(',', '.');
  return parseFloat(s); };
const hash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const msg = (id, t, err) => { const m = $(id); m.textContent = t || ''; m.className = 'msg' + (err ? ' err' : ''); };

/* Festivos nacionales (2.0TD: todo el día valle) */
const HOL = new Set();
for (let y = 2024; y <= 2030; y++) {
  for (const md of ['01-01', '01-06', '05-01', '08-15', '10-12', '11-01', '12-06', '12-08', '12-25']) HOL.add(y + '-' + md);
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  HOL.add(ymd(new Date(y, mo - 1, da - 2))); // Viernes Santo
}
const per = d => { const w = d.getDay(); if (w === 0 || w === 6 || HOL.has(ymd(d))) return 'v'; const h = d.getHours();
  if (h < 8) return 'v'; if (h < 10 || (h >= 14 && h < 18) || h >= 22) return 'l'; return 'p'; };

/* ---------- Almacenamiento ---------- */
const LKEY = 'mi-cargador-v1';
const Store = {
  mode: 'local', db: null, col: null, cfg: DEF_CFG(), recs: new Map(), localExtra: 0,
  loadLocal() {
    try { const o = JSON.parse(localStorage.getItem(LKEY) || 'null'); if (o) { this.cfg = Object.assign(DEF_CFG(), o.cfg || {}); for (const r of o.recs || []) this.recs.set(r.id, r); }
      else { const old = JSON.parse(localStorage.getItem('cargador-cfg') || 'null'); // versión anterior
        if (old && old.t) { Object.assign(this.cfg.t, old.t.propia ? { mia: old.t.propia } : {}); if (old.t.iber) this.cfg.t.iber = old.t.iber; this.cfg.act = old.act === 'propia' ? 'mia' : (this.cfg.t[old.act] ? old.act : 'mia'); for (const k of ['kw1', 'kw2', 'ext', 'ini']) if (old[k] !== undefined) this.cfg[k] = old[k]; } } } catch (e) { }
    for (const k in PRESETS) if (!this.cfg.t[k]) this.cfg.t[k] = JSON.parse(JSON.stringify(PRESETS[k]));
  },
  saveLocal() { try { localStorage.setItem(LKEY, JSON.stringify({ cfg: this.cfg, recs: [...this.recs.values()] })); return true; } catch (e) { return false; } },
  async tryClaude() {
    if (typeof window.claude !== 'object' || !window.claude) return false;
    try {
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]); if (!db || !user) return false;
      const uid = await user.id(); if (!uid) return false;
      const col = 'data/users/' + uid;
      const snap = await Promise.race([db.collection(col).get(), new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 10000))]);
      if (snap.metadata && snap.metadata.fromCache && !snap.docs.length) return false;
      const local = new Map(this.recs);
      this.db = db; this.col = col; this.mode = 'claude'; this.recs = new Map(); let cfg = null;
      for (const d of snap.docs) { const v = d.data(); if (!v) continue; if (v.type === 'cfg') cfg = v.cfg; else if (v.type === 'rec' && v.r) this.recs.set(v.r.id, JSON.parse(JSON.stringify(v.r))); }
      if (cfg) { this.cfg = Object.assign(DEF_CFG(), JSON.parse(JSON.stringify(cfg))); for (const k in PRESETS) if (!this.cfg.t[k]) this.cfg.t[k] = JSON.parse(JSON.stringify(PRESETS[k])); }
      this.localOnly = [...local.values()].filter(r => !this.recs.has(r.id));
      return true;
    } catch (e) { return false; }
  },
  async put(r) { this.recs.set(r.id, r); if (this.mode === 'claude') await this.db.doc(this.col + '/r-' + r.id).set({ type: 'rec', r }); else this.saveLocal(); },
  async putMany(rs) { for (const r of rs) this.recs.set(r.id, r); if (this.mode === 'claude') { for (const r of rs) await this.db.doc(this.col + '/r-' + r.id).set({ type: 'rec', r }); } else this.saveLocal(); },
  async del(id) { this.recs.delete(id); if (this.mode === 'claude') await this.db.doc(this.col + '/r-' + id).delete(); else this.saveLocal(); },
  async saveCfg() { if (this.mode === 'claude') await this.db.doc(this.col + '/cfg').set({ type: 'cfg', cfg: this.cfg }); else this.saveLocal(); }
};
/* Facturas adjuntas: IndexedDB de este navegador */
const Att = {
  _db: null,
  open() { if (this._db) return this._db; this._db = new Promise((ok, ko) => { try { const q = indexedDB.open('mi-cargador', 1); q.onupgradeneeded = () => q.result.createObjectStore('att'); q.onsuccess = () => ok(q.result); q.onerror = () => ko(q.error); } catch (e) { ko(e); } }); return this._db; },
  async tx(mode, fn) { const db = await this.open(); return new Promise((ok, ko) => { const t = db.transaction('att', mode), s = t.objectStore('att'), q = fn(s); t.oncomplete = () => ok(q && q.result); t.onerror = () => ko(t.error); }); },
  put(id, file) { return this.tx('readwrite', s => s.put({ blob: file, name: file.name, type: file.type }, id)); },
  get(id) { return this.tx('readonly', s => s.get(id)); },
  del(id) { return this.tx('readwrite', s => s.delete(id)); },
  clear() { return this.tx('readwrite', s => s.clear()); }
};

/* ---------- Modelo de costes ---------- */
const cfg = () => Store.cfg;
const tar = () => cfg().t[cfg().act] || cfg().t.mia;
const pS = (t, k) => (t.tx ? t.e[k] / TAX : t.e[k]) * (1 - (+t.d || 0) / 100);      // €/kWh sin impuestos
const potS = (t, k) => t.tx ? t.pt[k] / TAX : t.pt[k];
const fixDay = t => (cfg().kw1 * potS(t, 'p1') + cfg().kw2 * potS(t, 'p2')) * TAX + BONO * TAX + CONTADOR * 1.21 + (+cfg().ext || 0) / 30.4;
function hoursOf(r) {
  const s = ld(r.s), E = +r.kwh || 0;
  if (Array.isArray(r.h) && r.h.length) { const sum = r.h.reduce((a, b) => a + b, 0) || 1;
    return r.h.map((k, i) => { const d = new Date(s); d.setMinutes(0, 0, 0); d.setHours(s.getHours() + i); return { d, k: E * k / sum, p: per(d) }; }); }
  const e = r.e ? ld(r.e) : null;
  if (!e || !(e > s)) return [{ d: s, k: E, p: per(s) }];
  const out = [], tot = e - s; let c = new Date(s); c.setMinutes(0, 0, 0);
  while (c < e) { const n = new Date(c); n.setHours(c.getHours() + 1); const ov = Math.min(n, e) - Math.max(c, s); if (ov > 0) out.push({ d: new Date(c), k: E * ov / tot, p: per(c) }); c = n; if (out.length > 72) break; }
  return out;
}
const eCost = (r, t) => hoursOf(r).reduce((a, h) => a + h.k * pS(t, h.p) * TAX, 0);
const vSave = (r, t) => hoursOf(r).reduce((a, h) => a + h.k * Math.max(0, pS(t, h.p) - pS(t, 'v')) * TAX, 0);
const flatT = t => Math.abs(t.e.p - t.e.v) < 1e-6 && Math.abs(t.e.l - t.e.v) < 1e-6;
const fuelOf = kwh => { const f = cfg().fuel || FUEL.gasolina, km = kwh / (+cfg().cons || 16) * 100; return km * (+f.l100 || 0) / 100 * (+f.eur || 0); };
function iniDate() { if (cfg().ini) return ld(cfg().ini); let m = null; for (const r of Store.recs.values()) if (r.k === 'casa') { const d = ld(r.s); if (!m || d < m) m = d; } return m; }
function fixDays(key) { const [y, m] = key.split('-').map(Number), now = new Date(); let a = new Date(y, m - 1, 1), b = new Date(y, m, 1);
  const i = iniDate(); if (!i || isNaN(i)) return 0; const i0 = new Date(i.getFullYear(), i.getMonth(), i.getDate()); if (i0 > a) a = i0;
  const tm = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1); if (tm < b) b = tm; return Math.max(0, Math.round((b - a) / 864e5)); }
function months(t = tar()) {
  const M = {}, get = k => M[k] = M[k] || { k, casa: [], fuera: [], ck: 0, ce: 0, fk: 0, fe: 0 };
  get(mk(new Date()));
  for (const r of Store.recs.values()) { if (r.k === 'luz' || cfg().hide.includes(r.id)) continue; const o = get(mk(ld(r.s)));
    if (r.k === 'casa') { o.casa.push(r); o.ck += +r.kwh || 0; o.ce += eCost(r, t); o.vs = (o.vs || 0) + vSave(r, t); } else { o.fuera.push(r); o.fk += +r.kwh || 0; o.fe += +r.eur || 0; } }
  for (const k in M) { const o = M[k]; o.fix = cfg().solo ? fixDay(t) * fixDays(k) : 0; o.tot = o.ce + o.fix + o.fe; o.kwh = o.ck + o.fk; o.pk = o.kwh ? o.tot / o.kwh : 0; o.fuel = fuelOf(o.kwh); o.sv = o.fuel - o.tot; o.vs = o.vs || 0; }
  return M;
}
const realCasa = (r, M) => { const o = M[mk(ld(r.s))], ec = eCost(r, tar()); return { ec, fx: o && o.ck ? o.fix * (+r.kwh || 0) / o.ck : 0 }; };
const listOf = k => [...Store.recs.values()].filter(r => r.k === k && !cfg().hide.includes(r.id)).sort((a, b) => ld(b.s) - ld(a.s));

/* ---------- Estado en directo ---------- */
const L = { mcp: null, sample: null, on: false, gw: null, drvs: [], devs: [], status: null, shownC: 15, shownF: 15 };
const ST_TXT = { libre: 'Cargador libre', enchufado: 'Coche enchufado', espera: 'Esperando para cargar', cargando: 'Cargando', pausa: 'En pausa', fin: 'Carga terminada', error: 'Avería en el cargador' };
const charging = () => !!L.status && L.status.st === 'cargando';

/* ---------- Pintar ---------- */
function bestValle(o) { if (!o || !o.ck) return null; const cur = o.ce + o.fix; let best = null;
  for (const id in cfg().t) { const t = cfg().t[id]; if (flatT(t)) continue; const v = o.ck * pS(t, 'v') * TAX + (cfg().solo ? fixDay(t) * fixDays(o.k) : 0);
    if (!best || v < best.v) best = { id, n: t.n, v, save: cur - v }; } return best; }
const MESL = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const curMonth = () => L.month || mk(new Date());
const EMPTY = k => ({ k, casa: [], fuera: [], ck: 0, ce: 0, fk: 0, fe: 0, fix: 0, tot: 0, kwh: 0, pk: 0, fuel: 0, sv: 0, vs: 0 });
function lastBars() { const now = new Date(), bars = new Array(24).fill(0); let lbl = '', live = false;
  if (charging() && L.status.kwh > 0) { const sec = L.status.secs, E = L.status.kwh, n = Math.max(1, Math.ceil(sec / 3600)); live = true;
    for (let i = 0; i < n; i++) { const d = new Date(now - i * 3600e3); if (ymd(d) === ymd(now)) bars[d.getHours()] += E / n; } lbl = 'la carga de ahora'; }
  else { const last = listOf('casa')[0]; if (last) { for (const h of hoursOf(last)) bars[h.d.getHours()] += h.k; const s = ld(last.s); lbl = 'tu última carga (' + fday(s) + ', ' + hm(s) + ')'; } }
  return { bars, lbl, live }; }
/* Cuánto dura el precio de ahora y cuándo llega el barato */
const cuando = d => { const n = new Date(), m = new Date(n); m.setDate(n.getDate() + 1); const h = d.getHours() ? 'las ' + hm(d) : 'medianoche'; return ymd(d) === ymd(n) || (ymd(d) === ymd(m) && !d.getHours()) ? h : ymd(d) === ymd(m) ? 'mañana a ' + h : 'el ' + ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][d.getDay()] + ' a ' + h; };
const buscaHora = ok => { const d = new Date(); d.setMinutes(0, 0, 0); for (let i = 0; i < 150; i++) { d.setHours(d.getHours() + 1); if (ok(per(d))) return d; } return null; };
/* El campo de color de arriba: azul noche = barata, cielo = media, sol = cara */
function renderNow() {
  const n = new Date(), t = tar(), p = per(n), flat = flatT(t), P = k => pS(t, k) * TAX, pr = k => nf(P(k), 3) + ' €/kWh', s = L.status, fin = buscaHora(x => x !== p), val = buscaHora(x => x === 'v');
  document.documentElement.dataset.now = flat ? 'l' : p;
  const col = getComputedStyle(document.documentElement).getPropertyValue('--now-' + (flat ? 'l' : p)).trim(); if (col) document.querySelector('meta[name=theme-color]').content = col;
  $('nowT').textContent = charging() ? 'Cargando, ' + nf(s.kwh, 1) + ' kWh' : flat ? 'Enchufa cuando quieras' : p === 'v' ? 'Enchufa ahora, está barata' : 'Mejor espera a ' + cuando(val);
  $('nowS').textContent = flat ? 'Tu tarifa cuesta lo mismo a cualquier hora: ' + pr('v') + '.' : p === 'v' ? 'A ' + pr('v') + (fin ? ' hasta ' + cuando(fin) : '') + '.' : (p === 'l' ? 'Ahora tiene un precio medio, ' : 'Ahora está cara, a ') + pr(p) + '. ' + (charging() ? 'A ' + cuando(val) + ' baja a ' : 'Luego baja a ') + pr('v') + '.';
  const mx = Math.max(P('p'), P('l'), P('v'), .001);
  $('steps').innerHTML = Array.from({ length: 24 }, (_, h) => { const d = new Date(n); d.setHours(h, 0, 0, 0); return `<i${h === n.getHours() ? ' class="now"' : h < n.getHours() ? ' class="ya"' : ''} style="height:${Math.max(6, 100 * P(per(d)) / mx).toFixed(0)}%"></i>`; }).join('');
}
function itemHTML(r, M) {
  const s = ld(r.s);
  if (r.k === 'casa') { const E = +r.kwh || 0, { ec, fx } = realCasa(r, M), H = hoursOf(r), mx = Math.max(...H.map(h => h.k), .001), vs = vSave(r, tar()), e = r.e ? ld(r.e) : null;
    return `<button class="it" data-id="${esc(r.id)}"><span class="ico casa"><svg><use href="#i-home"/></svg></span><span><span class="t">${esc(fday(s))}, ${esc(hm(s) + (e ? '–' + hm(e) : ''))}</span><span class="s">En casa, ${nf(E, 1)} kWh</span><span class="bars">${H.map(h => `<i class="${h.p}" style="opacity:${(.35 + .65 * h.k / mx).toFixed(2)}"></i>`).join('')}</span>${vs >= 0.05 ? '<span class="flag">De noche, ' + eur(vs) + ' menos</span>' : ''}</span><span class="a">${eur(ec + fx)}<small>${nf(E ? (ec + fx) / E : 0, 3)} €/kWh</small></span></button>`; }
  const E = +r.kwh || 0, X = +r.eur || 0;
  return `<button class="it" data-id="${esc(r.id)}"><span class="ico out"><svg><use href="#i-pin"/></svg></span><span><span class="t">${esc(r.prov || 'Recarga fuera')}</span><span class="s">${esc(fday(s) + (r.place ? ', ' + r.place : ''))}</span></span><span class="a">${eur(X)}<small>${E ? nf(X / E, 3) + ' €/kWh' : (r.att ? 'con factura' : '')}</small></span></button>`;
}
const emptyHTML = (t, s) => `<div class="empty"><b>${esc(t)}</b>${esc(s)}</div>`;
function renderInicio() {
  const M = months(), now = new Date(), cur = mk(now), k = curMonth(), o = M[k] || EMPTY(k), ks = Object.keys(M).sort();
  const [y, m] = k.split('-').map(Number); $('mTitle').textContent = MESL[m - 1] + (y !== now.getFullYear() ? ' ' + y : '');
  $('mNext').disabled = k >= cur; $('mPrev').disabled = k <= ks[0];
  renderNow();
  $('hBig').textContent = eur(o.tot);
  const km = o.kwh / (+cfg().cons || 16) * 100;
  $('hSub').textContent = o.kwh ? nf(o.kwh, 0) + ' kWh, unos ' + nf(km, 0) + ' km a ' + eur(o.tot / km * 100) + ' cada 100 km' : 'Aún no hay cargas este mes';
  const parts = [['c-casa', 'En casa', o.ce], ['c-fix', 'Fijo del contrato', o.fix], ['c-out', 'Fuera', o.fe]].filter(p => p[2] > 0.004);
  $('split').innerHTML = parts.map(p => `<i class="${p[0]}" style="width:${(100 * p[2] / (o.tot || 1)).toFixed(2)}%"></i>`).join('');
  $('splitLg').innerHTML = parts.map(p => `<li><i class="${p[0]}"></i>${p[1]} <b>${eur(p[2])}</b></li>`).join('');
  const tot = Object.values(M).reduce((a, x) => a + (x.kwh ? x.sv : 0), 0), fn = (cfg().fuel || FUEL.gasolina).type === 'diesel' ? 'diésel' : 'gasolina';
  $('saveCard').hidden = !o.kwh; $('saveCard').classList.toggle('neg', o.sv < 0);
  $('svLbl').textContent = o.sv >= 0 ? 'Frente a ' + fn + ' ahorras' : 'Más caro que con ' + fn + ':';
  $('svMes').textContent = eur(Math.abs(o.sv)); $('svTot').textContent = (tot >= 0 ? 'En total llevas ahorrados ' : 'En total llevas de más ') + eur(Math.abs(tot));
  // consejo
  const t = tar(); let tip = '', btn = '';
  const lastC = listOf('casa')[0];
  if (o.ck > 0 && flatT(t)) { const b = bestValle(o); if (b && b.save >= 1) { tip = 'Tu tarifa cobra lo mismo a cualquier hora. Con «' + b.n + '» y cargando de noche, este mes habrías pagado ' + eur(b.save) + ' menos.'; btn = 'cmp'; } }
  else if (lastC && !flatT(t)) { const vs = vSave(lastC, t), E = +lastC.kwh || 0, out = hoursOf(lastC).filter(x => x.p !== 'v').reduce((a, x) => a + x.k, 0);
    if (vs >= 0.1) { tip = 'Tu última carga entró un ' + Math.round(100 * out / (E || 1)) + ' % en horas caras. De noche te habría costado ' + eur(vs) + ' menos.'; if (L.on && can('schedule')) btn = 'valle'; } }
  $('tipCard').hidden = !tip; $('tipTxt').textContent = tip;
  $('tipBtn').hidden = !btn; $('tipBtn').dataset.a = btn; $('tipBtn').textContent = btn === 'valle' ? 'Cargar solo en horas baratas' : 'Comparar tarifas';
  // últimas
  const rec = [...Store.recs.values()].filter(r => r.k !== 'luz' && !cfg().hide.includes(r.id)).sort((a, b) => ld(b.s) - ld(a.s)).slice(0, 5);
  $('recent').innerHTML = rec.map(r => itemHTML(r, M)).join('');
  $('seeAll').hidden = !rec.length;
  if (!rec.length) $('recent').insertAdjacentHTML('afterend', '');
  $('recentEmpty') && $('recentEmpty').remove();
  if (!rec.length) $('recent').insertAdjacentHTML('afterend', `<div id="recentEmpty">${emptyHTML('Todavía no hay nada', 'Pulsa + para añadir una carga, una factura o importar tu historial.')}</div>`);
  // mes a mes
  const last6 = ks.slice(-6), mxT = Math.max(...last6.map(x => M[x].tot), .01);
  $('mbars').innerHTML = last6.map(x => { const q = M[x], h = v => (100 * v / (q.tot || 1)).toFixed(1) + '%';
    return `<button class="mcol${x === k ? ' sel' : ''}" data-k="${x}"><b>${eur(q.tot, 0)}</b><span class="stk" style="height:${(100 * q.tot / mxT).toFixed(1)}%"><i class="c-casa" style="height:${h(q.ce)}"></i><i class="c-fix" style="height:${h(q.fix)}"></i><i class="c-out" style="height:${h(q.fe)}"></i></span>${esc(MES[+x.split('-')[1] - 1])}</button>`; }).join('');
  $('mtab').innerHTML = ks.slice().reverse().map(x => { const q = M[x];
    return `<tr><td data-l="Mes">${esc(mName(x))}</td><td data-l="kWh">${nf(q.kwh, 1)}</td><td data-l="Casa">${eur(q.ce)}</td><td data-l="Fijo">${eur(q.fix)}</td><td data-l="Fuera">${eur(q.fe)}</td><td data-l="Total"><b>${eur(q.tot)}</b></td><td data-l="€/kWh">${q.kwh ? nf(q.pk, 3) : '—'}</td><td data-l="Ahorro">${q.kwh ? (q.sv < 0 ? '−' : '') + eur(Math.abs(q.sv)) : '—'}</td></tr>`; }).join('');
  drawCmp();
  renderPill(); luzCard();
}
function drawCmp() {
  const k = curMonth(), o = months()[k], has = o && o.ck > 0;
  for (const id of ['cmpT', 'cmpNote', 'cmp']) $(id).hidden = !has; if (!has) return;
  $('cmpNote').textContent = 'Lo que te habrían costado tus cargas en casa de ' + MESL[+k.split('-')[1] - 1].toLowerCase() + ' con cada tarifa, a las mismas horas' + (cfg().solo ? ' y con lo fijo del contrato.' : '.');
  const rows = Object.keys(cfg().t).map(id => { const q = months(cfg().t[id])[k]; return { id, n: cfg().t[id].n, v: q ? q.ce + q.fix : 0 }; }).sort((a, b) => a.v - b.v);
  const mx = Math.max(...rows.map(r => r.v), .01);
  $('cmp').innerHTML = rows.map((r, i) => `<div class="bar${r.id === cfg().act ? ' me' : ''}${i === 0 && r.id !== cfg().act ? ' best' : ''}"><span>${esc(r.n)}${r.id === cfg().act ? ' (la tuya)' : ''}</span><div><span style="width:${(100 * r.v / mx).toFixed(1)}%"></span></div><b>${eur(r.v)}</b></div>`).join('');
}
function renderPill() {
  const s = L.status; let txt = L.on ? 'Conectado' : 'Sin cargador';
  if (s) txt = !s.online ? 'Cargador sin conexión' : s.st === 'cargando' ? 'Cargando' : s.locked ? 'Bloqueado' : ST_TXT[s.st] || txt;
  $('st').textContent = txt; $('pill').classList.toggle('on', charging());
}
function renderCasa() {
  const M = months(), all = listOf('casa'), t = tar(), now = new Date();
  { const o = M[mk(now)] || EMPTY(mk(now)); $('casaSub').textContent = o.casa.length ? o.casa.length + (o.casa.length === 1 ? ' carga' : ' cargas') + ' este mes, ' + eur(o.ce + o.fix) : 'Sin cargas este mes'; }
  // reloj
  const { bars, lbl } = lastBars(), mx = Math.max(...bars, .001);
  $('clock').innerHTML = bars.map((k, h) => { const d = new Date(now); d.setHours(h, 0, 0, 0); return `<i class="${per(d)}${h === now.getHours() ? ' now' : ''}" style="height:${Math.round(6 + 94 * k / mx)}%;opacity:${k > 0 ? 1 : .35}" title="${h}:00, ${nf(k, 1)} kWh"></i>`; }).join('');
  $('ticks').innerHTML = Array.from({ length: 24 }, (_, h) => `<span>${h}</span>`).join('');
  $('clockNote').textContent = (lbl ? 'Las barras altas son ' + lbl + '. ' : '') + 'Los colores, el precio de cada hora hoy' + (per(now) === 'v' && (now.getDay() === 0 || now.getDay() === 6 || HOL.has(ymd(now))) ? ' (hoy es barata todo el día).' : '.');
  // valle
  const casaAll = Object.values(M).flatMap(x => x.casa), kT = casaAll.reduce((a, r) => a + (+r.kwh || 0), 0), kV = casaAll.reduce((a, r) => a + hoursOf(r).filter(h => h.p === 'v').reduce((b, h) => b + h.k, 0), 0);
  const allV = Object.values(M).reduce((a, x) => a + (x.vs || 0), 0), o = M[mk(now)] || EMPTY(mk(now));
  $('valleCard').innerHTML = !kT ? '' : flatT(t)
    ? `<div class="vstat"><div><b>${Math.round(100 * kV / kT)} %</b><span>de tu energía en horas baratas</span></div><div><b>Igual</b><span>tu tarifa cobra lo mismo a cualquier hora</span></div></div>`
    : `<div class="vstat"><div><b>${Math.round(100 * kV / kT)} %</b><span>de tu energía en horas baratas</span></div><div><b>${eur(allV)}</b><span>te habrías ahorrado cargando siempre de noche (${eur(o.vs || 0)} este mes)</span></div></div>`;
  // lista
  const ss = all.slice(0, L.shownC);
  $('listCasa').innerHTML = ss.map(r => itemHTML(r, M)).join('');
  $('casaEmpty') && $('casaEmpty').remove();
  if (!ss.length) $('listCasa').insertAdjacentHTML('afterend', `<div id="casaEmpty">${emptyHTML('Sin cargas en casa', 'Apunta una a mano, sube el historial con + o conecta tu cargador.')}</div>`);
  $('moreCasa').hidden = all.length <= L.shownC;
}
function renderFuera() {
  const all = listOf('fuera'), M = months(), ss = all.slice(0, L.shownF), by = {};
  for (const r of all) { const p = r.prov || 'Otro'; by[p] = by[p] || { e: 0, n: 0 }; by[p].e += +r.eur || 0; by[p].n++; }
  { const o = M[mk(new Date())] || EMPTY(), n = o.fuera.length; $('fueraSub').textContent = n ? n + (n === 1 ? ' recarga' : ' recargas') + ' este mes, ' + eur(o.fe) : 'Sin recargas este mes'; }
  const ps = Object.entries(by).sort((a, b) => b[1].e - a[1].e), mx = ps.length ? ps[0][1].e || 1 : 1; $('provT').hidden = ps.length < 2;
  $('provSum').innerHTML = ps.length < 2 ? '' : ps.map(([p, o]) => `<div class="bar out"><span>${esc(p)}</span><div><span style="width:${(100 * o.e / mx).toFixed(1)}%"></span></div><b>${eur(o.e)}</b></div>`).join('');
  $('listFuera').innerHTML = ss.map(r => itemHTML(r, M)).join('');
  $('fueraEmpty') && $('fueraEmpty').remove();
  if (!ss.length) $('listFuera').insertAdjacentHTML('afterend', `<div id="fueraEmpty">${emptyHTML('Sin recargas fuera', 'Sube la factura o una captura de Zunder, Tesla, Ionity… y la app lee los datos.')}</div>`);
  $('moreFuera').hidden = all.length <= L.shownF;
}
const dev = () => L.devs.find(d => d.key === cfg().dev) || L.devs[0];
const can = c => !!(dev() && dev().drv.caps.includes(c));
function renderCtl() {
  $('ctlOff').hidden = L.on; $('ctlOn').hidden = !L.on; if (!L.on) return;
  const many = new Set(L.devs.map(d => d.drv.id)).size > 1;
  $('devSel').innerHTML = L.devs.map(d => `<option value="${esc(d.key)}">${esc(d.name + (many ? ' (' + d.drv.n + ')' : ''))}</option>`).join(''); $('devSel').value = dev().key; $('devBox').hidden = L.devs.length < 2; $('devName').textContent = dev().name;
  const s = L.status, off = !s || !s.online;
  for (const [box, c] of [['pLock', 'lock'], ['pAmp', 'amps'], ['pSched', 'schedule'], ['pUntil', 'until']]) $(box).hidden = !can(c);
  { const carga = !!s && (s.st === 'cargando' || s.st === 'espera'); $('goBtn').hidden = !can('start') || carga; $('stopBtn').hidden = !can('start') || !carga; } $('syncCtl').hidden = !can('sessions');
  for (const id of ['goBtn', 'stopBtn', 'lockBtn', 'ampBtn', 'valleBtn', 'untilBtn']) $(id).disabled = off;
  $('nowSt').textContent = !s ? 'Sin datos' : !s.online ? 'Sin conexión' : s.st === 'espera' && s.valle ? 'Esperando horas baratas' : ST_TXT[s.st] || '—';
  $('nowTxt').textContent = !s ? '' : [s.kw > 0 && nf(s.kw, 1) + ' kW', s.kwh > 0 && nf(s.kwh, 1) + ' kWh en esta carga', s.kwh > 0 && charging() && 'unos ' + eur(s.kwh * pS(tar(), per(new Date())) * TAX)].filter(Boolean).join(', ') || (s.online ? 'Ahora no entra energía al coche.' : 'El cargador no responde. Mira que tenga corriente y wifi.');
  if (s && s.online) { $('goBtn').disabled = s.st === 'cargando' || s.st === 'libre'; $('stopBtn').disabled = s.st !== 'cargando' && s.st !== 'espera'; }
  if (!s) { $('lockSt').textContent = 'Sin datos'; $('sched').textContent = '—'; return; }
  $('lockSt').textContent = s.locked ? 'Bloqueado: no empieza cargas nuevas' : 'Cualquiera puede enchufar y cargar'; $('lockBtn').setAttribute('aria-checked', !!s.locked);
  const a = $('amp'); a.max = s.maxA || 32; if (!a.dataset.touched) a.value = s.amps || 16; ampTxt();
  $('valleBtn').setAttribute('aria-checked', !!(s.valle || s.prog)); $('sched').textContent = s.sched || (s.valle ? 'Solo horas baratas' : 'Carga en cuanto enchufas');
  $('schedNote').textContent = dev().drv.id === 'v2c' ? 'De lunes a viernes de 00:00 a 08:00 y el fin de semana entero. Los festivos entre semana el cargador no los sabe.' : 'De 00:00 a 08:00, fines de semana y festivos nacionales. Lo controla tu servidor, aunque cierres la app.';
}
function ampTxt() { $('ampBtn').hidden = !$('amp').dataset.touched; const A = +$('amp').value, kw = A * 230 / 1000, lim = Math.max(cfg().kw1, cfg().kw2);
  $('ampV').textContent = A + ' A'; $('ampKw').textContent = 'Son ' + nf(kw, 1) + ' kW, unos ' + nf(kw / (+cfg().cons || 16) * 100, 0) + ' km de autonomía por hora';
  $('ampW').textContent = kw > lim ? 'Pasa de tus ' + nf(lim, 2) + ' kW contratados: puede saltar el ICP.' : ''; }const coma = v => String(v ?? '').replace('.', ',');
function fillAjustes() {
  const c = cfg(), t = tar();
  $('tSel').innerHTML = Object.keys(c.t).map(k => `<option value="${esc(k)}">${esc(c.t[k].n)}</option>`).join(''); $('tSel').value = c.act;
  $('tName').value = t.n; $('eP').value = coma(t.e.p); $('eL').value = coma(t.e.l); $('eV').value = coma(t.e.v); $('p1').value = coma(t.pt.p1); $('p2').value = coma(t.pt.p2); $('dto').value = coma(t.d); $('tax').checked = !!t.tx;
  $('ini').value = c.ini || ''; $('kw1').value = coma(c.kw1); $('kw2').value = coma(c.kw2); $('ext').value = coma(c.ext); $('solo').checked = !!c.solo; $('cons').value = coma(c.cons); const fu = c.fuel || FUEL.gasolina; $('fuT').value = fu.type || 'gasolina'; $('fuL').value = coma(fu.l100); $('fuE').value = coma(fu.eur);
  $('where').textContent = Store.mode === 'claude' ? 'Tus cargas y gastos se guardan en tu cuenta de Claude (privados). Las facturas adjuntas (PDF/foto) se quedan en este dispositivo.' : 'Tus datos se guardan solo en este navegador. Haz copias de seguridad de vez en cuando.';
  $('moveLocal').hidden = !(Store.mode === 'claude' && Store.localOnly && Store.localOnly.length);
  $('gwUrl').value = c.gw || ''; drawConns(); $('aKey').value = (c.ai && c.ai.key) || ''; $('aModel').value = (c.ai && c.ai.model) || 'claude-sonnet-5-5';
  $('connBox').hidden = !!window.claude; $('connClaude').hidden = !window.claude;
}
function all() { renderInicio(); renderCasa(); renderFuera(); renderCtl(); renderLuz(); }

/* ---------- Navegación ---------- */
const tabs = [...document.querySelectorAll('.tabbar [data-t]')];
function showTab(name) { for (const b of tabs) b.setAttribute('aria-selected', b.dataset.t === (name === 'luz' ? 'casa' : name)); for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== name; window.scrollTo(0, 0); }
for (const b of tabs) b.addEventListener('click', () => showTab(b.dataset.t));
$('openSet').addEventListener('click', () => { fillAjustes(); showTab('ajustes'); });
const irConectar = marca => { if (window.claude) { fillAjustes(); showTab('ajustes'); $('connGrp').open = true; $('connGrp').scrollIntoView(); return; } msg('nmsg', ''); drawConns(marca); $('dlgConn').showModal(); };
for (const id of ['goConn', 'setConn']) $(id).addEventListener('click', () => irConectar()); $('nClose').addEventListener('click', () => $('dlgConn').close());
$('mPrev').addEventListener('click', () => { const [y, m] = curMonth().split('-').map(Number); L.month = mk(new Date(y, m - 2, 1)); renderInicio(); });
$('mNext').addEventListener('click', () => { const [y, m] = curMonth().split('-').map(Number); L.month = mk(new Date(y, m, 1)); renderInicio(); });
$('mbars').addEventListener('click', e => { const b = e.target.closest('.mcol'); if (b) { L.month = b.dataset.k; renderInicio(); } });
$('seeAll').addEventListener('click', () => { const r = [...Store.recs.values()].filter(x => x.k !== 'luz').sort((a, b) => ld(b.s) - ld(a.s))[0]; showTab(r && r.k === 'fuera' ? 'fuera' : 'casa'); });
$('tipBtn').addEventListener('click', () => { if ($('tipBtn').dataset.a === 'valle') { showTab('control'); $('valleBtn').focus(); } else $('cmpT').scrollIntoView({ behavior: 'smooth' }); });
$('recent').addEventListener('click', e => { const c = e.target.closest('.it'); if (!c) return; const r = Store.recs.get(c.dataset.id); if (r) (r.k === 'casa' ? openCasa : openFuera)(r); });
/* Añadir */
$('fab').addEventListener('click', () => $('dlgAdd').showModal());
$('addClose').addEventListener('click', () => $('dlgAdd').close());
$('optFoto').addEventListener('click', () => { $('dlgAdd').close(); $('anyFile').click(); });
$('optFuera').addEventListener('click', () => { $('dlgAdd').close(); openFuera(); });
$('optCasa').addEventListener('click', () => { $('dlgAdd').close(); openCasa(); });
/* Bienvenida */
$('wApp').innerHTML = HOME_APPS.map(p => `<option>${esc(p)}</option>`).join('');
$('wTar').innerHTML = '<option value="otra">Otra / no está en la lista</option>' + Object.keys(PRESETS).filter(k => k !== 'mia').map(k => `<option value="${k}">${esc(PRESETS[k].n)}</option>`).join('');
const wTarSync = () => { $('wOwn').hidden = $('wTar').value !== 'otra'; }; $('wTar').addEventListener('change', wTarSync);
$('wSolo').addEventListener('change', () => { $('wSoloBox').hidden = !$('wSolo').checked; });
for (const b of document.querySelectorAll('#dlgWelcome [data-go]')) b.addEventListener('click', () => { for (const s of document.querySelectorAll('.wstep')) s.hidden = s.dataset.s !== b.dataset.go; });
function openWelcome() { const c = cfg(); for (const s of document.querySelectorAll('.wstep')) s.hidden = s.dataset.s !== '1';
  $('wApp').value = c.app && HOME_APPS.includes(c.app) ? c.app : HOME_APPS[0];
  $('wTar').value = c.act !== 'mia' && PRESETS[c.act] ? c.act : 'otra'; const m = c.t.mia; $('wPrice').value = c.act === 'mia' && m && m.e.v !== PRESETS.mia.e.v ? nf((m.tx ? m.e.v : m.e.v * TAX), 4) : '';
  $('wSolo').checked = !!c.solo; $('wSoloBox').hidden = !c.solo; $('wKw').value = nf(c.kw1 || 3.45, 2); $('wIni').value = c.ini || ymd(iniDate() && !isNaN(iniDate()) ? iniDate() : new Date());
  $('wCons').value = nf(+c.cons || 16, 1); $('wFuel').value = (c.fuel && c.fuel.type) || 'gasolina'; wTarSync(); $('dlgWelcome').showModal(); }
$('reWelcome').addEventListener('click', openWelcome);
$('wDone').addEventListener('click', async () => {
  const c = cfg(), n = v => { const x = num(v); return isFinite(x) ? x : 0; };
  if ($('wTar').value === 'otra') { const p = n($('wPrice').value); if (p > 0) c.t.mia = Object.assign(c.t.mia || {}, { n: 'Mi tarifa', tx: true, e: { p, l: p, v: p }, pt: c.t.mia ? c.t.mia.pt : { p1: .1, p2: .1 }, d: 0 }); c.act = 'mia'; }
  else c.act = $('wTar').value;
  c.solo = $('wSolo').checked; if (c.solo) { c.kw1 = c.kw2 = n($('wKw').value) || 3.45; c.ini = $('wIni').value || ''; }
  c.cons = n($('wCons').value) || 16; const f = FUEL[$('wFuel').value]; c.fuel = { type: $('wFuel').value, l100: f.l100, eur: f.eur };
  c.app = $('wApp').value; c.onb = true; await Store.saveCfg(); $('dlgWelcome').close(); all();
  const marca = { V2C: 'v2c', Wallbox: 'wallbox', Easee: 'easee', Zaptec: 'zaptec', 'go-e': 'goe', OCPP: 'ocpp', Circontrol: 'ocpp' }[c.app];
  if (!window.claude && $('wCasa').checked && !L.on && marca && marcas()[marca]) irConectar(marca); // un paso menos: directo a conectar
});
/* CSV: elegir qué se importa */
$('csvKind').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) openCsv(b.dataset.k, csv.file); });

/* ---------- Gastos fuera de casa ---------- */
let editF = null, fileF = null, filesF = [], multi = [], multiF = [];
$('fProv').innerHTML = PROVS.map(p => `<option>${esc(p)}</option>`).join('');
function openFuera(r) {
  editF = r || null; fileF = null; filesF = []; multi = []; multiF = []; $('fFile').multiple = !r; $('fMulti').hidden = true; $('fFile').value = ''; msg('fmsg', ''); $('fReadBox').hidden = true; $('fDel').hidden = !r; manual(true);
  const d = r ? ld(r.s) : new Date();
  $('fProv').value = r && PROVS.includes(r.prov) ? r.prov : (r ? PROVS[PROVS.length - 1] : PROVS[0]);
  $('fDate').value = ymd(d); $('fTime').value = r ? hm(d) : ''; $('fEur').value = r ? nf(+r.eur || 0, 2) : ''; $('fKwh').value = r && r.kwh ? nf(+r.kwh, 2) : '';
  $('fPlace').value = r && r.place || ''; $('fNote').value = r && r.note || '';
  if (r && r.att) { msg('fmsg', 'Factura guardada: ' + (r.attName || 'archivo')); const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = 'Ver factura'; b.style.marginLeft = '8px'; b.onclick = () => viewAtt(r.att); $('fmsg').append(b); }
  $('dlgFuera').showModal();
}
async function viewAtt(id) {
  try { const a = await Att.get(id); if (!a) { msg('fmsg', 'La factura no está en este dispositivo.', true); return; }
    const url = URL.createObjectURL(a.blob), box = $('fmsg'); box.textContent = '';
    if ((a.type || '').startsWith('image/')) { const img = document.createElement('img'); img.src = url; img.alt = 'Factura'; img.style.cssText = 'max-width:100%;border-radius:10px;margin-top:8px'; box.append(img); }
    else { const l = document.createElement('a'); l.href = url; l.target = '_blank'; l.rel = 'noopener'; l.download = a.name || 'factura.pdf'; l.textContent = 'Abrir ' + (a.name || 'factura'); l.className = 'btn'; l.style.display = 'inline-flex'; l.style.alignItems = 'center'; box.append(l); }
  } catch (e) { msg('fmsg', 'No se pudo abrir la factura.', true); }
}
const manual = on => { $('fManual').hidden = $('fSave').hidden = !on; };
function setFiles(fs) { filesF = fs; fileF = fs[0] || null; $('fMulti').hidden = true; $('fReadBox').hidden = true; manual(true); msg('fmsg', ''); $('fRead').disabled = false; if (fileF) $('fRead').click(); }
$('fFile').addEventListener('change', () => setFiles([...$('fFile').files]));
$('fCancel').addEventListener('click', () => $('dlgFuera').close());
$('fDel').addEventListener('click', async () => { if (!editF) return; const att = editF.att; await Store.del(editF.id); if (att && ![...Store.recs.values()].some(r => r.att === att)) Att.del(att).catch(() => {}); $('dlgFuera').close(); all(); });
$('fFuera').addEventListener('submit', async ev => {
  ev.preventDefault(); const X = num($('fEur').value), K = num($('fKwh').value);
  if (!$('fDate').value || !(X >= 0)) { msg('fmsg', 'Pon al menos la fecha y el importe.', true); return; }
  const s = $('fDate').value + 'T' + ($('fTime').value || '00:00');
  const r = Object.assign({}, editF || {}, { k: 'fuera', src: 'manual', s, eur: Math.round(X * 100) / 100, kwh: K > 0 ? K : 0, prov: $('fProv').value, place: $('fPlace').value.trim(), note: $('fNote').value.trim() });
  if (!r.id) r.id = 'f' + Date.now().toString(36) + hash(Math.random());
  if (fileF) { const aid = 'a' + r.id; try { await Att.put(aid, fileF); r.att = aid; r.attName = fileF.name; } catch (e) { msg('fmsg', 'No se pudo guardar el archivo en este dispositivo; guardo el gasto sin él.', true); } }
  try { await Store.put(r); $('dlgFuera').close(); all(); } catch (e) { msg('fmsg', 'No se pudo guardar: ' + (e.code || e.message || 'error'), true); }
});
/* Un solo sitio para cualquier archivo: recargas, facturas de la luz e historiales CSV. Lo que no toca ahora espera en la cola. */
let cola = [];
const esCsv = f => /csv/i.test(f.type) || /\.csv$/i.test(f.name), abierto = () => document.querySelector('dialog[open]');
const esLuz = t => [/\bcups\b/i, /2\.0\s?TD/i, /potencia contratada|t[ée]rmino (?:de )?(?:potencia|fijo)/i, /peajes/i, /alquiler[^.]{0,30}(?:contador|equipo)/i, /bono social/i, /per[ií]odo de (?:facturaci|consumo)/i, /punta[\s\S]*llano[\s\S]*valle/i].filter(re => re.test(t)).length >= 2;
function entrar(fs) { cola = fs.filter(esCsv).map(f => ({ csv: true, f })); const otros = fs.filter(f => !esCsv(f)); if (otros.length) { openFuera(); setFiles(otros); } else siguiente(); }
async function siguiente() { if (!cola.length || abierto()) return; const x = cola.shift(); if (!x.csv) { openLuz(); setLuz(x.f); return; }
  const n = x.f.name.toLowerCase(), cab = (await x.f.slice(0, 2000).text()).split(/\r?\n/)[0]; openCsv(!HOME_APPS.some(p => n.includes(p.toLowerCase())) && /€|eur|importe|cost|precio|price|total|amount|pagad/i.test(cab) ? 'fuera' : 'casa', x.f); }
for (const id of ['dlgFuera', 'dlgLuz', 'dlgCsv']) $(id).addEventListener('close', () => setTimeout(siguiente, 50));
$('anyFile').addEventListener('change', () => { const fs = [...$('anyFile').files]; $('anyFile').value = ''; if (fs.length) entrar(fs); });
/* Leer factura: PDF → texto (pdf.js) → heurística (+ Claude si está); foto → Claude */
function loadScript(src) { return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.append(s); }); }
async function pdfText(file) {
  const base = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  if (!window.pdfjsLib) { await loadScript(base + 'pdf.min.js'); await loadScript(base + 'pdf.worker.min.js'); }
  const doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise; let out = '';
  for (let i = 1; i <= Math.min(doc.numPages, 4); i++) { const c = await (await doc.getPage(i)).getTextContent(); out += c.items.map(x => x.str).join(' ') + '\n'; }
  return out.slice(0, 12000);
}
function guess(text) {
  const g = {}, T = text.replace(/\s+/g, ' ');
  const k = T.match(/(\d{1,4}(?:[.,]\d{1,3})?)\s*kwh/i); if (k) g.kwh = num(k[1]);
  const tot = [...T.matchAll(/total[^0-9€]{0,40}(\d{1,5}[.,]\d{2})\s*€?/gi)]; if (tot.length) g.importe = num(tot[tot.length - 1][1]);
  else { const e = [...T.matchAll(/(\d{1,5}[.,]\d{2})\s*(?:€|eur)/gi)].map(m => num(m[1])); if (e.length) g.importe = Math.max(...e); }
  const d = T.match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](20\d\d)/) || null, d2 = T.match(/(20\d\d)-(\d\d)-(\d\d)/);
  if (d2) g.fecha = d2[0]; else if (d) g.fecha = d[3] + '-' + p2(d[2]) + '-' + p2(d[1]);
  for (const p of PROVS) if (T.toLowerCase().includes(p.split(' ')[0].toLowerCase())) { g.proveedor = p; break; }
  return g;
}
const PROMPT = 'Extrae las recargas de coche eléctrico de esta factura, recibo o captura de pantalla (Zunder, Tesla Supercharger, Ionity, Iberdrola, Endesa X Way, Electromaps, Wenea, Repsol, etc.). Devuelve SOLO un objeto JSON: {"recargas": [ {"proveedor": texto, "fecha": "AAAA-MM-DD", "hora": "HH:MM" o null, "kwh": número o null, "importe": número (total pagado con IVA, en euros), "lugar": texto o null} ]}. Una entrada por cada recarga distinta que aparezca. Si es una factura que agrupa varias recargas sin detalle de cada una, devuelve una sola entrada con el total. No inventes: usa null si un dato no aparece. Si el documento no es de recargas sino la factura de electricidad de una casa o local, devuelve {"luz": true}. Si el año no aparece, usa ' + new Date().getFullYear() + '.';
function applyGuess(g) {
  if (g.proveedor) { const p = PROVS.find(x => String(g.proveedor).toLowerCase().includes(x.split(' ')[0].toLowerCase())); $('fProv').value = p || PROVS[PROVS.length - 1]; if (!p && !$('fNote').value) $('fNote').value = String(g.proveedor).slice(0, 60); }
  if (g.fecha && /^\d{4}-\d\d-\d\d$/.test(g.fecha)) $('fDate').value = g.fecha;
  if (g.hora && /^\d\d:\d\d$/.test(g.hora)) $('fTime').value = g.hora;
  if (+g.importe > 0) $('fEur').value = nf(+g.importe, 2); if (+g.kwh > 0) $('fKwh').value = nf(+g.kwh, 2);
  if (g.lugar && !$('fPlace').value) $('fPlace').value = String(g.lugar).slice(0, 80);
}
const asList = j => { if (!j) return []; if (Array.isArray(j)) return j; if (Array.isArray(j.recargas)) return j.recargas; return [j]; };
const clean = g => Object.fromEntries(Object.entries(g || {}).filter(([, v]) => v !== null && v !== '' && v !== undefined));
/* Lectores: Claude (dentro de Claude) → tu clave de Anthropic → gratis en el móvil (texto del PDF / OCR de la foto) */
const b64 = f => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = ko; r.readAsDataURL(f); });
const jsonIn = t => { const m = String(t || '').match(/\{[\s\S]*\}|\[[\s\S]*\]/); if (!m) return null; try { return JSON.parse(m[0]); } catch (e) { return null; } };
async function readAnthropic(file, pdf, prompt = PROMPT) {
  const key = (cfg().ai && cfg().ai.key || '').trim(), data = await b64(file);
  const src = { type: 'base64', media_type: pdf ? 'application/pdf' : (file.type || 'image/jpeg'), data };
  const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: cfg().ai.model || 'claude-sonnet-5-5', max_tokens: 2000, messages: [{ role: 'user', content: [{ type: pdf ? 'document' : 'image', source: src }, { type: 'text', text: prompt }] }] }) });
  const o = await r.json().catch(() => ({})); if (!r.ok) throw new ApiErr('ai', (o.error && o.error.message) || ('HTTP ' + r.status));
  return jsonIn((o.content || []).map(c => c.text || '').join('\n'));
}
async function ocr(file) {
  if (!window.Tesseract) await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
  const w = await window.Tesseract.createWorker('spa'); try { const r = await w.recognize(file); return r.data.text || ''; } finally { w.terminate(); }
}
function guessMany(text) { // listas de historial: una recarga por cada importe, con la última fecha vista
  const out = []; let fecha = null, hora = null;
  for (const ln of String(text).split(/\n/)) { const g = guess(ln); if (g.fecha) fecha = g.fecha; const h = ln.match(/\b(\d{1,2}):(\d\d)\b/); if (h) hora = p2(h[1]) + ':' + h[2];
    const e = ln.match(/(\d{1,4}[.,]\d{2})\s*(?:€|eur)/i); if (e && fecha) { out.push({ fecha, hora, importe: num(e[1]), kwh: g.kwh || null }); hora = null; }
    else if (g.kwh && out.length && !out[out.length - 1].kwh) out[out.length - 1].kwh = g.kwh; }
  return out;
}
const modoLee = () => L.sample ? 'Leyendo con Claude' : (cfg().ai && (cfg().ai.key || '').trim()) ? 'Leyendo con tu clave de Anthropic' : 'Leyendo en este dispositivo';
async function leer(file) { // un archivo → lista de recargas
  const pdf = /pdf/i.test(file.type || file.name); let list = [];
  if (L.sample) {
    if (pdf) { const text = await pdfText(file), g = guess(text); if (esLuz(text)) return { luz: true }; try { list = asList(await L.sample.json(PROMPT + '\n\nTexto del documento:\n' + text)).map(clean); } catch (e) { } if (!list.length) list = [g]; else if (list.length === 1) list[0] = Object.assign({}, g, list[0]); }
    else list = asList(await L.sample.json(PROMPT, { images: [file] })).map(clean); }
  else if (cfg().ai && (cfg().ai.key || '').trim()) list = asList(await readAnthropic(file, pdf)).map(clean);
  else { const text = pdf ? await pdfText(file) : await ocr(file), many = guessMany(text); if (esLuz(text)) return { luz: true }; list = many.length > 1 ? many : [Object.assign({}, many[0], clean(guess(text)))]; }
  if (list.some(g => g && g.luz === true)) return { luz: true };
  return list.filter(g => g && (+g.importe > 0 || +g.kwh > 0 || g.fecha));
}
$('fRead').addEventListener('click', async () => {
  if (!fileF) return; const fs = filesF, varios = fs.length > 1, basica = !L.sample && !(cfg().ai && cfg().ai.key); $('fRead').disabled = true; $('fMulti').hidden = true; manual(false); multi = [];
  const list = [], src = [], mal = [], luz = []; let err = null;
  for (const [i, f] of fs.entries()) {
    msg('fmsg', modoLee() + (varios ? ' (' + (i + 1) + ' de ' + fs.length + ')…' : '…'));
    try { const l = await leer(f); if (l.luz) { luz.push({ f }); continue; } if (!l.length) mal.push(f.name); for (const g of l) { list.push(g); src.push(f); } } catch (e) { err = e; mal.push(f.name); }
    if (filesF !== fs || !$('dlgFuera').open) { $('fRead').disabled = false; return; } // cerró o eligió otros archivos
  }
  $('fReadBox').hidden = false; cola.unshift(...luz); if (luz.length && !list.length && !mal.length) { $('fRead').disabled = false; $('dlgFuera').close(); return; } // solo facturas de la luz
  if (!list.length) { manual(true); msg('fmsg', err ? 'No pude leer ' + (varios ? 'las facturas' : 'la factura') + ' (' + (err.code === 'ai' ? 'Anthropic: ' + err.message : (err.code || err.message || 'error')) + '). Rellénalo a mano.' : 'No encontré datos de recargas. Rellénalo a mano.', true); }
  else if (list.length === 1 && !varios) { manual(true); applyGuess(list[0]); msg('fmsg', 'Revisa los datos antes de guardar.' + (yaEsta(multiRec(list[0])) ? ' Parece que esta recarga ya la tienes.' : '') + (basica ? ' Lectura básica: con una clave de Anthropic en Ajustes acierta mucho más.' : '')); }
  else { showMulti(list, src); if (mal.length) msg('fmsg', 'No pude leer: ' + mal.join(', ') + '. Añádelas a mano.', true); }
  $('fRead').disabled = false;
});
/* La misma recarga puede llegar por la factura, por una captura y por el CSV: mismo día y mismo importe */
const yaEsta = r => Store.recs.has(r.id) || (r.eur > 0 && [...Store.recs.values()].some(x => x.k === 'fuera' && x.s.slice(0, 10) === r.s.slice(0, 10) && Math.abs(x.eur - r.eur) < .005));
const provOf = p => { const x = PROVS.find(v => String(p || '').toLowerCase().includes(v.split(' ')[0].toLowerCase())); return x || PROVS[PROVS.length - 1]; };
function multiRec(g) { const d = /^\d{4}-\d\d-\d\d$/.test(g.fecha || '') ? g.fecha : ymd(new Date()), t = /^\d\d:\d\d$/.test(g.hora || '') ? g.hora : '00:00', prov = provOf(g.proveedor || $('fProv').value), X = Math.round((+g.importe || 0) * 100) / 100;
  return { id: 'm' + hash(prov + d + t + X + (+g.kwh || '')), k: 'fuera', src: 'factura', s: d + 'T' + t, eur: X, kwh: +g.kwh > 0 ? +g.kwh : 0, prov, place: String(g.lugar || '').slice(0, 80), note: prov === PROVS[PROVS.length - 1] && g.proveedor ? String(g.proveedor).slice(0, 60) : '' }; }
function showMulti(list, src) {
  multi = list.map(multiRec); multiF = src; const vistas = new Set();
  $('fMultiList').innerHTML = '<b>' + multi.length + (multi.length === 1 ? ' recarga encontrada</b>' : ' recargas encontradas</b>') + multi.map((r, i) => { const dup = yaEsta(r) || vistas.has(r.id), falta = !list[i].fecha ? 'no veo la fecha: añádela aparte' : !(r.eur > 0) ? 'no veo el importe: añádela aparte' : '', s = ld(r.s), nota = [r.place, dup ? 'ya la tenías' : '', falta, new Set(src).size > 1 ? src[i].name : ''].filter(Boolean).join(' · '); vistas.add(r.id);
    return `<label class="mi"><input type="checkbox" data-i="${i}"${falta ? ' disabled' : dup ? '' : ' checked'}><span><b>${esc(r.prov)}</b> · ${esc(fday(s) + (r.s.endsWith('00:00') ? '' : ', ' + hm(s)))} · <b>${eur(r.eur)}</b>${r.kwh ? ' · ' + nf(r.kwh, 2) + ' kWh' : ''}<span class="meta">${esc(nota)}</span></span></label>`; }).join('');
  $('fMulti').hidden = false; multiCount(); msg('fmsg', 'Revisa la lista: desmarca las que no quieras.' + (cola.length ? ' Después sigo con la factura de la luz o el historial.' : ''));
}
function multiCount() { const n = [...$('fMultiList').querySelectorAll('input:checked')].length; $('fMultiSave').textContent = n ? 'Añadir ' + n + (n === 1 ? ' recarga' : ' recargas') : 'Nada marcado'; $('fMultiSave').disabled = !n; }
$('fMultiList').addEventListener('change', multiCount);
$('fMultiSave').addEventListener('click', async () => {
  const idx = [...$('fMultiList').querySelectorAll('input:checked')].map(c => +c.dataset.i), pick = idx.map(i => multi[i]); if (!pick.length) return;
  $('fMultiSave').disabled = true;
  for (const f of new Set(idx.map(i => multiF[i]))) { const aid = 'a' + hash(f.name + f.size + Date.now() + Math.random()); try { await Att.put(aid, f); for (const i of idx) if (multiF[i] === f) { multi[i].att = aid; multi[i].attName = f.name; } } catch (e) { } }
  try { await Store.putMany(pick); $('dlgFuera').close(); msg('gmsg', 'Añadidas ' + pick.length + ' recargas fuera de casa.'); all(); }
  catch (e) { msg('fmsg', 'No se pudo guardar: ' + (e.code || e.message || 'error'), true); $('fMultiSave').disabled = false; }
});

/* ---------- Cargas en casa (manual) ---------- */
let editC = null;
$('cSrc').innerHTML = HOME_APPS.map(p => `<option>${esc(p)}</option>`).join('');
function openCasa(r) {
  if (r && r.v2c) { openV2CInfo(r); return; }
  editC = r || null; $('cDel').hidden = !r; const s = r ? ld(r.s) : new Date(), e = r && r.e ? ld(r.e) : null;
  $('cDate').value = ymd(s); $('cStart').value = r ? hm(s) : '00:00'; $('cDateE').value = e ? ymd(e) : ''; $('cEnd').value = e ? hm(e) : '';
  $('cKwh').value = r ? nf(+r.kwh, 2) : ''; $('cSrc').value = r && HOME_APPS.includes(r.src) ? r.src : HOME_APPS[HOME_APPS.length - 1];
  $('dlgCasa').showModal();
}
function openV2CInfo(r) { editC = r; $('cDel').hidden = false; const s = ld(r.s), e = r.e ? ld(r.e) : null;
  $('cDate').value = ymd(s); $('cStart').value = hm(s); $('cDateE').value = e ? ymd(e) : ''; $('cEnd').value = e ? hm(e) : ''; $('cKwh').value = nf(+r.kwh, 2); $('cSrc').value = HOME_APPS.includes(r.src) ? r.src : HOME_APPS[HOME_APPS.length - 1]; $('dlgCasa').showModal(); }
$('cCancel').addEventListener('click', () => $('dlgCasa').close());
$('cDel').addEventListener('click', async () => { if (!editC) return; if (editC.v2c) { cfg().hide.push(editC.id); await Store.saveCfg(); } await Store.del(editC.id); $('dlgCasa').close(); all(); });
$('fCasa').addEventListener('submit', async ev => {
  ev.preventDefault(); const K = num($('cKwh').value); if (!(K > 0) || !$('cDate').value) return;
  const s = $('cDate').value + 'T' + ($('cStart').value || '00:00'); let e = $('cEnd').value ? ($('cDateE').value || $('cDate').value) + 'T' + $('cEnd').value : '';
  if (e && ld(e) <= ld(s)) { const d = ld(e); d.setDate(d.getDate() + 1); e = lstr(d); }
  const r = Object.assign({}, editC || {}, { k: 'casa', src: $('cSrc').value, s, e, kwh: K }); delete r.h; delete r.v2c;
  if (!r.id) r.id = 'c' + Date.now().toString(36) + hash(Math.random());
  await Store.put(r); $('dlgCasa').close(); all();
});

/* ---------- Importar CSV ---------- */
function parseCSV(txt) {
  txt = txt.replace(/^\uFEFF/, ''); const first = txt.split(/\r?\n/)[0] || '';
  const dl = [';', ',', '\t'].map(c => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < txt.length; i++) { const c = txt[i];
    if (q) { if (c === '"') { if (txt[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === dl) { row.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && txt[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some(x => x.trim())) rows.push(row); row = []; } else f += c; }
  row.push(f); if (row.some(x => x.trim())) rows.push(row); return rows;
}
function pDate(v) {
  v = String(v || '').trim(); if (!v) return null;
  if (/^\d{10,13}$/.test(v)) { const d = new Date(+v * (v.length === 10 ? 1000 : 1)); return isNaN(d) ? null : lstr(d); }
  if (/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)$/.test(v)) { const d = new Date(v.replace(' ', 'T')); return isNaN(d) ? null : lstr(d); }
  let m = v.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:[T ,]+(\d{1,2}):(\d\d))?/); if (m) return m[1] + '-' + p2(m[2]) + '-' + p2(m[3]) + 'T' + p2(m[4] || 0) + ':' + (m[5] || '00');
  m = v.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})(?:[T ,]+(\d{1,2}):(\d\d))?/); if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + p2(m[2]) + '-' + p2(m[1]) + 'T' + p2(m[4] || 0) + ':' + (m[5] || '00'); }
  const d = new Date(v); return isNaN(d) ? null : lstr(d);
}
function pDur(v, head) { v = String(v || '').trim(); if (!v) return 0; const m = v.match(/^(\d+):(\d\d)(?::(\d\d))?$/); if (m) return (+m[1] * 60 + +m[2] + (+m[3] || 0) / 60);
  const h = v.match(/(\d+)\s*h/i), mi = v.match(/(\d+)\s*m/i); if (h || mi) return (h ? +h[1] * 60 : 0) + (mi ? +mi[1] : 0);
  const n = num(v); if (!isFinite(n)) return 0; return /seg|sec/i.test(head) ? n / 60 : /hora|hour|\(h\)/i.test(head) ? n * 60 : n; }
const CSVF = {
  casa: [['s', 'Inicio *', /inicio|start|comienzo|desde|begin|fecha|date/i], ['e', 'Fin', /fin\b|final|end|hasta|stop/i], ['dur', 'Duración', /durac|duration|tiempo|time/i], ['kwh', 'kWh *', /kwh|energ|consum/i]],
  fuera: [['s', 'Fecha *', /fecha|date|inicio|start|d[ií]a/i], ['eur', 'Importe € *', /importe|total|precio|coste|cost|amount|price|€|eur|pagad|charged/i, /\btotal\b|^importe/i], ['kwh', 'kWh', /kwh|energ|consum|quantity/i], ['place', 'Lugar', /ubicaci|lugar|location|site|estaci|station|direcc|address|cargador|charger/i]]
};
let csv = { kind: 'casa', rows: [], head: [] };
function openCsv(kind, file) {
  csv = { kind, rows: [], head: [], file }; $('csvFile').value = ''; $('csvMap').hidden = true; $('csvGo').disabled = true; msg('vmsg', '');
  $('dvT').textContent = kind === 'casa' ? 'Importar cargas de tu cargador' : 'Importar cargas fuera de casa';
  $('csvHelp').textContent = kind === 'casa' ? 'En la app o la web de tu cargador (V2C Cloud, Wallbox, Easee, Zaptec, Ohme…) busca «Exportar» o «Descargar historial» en formato CSV. Necesito al menos la fecha y hora de inicio y los kWh.' : 'En la app o web de carga (Tesla, Zunder, Ionity…) descarga el historial en CSV si lo ofrece. Necesito al menos la fecha y el importe. Si solo tienes facturas en PDF, súbelas todas a la vez con el botón +.';
  $('csvApp').innerHTML = (kind === 'casa' ? HOME_APPS : PROVS).map(p => `<option>${esc(p)}</option>`).join('');
  for (const b of document.querySelectorAll('#csvKind [data-k]')) b.setAttribute('aria-checked', b.dataset.k === kind);
  if (!$('dlgCsv').open) $('dlgCsv').showModal(); if (file) cargarCsv(file);
}
$('csvFile').addEventListener('change', () => { const f = $('csvFile').files[0]; if (f) cargarCsv(f); });
async function cargarCsv(f) {
  csv.file = f;
  const rows = parseCSV(await f.text());
  if (rows.length < 2) { msg('vmsg', 'No encuentro filas en ese archivo.', true); return; }
  csv.head = rows[0].map(h => h.trim()); csv.rows = rows.slice(1); const used = new Set();
  $('csvCols').innerHTML = CSVF[csv.kind].map(([k, lab, re, mejor]) => { let i = mejor ? csv.head.findIndex((h, j) => !used.has(j) && mejor.test(h)) : -1; if (i < 0) i = csv.head.findIndex((h, j) => !used.has(j) && re.test(h) && !(k === 's' && /fin|end|hasta/i.test(h))); if (i > -1) used.add(i);
    return `<div><label for="m-${k}">${esc(lab)}</label><select id="m-${k}"><option value="-1">—</option>${csv.head.map((h, j) => `<option value="${j}"${j === i ? ' selected' : ''}>${esc(h || 'Columna ' + (j + 1))}</option>`).join('')}</select></div>`; }).join('');
  const lf = f.name.toLowerCase(), apps = csv.kind === 'casa' ? HOME_APPS : PROVS; const a = apps.find(x => lf.includes(x.split(' ')[0].toLowerCase())); if (a) $('csvApp').value = a;
  for (const s of $('csvCols').querySelectorAll('select')) s.addEventListener('change', csvPrev);
  $('csvMap').hidden = false; msg('vmsg', ''); csvPrev();
}
const csvNews = rs => rs.filter(r => !Store.recs.has(r.id) && !(r.k === 'fuera' && [...Store.recs.values()].some(x => x.k === 'fuera' && x.src !== 'csv' && x.s.slice(0, 10) === r.s.slice(0, 10) && Math.abs(x.eur - r.eur) < .005)));
function csvRecs() {
  const g = k => { const el = $('m-' + k); return el ? +el.value : -1; }, out = [], src = $('csvApp').value;
  for (const row of csv.rows) {
    const v = k => g(k) > -1 ? row[g(k)] : '';
    const s = pDate(v('s')); if (!s) continue;
    if (csv.kind === 'casa') { const K = num(v('kwh')); if (!(K > 0)) continue; let e = pDate(v('e'));
      if (!e && g('dur') > -1) { const mins = pDur(v('dur'), csv.head[g('dur')]); if (mins > 0) { const d = ld(s); d.setMinutes(d.getMinutes() + Math.round(mins)); e = lstr(d); } }
      out.push({ id: 'i' + hash(src + s + K), k: 'casa', src, s, e: e || '', kwh: Math.round(K * 1000) / 1000 }); }
    else { const X = num(v('eur')); if (!(X >= 0) || !isFinite(X)) continue; const K = num(v('kwh'));
      out.push({ id: 'i' + hash(src + s + X + (K || '')), k: 'fuera', src: 'csv', prov: src, s, eur: Math.round(X * 100) / 100, kwh: K > 0 ? K : 0, place: String(v('place') || '').slice(0, 80) }); }
  }
  return out;
}
function csvPrev() {
  const rs = csvRecs(), news = csvNews(rs);
  $('csvPrev').innerHTML = '<tr><th>' + (csv.kind === 'casa' ? 'Inicio</th><th>Fin</th><th>kWh' : 'Fecha</th><th>Importe</th><th>kWh') + '</th></tr>' +
    rs.slice(0, 5).map(r => `<tr><td>${esc(r.s.replace('T', ' '))}</td><td>${csv.kind === 'casa' ? esc((r.e || '').replace('T', ' ')) : eur(r.eur)}</td><td>${r.kwh ? nf(r.kwh, 2) : '—'}</td></tr>`).join('');
  $('csvCount').textContent = rs.length + ' filas válidas de ' + csv.rows.length + (rs.length - news.length ? ' · ' + (rs.length - news.length) + ' ya estaban' : '');
  $('csvGo').disabled = !news.length;
}
$('csvApp').addEventListener('change', () => { if (!$('csvMap').hidden) csvPrev(); });
$('csvCancel').addEventListener('click', () => $('dlgCsv').close());
$('fCsv').addEventListener('submit', async ev => { ev.preventDefault(); const news = csvNews(csvRecs()); if (!news.length) return;
  $('csvGo').disabled = true; msg('vmsg', 'Guardando ' + news.length + '…');
  try { await Store.putMany(news); $('dlgCsv').close(); msg('gmsg', 'Importadas ' + news.length + (csv.kind === 'casa' ? ' cargas en casa.' : ' cargas fuera.')); all(); }
  catch (e) { msg('vmsg', 'No se pudo guardar: ' + (e.code || e.message), true); $('csvGo').disabled = false; } });

/* ---------- Cargadores en directo (ver cargadores.js) ---------- */
const { ApiErr, MARCAS } = Cargadores;
function errMsg(e, n = 'tu cargador') { const c = e && e.code, m = String(e && e.message || '');
  if (c === 'tool_error' && /401|unauthori|auth_required|expirad/i.test(m)) return 'Tu sesión de V2C ha caducado: en claude.ai → Ajustes → Conectores, vuelve a conectar V2C.';
  switch (c) {
    case 'auth': return n + ' no acepta esos datos de acceso. Revísalos en Ajustes → Conexiones.';
    case 'api_net': return 'El navegador no deja hablar directamente con V2C o no hay conexión. Abre la app desde tu servidor (ver README) o dentro de Claude.';
    case 'gw_net': return 'No llego a tu servidor. Mira tu conexión y la dirección en Ajustes → Conexiones.';
    case 'api_limit': return 'Has llegado al límite diario de llamadas de la API de V2C (1000). Vuelve a probar mañana.';
    case 'limite': return n + ' pide ir más despacio. Espera un minuto y vuelve a probar.';
    case 'marca_caida': case 'server_unavailable': return n + ' no responde ahora mismo. Prueba en un rato.';
    case 'marca_error': return n + ' respondió con un error: ' + m.slice(0, 120);
    case 'sin_conexion': case 'sin_respuesta': case 'rechazado': case 'no_disponible': case 'peticion': return m + '.';
    case 'needs_reauth': return 'Vuelve a conectar V2C en claude.ai → Ajustes → Conectores.';
    case 'server_not_connected': case 'server_not_found': return 'Para datos en directo, añade el conector V2C en claude.ai → Ajustes → Conectores.';
    case 'selection_required': return 'Elige qué conector V2C usar en el aviso de claude.ai.';
    case 'not_in_manifest': case 'approval_required': case 'consent_required': return 'Falta tu permiso para usar V2C. Pulsa «Traer cargas» y acéptalo.';
    case 'blocked_by_policy': return 'Tu organización no permite usar V2C desde aquí.';
    case 'tool_error': return 'V2C devolvió un error: ' + m.slice(0, 140);
    default: return 'No se pudo hablar con ' + n + ' (' + (c || 'error') + ').'; } }
async function findGw() { const g = (cfg().gw || '').trim().replace(/\/*$/, '/'), here = new URL('.', location.href).href;
  L.gw = g.length > 1 ? g : /^https?:/.test(here) && await Cargadores.buscar(here) ? here : null; return L.gw; }
function drivers() {
  if (Store.mode === 'demo') return [Cargadores.demo()]; const out = [], key = (cfg().v2c.key || '').trim();
  if (L.mcp) out.push(Cargadores.v2cMcp(L.mcp));
  else if (key) out.push(Cargadores.v2cApi(key, (cfg().v2c.proxy || '').trim().replace(/\/+$/, '') || (L.gw ? L.gw + 'v2c' : 'https://v2c.cloud/kong/v2c_service'), ymd));
  if (L.gw) for (const c of cfg().conns) if (MARCAS[c.marca]) out.push(Cargadores.pasarela(c, L.gw, () => Store.saveCfg().catch(() => { })));
  return out;
}
/* Conecta con todas las cuentas. Si una falla, las demás siguen. */
async function connect(manual) {
  const ds = drivers(), devs = [], bad = []; $('syncAll').hidden = !ds.length;
  if (!ds.length) { L.on = false; L.devs = []; L.status = null; if (manual) msg('gmsg', 'Aún no hay ningún cargador conectado. Añádelo en Ajustes → Conexiones.', true); all(); return; }
  await Promise.all(ds.map(async d => { try { for (const x of await d.devices()) devs.push({ key: d.id + '|' + x.id, id: x.id, name: x.name, drv: d }); }
    catch (e) { if (manual || !['server_not_connected', 'server_not_found', 'not_in_manifest'].includes(e && e.code)) bad.push(errMsg(e, d.n)); } }));
  L.devs = devs.sort((a, b) => a.key < b.key ? -1 : 1); L.on = devs.length > 0; if (!L.on) L.status = null;
  if (L.on && !devs.some(d => d.key === cfg().dev)) { const old = devs.find(d => d.id === cfg().v2c.dev); cfg().dev = (old || devs[0]).key; await Store.saveCfg(); }
  if (L.on) { await live(); await sync(bad); } if (bad.length) msg('gmsg', bad.join(' '), true); all();
}
async function live() { const d = dev(); if (!d) return;
  try { const s = await d.drv.status(d.id); if (dev() === d) L.status = s; } catch (e) { msg('gmsg', errMsg(e, d.drv.n), true); }
  renderInicio(); renderCasa(); renderCtl(); }
async function sync(bad = []) { let nuevas = 0, n = 0;
  for (const d of L.devs) { if (!d.drv.caps.includes('sessions')) continue; n++; const v = d.drv.id === 'v2c', pre = v ? 'v' : 'g' + hash(d.key) + '-';
    try { const first = ![...Store.recs.values()].some(r => r.v2c && (v ? r.src === 'V2C' : r.id.startsWith(pre))), got = await d.drv.sessions(d.id, first);
      const recs = got.filter(s => s && s.s).map(s => ({ id: pre + String(s.id || hash(JSON.stringify(s.raw || s))).replace(/\W/g, ''), k: 'casa', src: d.drv.src, v2c: true, s: pDate(s.s), e: pDate(s.e) || '', kwh: Math.round(s.kwh * 1000) / 1000, h: s.h || [] })).filter(r => r.s && r.kwh > 0 && !cfg().hide.includes(r.id));
      const ch = recs.filter(r => { const o = Store.recs.get(r.id); return !o || o.kwh !== r.kwh || o.e !== r.e; }); if (ch.length) await Store.putMany(ch); nuevas += ch.length;
    } catch (e) { bad.push(errMsg(e, d.drv.n)); } }
  if (n && !bad.length) msg('gmsg', 'Cargas al día · ' + hm(new Date()) + (nuevas ? ' · ' + nuevas + (nuevas === 1 ? ' carga nueva' : ' cargas nuevas') : '')); return bad;
}
async function act(btn, fn, ok) { const d = dev(); btn.disabled = true; msg('cmsg', 'Enviando al cargador…');
  try { await fn(d.drv, d.id); if (d.drv.id !== 'demo') await new Promise(r => setTimeout(r, 1500)); await live(); msg('cmsg', ok); }
  catch (e) { msg('cmsg', (e && ['server_unavailable', 'upstream_error', 'api_net', 'gw_net', 'marca_caida', 'sin_respuesta'].includes(e.code) ? 'No sé si llegó la orden; revisa el estado antes de repetir. ' : '') + errMsg(e, d.drv.n), true); }
  renderCtl(); }
async function resync(b) { b.disabled = true; msg('gmsg', 'Trayendo cargas…'); if (!L.on) await connect(true); else { await live(); const bad = await sync(); if (bad.length) msg('gmsg', bad.join(' '), true); all(); } b.disabled = false; }
$('syncAll').addEventListener('click', e => resync(e.currentTarget)); $('syncCtl').addEventListener('click', e => resync(e.currentTarget));
$('refresh').addEventListener('click', () => live());
$('devSel').addEventListener('change', async () => { cfg().dev = $('devSel').value; L.status = null; delete $('amp').dataset.touched; msg('cmsg', ''); renderCtl(); await Store.saveCfg(); await live(); });
$('amp').addEventListener('input', () => { $('amp').dataset.touched = 1; ampTxt(); });
$('goBtn').addEventListener('click', e => act(e.currentTarget, (d, id) => d.start(id), 'Orden enviada: a cargar.'));
$('stopBtn').addEventListener('click', e => act(e.currentTarget, (d, id) => d.stop(id), 'Carga en pausa.'));
$('lockBtn').addEventListener('click', e => { const lk = !!(L.status && L.status.locked); act(e.currentTarget, (d, id) => d.lock(id, !lk), lk ? 'Cargador desbloqueado.' : 'Cargador bloqueado.'); });
$('ampBtn').addEventListener('click', e => { const A = +$('amp').value; act(e.currentTarget, async (d, id) => { await d.amps(id, A); delete $('amp').dataset.touched; }, 'Intensidad máxima: ' + A + ' A.'); });
$('valleBtn').addEventListener('click', e => { const on = e.currentTarget.getAttribute('aria-checked') !== 'true'; act(e.currentTarget, (d, id) => d.schedule(id, on), on ? 'Listo: solo cargará en horas baratas.' : 'Listo: cargará a cualquier hora.'); });
const untilTxt = () => { const k = num($('untilK').value); $('untilEur').textContent = k > 0 ? 'Unos ' + nf(k / (+cfg().cons || 16) * 100, 0) + ' km y ' + eur(k * pS(tar(), 'v') * TAX) + ' en horas baratas.' : ''; };
$('untilK').addEventListener('input', untilTxt);
$('untilBtn').addEventListener('click', e => { const k = num($('untilK').value); if (!(k > 0)) { msg('cmsg', 'Escribe cuántos kWh quieres cargar.', true); return; } act(e.currentTarget, (d, id) => d.until(id, k), 'Se parará al llegar a ' + nf(k, 0) + ' kWh.'); });

/* Añadir y quitar cargadores */
const V2C_WEB = { n: 'V2C', f: [['key', 'Clave API', 'password']], nota: 'Sácala en v2c.cloud: Usuario (arriba a la izquierda) → API → «Obtener token», y pégala aquí.' };
const marcas = () => L.gw ? { v2c: V2C_WEB, ...MARCAS } : { v2c: V2C_WEB };
const newKey = () => [...crypto.getRandomValues(new Uint8Array(32))].map(x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('');
const ocppUrl = c => L.gw.replace(/^http/, 'ws') + 'ocpp/' + c.cred.key + '/';
function drawConns(sel) {
  const ms = marcas(), k = ms[sel] ? sel : ms[$('nMarca').value] ? $('nMarca').value : 'v2c', m = ms[k]; $('gwOff').hidden = !!L.gw;
  $('nMarca').innerHTML = Object.entries(ms).map(([i, x]) => `<option value="${i}">${esc(x.n)}</option>`).join(''); $('nMarca').value = k;
  $('nFields').innerHTML = m.f.map(([k, lab, t]) => `<label for="n-${k}">${esc(lab)}</label><input id="n-${k}" type="${t}" autocomplete="off" autocapitalize="off" spellcheck="false">`).join(''); $('nNota').textContent = m.nota;
  const oc = cfg().conns.some(c => c.marca === 'ocpp'); $('nFind').hidden = !(k === 'ocpp' && oc); $('nAdd').hidden = k === 'ocpp' && oc; $('nAdd').textContent = k === 'ocpp' ? 'Crear dirección' : 'Conectar';
  $('conns').innerHTML = ((cfg().v2c.key || '').trim() ? '<div class="panel"><div class="row"><h3>V2C</h3><button class="btn small" data-del="v2c">Quitar</button></div></div>' : '') + (!L.gw ? '' : cfg().conns.map(c => `<div class="panel"><div class="row"><h3>${esc((MARCAS[c.marca] || {}).n || c.marca)}</h3><button class="btn small" data-del="${esc(c.id)}">Quitar</button></div>${c.marca === 'ocpp'
    ? `<p class="note">En la app o la web de configuración de tu cargador, busca «OCPP» y pon esta dirección. Si pide un identificador aparte, vale cualquier nombre corto, como «garaje».</p><input readonly aria-label="Dirección OCPP" value="${esc(ocppUrl(c))}"><button class="btn" data-copy="${esc(c.id)}">Copiar dirección</button><p class="note">Es privada: quien la tenga puede hacerse pasar por tu cargador. Al cambiarla, la app de la marca puede dejar de ver el cargador hasta que la quites.</p>`
    : `<p class="note">${esc(c.cred.user || c.cred.serial || '')}</p>`}</div>`).join(''));
}
$('nMarca').addEventListener('change', () => { msg('nmsg', ''); drawConns(); });
function conectado() { $('dlgConn').close(); showTab('control'); msg('gmsg', 'Conectado: ' + L.devs.map(d => d.name).join(', ') + '.'); }
$('nAdd').addEventListener('click', async () => {
  const marca = $('nMarca').value, m = marcas()[marca], cred = {}; for (const [k, lab] of m.f) { cred[k] = $('n-' + k).value.trim(); if (!cred[k]) { msg('nmsg', 'Falta: ' + lab + '.', true); return; } }
  if (marca === 'v2c') { const v = cfg().v2c, antes = v.key; v.key = cred.key; $('nAdd').disabled = true; msg('nmsg', 'Conectando con V2C…');
    try { const ds = await drivers().find(x => x.id === 'v2c').devices(); await Store.saveCfg(); drawConns(); await connect(true); if (ds.length) conectado(); else msg('nmsg', 'La clave funciona, pero no hay cargadores en tu cuenta.', true); }
    catch (e) { v.key = antes; msg('nmsg', errMsg(e, 'V2C'), true); } $('nAdd').disabled = false; return; }
  if (marca === 'ocpp') cred.key = newKey();
  const c = { id: 'c' + Date.now().toString(36), marca, cred }; $('nAdd').disabled = true; msg('nmsg', 'Conectando con ' + m.n + '…');
  try { const ds = await Cargadores.pasarela(c, L.gw, () => { }).devices(); cfg().conns.push(c); await Store.saveCfg(); drawConns();
    msg('nmsg', marca === 'ocpp' ? 'Listo. Copia la dirección de arriba, ponla en tu cargador y vuelve aquí a buscarlo.' : ds.length ? 'Conectado: ' + ds.map(x => x.name).join(', ') + '.' : 'Los datos valen, pero no hay cargadores en esa cuenta.'); await connect(true); if (marca !== 'ocpp' && L.devs.some(d => d.drv.id === c.id)) conectado(); }
  catch (e) { msg('nmsg', errMsg(e, m.n), true); } $('nAdd').disabled = false; });
$('conns').addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.copy) { const c = cfg().conns.find(x => x.id === b.dataset.copy); try { await navigator.clipboard.writeText(ocppUrl(c)); msg('nmsg', 'Dirección copiada.'); } catch (x) { msg('nmsg', 'Selecciónala y cópiala a mano.', true); } }
  if (b.dataset.del) { if (b.dataset.del === 'v2c') cfg().v2c.key = ''; cfg().conns = cfg().conns.filter(x => x.id !== b.dataset.del); await Store.saveCfg(); drawConns(); msg('nmsg', 'Cargador quitado. Sus cargas siguen guardadas.'); await connect(false); } });
$('nFind').addEventListener('click', async () => { msg('nmsg', 'Buscando…'); await connect(true); if (L.devs.some(d => d.drv.src === 'OCPP')) conectado(); else msg('nmsg', 'Todavía no se ha conectado. Puede tardar un par de minutos: revisa la dirección y vuelve a buscar.', true); });
$('gwSave').addEventListener('click', async () => { let g = $('gwUrl').value.trim(); if (g && !/^https?:\/\//.test(g)) g = 'https://' + g; g = g.replace(/\/*$/, '/');
  if (g.length > 1 && !await Cargadores.buscar(g)) { msg('kmsg', 'Ahí no responde un servidor de Mi cargador, o no permite esta web.', true); return; } cfg().gw = g.length > 1 ? g : ''; await Store.saveCfg(); await findGw(); drawConns(); msg('kmsg', 'Guardado.'); });

/* ---------- Factura de la luz ---------- */
let editL = null, fileL = null;
const listLuz = () => listOf('luz');
const luzDias = b => Math.max(1, Math.round((ld(b.fin) - ld(b.ini)) / 864e5) + (b.incl === false ? 0 : 1));
/* Lo que cargó el coche dentro de una factura: hora a hora, solo las horas del periodo */
function luzCoche(b) { const a = ld(b.ini), z = ld(b.fin); z.setDate(z.getDate() + 1); const o = { k: 0, p: 0, l: 0, v: 0, n: 0 };
  for (const r of listOf('casa')) { let hit = false; for (const h of hoursOf(r)) if (h.d >= a && h.d < z) { o.k += h.k; o[h.p] += h.k; hit = true; } if (hit) o.n++; } return o; }
const luzSplit = b => { const t = (+b.kp || 0) + (+b.kl || 0) + (+b.kv || 0); return t > 0 ? { p: b.kp / t * b.kwh, l: b.kl / t * b.kwh, v: b.kv / t * b.kwh, est: false } : { p: b.kwh * .29, l: b.kwh * .26, v: b.kwh * .45, est: true }; };
/* Precio de la energía de la factura, sin impuestos; si no lo trae, el de la tarifa elegida */
const luzTar = b => b.pp > 0 || b.pl > 0 || b.pv > 0 ? { tx: false, e: { p: +b.pp || +b.pv || +b.pl, l: +b.pl || +b.pp || +b.pv, v: +b.pv || +b.pl || +b.pp }, pt: { p1: 0, p2: 0 }, d: 0 } : tar();
function luzCosteCoche(b) { const c = luzCoche(b), t = luzTar(b); return { ...c, eur: cfg().solo ? b.eur : Math.min(b.eur, (c.p * pS(t, 'p') + c.l * pS(t, 'l') + c.v * pS(t, 'v')) * TAX) }; }
/* La misma factura con otra tarifa */
function luzCon(b, t) { const s = luzSplit(b), d = luzDias(b), k1 = +b.kw1 || cfg().kw1, k2 = +b.kw2 || +b.kw1 || cfg().kw2;
  return (s.p * pS(t, 'p') + s.l * pS(t, 'l') + s.v * pS(t, 'v')) * TAX + d * ((k1 * potS(t, 'p1') + k2 * potS(t, 'p2') + BONO) * TAX + CONTADOR * 1.21); }
const okOffer = o => { const n = k => +o[k]; return o && o.compania && ['punta', 'llano', 'valle'].every(k => n(k) > .02 && n(k) < .8) && ['potencia_punta', 'potencia_valle'].every(k => n(k) >= 0 && n(k) < .6); };
const offerTar = o => ({ n: o.compania + (o.tarifa ? ' ' + o.tarifa : ''), tx: !!o.con_impuestos, e: { p: +o.punta, l: +o.llano, v: +o.valle }, pt: { p1: +o.potencia_punta, p2: +o.potencia_valle }, d: 0, o });
const safeUrl = u => /^https:\/\//.test(String(u || '')) ? String(u) : '';
function luzCard() { const b = listLuz()[0]; $('luzMini').textContent = b ? (() => { const c = luzCosteCoche(b); return 'Última factura: ' + eur(b.eur) + (c.k > 0 ? '. El coche, unos ' + eur(c.eur) + '.' : '.'); })() : 'Añade tu factura y verás qué parte es del coche y si pagas de más.'; }
function renderLuz() {
  const bs = listLuz(), b = bs.find(x => x.id === L.luz) || bs[0]; $('luzOn').hidden = $('luzBand').hidden = !b; $('luzEmpty').hidden = !!b; if (!b) return;
  const c = luzCosteCoche(b), pct = b.eur > 0 ? Math.min(100, 100 * c.eur / b.eur) : 0, days = luzDias(b);
  $('luzT').textContent = (b.comp ? b.comp + ', ' : '') + fday(ld(b.ini)) + ' a ' + fday(ld(b.fin)); $('luzEur').textContent = eur(b.eur);
  $('luzSub').textContent = nf(b.kwh, 0) + ' kWh en ' + days + ' días, a ' + eur(b.eur / b.kwh, 3) + ' el kWh con todo incluido';
  $('luzSplit').innerHTML = `<i class="c-casa" style="width:${pct.toFixed(1)}%"></i><i class="c-fix" style="width:${(100 - pct).toFixed(1)}%"></i>`;
  $('luzLg').innerHTML = `<li><i class="c-casa"></i>Coche <b>${eur(c.eur)}</b></li>` + (cfg().solo ? '' : `<li><i class="c-fix"></i>Resto de la casa y lo fijo <b>${eur(b.eur - c.eur)}</b></li>`);
  $('luzCar').textContent = !c.k ? 'No tengo cargas en casa de esas fechas. Conecta tu cargador o apúntalas y sabré qué parte es del coche.' : c.k > b.kwh * 1.02 ? 'Ojo: tus cargas suman ' + nf(c.k, 0) + ' kWh, más de lo que dice la factura. ¿Está el cargador en otro contador?' : cfg().solo ? 'Este contrato es solo para el cargador. La app cuenta ' + nf(c.k, 0) + ' kWh de cargas y la factura dice ' + nf(b.kwh, 0) + '.' : 'El coche gastó ' + nf(c.k, 0) + ' kWh en ' + c.n + (c.n === 1 ? ' carga' : ' cargas') + ': el ' + Math.round(100 * c.k / b.kwh) + ' % de la energía de casa. Cuento solo la energía con impuestos, no lo fijo.';
  $('luzUse').hidden = !(b.pp > 0 || b.pl > 0 || b.pv > 0);
  const of = (cfg().offers && cfg().offers.list || []).filter(okOffer).map(offerTar), rows = [...Object.entries(cfg().t).filter(([k, t]) => k !== 'mia' || JSON.stringify(t.e) !== JSON.stringify(PRESETS.mia.e)).map(([, t]) => t), ...of].map(t => ({ t, v: luzCon(b, t) })).sort((x, y) => x.v - y.v), mx = Math.max(b.eur, ...rows.map(r => r.v)), best = rows[0];
  const save = best ? b.eur - best.v : 0, yr = save / days * 365;
  $('luzBest').textContent = !best ? '' : save > 1 ? 'Con ' + best.t.n + ' habrías pagado ' + eur(save) + ' menos: unos ' + eur(yr, 0) + ' al año.' : 'Tu factura ya está entre las más baratas de esta lista.';
  $('luzCmp').innerHTML = `<div class="bar me"><span>Tu factura</span><div><span style="width:${(100 * b.eur / mx).toFixed(1)}%"></span></div><b>${eur(b.eur)}</b></div>` + rows.map((r, i) => { const o = r.t.o, u = o && safeUrl(o.url), vu = o && safeUrl(o.valoracion_url);
    return `<div class="bar${i === 0 && save > 1 ? ' best' : ''}"><span>${esc(r.t.n)}${o ? `<small>${[o.valoracion && 'Opiniones: ' + (vu ? `<a href="${esc(vu)}" target="_blank" rel="noopener">${esc(o.valoracion)}</a>` : esc(o.valoracion)), o.permanencia && esc(o.permanencia), u && `<a href="${esc(u)}" target="_blank" rel="noopener">Ver oferta</a>`].filter(Boolean).join(' · ')}</small>` : ''}</span><div><span style="width:${(100 * r.v / mx).toFixed(1)}%"></span></div><b>${eur(r.v)}</b></div>`; }).join('');
  $('luzNote').textContent = 'Cálculo con tu consumo, tu potencia e impuestos (IVA 21 % e impuesto eléctrico 5,11 %).' + (luzSplit(b).est ? ' La factura no trae el reparto por horas, así que uso uno típico.' : '') + ' Las tarifas de ejemplo son de noviembre de 2026' + (of.length ? ' y las ofertas se buscaron el ' + fday(new Date(cfg().offers.at)) : '') + '. Confírmalas antes de contratar.';
  $('luzFind').hidden = !L.web; $('luzCnmc').hidden = false;
  $('listLuz').innerHTML = bs.map(x => `<button class="it" data-id="${esc(x.id)}"><span class="ico casa"><svg><use href="#i-file"/></svg></span><span><span class="t">${esc(fday(ld(x.ini)) + ' a ' + fday(ld(x.fin)))}</span><span class="s">${esc(x.comp || 'Factura de la luz')}, ${nf(x.kwh, 0)} kWh</span></span><span class="a">${eur(x.eur)}<small>${nf(x.eur / x.kwh, 3)} €/kWh</small></span></button>`).join('');
}
const LF = { lKwh: 'kwh', lEur: 'eur', lKp: 'kp', lKl: 'kl', lKv: 'kv', lPp: 'pp', lPl: 'pl', lPv: 'pv', lKw1: 'kw1', lKw2: 'kw2', lT1: 't1', lT2: 't2' };
const lfmt = (k, v) => +v > 0 ? (+v).toLocaleString('es-ES', { maximumFractionDigits: k === 'eur' ? 2 : k[0] === 'k' ? 3 : 6, useGrouping: false }) : '';
function fillLuz(b) { for (const [id, k] of Object.entries(LF)) if (b[k] !== undefined && b[k] !== null) $(id).value = lfmt(k, b[k]); for (const [id, k] of [['lIni', 'ini'], ['lFin', 'fin']]) if (/^\d{4}-\d\d-\d\d$/.test(b[k] || '')) $(id).value = b[k]; if (b.comp) $('lComp').value = String(b.comp).slice(0, 60); }
function openLuz(r) { editL = r || null; fileL = null; $('fLuz').reset(); $('lRead').hidden = true; $('lDel').hidden = !r; msg('lmsg', r && r.attName ? 'Archivo guardado: ' + r.attName : ''); if (r) fillLuz(r); $('lMore').open = !!r; $('dlgLuz').showModal(); }
const PROMPT_LUZ = 'Extrae los datos de esta factura de electricidad española (tarifa 2.0TD). Devuelve SOLO un objeto JSON: {"comp": comercializadora, "ini": "AAAA-MM-DD" inicio del periodo facturado, "fin": "AAAA-MM-DD" fin del periodo, "eur": total a pagar con impuestos, "kwh": consumo total del periodo, "kp": kWh en punta (P1), "kl": kWh en llano (P2), "kv": kWh en valle (P3), "pp": precio €/kWh en punta sin impuestos y con los descuentos ya aplicados, "pl": lo mismo en llano, "pv": lo mismo en valle, "kw1": kW contratados en punta, "kw2": kW contratados en valle, "t1": precio de la potencia punta en €/kW y día sin impuestos, "t2": lo mismo en valle}. Los números, con punto decimal. Si hay un precio único, repítelo en los tres. No inventes: usa null si un dato no aparece.';
function guessLuz(text) { const T = text.replace(/\s+/g, ' '), g = {}, D = '(\\d{1,2})[\\/.-](\\d{1,2})[\\/.-](20\\d\\d)', m = T.match(new RegExp(D + '\\s*(?:a|al|-|–|hasta(?: el)?)\\s*' + D, 'i')), N = '(\\d[\\d.]*(?:,\\d+)?)';
  if (m) { g.ini = m[3] + '-' + p2(m[2]) + '-' + p2(m[1]); g.fin = m[6] + '-' + p2(m[5]) + '-' + p2(m[4]); }
  const f = re => { const x = T.match(new RegExp(re, 'i')); return x ? num(x[1]) : null; };
  g.eur = f('(?:total (?:a pagar|importe(?: factura)?|factura)|importe (?:total|factura)|total)[^0-9€]{0,30}' + N + '\\s*€'); g.kwh = f('consumo (?:total|facturado|en el periodo|del periodo)?[^0-9]{0,40}' + N + '\\s*kwh');
  for (const [k, n] of [['kp', 'punta'], ['kl', 'llano'], ['kv', 'valle']]) g[k] = f(n + '[^0-9]{0,20}' + N + '\\s*kwh'); if (!g.kwh && g.kp && g.kl && g.kv) g.kwh = g.kp + g.kl + g.kv;
  const c = T.match(/iberdrola|endesa|naturgy|repsol|totalenergies|octopus|holaluz|visalia|plenitude|podo|lucera|curenergía|energía xxi|edp/i); if (c) g.comp = c[0][0].toUpperCase() + c[0].slice(1); return clean(g); }
function setLuz(f) { fileL = f || null; $('lRead').hidden = !fileL; msg('lmsg', ''); if (fileL) $('lRead').click(); }
$('lFile').addEventListener('change', () => setLuz($('lFile').files[0]));
$('lRead').addEventListener('click', async () => { if (!fileL) return; const pdf = /pdf/i.test(fileL.type || fileL.name); $('lRead').disabled = true; msg('lmsg', 'Leyendo la factura…');
  try { let g = null;
    if (L.sample) { if (pdf) { const t = await pdfText(fileL), h = guessLuz(t); g = Object.assign(h, clean(await L.sample.json(PROMPT_LUZ + '\n\nTexto de la factura:\n' + t).catch(() => ({})))); } else g = clean(await L.sample.json(PROMPT_LUZ, { images: [fileL] })); }
    else if (cfg().ai && (cfg().ai.key || '').trim()) g = clean(await readAnthropic(fileL, pdf, PROMPT_LUZ)); else g = guessLuz(pdf ? await pdfText(fileL) : await ocr(fileL));
    const n = Object.keys(g).length; if (n) fillLuz(g); $('lMore').open = true; msg('lmsg', n ? 'He rellenado lo que he encontrado. Compáralo con la factura antes de guardar.' : 'No he encontrado los datos. Rellénalos a mano.', !n);
  } catch (e) { msg('lmsg', 'No pude leerla (' + (e.message || e.code || 'error') + '). Rellénala a mano.', true); } $('lRead').disabled = false; });
$('fLuz').addEventListener('submit', async ev => { ev.preventDefault(); const r = Object.assign({}, editL || {}, { k: 'luz', comp: $('lComp').value.trim(), ini: $('lIni').value, fin: $('lFin').value, s: $('lFin').value + 'T00:00' }); for (const [id, k] of Object.entries(LF)) { const v = num($(id).value); r[k] = isFinite(v) ? v : 0; }
  if (!r.ini || !r.fin || ld(r.fin) <= ld(r.ini)) return msg('lmsg', 'Revisa las fechas: el fin va después del inicio.', true); if (!(r.eur > 0) || !(r.kwh > 0)) return msg('lmsg', 'Pon el total en euros y los kWh.', true);
  const sum = r.kp + r.kl + r.kv; if (sum > 0 && Math.abs(sum - r.kwh) > Math.max(2, r.kwh * .03)) return msg('lmsg', 'Punta, llano y valle suman ' + nf(sum, 0) + ' kWh y el total dice ' + nf(r.kwh, 0) + '. Revísalo.', true);
  if (Math.max(r.pp, r.pl, r.pv) > 1) return msg('lmsg', 'El precio del kWh parece demasiado alto. Va en euros, por ejemplo 0,152.', true);
  if (!r.id) r.id = 'l' + Date.now().toString(36) + hash(Math.random()); if (fileL) try { await Att.put('a' + r.id, fileL); r.att = 'a' + r.id; r.attName = fileL.name; } catch (e) { }
  try { await Store.put(r); L.luz = r.id; $('dlgLuz').close(); all(); showTab('luz'); } catch (e) { msg('lmsg', 'No se pudo guardar: ' + (e.code || e.message || 'error'), true); } });
$('lCancel').addEventListener('click', () => $('dlgLuz').close());
$('lDel').addEventListener('click', async () => { if (!editL) return; const a = editL.att; await Store.del(editL.id); if (a) Att.del(a).catch(() => { }); $('dlgLuz').close(); all(); });
$('listLuz').addEventListener('click', e => { const c = e.target.closest('.it'); if (!c) return; if ((L.luz || (listLuz()[0] || {}).id) === c.dataset.id) openLuz(Store.recs.get(c.dataset.id)); else { L.luz = c.dataset.id; renderLuz(); window.scrollTo(0, 0); } });
$('luzEdit').addEventListener('click', () => openLuz(Store.recs.get(L.luz) || listLuz()[0]));
$('luzUse').addEventListener('click', async () => { const b = Store.recs.get(L.luz) || listLuz()[0], c = cfg(), old = c.t.mia || PRESETS.mia, t = luzTar(b); c.t.mia = { n: b.comp ? 'Mi tarifa (' + b.comp + ')' : 'Mi tarifa', tx: false, e: t.e, pt: { p1: +b.t1 || potS(old, 'p1'), p2: +b.t2 || +b.t1 || potS(old, 'p2') }, d: 0 }; c.act = 'mia'; if (b.kw1 > 0) { c.kw1 = b.kw1; c.kw2 = b.kw2 || b.kw1; } await Store.saveCfg(); fillAjustes(); all(); msg('luzMsg', 'Hecho: tus cargas se calculan ahora con los precios de esta factura.'); });
/* Sondeo de mercado: búsqueda web de Claude. No se envía ningún dato de la factura. */
$('luzFind').addEventListener('click', async e => { const b = e.currentTarget; b.disabled = true; msg('luzMsg', 'Buscando ofertas y opiniones. Puede tardar un minuto…');
  try { const o = await L.sample.json('Busca en la web tarifas de electricidad 2.0TD para hogares en España que se puedan contratar hoy (' + ymd(new Date()) + '), sobre todo las que tienen horas valle baratas para cargar un coche eléctrico, y la nota media de opiniones de cada comercializadora (Trustpilot, OCU u otra fuente). Devuelve SOLO JSON: {"ofertas":[{"compania":texto,"tarifa":texto,"punta":€/kWh,"llano":€/kWh,"valle":€/kWh,"potencia_punta":€/kW y día,"potencia_valle":€/kW y día,"con_impuestos":true si esos precios ya llevan impuestos,"permanencia":texto corto o null,"valoracion":texto corto como "4,2/5 en Trustpilot" o null,"valoracion_url":url o null,"url":url de la página de donde sale el precio}]}. Entre 4 y 8 ofertas. Si es precio único, repítelo en los tres periodos. Incluye solo ofertas cuyos precios hayas visto en una página; no inventes ninguno.', { webSearch: true });
    const list = (o && Array.isArray(o.ofertas) ? o.ofertas : []).filter(x => okOffer(x) && safeUrl(x.url)).slice(0, 8); if (!list.length) throw new Error('sin resultados con precio y fuente');
    cfg().offers = { at: Date.now(), list }; await Store.saveCfg(); renderLuz(); msg('luzMsg', list.length + ' ofertas añadidas a la comparación. Abre cada una para confirmar el precio.');
  } catch (x) { msg('luzMsg', 'No pude completar la búsqueda (' + (x.message || x.code || 'error') + '). Prueba otra vez o usa el comparador de la CNMC.', true); } b.disabled = false; });
for (const id of ['luzGo', 'luzGo2']) $(id).addEventListener('click', () => showTab('luz'));
for (const id of ['addLuz', 'addLuz2']) $(id).addEventListener('click', () => openLuz());

/* ---------- Ajustes ---------- */
$('fuT').addEventListener('change', () => { const f = FUEL[$('fuT').value]; $('fuL').value = coma(f.l100); $('fuE').value = coma(f.eur); });
$('tSel').addEventListener('change', async () => { cfg().act = $('tSel').value; fillAjustes(); await Store.saveCfg(); all(); });
$('save').addEventListener('click', async () => {
  const t = tar(), n = id => { const v = num($(id).value); return isFinite(v) ? v : 0; };
  t.n = $('tName').value.trim() || t.n; t.e = { p: n('eP'), l: n('eL'), v: n('eV') }; t.pt = { p1: n('p1'), p2: n('p2') }; t.d = n('dto'); t.tx = $('tax').checked;
  const c = cfg(); c.ini = $('ini').value || ''; c.kw1 = n('kw1') || 3.45; c.kw2 = n('kw2') || c.kw1; c.ext = n('ext'); c.solo = $('solo').checked; c.cons = n('cons') || 16; c.fuel = { type: $('fuT').value, l100: n('fuL') || FUEL[$('fuT').value].l100, eur: n('fuE') || FUEL[$('fuT').value].eur };
  try { await Store.saveCfg(); msg('tmsg', 'Guardado.'); } catch (e) { msg('tmsg', 'No se pudo guardar.', true); } fillAjustes(); all(); });
$('connSave').addEventListener('click', async () => {
  cfg().ai = { key: $('aKey').value.trim(), model: $('aModel').value }; await Store.saveCfg(); msg('kmsg', 'Guardado.'); });
$('tNew').addEventListener('click', async () => { const id = 't' + Date.now().toString(36); cfg().t[id] = Object.assign(JSON.parse(JSON.stringify(tar())), { n: 'Nueva tarifa' }); cfg().act = id; await Store.saveCfg(); fillAjustes(); $('tName').focus(); $('tName').select(); });
$('tDel').addEventListener('click', async () => { const ks = Object.keys(cfg().t); if (ks.length < 2) return; delete cfg().t[cfg().act]; cfg().act = Object.keys(cfg().t)[0]; await Store.saveCfg(); fillAjustes(); all(); msg('tmsg', 'Tarifa borrada.'); });

/* Copia de seguridad */
/* Sin claves ni contraseñas: la copia se puede guardar en cualquier sitio */
const backup = () => JSON.stringify({ app: 'mi-cargador', v: 1, fecha: new Date().toISOString(), cfg: Object.assign({}, cfg(), { conns: undefined, v2c: undefined, ai: undefined, gw: undefined }), recs: [...Store.recs.values()] });
$('bkOut').addEventListener('click', () => { const txt = backup(); $('bkTxt').hidden = false; $('bkTxt').value = txt; $('bkBtns').hidden = false; $('bkApply').hidden = true;
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.download = 'mi-cargador-' + ymd(new Date()) + '.json'; document.body.append(a); a.click(); a.remove(); } catch (e) { }
  msg('bmsg', 'Si no se ha descargado, copia el texto y guárdalo. No lleva las facturas adjuntas ni tus claves de acceso.'); });
$('bkCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('bkTxt').value); msg('bmsg', 'Copiado.'); } catch (e) { $('bkTxt').select(); msg('bmsg', 'Selecciónalo y cópialo a mano.'); } });
$('bkIn').addEventListener('click', () => { $('bkTxt').hidden = false; $('bkTxt').value = ''; $('bkTxt').placeholder = 'Pega aquí la copia, o elige el archivo .json'; $('bkBtns').hidden = false; $('bkApply').hidden = false; $('bkFile').click(); });
$('bkFile').addEventListener('change', async () => { const f = $('bkFile').files[0]; if (f) { $('bkTxt').value = await f.text(); restore(); } });
$('bkApply').addEventListener('click', restore);
async function restore() { try { const o = JSON.parse($('bkTxt').value); if (o.app !== 'mi-cargador' || !Array.isArray(o.recs)) throw new Error('formato');
    { const n = o.cfg || {}, c = cfg(), b = DEF_CFG(); Store.cfg = Object.assign(b, n, { v2c: n.v2c || c.v2c, ai: n.ai || c.ai, conns: n.conns || c.conns, gw: n.gw || c.gw }); } await Store.saveCfg(); await Store.putMany(o.recs.filter(r => r && r.id && r.k && r.s));
    msg('bmsg', 'Restauradas ' + o.recs.length + ' entradas.'); fillAjustes(); all(); } catch (e) { msg('bmsg', 'Esa copia no es válida.', true); } }
$('moveLocal').addEventListener('click', async () => { const rs = Store.localOnly || []; await Store.putMany(rs); Store.localOnly = []; msg('bmsg', 'Subidas ' + rs.length + ' entradas a tu cuenta.'); fillAjustes(); all(); });
$('wipe').addEventListener('click', async () => { for (const id of [...Store.recs.keys()]) await Store.del(id); Store.cfg = DEF_CFG(); await Store.saveCfg(); Att.clear().catch(() => {}); msg('bmsg', 'Datos borrados.'); fillAjustes(); all(); });

/* ---------- Listas: abrir al tocar ---------- */
for (const [box, open] of [['listCasa', openCasa], ['listFuera', openFuera]]) {
  const h = ev => { const c = ev.target.closest('.it[data-id]'); if (!c) return; if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return; ev.preventDefault(); open(Store.recs.get(c.dataset.id)); };
  $(box).addEventListener('click', h); $(box).addEventListener('keydown', h);
}
$('addFuera').addEventListener('click', () => $('anyFile').click()); $('addCasa').addEventListener('click', () => openCasa());
$('impFuera').addEventListener('click', () => openFuera());
$('moreCasa').addEventListener('click', () => { L.shownC += 15; renderCasa(); }); $('moreFuera').addEventListener('click', () => { L.shownF += 15; renderFuera(); });

/* Compartir desde otra app (Android, app instalada): sw.js guarda los archivos y abre ?compartido=1 */
async function recibir() {
  if (!/[?&]compartido=1/.test(location.search)) return; history.replaceState(null, '', location.pathname);
  const fs = []; try { const c = await caches.open('compartido'); for (const k of await c.keys()) { const r = await c.match(k); fs.push(new File([await r.blob()], decodeURIComponent(r.headers.get('x-nombre') || 'factura'), { type: r.headers.get('content-type') || '' })); } await caches.delete('compartido'); } catch (e) { }
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  if (fs.length) entrar(fs); else msg('gmsg', 'No llegó ningún archivo. Prueba a subirlo con el botón +.', true);
}
{ const movil = /Android/i.test(navigator.userAgent) && !window.claude; $('traeAndroid').hidden = !movil; $('traeOtros').hidden = movil; let inst = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); inst = e; $('instalar').hidden = false; });
  $('instalar').addEventListener('click', async () => { if (!inst) return; inst.prompt(); await inst.userChoice; inst = null; $('instalar').hidden = true; }); }

/* ---------- Arranque ---------- */
if (!window.claude && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {})); }
/* Demostración: index.html#demo enseña la app con datos de ejemplo y no guarda nada */
const DEMO = location.hash === '#demo';
function loadDemo() {
  Store.mode = 'demo'; Store.saveLocal = () => true; Store.recs = new Map();
  Store.cfg = Object.assign(DEF_CFG(), { act: 'iber', solo: true, onb: true, app: 'V2C' }); const now = new Date();
  const ini = new Date(now.getFullYear(), now.getMonth() - 2, 3); Store.cfg.ini = ymd(ini);
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let d = new Date(ini); d < now; d.setDate(d.getDate() + 2 + Math.floor(rnd() * 2))) {
    const night = rnd() < .7, s = new Date(d); s.setHours(night ? 0 : 19, Math.floor(rnd() * 50), 0, 0); if (s > now) break;
    const kwh = Math.round((9 + rnd() * 11) * 10) / 10, e = new Date(s.getTime() + kwh / 3.3 * 3600e3);
    Store.recs.set('d' + ymd(s), { id: 'd' + ymd(s), k: 'casa', src: 'V2C', s: lstr(s), e: lstr(e), kwh }); }
  const out = [['Zunder', 'Zarautz', 34, 18.9], ['Tesla Supercharger', 'Irun', 42.5, 17.85], ['Ionity', 'Burgos', 40, 27.6], ['Iberdrola', 'Donostia', 22, 11.4], ['Zunder', 'Hernani', 31.2, 16.85]];
  const lm = new Date(now.getFullYear(), now.getMonth(), 0), l1 = new Date(now.getFullYear(), now.getMonth() - 1, 1); Store.cfg.solo = false; Store.cfg.act = 'visalia'; // factura del mes pasado
  const lb = { id: 'dl1', k: 'luz', comp: 'Iberdrola', ini: ymd(l1), fin: ymd(lm), s: ymd(lm) + 'T00:00', kw1: 4.6, kw2: 4.6, kwh: 412, kp: 88, kl: 96, kv: 228, pp: .1686, pl: .1686, pv: .1686, t1: .1068, t2: .1068 };
  lb.eur = Math.round(luzCon(lb, { tx: false, e: { p: .1686, l: .1686, v: .1686 }, pt: { p1: .1068, p2: .1068 }, d: 0 }) * 100) / 100; Store.recs.set(lb.id, lb);
  out.forEach(([prov, place, kwh, eur], i) => { const s = new Date(now - (6 + i * 11) * 864e5); s.setHours(11 + i, 15, 0, 0); Store.recs.set('df' + i, { id: 'df' + i, k: 'fuera', src: 'manual', prov, place, kwh, eur, s: lstr(s) }); });
  msg('gmsg', 'Demostración con datos de ejemplo: puedes tocar todo, no se guarda nada.');
}
function maybeWelcome() { if (!cfg().onb) openWelcome(); }
if (DEMO) loadDemo(); else Store.loadLocal(); all();
/* El color de arriba cambia de hora aunque la app se quede abierta */
setInterval(() => { if (document.visibilityState === 'visible') renderNow(); }, 60000); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') renderNow(); });
const poll = ms => setInterval(() => { if (document.visibilityState === 'visible' && L.on) live(); }, ms);
(async () => {
  if (DEMO) { await connect(false); return; }
  if (typeof window.claude !== 'object' || !window.claude) { if (/[?&]compartido=1/.test(location.search)) recibir(); else maybeWelcome(); await findGw(); drawConns(); await connect(false); poll(120000); return; }
  msg('gmsg', 'Conectando con tu cuenta…');
  if (await Store.tryClaude()) msg('gmsg', ''); else msg('gmsg', 'No pude abrir tu almacenamiento en Claude; uso este dispositivo.');
  fillAjustes(); all(); maybeWelcome();
  try { L.sample = await claude.use('sample'); if (L.sample) { const lim = await L.sample.limits().catch(() => ({})); L.sampleImg = !!(lim && lim.images); L.web = !!(lim && lim.webSearch); renderLuz(); } } catch (e) { L.sample = null; }
  try { L.mcp = await claude.use('mcp'); } catch (e) { L.mcp = null; }
  if (L.mcp) { await connect(false); poll(60000); }
})();
}
