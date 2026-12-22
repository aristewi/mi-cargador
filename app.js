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
const PROVS = ['Zunder', 'Tesla Supercharger', 'Ionity', 'Iberdrola', 'Endesa X Way', 'Repsol (Waylet)', 'Plenitude', 'Wenea', 'Electromaps', 'Atlante', 'Fastned', 'Electrolinera / otro'];
const HOME_APPS = ['V2C', 'Wallbox', 'Easee', 'Zaptec', 'Ohme', 'Tesla Wall Connector', 'Pod Point', 'Circontrol', 'Otro cargador'];
const DEF_CFG = () => ({ act: 'mia', t: JSON.parse(JSON.stringify(PRESETS)), kw1: 3.45, kw2: 3.45, ext: 0, ini: '', solo: false, cons: 16, fuel: { type: 'gasolina', l100: 6.5, eur: 1.44 }, v2c: { dev: '', key: '', proxy: '' }, ai: { key: '', model: 'claude-sonnet-5-5' }, hide: [] });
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
  for (const r of Store.recs.values()) { if (cfg().hide.includes(r.id)) continue; const o = get(mk(ld(r.s)));
    if (r.k === 'casa') { o.casa.push(r); o.ck += +r.kwh || 0; o.ce += eCost(r, t); o.vs = (o.vs || 0) + vSave(r, t); } else { o.fuera.push(r); o.fk += +r.kwh || 0; o.fe += +r.eur || 0; } }
  for (const k in M) { const o = M[k]; o.fix = cfg().solo ? fixDay(t) * fixDays(k) : 0; o.tot = o.ce + o.fix + o.fe; o.kwh = o.ck + o.fk; o.pk = o.kwh ? o.tot / o.kwh : 0; o.fuel = fuelOf(o.kwh); o.sv = o.fuel - o.tot; o.vs = o.vs || 0; }
  return M;
}
const realCasa = (r, M) => { const o = M[mk(ld(r.s))], ec = eCost(r, tar()); return { ec, fx: o && o.ck ? o.fix * (+r.kwh || 0) / o.ck : 0 }; };
const listOf = k => [...Store.recs.values()].filter(r => r.k === k && !cfg().hide.includes(r.id)).sort((a, b) => ld(b.s) - ld(a.s));

/* ---------- Estado en directo (V2C) ---------- */
const L = { mcp: null, sample: null, v2c: false, devs: [], status: null, cur: null, shownC: 15, shownF: 15 };

/* ---------- Pintar ---------- */
function bestValle(o) { if (!o || !o.ck) return null; const cur = o.ce + o.fix; let best = null;
  for (const id in cfg().t) { const t = cfg().t[id]; if (flatT(t)) continue; const v = o.ck * pS(t, 'v') * TAX + (cfg().solo ? fixDay(t) * fixDays(o.k) : 0);
    if (!best || v < best.v) best = { id, n: t.n, v, save: cur - v }; } return best; }
const MESL = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const curMonth = () => L.month || mk(new Date());
const EMPTY = k => ({ k, casa: [], fuera: [], ck: 0, ce: 0, fk: 0, fe: 0, fix: 0, tot: 0, kwh: 0, pk: 0, fuel: 0, sv: 0, vs: 0 });
const PER_TXT = { v: 'barata', l: 'media', p: 'cara' };
function lastBars() { const now = new Date(), bars = new Array(24).fill(0); let lbl = '', live = false;
  if (L.status && String(L.status.charge_state) === '2' && L.cur) { const sec = +L.cur.seconds || 0, E = +L.cur.energy || 0, n = Math.max(1, Math.ceil(sec / 3600)); live = true;
    for (let i = 0; i < n; i++) { const d = new Date(now - i * 3600e3); if (ymd(d) === ymd(now)) bars[d.getHours()] += E / n; } lbl = 'la carga de ahora'; }
  else { const last = listOf('casa')[0]; if (last) { for (const h of hoursOf(last)) bars[h.d.getHours()] += h.k; const s = ld(last.s); lbl = 'tu última carga (' + fday(s) + ', ' + hm(s) + ')'; } }
  return { bars, lbl, live }; }
function dialSVG(bars) {
  const now = new Date(), mx = Math.max(...bars, .001), C = 100, seg = (r0, r1, a0, a1) => { const p = (r, a) => (C + r * Math.sin(a)).toFixed(2) + ' ' + (C - r * Math.cos(a)).toFixed(2);
    return `M${p(r1, a0)}A${r1} ${r1} 0 0 1 ${p(r1, a1)}L${p(r0, a1)}A${r0} ${r0} 0 0 0 ${p(r0, a0)}Z`; };
  let s = '';
  for (let h = 0; h < 24; h++) { const d = new Date(now); d.setHours(h, 0, 0, 0); const a0 = h / 24 * 2 * Math.PI + .02, a1 = (h + 1) / 24 * 2 * Math.PI - .02, pc = per(d);
    s += `<path d="${seg(78, 96, a0, a1)}" fill="var(${pc === 'v' ? '--cheap' : pc === 'p' ? '--dear' : '--mid'})"${h === now.getHours() ? ' stroke="var(--ink)" stroke-width="3"' : ''}/>`;
    if (bars[h] > 0) s += `<path d="${seg(40, 40 + 34 * bars[h] / mx, a0, a1)}" fill="var(--ink)" opacity=".85"/>`; }
  const pn = per(now);
  s += `<text x="100" y="96" text-anchor="middle" font-size="15" fill="var(--mut)" font-family="inherit">Ahora</text><text x="100" y="117" text-anchor="middle" font-size="19" font-weight="700" fill="var(${pn === 'v' ? '--cheap' : pn === 'p' ? '--dear' : '--ink'})" font-family="inherit">${PER_TXT[pn]}</text>`;
  return s; }
function itemHTML(r, M) {
  const s = ld(r.s);
  if (r.k === 'casa') { const E = +r.kwh || 0, { ec, fx } = realCasa(r, M), H = hoursOf(r), mx = Math.max(...H.map(h => h.k), .001), vs = vSave(r, tar()), e = r.e ? ld(r.e) : null;
    return `<button class="it" data-id="${esc(r.id)}"><span class="ico casa"><svg><use href="#i-home"/></svg></span><span><span class="t">${esc(fday(s))}, ${esc(hm(s) + (e ? '–' + hm(e) : ''))}</span><span class="s">En casa, ${nf(E, 1)} kWh${vs >= 0.05 ? '<span class="flag">' + eur(vs) + ' menos en valle</span>' : ''}</span><span class="bars">${H.map(h => `<i class="${h.p}" style="opacity:${(.35 + .65 * h.k / mx).toFixed(2)}"></i>`).join('')}</span></span><span class="a">${eur(ec + fx)}<small>${nf(E ? (ec + fx) / E : 0, 3)} €/kWh</small></span></button>`; }
  const E = +r.kwh || 0, X = +r.eur || 0;
  return `<button class="it" data-id="${esc(r.id)}"><span class="ico out"><svg><use href="#i-pin"/></svg></span><span><span class="t">${esc(r.prov || 'Recarga fuera')}</span><span class="s">${esc(fday(s) + (r.place ? ', ' + r.place : ''))}</span></span><span class="a">${eur(X)}<small>${E ? nf(X / E, 3) + ' €/kWh' : (r.att ? 'con factura' : '')}</small></span></button>`;
}
const emptyHTML = (t, s) => `<div class="empty"><b>${esc(t)}</b>${esc(s)}</div>`;
function renderInicio() {
  const M = months(), now = new Date(), cur = mk(now), k = curMonth(), o = M[k] || EMPTY(k), ks = Object.keys(M).sort();
  const [y, m] = k.split('-').map(Number); $('mTitle').textContent = MESL[m - 1] + (y !== now.getFullYear() ? ' ' + y : '');
  $('mNext').disabled = k >= cur; $('mPrev').disabled = k <= ks[0];
  $('hLbl').textContent = k === cur ? 'Llevas gastado en cargar' : 'Gastaste en cargar';
  $('hBig').textContent = eur(o.tot);
  const km = o.kwh / (+cfg().cons || 16) * 100;
  $('hSub').textContent = o.kwh ? nf(o.kwh, 0) + ' kWh, unos ' + nf(km, 0) + ' km a ' + eur(o.tot / km * 100) + ' cada 100 km' : 'Aún no hay cargas este mes';
  const parts = [['c-casa', 'En casa', o.ce], ['c-fix', 'Fijo del contrato', o.fix], ['c-out', 'Fuera', o.fe]].filter(p => p[2] > 0.004);
  $('split').innerHTML = parts.map(p => `<i class="${p[0]}" style="width:${(100 * p[2] / (o.tot || 1)).toFixed(2)}%"></i>`).join('');
  $('splitLg').innerHTML = parts.map(p => `<li><i class="${p[0]}"></i>${p[1]} <b>${eur(p[2])}</b></li>`).join('');
  const { bars } = lastBars(); $('dial').innerHTML = dialSVG(bars);
  const tot = Object.values(M).reduce((a, x) => a + (x.kwh ? x.sv : 0), 0), fn = (cfg().fuel || FUEL.gasolina).type === 'diesel' ? 'diésel' : 'gasolina';
  $('saveCard').hidden = !o.kwh; $('saveCard').classList.toggle('neg', o.sv < 0);
  $('svLbl').textContent = o.sv >= 0 ? 'Te has ahorrado frente a ' + fn : 'Te ha costado más que con ' + fn;
  $('svMes').textContent = eur(Math.abs(o.sv)); $('svTotL').textContent = tot >= 0 ? 'Ahorro total' : 'Diferencia total'; $('svTot').textContent = (tot < 0 ? '−' : '') + eur(Math.abs(tot));
  // consejo
  const t = tar(); let tip = '', btn = '';
  const lastC = listOf('casa')[0];
  if (o.ck > 0 && flatT(t)) { const b = bestValle(o); if (b && b.save >= 1) { tip = 'Tu tarifa cobra lo mismo a cualquier hora. Con «' + b.n + '» y cargando de noche, este mes habrías pagado ' + eur(b.save) + ' menos.'; btn = 'cmp'; } }
  else if (lastC && !flatT(t)) { const vs = vSave(lastC, t), E = +lastC.kwh || 0, out = hoursOf(lastC).filter(x => x.p !== 'v').reduce((a, x) => a + x.k, 0);
    if (vs >= 0.1) { tip = 'Tu última carga entró un ' + Math.round(100 * out / (E || 1)) + ' % en horas caras. De noche te habría costado ' + eur(vs) + ' menos.'; if (L.v2c && drv() && drv().schedule) btn = 'valle'; } }
  $('tipCard').hidden = !tip; $('tipTxt').textContent = tip;
  $('tipBtn').hidden = !btn; $('tipBtn').dataset.a = btn; $('tipBtn').textContent = btn === 'valle' ? 'Cargar solo en horas baratas' : 'Comparar tarifas';
  // últimas
  const rec = [...Store.recs.values()].filter(r => !cfg().hide.includes(r.id)).sort((a, b) => ld(b.s) - ld(a.s)).slice(0, 5);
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
  renderPill();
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
  const s = L.status; let txt = L.v2c ? 'V2C conectado' : 'Sin cargador', on = false;
  if (s) { if (String(s.connected) === '0') txt = 'Cargador sin conexión'; else if (String(s.locked) === '1') txt = 'Bloqueado'; else if (String(s.pause) === '1') txt = 'En pausa';
    else if (String(s.charge_state) === '2') { txt = 'Cargando'; on = true; } else if (String(s.charge_state) === '1') txt = String(s.programed) === '1' ? 'Esperando hora' : 'Coche enchufado'; else txt = 'Cargador libre'; }
  $('st').textContent = txt; $('pill').classList.toggle('on', on);
}
function renderCasa() {
  const M = months(), all = listOf('casa'), t = tar(), now = new Date();
  // en directo
  const lv = $('liveCard'); if (L.status && String(L.status.charge_state) === '2' && L.cur) { const sec = +L.cur.seconds || 0, E = +L.cur.energy || 0, kw = +L.cur.power || 0;
    lv.hidden = false; lv.innerHTML = `<p class="sub">Cargando ahora, desde las ${esc(hm(new Date(now - sec * 1000)))}</p><div class="lv"><span><b>${nf(E, 1)} kWh</b>cargados</span><span><b>${nf(kw, 1)} kW</b>potencia</span><span><b>${eur(E * pS(t, per(now)) * TAX)}</b>aprox.</span></div>`; }
  else lv.hidden = true;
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
  if (!ss.length) $('listCasa').insertAdjacentHTML('afterend', `<div id="casaEmpty">${emptyHTML('Sin cargas en casa', 'Apunta una a mano, importa el CSV de tu cargador o conecta tu V2C.')}</div>`);
  $('moreCasa').hidden = all.length <= L.shownC;
}
function renderFuera() {
  const all = listOf('fuera'), M = months(), ss = all.slice(0, L.shownF), by = {};
  for (const r of all) { const p = r.prov || 'Otro'; by[p] = by[p] || { e: 0, n: 0 }; by[p].e += +r.eur || 0; by[p].n++; }
  $('provSum').innerHTML = Object.entries(by).sort((a, b) => b[1].e - a[1].e).map(([p, o]) => `<span>${esc(p)} <b>${eur(o.e)}</b></span>`).join('');
  $('listFuera').innerHTML = ss.map(r => itemHTML(r, M)).join('');
  $('fueraEmpty') && $('fueraEmpty').remove();
  if (!ss.length) $('listFuera').insertAdjacentHTML('afterend', `<div id="fueraEmpty">${emptyHTML('Sin recargas fuera', 'Sube la factura o una captura de Zunder, Tesla, Ionity… y la app lee los datos.')}</div>`);
  $('moreFuera').hidden = all.length <= L.shownF;
}
function renderCtl() {
  $('ctlOff').hidden = L.v2c; $('ctlOn').hidden = !L.v2c; if (!L.v2c) return;
  $('devSel').innerHTML = L.devs.map(d => `<option value="${esc(d.deviceId)}">${esc(d.tag || d.deviceId)}</option>`).join(''); $('devSel').value = cfg().v2c.dev;
  const s = L.status; for (const id of ['lockBtn', 'ampBtn', 'valleBtn', 'libreBtn']) $(id).disabled = !s;
  const canS = !!(drv() && drv().schedule); $('valleBtn').hidden = $('libreBtn').hidden = !canS; $('schedNote').hidden = canS;
  if (!s) { $('lockSt').textContent = 'Sin datos'; $('sched').textContent = '—'; return; }
  const lk = String(s.locked) === '1'; $('lockSt').textContent = lk ? 'Bloqueado' : 'Desbloqueado'; $('lockBtn').textContent = lk ? 'Desbloquear' : 'Bloquear';
  const a = $('amp'); a.max = +s.max_car_int_fb || 32; if (!a.dataset.touched) a.value = +s.max_car_int || +s.intensity || 16; ampTxt();
  const tm = i => { const dw = String(s['daysofweek_0' + i] || '8'); if (dw === '8') return '';
    const d = dw === '1234567' ? 'Todos los días' : dw === '12345' ? 'Lunes a viernes' : dw === '67' ? 'Sábado y domingo' : 'Días ' + dw.split('').map(n => ['', 'L', 'M', 'X', 'J', 'V', 'S', 'D'][n]).join(' ');
    return d + ' de ' + p2(s['hourstart_0' + i]) + ':' + p2(s['minutestart_0' + i]) + ' a ' + p2(s['hourend_0' + i]) + ':' + p2(s['minuteend_0' + i]); };
  const t = String(s.programed) === '1' ? [tm(0), tm(1)].filter(Boolean) : []; $('sched').textContent = t.length ? t.join(' · ') : 'Sin horario: carga en cuanto enchufas';
}function ampTxt() { const A = +$('amp').value, kw = A * 230 / 1000, lim = Math.max(cfg().kw1, cfg().kw2);
  $('ampV').textContent = A + ' A'; $('ampKw').textContent = '≈ ' + nf(kw, 1) + ' kW · unos ' + nf(kw / (+cfg().cons || 16) * 100, 0) + ' km de autonomía por hora';
  $('ampW').textContent = kw > lim ? 'Pasa de tus ' + nf(lim, 2) + ' kW contratados: puede saltar el ICP.' : ''; }function fillAjustes() {
  const c = cfg(), t = tar();
  $('tSel').innerHTML = Object.keys(c.t).map(k => `<option value="${esc(k)}">${esc(c.t[k].n)}</option>`).join(''); $('tSel').value = c.act;
  $('tName').value = t.n; $('eP').value = t.e.p; $('eL').value = t.e.l; $('eV').value = t.e.v; $('p1').value = t.pt.p1; $('p2').value = t.pt.p2; $('dto').value = t.d; $('tax').checked = !!t.tx;
  $('ini').value = c.ini || ''; $('kw1').value = c.kw1; $('kw2').value = c.kw2; $('ext').value = c.ext; $('solo').checked = !!c.solo; $('cons').value = c.cons; const fu = c.fuel || FUEL.gasolina; $('fuT').value = fu.type || 'gasolina'; $('fuL').value = fu.l100; $('fuE').value = fu.eur;
  $('where').textContent = Store.mode === 'claude' ? 'Tus cargas y gastos se guardan en tu cuenta de Claude (privados). Las facturas adjuntas (PDF/foto) se quedan en este dispositivo.' : 'Tus datos se guardan solo en este navegador. Haz copias de seguridad de vez en cuando.';
  $('moveLocal').hidden = !(Store.mode === 'claude' && Store.localOnly && Store.localOnly.length);
  $('vKey').value = c.v2c.key || ''; $('vProxy').value = c.v2c.proxy || ''; $('aKey').value = (c.ai && c.ai.key) || ''; $('aModel').value = (c.ai && c.ai.model) || 'claude-sonnet-5-5';
  $('connBox').hidden = !!L.mcp; $('connClaude').hidden = !L.mcp;
}
function all() { renderInicio(); renderCasa(); renderFuera(); renderCtl(); }

/* ---------- Navegación ---------- */
const tabs = [...document.querySelectorAll('.tabbar [data-t]')];
function showTab(name) { for (const b of tabs) b.setAttribute('aria-selected', b.dataset.t === name); for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== name; window.scrollTo(0, 0); }
for (const b of tabs) b.addEventListener('click', () => showTab(b.dataset.t));
$('openSet').addEventListener('click', () => { fillAjustes(); showTab('ajustes'); });
$('goConn').addEventListener('click', () => { fillAjustes(); showTab('ajustes'); $('connGrp').open = true; $('connGrp').scrollIntoView(); });
$('mPrev').addEventListener('click', () => { const [y, m] = curMonth().split('-').map(Number); L.month = mk(new Date(y, m - 2, 1)); renderInicio(); });
$('mNext').addEventListener('click', () => { const [y, m] = curMonth().split('-').map(Number); L.month = mk(new Date(y, m, 1)); renderInicio(); });
$('mbars').addEventListener('click', e => { const b = e.target.closest('.mcol'); if (b) { L.month = b.dataset.k; renderInicio(); } });
$('seeAll').addEventListener('click', () => { const r = [...Store.recs.values()].sort((a, b) => ld(b.s) - ld(a.s))[0]; showTab(r && r.k === 'fuera' ? 'fuera' : 'casa'); });
$('tipBtn').addEventListener('click', () => { if ($('tipBtn').dataset.a === 'valle') { showTab('control'); $('valleBtn').focus(); } else $('cmpT').scrollIntoView({ behavior: 'smooth' }); });
$('recent').addEventListener('click', e => { const c = e.target.closest('.it'); if (!c) return; const r = Store.recs.get(c.dataset.id); if (r) (r.k === 'casa' ? openCasa : openFuera)(r); });
/* Añadir */
$('fab').addEventListener('click', () => $('dlgAdd').showModal());
$('addClose').addEventListener('click', () => $('dlgAdd').close());
$('optFoto').addEventListener('click', () => { $('dlgAdd').close(); openFuera(); setTimeout(() => $('fFile').click(), 50); });
$('optFuera').addEventListener('click', () => { $('dlgAdd').close(); openFuera(); });
$('optCasa').addEventListener('click', () => { $('dlgAdd').close(); openCasa(); });
$('optCsv').addEventListener('click', () => { $('dlgAdd').close(); openCsv('casa'); });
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
  if (c.app === 'V2C' && !L.mcp && !(c.v2c.key || '').trim()) msg('gmsg', 'Para traer tus cargas de V2C, pon tu clave API en Ajustes → Conexiones.');
});
/* CSV: elegir qué se importa */
$('csvKind').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) openCsv(b.dataset.k); });

/* ---------- Gastos fuera de casa ---------- */
let editF = null, fileF = null, multi = [];
$('fProv').innerHTML = PROVS.map(p => `<option>${esc(p)}</option>`).join('');
function openFuera(r) {
  editF = r || null; fileF = null; multi = []; $('fMulti').hidden = true; $('fFile').value = ''; msg('fmsg', ''); $('fReadBox').hidden = true; $('fDel').hidden = !r;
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
$('fFile').addEventListener('change', () => { fileF = $('fFile').files[0] || null; const pdf = fileF && /pdf/i.test(fileF.type || fileF.name);
  $('fReadBox').hidden = !fileF; msg('fmsg', ''); });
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
const PROMPT = 'Extrae las recargas de coche eléctrico de esta factura, recibo o captura de pantalla (Zunder, Tesla Supercharger, Ionity, Iberdrola, Endesa X Way, Electromaps, Wenea, Repsol, etc.). Devuelve SOLO un objeto JSON: {"recargas": [ {"proveedor": texto, "fecha": "AAAA-MM-DD", "hora": "HH:MM" o null, "kwh": número o null, "importe": número (total pagado con IVA, en euros), "lugar": texto o null} ]}. Una entrada por cada recarga distinta que aparezca. Si es una factura que agrupa varias recargas sin detalle de cada una, devuelve una sola entrada con el total. No inventes: usa null si un dato no aparece. Si el año no aparece, usa ' + new Date().getFullYear() + '.';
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
async function readAnthropic(file, pdf) {
  const key = (cfg().ai && cfg().ai.key || '').trim(), data = await b64(file);
  const src = { type: 'base64', media_type: pdf ? 'application/pdf' : (file.type || 'image/jpeg'), data };
  const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: cfg().ai.model || 'claude-sonnet-5-5', max_tokens: 2000, messages: [{ role: 'user', content: [{ type: pdf ? 'document' : 'image', source: src }, { type: 'text', text: PROMPT }] }] }) });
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
$('fRead').addEventListener('click', async () => {
  if (!fileF) return; const pdf = /pdf/i.test(fileF.type || fileF.name); $('fRead').disabled = true; $('fMulti').hidden = true; multi = [];
  try {
    let list = [];
    if (L.sample) { msg('fmsg', 'Leyendo con Claude…');
      if (pdf) { const text = await pdfText(fileF); const g = guess(text); try { list = asList(await L.sample.json(PROMPT + '\n\nTexto del documento:\n' + text)).map(clean); } catch (e) { } if (!list.length) list = [g]; else if (list.length === 1) list[0] = Object.assign({}, g, list[0]); }
      else list = asList(await L.sample.json(PROMPT, { images: [fileF] })).map(clean); }
    else if (cfg().ai && (cfg().ai.key || '').trim()) { msg('fmsg', 'Leyendo con tu clave de Anthropic…'); list = asList(await readAnthropic(fileF, pdf)).map(clean); }
    else { msg('fmsg', pdf ? 'Leyendo el PDF…' : 'Leyendo la foto en el móvil (la primera vez tarda un poco)…');
      const text = pdf ? await pdfText(fileF) : await ocr(fileF), many = guessMany(text);
      list = many.length > 1 ? many : [Object.assign(guess(text), many[0] || {})]; }
    list = list.filter(g => g && (+g.importe > 0 || +g.kwh > 0 || g.fecha));
    if (!list.length) msg('fmsg', 'No encontré datos de recargas. Rellénalo a mano.', true);
    else if (list.length === 1) { applyGuess(list[0]); msg('fmsg', 'Revisa los datos antes de guardar.' + (!L.sample && !(cfg().ai && cfg().ai.key) ? ' Lectura básica: con una clave de Anthropic en Ajustes acierta mucho más.' : '')); }
    else showMulti(list);
  } catch (e) { msg('fmsg', 'No pude leerla (' + (e.code === 'ai' ? 'Anthropic: ' + e.message : (e.code || e.message || 'error')) + '). Rellénalo a mano.', true); }
  $('fRead').disabled = false;
});
const provOf = p => { const x = PROVS.find(v => String(p || '').toLowerCase().includes(v.split(' ')[0].toLowerCase())); return x || PROVS[PROVS.length - 1]; };
function multiRec(g) { const d = /^\d{4}-\d\d-\d\d$/.test(g.fecha || '') ? g.fecha : ymd(new Date()), t = /^\d\d:\d\d$/.test(g.hora || '') ? g.hora : '00:00', prov = provOf(g.proveedor || $('fProv').value), X = Math.round((+g.importe || 0) * 100) / 100;
  return { id: 'm' + hash(prov + d + t + X + (+g.kwh || '')), k: 'fuera', src: 'factura', s: d + 'T' + t, eur: X, kwh: +g.kwh > 0 ? +g.kwh : 0, prov, place: String(g.lugar || '').slice(0, 80), note: prov === PROVS[PROVS.length - 1] && g.proveedor ? String(g.proveedor).slice(0, 60) : '' }; }
function showMulti(list) {
  multi = list.map(multiRec);
  $('fMultiList').innerHTML = '<b>' + multi.length + ' recargas encontradas</b>' + multi.map((r, i) => { const dup = Store.recs.has(r.id), s = ld(r.s);
    return `<label class="mi"><input type="checkbox" data-i="${i}"${dup ? '' : ' checked'}><span><b>${esc(r.prov)}</b> · ${esc(fday(s) + (r.s.endsWith('00:00') ? '' : ', ' + hm(s)))} · <b>${eur(r.eur)}</b>${r.kwh ? ' · ' + nf(r.kwh, 2) + ' kWh' : ''}<span class="meta">${esc(r.place || '')}${dup ? (r.place ? ' · ' : '') + 'ya la tenías' : ''}</span></span></label>`; }).join('');
  $('fMulti').hidden = false; multiCount(); msg('fmsg', 'Revisa la lista: desmarca las que no quieras.');
}
function multiCount() { const n = [...$('fMultiList').querySelectorAll('input:checked')].length; $('fMultiSave').textContent = n ? 'Añadir ' + n + (n === 1 ? ' recarga' : ' recargas') : 'Nada marcado'; $('fMultiSave').disabled = !n; }
$('fMultiList').addEventListener('change', multiCount);
$('fMultiSave').addEventListener('click', async () => {
  const pick = [...$('fMultiList').querySelectorAll('input:checked')].map(c => multi[+c.dataset.i]); if (!pick.length) return;
  $('fMultiSave').disabled = true;
  if (fileF) { const aid = 'a' + hash(fileF.name + fileF.size + Date.now()); try { await Att.put(aid, fileF); for (const r of pick) { r.att = aid; r.attName = fileF.name; } } catch (e) { } }
  try { await Store.putMany(pick); $('dlgFuera').close(); msg('gmsg', 'Añadidas ' + pick.length + ' recargas fuera de casa.'); all(); }
  catch (e) { msg('fmsg', 'No se pudo guardar: ' + (e.code || e.message || 'error'), true); $('fMultiSave').disabled = false; }
});

/* ---------- Cargas en casa (manual) ---------- */
let editC = null;
$('cSrc').innerHTML = HOME_APPS.map(p => `<option>${esc(p)}</option>`).join('');
function openCasa(r) {
  if (r && r.src === 'V2C' && r.v2c) { openV2CInfo(r); return; }
  editC = r || null; $('cDel').hidden = !r; const s = r ? ld(r.s) : new Date(), e = r && r.e ? ld(r.e) : null;
  $('cDate').value = ymd(s); $('cStart').value = r ? hm(s) : '00:00'; $('cDateE').value = e ? ymd(e) : ''; $('cEnd').value = e ? hm(e) : '';
  $('cKwh').value = r ? nf(+r.kwh, 2) : ''; $('cSrc').value = r && HOME_APPS.includes(r.src) ? r.src : HOME_APPS[HOME_APPS.length - 1];
  $('dlgCasa').showModal();
}
function openV2CInfo(r) { editC = r; $('cDel').hidden = false; const s = ld(r.s), e = r.e ? ld(r.e) : null;
  $('cDate').value = ymd(s); $('cStart').value = hm(s); $('cDateE').value = e ? ymd(e) : ''; $('cEnd').value = e ? hm(e) : ''; $('cKwh').value = nf(+r.kwh, 2); $('cSrc').value = 'V2C'; $('dlgCasa').showModal(); }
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
  fuera: [['s', 'Fecha *', /fecha|date|inicio|start|d[ií]a/i], ['eur', 'Importe € *', /importe|total|precio|coste|cost|amount|price|€|eur|pagad|charged/i], ['kwh', 'kWh', /kwh|energ|consum/i], ['place', 'Lugar', /ubicaci|lugar|location|site|estaci|station|direcc|address|cargador|charger/i]]
};
let csv = { kind: 'casa', rows: [], head: [] };
function openCsv(kind) {
  csv = { kind, rows: [], head: [] }; $('csvFile').value = ''; $('csvMap').hidden = true; $('csvGo').disabled = true; msg('vmsg', '');
  $('dvT').textContent = kind === 'casa' ? 'Importar cargas de tu cargador' : 'Importar cargas fuera de casa';
  $('csvHelp').textContent = kind === 'casa' ? 'En la app o la web de tu cargador (V2C Cloud, Wallbox, Easee, Zaptec, Ohme…) busca «Exportar» o «Descargar historial» en formato CSV. Necesito al menos la fecha y hora de inicio y los kWh.' : 'En la app o web de carga (Tesla, Zunder, Ionity…) descarga el historial en CSV si lo ofrece. Necesito al menos la fecha y el importe. Si solo tienes facturas en PDF, añádelas una a una en «Añadir gasto o factura».';
  $('csvApp').innerHTML = (kind === 'casa' ? HOME_APPS : PROVS).map(p => `<option>${esc(p)}</option>`).join('');
  for (const b of document.querySelectorAll('#csvKind [data-k]')) b.setAttribute('aria-checked', b.dataset.k === kind);
  if (!$('dlgCsv').open) $('dlgCsv').showModal();
}
$('csvFile').addEventListener('change', async () => {
  const f = $('csvFile').files[0]; if (!f) return; const rows = parseCSV(await f.text());
  if (rows.length < 2) { msg('vmsg', 'No encuentro filas en ese archivo.', true); return; }
  csv.head = rows[0].map(h => h.trim()); csv.rows = rows.slice(1); const used = new Set();
  $('csvCols').innerHTML = CSVF[csv.kind].map(([k, lab, re]) => { let i = csv.head.findIndex((h, j) => !used.has(j) && re.test(h) && !(k === 's' && /fin|end|hasta/i.test(h))); if (i > -1) used.add(i);
    return `<div><label for="m-${k}">${esc(lab)}</label><select id="m-${k}"><option value="-1">—</option>${csv.head.map((h, j) => `<option value="${j}"${j === i ? ' selected' : ''}>${esc(h || 'Columna ' + (j + 1))}</option>`).join('')}</select></div>`; }).join('');
  const lf = f.name.toLowerCase(), apps = csv.kind === 'casa' ? HOME_APPS : PROVS; const a = apps.find(x => lf.includes(x.split(' ')[0].toLowerCase())); if (a) $('csvApp').value = a;
  for (const s of $('csvCols').querySelectorAll('select')) s.addEventListener('change', csvPrev);
  $('csvMap').hidden = false; msg('vmsg', ''); csvPrev();
});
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
  const rs = csvRecs(), news = rs.filter(r => !Store.recs.has(r.id));
  $('csvPrev').innerHTML = '<tr><th>' + (csv.kind === 'casa' ? 'Inicio</th><th>Fin</th><th>kWh' : 'Fecha</th><th>Importe</th><th>kWh') + '</th></tr>' +
    rs.slice(0, 5).map(r => `<tr><td>${esc(r.s.replace('T', ' '))}</td><td>${csv.kind === 'casa' ? esc((r.e || '').replace('T', ' ')) : eur(r.eur)}</td><td>${r.kwh ? nf(r.kwh, 2) : '—'}</td></tr>`).join('');
  $('csvCount').textContent = rs.length + ' filas válidas de ' + csv.rows.length + (rs.length - news.length ? ' · ' + (rs.length - news.length) + ' ya estaban' : '');
  $('csvGo').disabled = !news.length;
}
$('csvApp').addEventListener('change', () => { if (!$('csvMap').hidden) csvPrev(); });
$('csvCancel').addEventListener('click', () => $('dlgCsv').close());
$('fCsv').addEventListener('submit', async ev => { ev.preventDefault(); const news = csvRecs().filter(r => !Store.recs.has(r.id)); if (!news.length) return;
  $('csvGo').disabled = true; msg('vmsg', 'Guardando ' + news.length + '…');
  try { await Store.putMany(news); $('dlgCsv').close(); msg('gmsg', 'Importadas ' + news.length + (csv.kind === 'casa' ? ' cargas en casa.' : ' cargas fuera.')); all(); }
  catch (e) { msg('vmsg', 'No se pudo guardar: ' + (e.code || e.message), true); $('csvGo').disabled = false; } });

/* ---------- V2C: conector de Claude (MCP) o API REST de V2C Cloud con tu clave ---------- */
const V2C_BASE = 'https://v2c.cloud/kong/v2c_service';
class ApiErr extends Error { constructor(code, msg) { super(msg); this.code = code; } }
function errMsg(e) { const c = e && e.code, m = String(e && e.message || '');
  if (c === 'api_auth' || (c === 'tool_error' && /401|unauthori|auth_required|expirad/i.test(m))) return L.drv === 'api' ? 'V2C no acepta tu clave API. Genera otra en v2c.cloud → Usuario → API y pégala en Ajustes.' : 'Tu sesión de V2C ha caducado: en claude.ai → Ajustes → Conectores, vuelve a conectar V2C.';
  switch (c) {
    case 'api_net': return 'El navegador no deja hablar directamente con V2C (CORS) o no hay conexión. Pon en Ajustes la dirección de tu proxy (ver README) o usa la app dentro de Claude.';
    case 'api_limit': return 'Has llegado al límite diario de llamadas de la API de V2C (1000). Vuelve a probar mañana.';
    case 'api_http': return 'V2C respondió con un error: ' + m.slice(0, 120);
    case 'needs_reauth': return 'Vuelve a conectar V2C en claude.ai → Ajustes → Conectores.';
    case 'server_not_connected': case 'server_not_found': return 'Para datos en directo, añade el conector V2C en claude.ai → Ajustes → Conectores, o pon tu clave API de V2C en Ajustes.';
    case 'selection_required': return 'Elige qué conector V2C usar en el aviso de claude.ai.';
    case 'not_in_manifest': case 'approval_required': case 'consent_required': return 'Falta tu permiso para usar V2C. Pulsa «Traer de V2C» y acéptalo.';
    case 'blocked_by_policy': return 'Tu organización no permite usar V2C desde aquí.';
    case 'server_unavailable': return 'V2C no responde ahora mismo. Prueba en un rato.';
    case 'tool_error': return 'V2C devolvió un error: ' + m.slice(0, 140);
    default: return 'No se pudo hablar con V2C (' + (c || 'error') + ').'; } }
const call = async (tool, input) => { const r = await L.mcp.callTool(V2C, tool, input); let p = r && r.payload; if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { } } return p; };
async function api(method, path, params) {
  const key = (cfg().v2c.key || '').trim(); if (!key) throw new ApiErr('api_auth', 'sin clave');
  const base = (cfg().v2c.proxy || '').trim().replace(/\/+$/, '') || V2C_BASE, qs = new URLSearchParams(params || {}).toString();
  let r; try { r = await fetch(base + path + (qs ? '?' + qs : ''), { method, headers: { apikey: key } }); } catch (e) { throw new ApiErr('api_net', e.message); }
  if (r.status === 401 || r.status === 403) throw new ApiErr('api_auth', 'HTTP ' + r.status);
  if (r.status === 429) throw new ApiErr('api_limit', 'HTTP 429');
  const t = await r.text(); if (!r.ok) throw new ApiErr('api_http', 'HTTP ' + r.status + ' ' + t);
  try { return JSON.parse(t); } catch (e) { return t; }
}
const pick = (o, ks) => { for (const k of ks) if (o && o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]; };
/* Un "driver" por forma de conectar: mismas funciones para el resto de la app */
const DRV = {
  mcp: {
    devices: async () => ((await call('list_chargers', {})) || {}).chargers || [],
    status: d => call('get_charger_status', { deviceId: d }),
    current: d => call('get_current_charge_session', { deviceId: d }),
    async sessions(d) { let off = 0, got = []; for (let pg = 0; pg < 20; pg++) { const r = await call('get_charger_statistics', { deviceIds: [d], limit: 50, offset: off }); const a = (r && r.sessions) || []; got = got.concat(a); if (!r || !r.hasMore || !a.length) break; off += a.length; } return got; },
    lock: (d, on) => call(on ? 'lock_charger' : 'unlock_charger', { deviceId: d }),
    maxAmp: (d, A) => call('set_charge_intensity', { deviceId: d, maxCarIntensity: A }),
    schedule: async (d, valle) => { if (valle) { await call('set_charging_schedule', { deviceId: d, timerId: '0', daysOfWeek: '12345', timeStart: '00:00', timeEnd: '08:00', enable: true }); await call('set_charging_schedule', { deviceId: d, timerId: '1', daysOfWeek: '67', timeStart: '00:00', timeEnd: '23:59', enable: true }); }
      else { await call('set_charging_schedule', { deviceId: d, timerId: '0', daysOfWeek: '1234567', timeStart: '00:00', timeEnd: '23:59', enable: true }); await call('set_charging_schedule', { deviceId: d, timerId: '1', daysOfWeek: '8', timeStart: '00:00', timeEnd: '00:00', enable: false }); } }
  },
  api: {
    async devices() { const r = await api('GET', '/pairings/me'); const a = Array.isArray(r) ? r : (r && (r.pairings || r.data || r.devices)) || [];
      return a.map(p => ({ deviceId: String(pick(p, ['deviceId', 'device_id', 'id']) || ''), tag: pick(p, ['tag', 'name', 'alias']) })).filter(p => p.deviceId); },
    status: d => api('GET', '/device/reported', { deviceId: d }),
    current: d => api('POST', '/thirdparty/device/currentstatecharge', { deviceId: d }),
    async sessions(d) { // la API da 5 sesiones por consulta: se pide semana a semana, 12 semanas atrás la primera vez y 2 después
      const out = [], now = new Date(), weeks = Store.recs.size && [...Store.recs.values()].some(r => r.v2c) ? 2 : 12;
      for (let w = 0; w < weeks; w++) { const b = new Date(now - w * 7 * 864e5), a = new Date(b - 7 * 864e5);
        const r = await api('GET', '/stadistic/device', { deviceId: d, chargeDateStart: ymd(a), chargeDateEnd: ymd(b) }); const arr = Array.isArray(r) ? r : (r && (r.sessions || r.data)) || []; out.push(...arr); }
      return out; },
    lock: (d, on) => api('POST', '/device/locked', { deviceId: d, value: on ? 1 : 0 }),
    maxAmp: (d, A) => api('POST', '/device/max_car_int', { deviceId: d, value: A }),
    schedule: null
  }
};
const dev = () => cfg().v2c.dev;
const drv = () => DRV[L.drv];
function pickDriver() { L.drv = L.mcp ? 'mcp' : ((cfg().v2c.key || '').trim() ? 'api' : null); return L.drv; }
async function v2cInit(manual) {
  if (!pickDriver()) { if (manual) msg('gmsg', 'Para traer las cargas de V2C, pon tu clave API de V2C en Ajustes (o abre la app dentro de Claude).', true); return; }
  try { L.devs = await drv().devices(); if (!L.devs.length) { msg('gmsg', 'Tu cuenta de V2C no tiene cargadores.'); return; }
    if (!L.devs.some(d => d.deviceId === dev())) { cfg().v2c.dev = L.devs[0].deviceId; await Store.saveCfg(); }
    L.v2c = true; $('syncV2C').hidden = false; await v2cLive(); await v2cSync(); }
  catch (e) { $('syncV2C').hidden = false; if (manual || !['server_not_connected', 'server_not_found', 'not_in_manifest'].includes(e && e.code)) msg('gmsg', errMsg(e), true); }
  all();
}
async function v2cLive() { if (!L.v2c) return;
  try { const st = await drv().status(dev()); L.status = (st && (st.reported || st.state || st.data)) && typeof (st.reported || st.state || st.data) === 'object' ? (st.reported || st.state || st.data) : st;
    L.cur = String(L.status && L.status.charge_state) === '2' ? await drv().current(dev()) : null; }
  catch (e) { msg('gmsg', errMsg(e), true); } renderInicio(); renderCasa(); renderCtl(); }
async function v2cSync() {
  const got = await drv().sessions(dev());
  const recs = got.filter(s => s && s.finished !== false && pick(s, ['startChargeDate', 'start', 'datetime'])).map(s => ({ id: 'v' + String(pick(s, ['id', 'idCharge']) || hash(JSON.stringify(s))).replace(/\W/g, ''), k: 'casa', src: 'V2C', v2c: true,
    s: pDate(pick(s, ['startChargeDate', 'start', 'datetime'])), e: pDate(pick(s, ['endChargeDate', 'end'])) || '', kwh: +pick(s, ['energy', 'kwh']) || 0,
    h: String(s.energyByHour || '').split('|').map(Number).filter(x => isFinite(x)) })).filter(r => r.s && r.kwh > 0 && !cfg().hide.includes(r.id));
  const changed = recs.filter(r => { const o = Store.recs.get(r.id); return !o || o.kwh !== r.kwh || o.e !== r.e; });
  if (changed.length) await Store.putMany(changed);
  msg('gmsg', 'V2C al día · ' + hm(new Date()) + (changed.length ? ' · ' + changed.length + ' cargas nuevas' : ''));
}
async function act(btn, fn, ok) { btn.disabled = true; msg('cmsg', 'Enviando al cargador…');
  try { await fn(); msg('cmsg', ok); await v2cLive(); }
  catch (e) { msg('cmsg', (e && ['server_unavailable', 'upstream_error', 'api_net'].includes(e.code) ? 'No sé si llegó la orden; revisa el estado antes de repetir. ' : '') + errMsg(e), true); }
  btn.disabled = false; }
$('syncV2C').addEventListener('click', async e => { const b = e.currentTarget; b.disabled = true; msg('gmsg', 'Trayendo cargas de V2C…'); if (!L.v2c) await v2cInit(true); else { try { await v2cLive(); await v2cSync(); } catch (er) { msg('gmsg', errMsg(er), true); } all(); } b.disabled = false; });
$('refresh').addEventListener('click', () => v2cLive());
$('devSel').addEventListener('change', async () => { cfg().v2c.dev = $('devSel').value; await Store.saveCfg(); L.status = null; await v2cLive(); });
$('amp').addEventListener('input', () => { $('amp').dataset.touched = 1; ampTxt(); });
$('lockBtn').addEventListener('click', e => { const lk = L.status && String(L.status.locked) === '1'; act(e.currentTarget, () => drv().lock(dev(), !lk), lk ? 'Cargador desbloqueado.' : 'Cargador bloqueado.'); });
$('ampBtn').addEventListener('click', e => { const A = +$('amp').value; act(e.currentTarget, () => drv().maxAmp(dev(), A), 'Intensidad máxima: ' + A + ' A.').then(() => delete $('amp').dataset.touched); });
$('valleBtn').addEventListener('click', e => act(e.currentTarget, () => drv().schedule(dev(), true), 'Listo: solo cargará en horas valle.'));
$('libreBtn').addEventListener('click', e => act(e.currentTarget, () => drv().schedule(dev(), false), 'Listo: cargará a cualquier hora.'));

/* ---------- Ajustes ---------- */
$('fuT').addEventListener('change', () => { const f = FUEL[$('fuT').value]; $('fuL').value = f.l100; $('fuE').value = f.eur; });
$('tSel').addEventListener('change', async () => { cfg().act = $('tSel').value; fillAjustes(); await Store.saveCfg(); all(); });
$('save').addEventListener('click', async () => {
  const t = tar(), n = id => { const v = num($(id).value); return isFinite(v) ? v : 0; };
  t.n = $('tName').value.trim() || t.n; t.e = { p: n('eP'), l: n('eL'), v: n('eV') }; t.pt = { p1: n('p1'), p2: n('p2') }; t.d = n('dto'); t.tx = $('tax').checked;
  const c = cfg(); c.ini = $('ini').value || ''; c.kw1 = n('kw1') || 3.45; c.kw2 = n('kw2') || c.kw1; c.ext = n('ext'); c.solo = $('solo').checked; c.cons = n('cons') || 16; c.fuel = { type: $('fuT').value, l100: n('fuL') || FUEL[$('fuT').value].l100, eur: n('fuE') || FUEL[$('fuT').value].eur };
  try { await Store.saveCfg(); msg('tmsg', 'Guardado.'); } catch (e) { msg('tmsg', 'No se pudo guardar.', true); } fillAjustes(); all(); });
$('connSave').addEventListener('click', async () => {
  const c = cfg(); c.v2c.key = $('vKey').value.trim(); c.v2c.proxy = $('vProxy').value.trim(); c.ai = { key: $('aKey').value.trim(), model: $('aModel').value };
  await Store.saveCfg(); msg('kmsg', 'Guardado. Probando V2C…'); L.v2c = false; L.status = null;
  if (!c.v2c.key) { msg('kmsg', 'Guardado.'); all(); return; }
  try { pickDriver(); const d = await drv().devices(); msg('kmsg', d.length ? 'V2C conectado: ' + d.map(x => x.tag || x.deviceId).join(', ') + '. Trayendo cargas…' : 'La clave funciona, pero no hay cargadores en tu cuenta.'); if (d.length) { await v2cInit(true); msg('kmsg', 'V2C conectado: ' + d.map(x => x.tag || x.deviceId).join(', ') + '.'); } }
  catch (e) { msg('kmsg', errMsg(e), true); } });
$('tNew').addEventListener('click', async () => { const id = 't' + Date.now().toString(36); cfg().t[id] = Object.assign(JSON.parse(JSON.stringify(tar())), { n: 'Nueva tarifa' }); cfg().act = id; await Store.saveCfg(); fillAjustes(); $('tName').focus(); $('tName').select(); });
$('tDel').addEventListener('click', async () => { const ks = Object.keys(cfg().t); if (ks.length < 2) return; delete cfg().t[cfg().act]; cfg().act = Object.keys(cfg().t)[0]; await Store.saveCfg(); fillAjustes(); all(); msg('tmsg', 'Tarifa borrada.'); });

/* Copia de seguridad */
const backup = () => JSON.stringify({ app: 'mi-cargador', v: 1, fecha: new Date().toISOString(), cfg: cfg(), recs: [...Store.recs.values()] });
$('bkOut').addEventListener('click', () => { const txt = backup(); $('bkTxt').hidden = false; $('bkTxt').value = txt; $('bkBtns').hidden = false; $('bkApply').hidden = true;
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.download = 'mi-cargador-' + ymd(new Date()) + '.json'; document.body.append(a); a.click(); a.remove(); } catch (e) { }
  msg('bmsg', 'Si no se ha descargado, copia el texto y guárdalo. Las facturas adjuntas no van en la copia.'); });
$('bkCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('bkTxt').value); msg('bmsg', 'Copiado.'); } catch (e) { $('bkTxt').select(); msg('bmsg', 'Selecciónalo y cópialo a mano.'); } });
$('bkIn').addEventListener('click', () => { $('bkTxt').hidden = false; $('bkTxt').value = ''; $('bkTxt').placeholder = 'Pega aquí la copia, o elige el archivo .json'; $('bkBtns').hidden = false; $('bkApply').hidden = false; $('bkFile').click(); });
$('bkFile').addEventListener('change', async () => { const f = $('bkFile').files[0]; if (f) { $('bkTxt').value = await f.text(); restore(); } });
$('bkApply').addEventListener('click', restore);
async function restore() { try { const o = JSON.parse($('bkTxt').value); if (o.app !== 'mi-cargador' || !Array.isArray(o.recs)) throw new Error('formato');
    Store.cfg = Object.assign(DEF_CFG(), o.cfg || {}); await Store.saveCfg(); await Store.putMany(o.recs.filter(r => r && r.id && r.k && r.s));
    msg('bmsg', 'Restauradas ' + o.recs.length + ' entradas.'); fillAjustes(); all(); } catch (e) { msg('bmsg', 'Esa copia no es válida.', true); } }
$('moveLocal').addEventListener('click', async () => { const rs = Store.localOnly || []; await Store.putMany(rs); Store.localOnly = []; msg('bmsg', 'Subidas ' + rs.length + ' entradas a tu cuenta.'); fillAjustes(); all(); });
$('wipe').addEventListener('click', async () => { for (const id of [...Store.recs.keys()]) await Store.del(id); Store.cfg = DEF_CFG(); await Store.saveCfg(); Att.clear().catch(() => {}); msg('bmsg', 'Datos borrados.'); fillAjustes(); all(); });

/* ---------- Listas: abrir al tocar ---------- */
for (const [box, open] of [['listCasa', openCasa], ['listFuera', openFuera]]) {
  const h = ev => { const c = ev.target.closest('.it[data-id]'); if (!c) return; if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return; ev.preventDefault(); open(Store.recs.get(c.dataset.id)); };
  $(box).addEventListener('click', h); $(box).addEventListener('keydown', h);
}
$('addFuera').addEventListener('click', () => openFuera()); $('addCasa').addEventListener('click', () => openCasa());
$('impCasa').addEventListener('click', () => openCsv('casa')); $('impFuera').addEventListener('click', () => openCsv('fuera'));
$('moreCasa').addEventListener('click', () => { L.shownC += 15; renderCasa(); }); $('moreFuera').addEventListener('click', () => { L.shownF += 15; renderFuera(); });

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
  out.forEach(([prov, place, kwh, eur], i) => { const s = new Date(now - (6 + i * 11) * 864e5); s.setHours(11 + i, 15, 0, 0); Store.recs.set('df' + i, { id: 'df' + i, k: 'fuera', src: 'manual', prov, place, kwh, eur, s: lstr(s) }); });
  msg('gmsg', 'Demostración con datos de ejemplo: puedes tocar todo, no se guarda nada.');
}
function maybeWelcome() { if (!cfg().onb) openWelcome(); }
if (DEMO) loadDemo(); else Store.loadLocal(); all();
(async () => {
  if (DEMO) return;
  if (typeof window.claude !== 'object' || !window.claude) { maybeWelcome(); if ((cfg().v2c.key || '').trim()) { await v2cInit(false); setInterval(() => { if (document.visibilityState === 'visible' && L.v2c) v2cLive(); }, 120000); } return; }
  msg('gmsg', 'Conectando con tu cuenta…');
  if (await Store.tryClaude()) msg('gmsg', ''); else msg('gmsg', 'No pude abrir tu almacenamiento en Claude; uso este dispositivo.');
  fillAjustes(); all(); maybeWelcome();
  try { L.sample = await claude.use('sample'); if (L.sample) { const lim = await L.sample.limits().catch(() => ({})); L.sampleImg = !!(lim && lim.images); } } catch (e) { L.sample = null; }
  try { L.mcp = await claude.use('mcp'); } catch (e) { L.mcp = null; }
  if (L.mcp) { await v2cInit(false); setInterval(() => { if (document.visibilityState === 'visible' && L.v2c) v2cLive(); }, 60000); }
})();
}
