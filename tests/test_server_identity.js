#!/usr/bin/env node
// Canvassing App 2.1 — differential test: the same ~500-step scenario (roster, leads, taps, undos, bulk, GPS, duplicate re-sends, offline catch-up, Agent
// field locks, bad sessions, pulls with `since`) runs against the frozen v3.4.0 server (tests/fixtures/server_v340) and the current server/. Every response
// must be identical (leads compared as a set: the 2.1 pull is ordered by updated_at), and so must every stored row in Roster / Invites / Sessions / Events /
// Events_GPS / Leads / Meta / Webhook_Queue. A fake clock + counter uuids make the two runs byte-comparable. Fake data only.
const path = require('path'), fs = require('fs');
const { makeGas } = require('./gas_mock.js');
const ROOT = path.resolve(__dirname, '..'), A = path.join(ROOT, 'tests', 'fixtures', 'server_v340'), B = path.join(ROOT, process.env.CA_SERVER_DIR || 'server');
let pass = 0, fail = 0;
const ok = (c, name, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info !== undefined ? '  → ' + String(typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 700) : '')); } };
const T0 = Date.parse('2026-12-02T15:00:00.000Z'), ISO = ms => new Date(ms).toISOString();
function boot(dir, isNew) {
  const G = makeGas({ OWNER_ID: 'owner', OWNER_NAME: 'Test Owner', FIELD_EXPORTS_FOLDER_ID: 'f', FIELD_OWNER_PIN: '246810', PULL_OVERLAP_MS: '0' });
  const st = { now: T0, n: 0 };
  require('vm').runInContext('(function (f) { Date.now = f; })', G.ctx)(() => st.now); G.ctx.Utilities.getUuid = () => { const h = (++st.n).toString(16).padStart(8, '0'); return h + '-0000-0000-0000-' + h + '0000'; };
  fs.readdirSync(dir).filter(f => /\.gs$/.test(f)).sort().forEach(f => G.load(path.join(dir, f)));
  if (isNew) G.ctx.FS.TAIL = 25;                                                  // tiny tail: exercises the tail check AND the full-column fallback for old events
  G.ctx.fieldSetup();
  return { G, st, post: b => JSON.parse(G.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent()), tab: n => G.books[G.store.FIELD_DB_SHEET_ID]._sheets[n] ? G.books[G.store.FIELD_DB_SHEET_ID]._sheets[n]._rows : null };
}
const SA = boot(A, false), SB = boot(B, true);
let seed = 424242; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, pick = a => a[Math.floor(rnd() * a.length)], ri = n => Math.floor(rnd() * n);
const norm = r => { const o = JSON.parse(JSON.stringify(r)); if (Array.isArray(o.leads)) o.leads.sort((x, y) => (x.lead_id < y.lead_id ? -1 : 1)); if (Array.isArray(o.gone)) o.gone = Array.from(new Set(o.gone)).sort(); delete o.more; delete o.cursor; return JSON.stringify(o); };
let diffs = 0, steps = 0, firstDiff = null;
const both = (b) => {                                                           // same request, both servers, one tick of the shared clock
  SA.st.now += 1000 + ri(2000); SB.st.now = SA.st.now;
  const ra = SA.post(b), rb = SB.post(b); steps++;
  if (norm(ra) !== norm(rb)) { diffs++; if (!firstDiff) firstDiff = { step: steps, req: JSON.stringify(b).slice(0, 300), old: norm(ra).slice(0, 500), new: norm(rb).slice(0, 500) }; }
  return ra;
};
const hash = SA.G.ctx.faPinHash_;
const login = (id, pin) => both({ action: 'pin_login', rep_id: id, pin_hash: hash(id + ':' + pin) });
const own = login('owner', '246810');
const REPS = ['agent-1', 'agent-2', 'agent-3', 'agent-4', 'agent-5', 'agent-6'], CAMP = ['Alpha', 'Beta'];
let eid = 0; const E = o => Object.assign({ event_id: 'E-' + (++eid), device_ts: ISO(SA.st.now - ri(3 * 36e5)) }, o);
both({ session: own.session, events: [E({ type: 'roster', roster: [{ id: 'owner', name: 'Test Owner', role: 'Owner', campaigns: ['*'] }, { id: 'mgr-1', name: 'Mgr', role: 'Manager', campaigns: ['*'], pin: hash('mgr-1:135790') },
  ...REPS.map((r, i) => ({ id: r, name: 'Rep ' + (i + 1), role: 'Agent', campaigns: i % 3 === 2 ? ['*'] : [CAMP[i % 2]], color: '#00a3a3', pin: hash(r + ':135790'), pin_digits: 6, pin_set_at: ISO(T0) }))] }),
  E({ type: 'campaigns', campaigns: CAMP }), E({ type: 'webhook', url: 'https://example.test/hook', secret: 's3cret', on: true })] });
const tok = { owner: own.session, 'mgr-1': login('mgr-1', '135790').session }; REPS.forEach(r => { tok[r] = login(r, '135790').session; });
login('agent-1', '999999'); login('nobody', '123456');                          // bad PIN, unknown rep
const LEADS = [], owner = {};
for (let i = 0; i < 160; i++) { const id = 'L-' + String(i).padStart(4, '0'), rep = REPS[i % 6], c = CAMP[i % 2]; LEADS.push(id); owner[id] = rep;
  if (i % 40 === 39) both({ session: tok.owner, events: LEADS.slice(-40).map(l => E({ type: 'create', lead_id: l, campaign: CAMP[LEADS.indexOf(l) % 2], patch: { campaign: CAMP[LEADS.indexOf(l) % 2], status_code: 'NEW', address: LEADS.indexOf(l) + ' MAIN ST', lat: 43 + LEADS.indexOf(l) / 1e3, lng: -70 - LEADS.indexOf(l) / 1e3, assigned_rep_email: owner[l] } })) }); }
both({ session: tok.owner, events: [E({ type: 'create', lead_id: 'L-NOLL', campaign: 'Alpha', patch: { campaign: 'Alpha', status_code: 'NEW', assigned_rep_email: 'agent-1' } })] });   // partial row: never echoed
const CODES = ['NH1', 'NH2', 'NH3', 'GB', 'NI', 'SOLD', 'APPT', 'NEW', 'CELL', 'NQ'], since = {}, sent = [], who = ['owner', 'mgr-1'].concat(REPS);
const dayStart = () => ISO(SA.st.now - 6 * 36e5), weekStart = () => ISO(SA.st.now - 3 * 864e5);
for (let i = 0; i < 480; i++) {
  const w = pick(who), r = rnd(), base = { session: tok[w], since: since[w] || '', day_start: dayStart(), week_start: weekStart() };
  let events = [];
  if (r < 0.50) {                                                               // a batch of taps (own leads, sometimes someone else's), some bulk, some very old (offline catch-up)
    const k = 1 + ri(6), mine = LEADS.filter(l => owner[l] === w); const pool = mine.length && rnd() < 0.85 ? mine : LEADS;
    for (let j = 0; j < k; j++) { const lid = pick(pool), to = pick(CODES), old = rnd() < 0.12;
      const e = E({ type: 'status', lead_id: lid, campaign: lid && CAMP[LEADS.indexOf(lid) % 2], to, from: 'NEW', patch: Object.assign({ status_code: to }, rnd() < 0.1 ? { rep_note: 'n' + i } : {}, rnd() < 0.05 ? { assigned_rep_email: 'agent-9' } : {}), source: rnd() < 0.1 ? 'bulk' : 'tap' });
      if (old) e.device_ts = ISO(SA.st.now - (2 + ri(40)) * 36e5); events.push(e); sent.push(e); }
  } else if (r < 0.60 && sent.length) { events = [pick(sent), pick(sent), pick(sent)].map(e => JSON.parse(JSON.stringify(e))); }             // duplicate re-sends (some long ago)
  else if (r < 0.68 && sent.length) { const t = pick(sent); events = [E({ type: 'undo', lead_id: t.lead_id, undo_of: t.event_id, patch: { status_code: 'NEW' } })]; }
  else if (r < 0.74) { const lid = pick(LEADS); events = [E({ type: 'gps_fix', lead_id: lid, rep: w, campaign: 'Alpha', ref: 'E-x', ft: ri(300), acc_ft: ri(40), gps: '43.1,-70.2', fix: 'ok', age_s: ri(30) })]; }
  else if (r < 0.78) { events = [E({ type: 'assign', lead_id: pick(LEADS), patch: { assigned_rep_email: pick(REPS) } })]; if (w === 'owner' || w === 'mgr-1') owner[events[0].lead_id] = events[0].patch.assigned_rep_email; }
  else if (r < 0.80) events = [E({ type: 'roster', roster: [{ id: 'agent-9', name: 'Intruder', role: 'Owner' }] })];                              // not allowed for non-owners
  else if (r < 0.82) events = [E({ type: 'create', lead_id: 'L-NEW' + i, campaign: 'Alpha', patch: { campaign: 'Alpha', status_code: 'NEW', address: i + ' NEW ST', lat: 43.5, lng: -70.5 } })];
  else if (r < 0.84) { base.session = 'bad-session-token'; events = [E({ type: 'status', lead_id: 'L-0001', to: 'NI', patch: { status_code: 'NI' } })]; }
  const res = both(Object.assign(base, { events }));
  if (res.ok && res.server_ts && base.session !== 'bad-session-token') since[w] = res.server_ts;
  if (i % 97 === 0) both({ session: tok.owner, events: [E({ type: 'campaigns', campaigns: CAMP.concat(['G' + i]) })] });
}
ok(steps > 500 && !diffs, steps + ' requests: every response identical to the v3.4.0 server (leads as a set)', firstDiff);
const tabs = ['Roster', 'Invites', 'Sessions', 'Events', 'Events_GPS', 'Leads', 'Meta', 'ApiKeys', 'Webhook_Queue'];
tabs.forEach(t => { const a = JSON.stringify(SA.tab(t)), b = JSON.stringify(SB.tab(t)); ok(a === b, 'stored rows identical: ' + t + ' (' + (SA.tab(t) || []).length + ' rows)', a === b ? '' : { old: a.slice(0, 300), new: b.slice(0, 300) }); });
ok(SB.tab('Events').length > 400 && SB.tab('Knocks').length > 300, 'the scenario is big enough to be meaningful (Events ' + SB.tab('Events').length + ', Knocks ' + SB.tab('Knocks').length + ')');
console.log('\n' + (fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
