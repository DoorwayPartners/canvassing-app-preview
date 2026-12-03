#!/usr/bin/env node
// Canvassing App — load test: N virtual reps (default 200) against the server code on the Apps Script mock, in VIRTUAL time (a discrete-event simulation), fake data only.
// Every request really runs the server code on the mock (so state, dedupe, lock-skip and output are real); its duration is then MODELED from the Sheets operations it made
// (same model as tools/bench_sync.js: 100 ms per range call, 20 ms per getLastRow, 15 ms per cache op, 15 / 30 ms per 1,000 cells read / written, + the script's own CPU time).
// The model is NOT a measurement of Google; use it to compare servers/clients and to gate regressions, then confirm on the real deployment with the owner's yes.
// Apps Script rules modeled: one script lock (waits up to 20 s, then JSON "busy"; the client backs off 5→60 s), at most 30 executions at once.
// Load: one door knock (status + GPS fix) per rep every --tap-s seconds (60 s = 60 doors/hour, a busy rep).
// What a request holds the lock for comes from the server itself: tryLock → releaseLock (2.0: the whole request; 2.1: the write phase only; pull-only syncs take no lock).
//   node tools/loadtest.js [--server server] [--client new|old] [--reps 200] [--minutes 6] [--events 50000] [--leads 10000] [--tap-s 60] [--board-share 0.05] [--warmup-s 120] [--push-s 120] [--json out.json]
//   Phones start at random moments (first sync spread over 2 minutes); the first --warmup-s seconds are run but not counted.
//   --client old = the 3.4.0 phone (fixed 120 s timer, asks for board + leaderboard every time); new = the 2.1 phone (jittered, push only with queued taps, want:[])
const path = require('path'), fs = require('fs');
const { makeGas } = require('../tests/gas_mock.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const SRV = path.resolve(__dirname, '..', arg('server', 'server')), CLIENT = arg('client', 'new'), REPS = +arg('reps', 200), MIN = +arg('minutes', 6), N_EV = +arg('events', 50000), N_LEADS = +arg('leads', 10000),
  TAP_S = +arg('tap-s', 60), BOARD = +arg('board-share', 0.05), OUT = arg('json', ''), WARM = +arg('warmup-s', 120) * 1000, PUSH_S = +arg('push-s', 120), CPU_X = +arg('cpu-factor', 1);
const MODEL = { call: 100, lastRow: 20, cache: 15, readK: 15, writeK: 30 }, SLOTS = 30, LOCK_WAIT = 20000, T0 = Date.now();
const modeled = s => s.calls * MODEL.call + s.lastRow * MODEL.lastRow + s.cache * MODEL.cache + s.readCells / 1000 * MODEL.readK + s.writeCells / 1000 * MODEL.writeK;
let seed = 987654321; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, ISO = ms => new Date(ms).toISOString();

// ---- server + seed ----
const G = makeGas({ OWNER_ID: 'owner', OWNER_NAME: 'Load Owner', FIELD_EXPORTS_FOLDER_ID: 'f', FIELD_OWNER_PIN: '246810' });
const ctx = G.ctx, st = { now: T0 };
require('vm').runInContext('(function (f) { Date.now = f; })', ctx)(() => st.now);
fs.readdirSync(SRV).filter(f => /\.gs$/.test(f)).sort().forEach(f => G.load(path.join(SRV, f)));
ctx.fieldSetup();
const tab = n => G.books[G.store.FIELD_DB_SHEET_ID]._sheets[n]._rows;
const snap = () => ({ calls: G.stats.calls, lastRow: G.stats.lastRow, cache: G.stats.cache, readCells: G.stats.readCells, writeCells: G.stats.writeCells, cpu: Number(process.hrtime.bigint()) / 1e6 });
const diff = (b, a) => ({ calls: b.calls - a.calls, lastRow: b.lastRow - a.lastRow, cache: b.cache - a.cache, readCells: b.readCells - a.readCells, writeCells: b.writeCells - a.writeCells, cpu: (b.cpu - a.cpu) * CPU_X });
let cur = null;                                                                  // the request being executed: where the lock was taken / released
ctx.LockService = { getScriptLock: () => ({ waitLock() {}, tryLock() { if (cur && !cur.acq) cur.acq = snap(); return true; }, releaseLock() { if (cur && !cur.rel) cur.rel = snap(); } }) };
const reps = [], tokens = {}, owned = {};
for (let i = 1; i <= REPS; i++) { const id = 'rep-' + i; reps.push(id); owned[id] = [];
  tab('Roster').push([id, 'Rep ' + i, 'Agent', 'T' + (i % 10), '*', '#00a3a3', ctx.faPinHash_(id + ':135790'), true, ISO(T0 - 9 * 864e5), '', 1, '']);
  const t = 'tok' + i + 'x'.repeat(40); tokens[id] = t; tab('Sessions').push([ctx.faSha_(t), id, T0 + 20 * 864e5, ISO(T0 - 864e5)]); }
const mgrTok = 'mgr-token-' + 'm'.repeat(40); tab('Roster').push(['mgr-1', 'Mgr', 'Manager', 'T0', '*', '#2f80ed', 'x', true, ISO(T0 - 9 * 864e5), '', 1, '']); tab('Sessions').push([ctx.faSha_(mgrTok), 'mgr-1', T0 + 20 * 864e5, ISO(T0)]);
const knock = G.books[G.store.FIELD_DB_SHEET_ID]._sheets.Knocks ? tab('Knocks') : null;
for (let i = 0; i < N_LEADS; i++) { const id = 'DL-' + (1e15 + i).toString(16).padStart(16, '0'), rep = reps[i % REPS], upd = ISO(T0 - (10 + rnd() * 6 * 864e2) * 36e3); owned[rep].push(id);
  tab('Leads').push([id, 'Demo', upd, JSON.stringify({ lead_id: id, campaign: 'Demo', address: (100 + i) + ' DEMO ST', city: 'Demoville', state: 'ME', zip: '04000', lat: 43.4 + rnd() / 50, lng: -70.7 - rnd() / 50, status_code: 'NEW', assigned_rep_email: rep, created_by: 'owner', updated_at: upd, pack_id: 'P' + (i % 40) })]); }
const CODES = ['NH1', 'NH2', 'NH3', 'GB', 'NI', 'SOLD', 'APPT'];
for (let i = 0; i < N_EV; i++) {
  const ms = T0 - 8 * 864e5 + Math.floor(i * (8 * 864e5 - 90e3) / N_EV), rep = reps[Math.floor(rnd() * REPS)], lid = owned[rep][Math.floor(rnd() * owned[rep].length)], to = CODES[Math.floor(rnd() * CODES.length)];
  const e = { event_id: 'S-' + i, type: 'status', lead_id: lid, campaign: 'Demo', device_ts: ISO(ms - 1500), from: 'NEW', to, patch: { status_code: to }, rep };
  tab('Events').push(['S-' + i, 'status', lid, rep, 'Demo', ISO(ms - 1500), ISO(ms), JSON.stringify(e)]);
  if (knock) knock.push([ms, 'S-' + i, 'status', rep, lid, to, ms - 1500, '', '']);
}
const dayStart = ISO(T0 - 6 * 36e5), weekStart = ISO(T0 - 3 * 864e5), seededEvents = tab('Events').length - 1;

// ---- virtual clients ----
const heap = []; const push = ev => { let i = heap.length; heap.push(ev); while (i > 0) { const p = (i - 1) >> 1; if (heap[p].t <= ev.t) break; heap[i] = heap[p]; i = p; } heap[i] = ev; };
const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].t < heap[c].t) c++; if (heap[c].t >= last.t) break; heap[i] = heap[c]; i = c; } heap[i] = last; } return top; };
const jit = ms => Math.max(1000, ms * (1 + (rnd() * 2 - 1) * 0.25));
const C = {}; reps.forEach((id, k) => { C[id] = { id, q: [], since: ISO(T0 - 60e3), busyMs: 0, timer: false, quiet: 0, slow: 1, evN: 0 }; });
const slotFree = new Array(SLOTS).fill(0); let lockFree = T0, lockHeld = 0, preEma = 400;
const lat = { push: [], pull: [], board: [] }; let busy = 0, total = 0, accepted = 0, sentTaps = 0, tapIds = new Set(), ackIds = new Set(), maxWait = 0, peakQueue = 0;
const END = T0 + MIN * 6e4;
reps.forEach((id, k) => {                                                       // taps: one status + one gps_fix every TAP_S ±40%
  for (let t = T0 + rnd() * TAP_S * 1000; t < END; t += TAP_S * 1000 * (0.6 + rnd() * 0.8)) push({ t, kind: 'tap', rep: id });
  push({ t: T0 + rnd() * 120000, kind: 'flush', rep: id });                  // phones were already open: first sync spread over the first 2 minutes
});
function request(c, t) {
  const taking = c.q.slice(0, 200), wantAll = CLIENT === 'old' || rnd() < BOARD, body = { action: 'sync', session: tokens[c.id], since: c.since, day_start: dayStart, week_start: weekStart, events: taking };
  if (!wantAll) body.want = [];
  const isWrite = taking.length > 0, pre0 = isWrite ? preEma : 0;
  let slot = 0; for (let i = 1; i < SLOTS; i++) if (slotFree[i] < slotFree[slot]) slot = i;
  if (slotFree[slot] > t) { if (t >= T0 + WARM) { busy++; total++; } return { busy: true, end: t + 1000, queued: taking.length }; }   // 30 executions already running: Apps Script refuses the 31st
  const start = t;
  if (isWrite && lockFree - (start + pre0) > LOCK_WAIT) {                       // lock held by others for more than 20 s: the server answers JSON busy
    const end = start + pre0 + LOCK_WAIT; slotFree[slot] = end; if (t >= T0 + WARM) { busy++; total++; } return { busy: true, end, queued: taking.length };
  }
  st.now = Math.max(start + pre0, isWrite ? lockFree : 0); cur = { acq: null, rel: null };
  const s0 = snap(), res = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent()), s1 = snap(), cr = cur; cur = null;
  const tot = modeled(diff(s1, s0)) + diff(s1, s0).cpu;
  let pre, locked, post;
  if (cr.acq) { pre = modeled(diff(cr.acq, s0)) + diff(cr.acq, s0).cpu; const rel = cr.rel || s1; locked = modeled(diff(rel, cr.acq)) + diff(rel, cr.acq).cpu; post = tot - pre - locked; }
  else { pre = tot; locked = 0; post = 0; }
  preEma = 0.9 * preEma + 0.1 * pre;
  const acq = cr.acq ? Math.max(start + pre, lockFree) : start + pre, lockEnd = acq + locked, end = lockEnd + post;
  if (cr.acq) { lockFree = lockEnd; if (t >= T0 + WARM) { lockHeld += locked; maxWait = Math.max(maxWait, acq - (start + pre)); } }
  slotFree[slot] = end; if (t >= T0 + WARM) total++; if (process.env.LT_DEBUG) (global.__slow = global.__slow || []).push({ dur: end - t, pre: Math.round(pre), locked: Math.round(locked), post: Math.round(post), wait: Math.round(acq - (start + pre)), start: Math.round(start - t), ops: diff(s1, s0), n: taking.length, all: wantAll, lk: cr.acq ? diff(cr.rel || s1, cr.acq) : null });
  if (!res.ok) throw new Error('sync refused: ' + JSON.stringify(res).slice(0, 200));
  return { res, end, dur: end - t, kind: wantAll ? 'board' : isWrite ? 'push' : 'pull', taking };
}
let last = T0, steps = 0;
while (heap.length) {
  const ev = pop(); if (ev.t > END + 10 * 6e4) break; const c = C[ev.rep]; steps++;
  if (ev.kind === 'tap') {
    const lid = owned[ev.rep][Math.floor(rnd() * owned[ev.rep].length)], to = CODES[Math.floor(rnd() * CODES.length)], n = ++c.evN, id1 = ev.rep + '-s' + n, id2 = ev.rep + '-g' + n, d = ISO(ev.t);
    c.q.push({ event_id: id1, type: 'status', lead_id: lid, campaign: 'Demo', device_ts: d, from: 'NEW', to, patch: { status_code: to }, rep: ev.rep }, { event_id: id2, type: 'gps_fix', lead_id: lid, campaign: 'Demo', device_ts: d, ref: id1, ft: 20, acc_ft: 15, gps: '43.4,-70.7', fix: 'ok', age_s: 2 });
    tapIds.add(id1); tapIds.add(id2); peakQueue = Math.max(peakQueue, c.q.length);
    if (CLIENT === 'new' && !c.timer) { c.timer = true; push({ t: ev.t + jit(120000 * c.slow), kind: 'flush', rep: ev.rep }); }
    continue;
  }
  c.timer = false;                                                              // a flush fires
  const r = request(c, ev.t);
  if (r.busy) { c.busyMs = Math.min(60000, Math.max(5000, c.busyMs * 2)); if (CLIENT === 'new') c.slow = Math.min(3, c.slow * 1.5); push({ t: r.end + c.busyMs + rnd() * 1000, kind: 'flush', rep: ev.rep }); continue; }
  c.busyMs = 0; const res = r.res; accepted += res.accepted.length; r.taking.forEach(e => { ackIds.add(e.event_id); }); c.q = c.q.filter(e => res.accepted.indexOf(e.event_id) < 0);
  if (res.server_ts) c.since = res.server_ts;
  if (ev.t >= T0 + WARM) lat[r.kind].push(r.dur); last = Math.max(last, r.end);
  c.slow = r.dur > 4000 ? Math.min(3, c.slow * 1.5) : Math.max(1, c.slow / 1.5);
  c.quiet = !r.taking.length && !(res.leads || []).length ? Math.min(c.quiet + 1, 3) : 0;
  if (CLIENT === 'old') push({ t: r.end + PUSH_S * 1000 - Math.min(r.dur, PUSH_S * 1000 - 1000), kind: 'flush', rep: ev.rep });   // setInterval(120 s): next tick 120 s after the last one started
  else if (c.q.length) { c.timer = true; push({ t: r.end + jit(PUSH_S * 1000 * c.slow), kind: 'flush', rep: ev.rep }); }
  else push({ t: r.end + jit(300000 * Math.pow(1.5, c.quiet) * c.slow), kind: 'flush', rep: ev.rep });
}
const pct = (a, p) => a.length ? Math.round(a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]) : 0;
const all = lat.push.concat(lat.pull, lat.board), evRows = tab('Events').length - 1 - seededEvents, ids = new Set(); tab('Events').slice(1 + seededEvents).forEach(r => ids.add(r[0])); tab('Events_GPS').slice(1).forEach(r => ids.add(r[0]));
let lost = 0; ackIds.forEach(id => { if (!ids.has(id)) lost++; });
const unacked = Array.from(tapIds).filter(id => !ackIds.has(id)).length;       // still queued on a phone when the run ended (not lost: the phone keeps them)
const span = Math.max(1, last - T0 - WARM), out = {
  server: path.relative(process.cwd(), SRV), client: CLIENT, reps: REPS, push_s: PUSH_S, virtual_minutes: MIN, warmup_s: WARM / 1000, seeded_events: seededEvents, leads: N_LEADS, requests: total, busy_responses: busy, busy_rate_pct: +(100 * busy / Math.max(1, total)).toFixed(2),
  sync_ms: { n: all.length, p50: pct(all, 0.5), p95: pct(all, 0.95), p99: pct(all, 0.99), max: pct(all, 1) },
  push_ms: { n: lat.push.length, p50: pct(lat.push, 0.5), p95: pct(lat.push, 0.95) }, pull_ms: { n: lat.pull.length, p50: pct(lat.pull, 0.5), p95: pct(lat.pull, 0.95) }, board_ms: { n: lat.board.length, p50: pct(lat.board, 0.5), p95: pct(lat.board, 0.95) },
  lock_utilization_pct: +(100 * lockHeld / span).toFixed(1), max_lock_wait_ms: Math.round(maxWait), events_acknowledged: ackIds.size, events_written: evRows + tab('Events_GPS').length - 1, events_lost: lost, events_still_queued_on_phones: unacked,
  model: MODEL, note: 'durations are MODELED from Sheets operation counts (not measured on Google)' };
if (process.env.LT_DEBUG) { const w = global.__slow.filter(x => x.n > 0), pl = global.__slow.filter(x => x.n === 0); const av = (a, k) => Math.round(a.reduce((t, x) => t + x[k], 0) / Math.max(1, a.length)); console.error(JSON.stringify({ pushes: w.length, avg_pre: av(w, 'pre'), avg_locked: av(w, 'locked'), avg_post: av(w, 'post'), avg_wait: av(w, 'wait'), avg_calls: av(w.map(x => ({ c: x.ops.calls })), 'c'), lock_ops: ['calls', 'lastRow', 'cache', 'readCells', 'writeCells'].reduce((o, k) => { o[k] = Math.round(w.filter(x => x.lk).reduce((t, x) => t + x.lk[k], 0) / Math.max(1, w.length)); return o; }, {}), pulls: pl.length, pull_total: av(pl.map(x => ({ d: x.pre + x.post + x.locked })), 'd') })); }
if (OUT) fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
