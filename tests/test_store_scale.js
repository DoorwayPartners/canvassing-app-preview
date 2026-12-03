#!/usr/bin/env node
// Canvassing App 2.1 — storage layer (server/FieldStore.gs + FieldSync.gs) edge cases on the Apps Script mock: one batched write per sync, lead / session index
// safety, duplicate check older than the tail, Knocks backfill on a database that has none, pull overlap, lock scope. Fake data only.
const path = require('path'), fs = require('fs');
const { makeGas } = require('./gas_mock.js');
const SRV = path.resolve(__dirname, '..', process.env.CA_SERVER_DIR || 'server');
let pass = 0, fail = 0;
const ok = (c, name, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info !== undefined ? '  → ' + JSON.stringify(info).slice(0, 400) : '')); } };
console.log('Storage layer (FieldStore / FieldSync)');
const G = makeGas({ OWNER_ID: 'owner', OWNER_NAME: 'Test Owner', FIELD_EXPORTS_FOLDER_ID: 'f', FIELD_OWNER_PIN: '246810' });
fs.readdirSync(SRV).filter(f => /\.gs$/.test(f)).sort().forEach(f => G.load(path.join(SRV, f)));
G.ctx.fieldSetup();
const ctx = G.ctx, sheets = () => G.books[G.store.FIELD_DB_SHEET_ID]._sheets, tab = n => sheets()[n]._rows, post = b => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());
const hash = ctx.faPinHash_; let n = 0; const ev = o => Object.assign({ event_id: 'E-' + (++n), device_ts: new Date().toISOString() }, o), wait = ms => { for (const t = Date.now() + ms; Date.now() < t;); };
const own = post({ action: 'pin_login', rep_id: 'owner', pin_hash: hash('owner:246810') }).session;
post({ session: own, events: [ev({ type: 'roster', roster: [{ id: 'owner', name: 'O', role: 'Owner', campaigns: ['*'] }, { id: 'a1', name: 'A1', role: 'Agent', campaigns: ['*'], pin: hash('a1:135790'), pin_digits: 6, pin_set_at: new Date().toISOString() }] })] });
const a1 = post({ action: 'pin_login', rep_id: 'a1', pin_hash: hash('a1:135790') }).session;
const mk = i => ev({ type: 'create', lead_id: 'L' + i, campaign: 'C', patch: { campaign: 'C', status_code: 'NEW', address: i + ' ST', lat: 43 + i / 1e3, lng: -70, assigned_rep_email: 'a1' } });
post({ session: own, events: Array.from({ length: 300 }, (_, i) => mk(i)) });
const tap = (i, to) => ev({ type: 'status', lead_id: 'L' + i, campaign: 'C', to, patch: { status_code: to } }), lead = i => JSON.parse(tab('Leads').find(r => r[0] === 'L' + i)[3]);

post({ session: a1, events: [tap(1, 'NH1')] });                                  // warm caches
G.stats.reset(); const r25 = post({ session: a1, events: Array.from({ length: 25 }, (_, i) => tap(i * 10, 'NI')) });
ok(r25.accepted.length === 25 && lead(0).status_code === 'NI' && lead(240).status_code === 'NI', 'a 25-tap sync applies every tap');
ok(G.stats.calls <= 17, 'a 25-tap sync makes ≤ 17 Sheets range calls (2.0 made ~49)', G.stats);
ok(tab('Events').filter(r => r[1] === 'status').length >= 26 && tab('Knocks').length >= 27, 'Events and Knocks both got the rows');

// the lead index never trusts a stale row number: delete a row behind the cache's back
tab('Leads').splice(5, 1);                                                      // L3 vanishes; every later lead shifts up one row
post({ session: a1, events: [tap(100, 'GB')] });
ok(lead(100).status_code === 'GB' && tab('Leads').filter(r => r[0] === 'L100').length === 1, 'a shifted sheet is detected: the right lead is updated, no duplicate row appended');

// sessions: deactivating a rep takes effect on the next call even though the row index is cached
post({ session: a1, events: [] }); post({ session: own, events: [ev({ type: 'roster', roster: [{ id: 'a1', name: 'A1', role: 'Agent', active: false, updated_at: new Date(Date.now() + 5).toISOString(), rev: 99 }] })] });
ok(post({ session: a1, events: [] }).error === 'auth', 'a deactivated rep is refused at once (session index is only a row pointer)');

// a rep deactivated WHILE their sync waits for the lock is refused inside the lock phase (one roster-row re-read), and nothing is written
post({ session: own, events: [ev({ type: 'roster', roster: [{ id: 'a2', name: 'A2', role: 'Agent', campaigns: ['*'], pin: hash('a2:112233'), pin_digits: 6, pin_hash: hash('a2:112233') }] })] });
const a2 = post({ action: 'pin_login', rep_id: 'a2', pin_hash: hash('a2:112233') }).session, evN = tab('Events').length, realLock = ctx.LockService.getScriptLock;
ok(!!a2 && post({ session: a2, events: [] }).ok, 'a second rep can sync (setup for the lock-wait check)', a2);
ctx.LockService.getScriptLock = () => ({ tryLock: () => { const r = tab('Roster').find(x => x[0] === 'a2'); r[7] = false; return true; }, releaseLock: () => {} });   // the owner deactivates a2 while a2 waits
const lw = post({ session: a2, events: [tap(2, 'NI')] });
ctx.LockService.getScriptLock = realLock;
ok(lw.error === 'auth' && tab('Events').length === evN && lead(2).status_code !== 'NI', 'deactivated during the lock wait → auth error, no event or lead written', { lw, ev: tab('Events').length - evN });
ok(post({ session: own, events: [tap(2, 'NI')] }).ok && lead(2).status_code === 'NI', 'the lock is released after that refusal (the next sync gets it)');

// duplicates older than the tail
ctx.FS.TAIL = 5;
const first = tab('Events')[1][0], cnt = tab('Events').length;
const old = post({ session: own, events: [{ event_id: first, type: 'status', lead_id: 'L7', device_ts: new Date(Date.now() - 40 * 864e5).toISOString(), to: 'SOLD', patch: { status_code: 'SOLD' } }] });
ok(old.accepted[0] === first && tab('Events').length === cnt && lead(7).status_code !== 'SOLD', 'an old event id outside the tail is still recognised (full-column fallback), not applied twice');
ctx.FS.TAIL = 3000;

// Knocks backfill on a database created before 2.1
const before = post({ session: own, day_start: new Date(Date.now() - 6 * 36e5).toISOString(), events: [] }).board;
delete sheets().Knocks; for (const k of Object.keys(G.cache)) delete G.cache[k];
const after = post({ session: own, day_start: new Date(Date.now() - 6 * 36e5).toISOString(), events: [] }).board;
ok(sheets().Knocks && tab('Knocks').length > 20 && JSON.stringify(before) === JSON.stringify(after), 'a database without Knocks gets it created + backfilled from Events; the board is unchanged', { before, after });

// lock scope
G.ctx.__lockBusy = true; const pull = post({ session: own, events: [] }), push = post({ session: own, events: [tap(2, 'NI')] }); G.ctx.__lockBusy = false;
ok(pull.ok && push.error === 'busy', 'lock busy: a pull-only sync is answered, a writing sync gets JSON busy');

// pull overlap (default 10 s): server_ts is held back so a pull that raced a write cannot skip it
const t0 = Date.now(), s1 = post({ session: own, events: [] });
ok(t0 - Date.parse(s1.server_ts) >= 9000 && t0 - Date.parse(s1.server_ts) < 11500, 'server_ts is held back by the 10 s pull overlap', t0 - Date.parse(s1.server_ts));
post({ session: own, events: [tap(11, 'APPT')] });
const s2 = post({ session: own, since: s1.server_ts, events: [] });
ok(s2.leads.some(l => l.lead_id === 'L11') && s2.leads.every(l => l.updated_at > s1.server_ts), 'a row written inside the overlap is returned again (idempotent for the phone); nothing older than the cursor comes back', s2.leads.length);

// want: board / lb only when asked
const w0 = post({ session: own, events: [], want: [] }), w1 = post({ session: own, events: [], want: ['today'] }), w2 = post({ session: own, events: [] });
ok(w0.board === undefined && w0.lb === undefined && w1.board === undefined && w1.lb.today && w1.lb.week.length === 0 && Array.isArray(w2.board) && w2.lb.week, 'want:[] skips board + leaderboard, want:["today"] skips the week, no want = everything (2.0)');
console.log('\n' + (fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
