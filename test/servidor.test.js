/* Servidor de verdad (workerd) con las nubes de las marcas y el cargador OCPP simulados */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare, Response as R, convertV4MiniflareOptions } from 'miniflare';
import { esValle } from '../server/ocpp.js';

const calls = []; let mf, base, reject = false;
const nubes = async q => {
  const u = new URL(q.url), body = q.method === 'GET' ? '' : await q.text(), au = q.headers.get('authorization') || ''; calls.push({ m: q.method, u: u.href, body, au });
  const j = (o, s = 200) => R.json(o, { status: s }), p = u.pathname;
  if (u.hostname === 'user-api.wall-box.com') return au === 'Basic ' + Buffer.from('ana@x.es:ñu').toString('base64') ? j({ data: { attributes: { token: 'WB', ttl: Date.now() + 9e5 } } }) : j({}, 401);
  if (u.hostname === 'api.wall-box.com') { if (au !== 'Bearer WB') return j({}, 401);
    if (p === '/v3/chargers/groups') return j({ result: { groups: [{ chargers: [{ id: 42, name: 'Garaje' }] }] } });
    if (p === '/chargers/status/42') return j({ status_id: 194, charging_power: 7.2, added_energy: 3.5, charging_time: 1800, config_data: { max_charging_current: 32, locked: 0 } });
    if (p === '/v4/sessions/stats') return j({ data: [{ id: 'a', attributes: { start: 1798000000, end: 1798014400, energy: 14000, charging_time: 14400 } }, { id: 'b', attributes: { start: 1798100000, end: 1798114400, energy: 14.5, charging_time: 14400 } }] });
    return j({ ok: 1 }); }
  if (u.hostname === 'api.easee.com') { if (p.endsWith('/login')) return JSON.parse(body).password === 'ok' ? j({ accessToken: 'EA', expiresIn: 3600 }) : j({}, 400);
    if (p.endsWith('/state')) return j({ chargerOpMode: 3, isOnline: true, totalPower: 3.6, sessionEnergy: 2 }); if (p.endsWith('/config')) return j({ isEnabled: true, maxChargerCurrent: 16 });
    if (p.includes('/sessions/')) return j([{ carConnected: '2026-12-20T22:00:00', carDisconnected: '2026-12-21T06:00:00', kiloWattHours: 10 }]);
    if (p === '/api/chargers') return j([{ id: 'EH123', name: 'Casa' }]); return new R('', { status: 202 }); }
  if (u.hostname === 'api.zaptec.com') { if (p === '/oauth/token') return j({ access_token: 'ZA', expires_in: 86399 });
    if (p === '/api/chargers') return j({ Pages: 1, Data: [{ Id: 'z-1', Name: 'Zap' }] });
    if (p.endsWith('/state')) return j([{ StateId: 710, ValueAsString: '5' }, { StateId: 718, ValueAsString: '1' }, { StateId: 513, ValueAsString: '0' }, { StateId: 510, ValueAsString: '20' }, { StateId: -2, ValueAsString: '1' }]);
    if (p.endsWith('/archived')) return j(u.searchParams.get('Cursor') ? { hasMore: false, sessions: [{ id: 's2', startDateTime: '2026-12-02T00:00:00Z', endDateTime: '2026-12-02T01:00:00Z', energy: 2 }] } : { hasMore: true, cursor: 'c', sessions: [{ id: 's1', startDateTime: '2026-12-01T00:00:00Z', endDateTime: '2026-12-01T01:00:00Z', energy: 1 }, { id: 'x', voided: true, startDateTime: '2026-12-01T00:00:00Z', energy: 9 }] });
    return j({}); }
  if (u.hostname === '123456.api.v3.go-e.io') return p.endsWith('/status') ? j({ fna: 'Goe', car: 2, amp: 10, ama: 16, frc: 0, wh: 1500, nrg: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2300] }) : j({});
  return j({ inesperado: u.href }, 500);
};
const post = async (path, b, h = {}) => { const r = await fetch(base + 'api/' + path, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }); return { s: r.status, ...(await r.json()) }; };

before(async () => {
  mf = new Miniflare(convertV4MiniflareOptions({ modules: ['worker', 'marcas', 'ocpp'].map(f => ({ type: 'ESModule', path: `server/${f}.js` })), compatibilityDate: '2026-12-01', durableObjects: { CENTRAL: { className: 'Central', useSQLite: true } }, outboundService: nubes, serviceBindings: { ASSETS: () => new R('app') } }));
  base = (await mf.ready).href;
});
after(() => mf.dispose());

test('horas valle: noche, fin de semana, festivos y cambio de hora', () => {
  assert.equal(esValle('2026-12-29T06:59:00Z'), true); assert.equal(esValle('2026-12-29T07:01:00Z'), false);
  assert.equal(esValle('2026-07-01T05:59:00Z'), true); assert.equal(esValle('2026-07-01T06:01:00Z'), false);
  assert.equal(esValle('2026-12-27T19:00:00Z'), true); assert.equal(esValle('2026-12-08T12:00:00Z'), true); assert.equal(esValle('2026-04-03T12:00:00Z'), true);
});

test('Wallbox: sesión, estado, órdenes e historial en Wh o kWh', async () => {
  const cred = { user: 'ana@x.es', pass: 'ñu' }, d = await post('wallbox/devices', { cred });
  assert.deepEqual(d.data, [{ id: '42', name: 'Garaje' }]); assert.equal(d.tok.a, 'WB');
  const st = await post('wallbox/status', { cred, tok: d.tok, id: '42' }); assert.equal(st.data.st, 'cargando'); assert.equal(st.data.kw, 7.2); assert.equal(st.tok, undefined);
  assert.equal((await post('wallbox/stop', { cred, tok: d.tok, id: '42' })).data, true); assert.equal(calls.at(-1).body, '{"action":2}');
  await post('wallbox/lock', { cred, tok: d.tok, id: '42', value: true }); assert.equal(calls.at(-1).body, '{"locked":1}');
  assert.deepEqual((await post('wallbox/sessions', { cred, tok: d.tok, id: '42' })).data.map(x => x.kwh), [14, 14.5]);
  assert.equal((await post('wallbox/devices', { cred: { user: 'a', pass: 'mal' } })).error, 'auth');
  assert.equal((await post('wallbox/status', { cred, tok: { a: 'viejo', exp: Date.now() + 9e6 }, id: '42' })).tok.a, 'WB', 'renueva una sesión caducada');
});

test('Easee, Zaptec y go-e', async () => {
  const e = { cred: { user: 'a', pass: 'ok' }, id: 'EH123' };
  assert.equal((await post('easee/status', e)).data.amps, 16); assert.equal((await post('easee/sessions', e)).data[0].s, '2026-12-20T22:00:00.000Z');
  await post('easee/amps', { ...e, value: 10 }); assert.equal(calls.at(-1).body, '{"maxChargerCurrent":10}');
  assert.equal((await post('easee/devices', { cred: { user: 'a', pass: 'mal' } })).error, 'auth');
  const z = { cred: { user: 'a', pass: 'b' }, id: 'z-1' };
  assert.equal((await post('zaptec/devices', z)).data[0].name, 'Zap'); assert.equal((await post('zaptec/status', z)).data.st, 'pausa');
  assert.deepEqual((await post('zaptec/sessions', z)).data.map(x => x.id), ['s1', 's2']); assert.equal((await post('zaptec/lock', z)).error, 'no_disponible');
  const g = { cred: { serial: '123456', token: 't' }, id: '123456' };
  const s = (await post('goe/status', g)).data; assert.equal(s.kw, 2.3); assert.equal(s.kwh, 1.5);
  assert.equal((await post('goe/status', { ...g, id: 'evil.com/' })).error, 'peticion');
});

test('límites: intensidad fuera de rango, otra web y clave corta', async () => {
  const cred = { user: 'ana@x.es', pass: 'ñu' };
  assert.equal((await post('wallbox/amps', { cred, id: '42', value: 64 })).error, 'peticion');
  assert.equal((await post('wallbox/devices', { cred }, { origin: 'https://otra.web' })).s, 403);
  assert.equal((await post('ocpp/devices', { cred: { key: 'corta' } })).error, 'auth');
});

test('OCPP: conectar, cargar, pausar, seguir, cambiar potencia y guardar la carga', async () => {
  const key = 'k'.repeat(24), cred = { key }, id = 'CP-1', seen = [];
  const ws = new WebSocket(base.replace('http', 'ws') + `ocpp/${key}/${id}`, ['ocpp1.6']); const wait = new Map(); let n = 0;
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m[0] === 2) { seen.push(m); ws.send(JSON.stringify([3, m[1], { status: reject && m[2] === 'SetChargingProfile' ? 'NotSupported' : 'Accepted' }])); } else wait.get(m[1])(m); };
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; }); assert.equal(ws.protocol, 'ocpp1.6');
  const cp = (a, p) => new Promise(ok => { const u = String(++n); wait.set(u, m => ok(m[2])); ws.send(JSON.stringify([2, u, a, p])); });
  const op = (o, value) => post('ocpp/' + o, { cred, id, value }), pause = () => new Promise(r => setTimeout(r, 150));
  const limit = () => seen.filter(m => m[2] === 'SetChargingProfile').at(-1)[3].csChargingProfiles.chargingSchedule.chargingSchedulePeriod[0].limit;

  assert.equal((await cp('BootNotification', { chargePointVendor: 'Circutor', chargePointModel: 'eHome' })).status, 'Accepted'); await pause();
  assert.deepEqual((await op('devices')).data, [{ id, name: 'Circutor eHome' }]);
  await cp('StatusNotification', { connectorId: 1, status: 'Preparing', errorCode: 'NoError' }); assert.equal((await op('status')).data.st, 'enchufado');
  assert.equal((await op('start')).data, true); assert.equal(seen.at(-1)[2], 'RemoteStartTransaction');
  const t0 = new Date(Math.floor(Date.now() / 36e5) * 36e5 - 5400e3), at = min => new Date(+t0 + min * 6e4).toISOString();
  const start = { connectorId: 1, idTag: 'X', meterStart: 1000, timestamp: at(0) }, { transactionId } = await cp('StartTransaction', start);
  assert.equal((await cp('StartTransaction', start)).transactionId, transactionId, 'un reintento no duplica la carga');
  await cp('StatusNotification', { connectorId: 1, status: 'Charging', errorCode: 'NoError' });
  await cp('MeterValues', { connectorId: 1, transactionId, meterValue: [{ timestamp: at(20), sampledValue: [{ value: '3000' }, { value: '7.1', measurand: 'Power.Active.Import', unit: 'kW' }] }] });
  let s = (await op('status')).data; assert.equal(s.st, 'cargando'); assert.equal(s.kwh, 2); assert.equal(s.kw, 7.1);
  assert.equal((await op('amps', 10)).data, true); assert.equal(limit(), 10);
  await op('stop'); assert.equal(limit(), 0); assert.equal((await op('status')).data.st, 'pausa');
  await op('start'); assert.equal(limit(), 10);
  await op('schedule', true); assert.equal((await op('status')).data.valle, true); assert.equal(limit(), esValle(Date.now()) ? 10 : 0);
  await op('schedule', false); reject = true; assert.equal((await op('amps', 12)).error, 'rechazado'); assert.equal((await op('status')).data.amps, 10);
  await op('stop'); assert.equal(seen.at(-1)[2], 'RemoteStopTransaction', 'sin perfiles, para la carga'); reject = false;
  await cp('StopTransaction', { transactionId, meterStop: 6000, timestamp: at(90) });
  const ss = (await op('sessions')).data; assert.equal(ss.length, 1); assert.equal(ss[0].kwh, 5); assert.deepEqual(ss[0].h, [2, 0, 3]);
  await op('lock', true); assert.equal(seen.at(-1)[3].type, 'Inoperative'); assert.equal((await cp('Authorize', { idTag: 'X' })).idTagInfo.status, 'Blocked');
  assert.deepEqual((await post('ocpp/devices', { cred: { key: 'z'.repeat(24) } })).data, [], 'otra clave no ve nada');
  ws.close(); await pause(); assert.equal((await op('status')).data.online, false); assert.equal((await op('start')).error, 'sin_conexion');
});
