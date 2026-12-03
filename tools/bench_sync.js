#!/usr/bin/env node
// Canvassing App — server sync benchmark on the Apps Script mock (fake data only). Seeds N events + leads + reps straight into the mock sheets, then times
// typical syncs and counts the Sheets operations each one makes. The mock is in-memory, so wall time is only the script's own CPU; the "modeled" column turns the
// op counts into an estimated Google latency (MODEL below: not measured on Google). Compare servers with --server <dir> (default: server/).
//   node tools/bench_sync.js [--server dir] [--events 50000] [--leads 5000] [--reps 200] [--runs 5] [--json]
const path = require('path'), fs = require('fs');
const { makeGas } = require('../tests/gas_mock.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const SRV = path.resolve(__dirname, '..', arg('server', 'server')), N_EV = +arg('events', 50000), N_LEADS = +arg('leads', 5000), N_REPS = +arg('reps', 200), RUNS = +arg('runs', 5);
const MODEL = { call: 100, lastRow: 20, cache: 15, readK: 15, writeK: 30 };   // ms: per range call / getLastRow / cache op, per 1,000 cells read / written
const modeled = s => Math.round(s.calls * MODEL.call + s.lastRow * MODEL.lastRow + s.cache * MODEL.cache + s.readCells / 1000 * MODEL.readK + s.writeCells / 1000 * MODEL.writeK);
const G = makeGas({ OWNER_ID: 'owner', OWNER_NAME: 'Bench Owner', FIELD_EXPORTS_FOLDER_ID: 'f', FIELD_OWNER_PIN: '246810' });
fs.readdirSync(SRV).filter(f => /\.gs$/.test(f)).sort().forEach(f => G.load(path.join(SRV, f)));
G.ctx.fieldSetup();
const tab = n => G.books[G.store.FIELD_DB_SHEET_ID]._sheets[n]._rows, ctx = G.ctx;
const post = b => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const NOW = Date.now(), ISO = ms => new Date(ms).toISOString();
// reps + sessions (rows written directly; session tokens are random so the hash is what sits in the sheet)
const reps = [], tokens = {};
for (let i = 1; i <= N_REPS; i++) {
  const id = 'rep-' + i; reps.push(id);
  tab('Roster').push([id, 'Rep ' + i, 'Agent', 'T' + (i % 10), '*', '#00a3a3', ctx.faPinHash_(id + ':135790'), true, ISO(NOW - 9 * 864e5), '', 1, '']);
  const tok = 'tok' + i + 'x'.repeat(40); tokens[id] = tok; tab('Sessions').push([ctx.faSha_(tok), id, NOW + 20 * 864e5, ISO(NOW - 864e5)]);
}
const otok = 'owner-token-' + 'y'.repeat(40); tab('Sessions').push([ctx.faSha_(otok), 'owner', NOW + 20 * 864e5, ISO(NOW)]);
// leads: N_LEADS, each assigned to a rep; ~60 touched in the last 5 minutes (so a 5-minute pull returns a few)
const L = [], owned = {};
for (let i = 0; i < N_LEADS; i++) {
  const id = 'DL-' + (1e15 + i).toString(16).padStart(16, '0'), rep = reps[i % N_REPS], upd = i % 80 === 0 ? ISO(NOW - Math.floor(rnd() * 240e3)) : ISO(NOW - (6 + rnd() * 8 * 864e2) * 36e3);
  (owned[rep] = owned[rep] || []).push(id);
  tab('Leads').push([id, 'Demo', upd, JSON.stringify({ lead_id: id, campaign: 'Demo', address: (100 + i) + ' DEMO ST', city: 'Demoville', state: 'ME', zip: '04000', lat: 43.4 + rnd() / 50, lng: -70.7 - rnd() / 50, status_code: 'NEW', assigned_rep_email: rep, created_by: 'owner', updated_at: upd, pack_id: 'P' + (i % 40) })]);
  L.push(id);
}
// events: N_EV status events over the last 8 days, in server_ts order
const CODES = ['NH1', 'NH2', 'NH3', 'GB', 'NI', 'SOLD', 'APPT'];
for (let i = 0; i < N_EV; i++) {
  const ms = NOW - 8 * 864e5 + Math.floor(i * (8 * 864e5 - 90e3) / N_EV), rep = reps[Math.floor(rnd() * N_REPS)], lid = (owned[rep] || L)[Math.floor(rnd() * (owned[rep] || L).length)], to = CODES[Math.floor(rnd() * CODES.length)];
  const e = { event_id: 'E-' + i, type: 'status', lead_id: lid, campaign: 'Demo', device_ts: ISO(ms - 1500), from: 'NEW', to, patch: { status_code: to }, rep, org_id: 'demo' };
  tab('Events').push(['E-' + i, 'status', lid, rep, 'Demo', ISO(ms - 1500), ISO(ms), JSON.stringify(e)]);
}
const mkEv = (rep, k) => Array.from({ length: k }, () => { const ids = owned[rep], lid = ids[Math.floor(rnd() * ids.length)], to = CODES[Math.floor(rnd() * CODES.length)]; return { event_id: 'B-' + Math.random().toString(36).slice(2) + Date.now(), type: 'status', lead_id: lid, campaign: 'Demo', device_ts: ISO(Date.now() - 2000), from: 'NEW', to, patch: { status_code: to }, rep }; });
const dayStart = new Date(new Date().setHours(0, 0, 0, 0)).toISOString(), weekStart = ISO(NOW - 3 * 864e5);
const since = ISO(NOW - 5 * 60e3);
const base = (tok) => ({ action: 'sync', session: tok, since, day_start: dayStart, week_start: weekStart });
post(Object.assign(base(tokens[reps[0]]), { events: [] }));              // warm-up (first sync after deploy may build caches / backfill; not timed)
const med = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
function run(name, mk) {
  const cpu = [], mod = [], st = { calls: [], lastRow: [], readCells: [], writeCells: [], cache: [] };
  for (let r = 0; r < RUNS; r++) {
    const rep = reps[1 + (r * 7) % (N_REPS - 1)], body = mk(rep); G.stats.reset();
    const t0 = process.hrtime.bigint(), res = post(body), ms = Number(process.hrtime.bigint() - t0) / 1e6;
    if (!res.ok) throw new Error(name + ': ' + JSON.stringify(res).slice(0, 200));
    cpu.push(ms); mod.push(modeled(G.stats)); Object.keys(st).forEach(k => st[k].push(G.stats[k]));
  }
  const o = { scenario: name, cpu_ms: +med(cpu).toFixed(1), modeled_ms: med(mod) }; Object.keys(st).forEach(k => { o[k] = med(st[k]); }); return o;
}
const out = [
  run('rep push 25 events + pull (all stats)', rep => Object.assign(base(tokens[rep]), { events: mkEv(rep, 25) })),
  run('rep push 25 events, no stats (want:[])', rep => Object.assign(base(tokens[rep]), { events: mkEv(rep, 25), want: [] })),
  run('rep pull only (all stats)', rep => Object.assign(base(tokens[rep]), { events: [] })),
  run('rep pull only, no stats (want:[])', rep => Object.assign(base(tokens[rep]), { events: [], want: [] })),
  run('owner pull only, no stats', () => ({ action: 'sync', session: otok, since, day_start: dayStart, events: [], want: [] }))
];
if (process.argv.includes('--json')) console.log(JSON.stringify({ server: path.relative(process.cwd(), SRV), events: N_EV, leads: N_LEADS, reps: N_REPS, model: MODEL, results: out }, null, 1));
else {
  console.log('bench_sync  server=' + path.relative(process.cwd(), SRV) + '  events=' + N_EV + '  leads=' + N_LEADS + '  reps=' + N_REPS + '  runs=' + RUNS + '  (modeled ms = estimate from op counts, not measured on Google)');
  console.log('scenario'.padEnd(44) + 'cpu_ms'.padStart(8) + 'modeled_ms'.padStart(12) + 'calls'.padStart(8) + 'readCells'.padStart(11) + 'writeCells'.padStart(11) + 'cache'.padStart(7));
  out.forEach(o => console.log(o.scenario.padEnd(44) + String(o.cpu_ms).padStart(8) + String(o.modeled_ms).padStart(12) + String(o.calls).padStart(8) + String(o.readCells).padStart(11) + String(o.writeCells).padStart(11) + String(o.cache).padStart(7)));
}
