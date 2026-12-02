#!/usr/bin/env node
// Canvassing App API 2.0 — server suite on the Apps Script mock: CSV lead upserts keep pack_id / luid, leaderboard today + week (doors once per door per
// day, bulk + undone taps ignored), API keys (hash only, owner only, revoke), read-only GET doors / events / stats_by_pack / stats_by_rep with paging,
// webhook queue + signed flush. Fake data only.
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const { makeGas } = require('./gas_mock.js');
const ROOT = path.resolve(__dirname, '..'), SRV = path.join(ROOT, 'server');
const DFhash = eval('(' + /DF\.hash = (s => \{[\s\S]*?\});/.exec(fs.readFileSync(path.join(ROOT, 'app', 'core', 'app.js'), 'utf8'))[1] + ')');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
let pass = 0, fail = 0;
const ok = (c, name, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info !== undefined ? '  → ' + JSON.stringify(info).slice(0, 400) : '')); } };

console.log('Canvassing App API 2.0 (server on the Apps Script mock)');
const G = makeGas({ OWNER_ID: 'owner', OWNER_NAME: 'Demo Owner', FIELD_EXPORTS_FOLDER_ID: 'folder-test', FIELD_OWNER_PIN: '246810' });
const posts = [];
G.ctx.Utilities.computeHmacSha256Signature = (body, secret) => Array.from(crypto.createHmac('sha256', secret).update(body).digest()).map(b => (b > 127 ? b - 256 : b));
G.ctx.UrlFetchApp = { fetch: (url, o) => { posts.push({ url, o }); return { getResponseCode: () => (G.ctx.__hookFail ? 500 : 200) }; } };
fs.readdirSync(SRV).filter(f => /\.gs$/.test(f)).sort().forEach(f => G.load(path.join(SRV, f)));
const post = b => JSON.parse(G.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());
const get = p => JSON.parse(G.ctx.doGet({ parameter: p }).getContent());
const ev = o => Object.assign({ event_id: 'E-' + crypto.randomUUID(), device_ts: new Date().toISOString() }, o);
G.ctx.fieldSetup();
const own = post({ action: 'pin_login', rep_id: 'owner', pin_hash: DFhash('owner:246810') });
ok(own.ok && own.rep.role === 'Owner' && own.rep.name === 'Demo Owner', 'brand-neutral owner from Script Properties (OWNER_ID / OWNER_NAME)');
ok(get({}).app === 'Canvassing App API' && get({}).version === '2.0.0-preview', 'GET health: Canvassing App API 2.0.0-preview');

// roster: one rep with a PIN set by the owner
const r1 = post({ session: own.session, events: [ev({ type: 'roster', roster: [{ id: 'owner', name: 'Demo Owner', role: 'Owner', campaigns: ['*'] },
  { id: 'rep-a', name: 'Rep A', role: 'Agent', campaigns: ['*'], pin: DFhash('rep-a:135790'), pin_digits: 6, pin_set_at: new Date().toISOString() }] })] });
const ra = post({ action: 'pin_login', rep_id: 'rep-a', pin_hash: DFhash('rep-a:135790') });
ok(r1.ok && ra.ok, 'owner adds Rep A with a 6-digit PIN; Rep A signs in');

// CSV import upserts from the owner phone: pack_id + luid kept
const leads = [1, 2, 3].map(i => ({ lead_id: 'DL-T' + i, address: i + ' DEMO ST', city: 'Aurora', state: 'CO', zip: '80013', lat: 39.65 + i / 1000, lng: -104.77, status_code: 'NEW',
  assigned_rep_email: 'rep-a', pack_id: i < 3 ? 'DEMO-P01' : 'DEMO-P02', luid: 'LU' + i, campaign: 'Leads' }));
const up = post({ session: own.session, events: leads.map(l => ev({ type: 'upsert', lead_id: l.lead_id, campaign: 'Leads', patch: l, source: 'csv' })) });
ok(up.ok && up.accepted.length === 3 && up.leads.filter(l => l.pack_id).length === 3, 'CSV upserts stored on the server with pack_id + luid', up.leads && up.leads[0]);
const repPull = post({ session: ra.session, events: [] });
ok(repPull.ok && repPull.leads.length === 3 && repPull.leads.every(l => l.pack_id && l.luid), 'Rep A pulls the 3 assigned doors with pack_id + luid');

// dispositions: Rep A knocks 3 doors (one twice), one bulk change, one undone
const now = Date.now(), t = ms => new Date(now - ms).toISOString();
const e1 = ev({ type: 'status', lead_id: 'DL-T1', campaign: 'Leads', from: 'NEW', to: 'NH1', patch: { status_code: 'NH1' }, source: 'tap', device_ts: t(60000) });
const e2 = ev({ type: 'status', lead_id: 'DL-T1', campaign: 'Leads', from: 'NH1', to: 'SOLD', patch: { status_code: 'SOLD' }, source: 'tap', device_ts: t(50000) });
const e3 = ev({ type: 'status', lead_id: 'DL-T2', campaign: 'Leads', from: 'NEW', to: 'NI', patch: { status_code: 'NI' }, source: 'tap', device_ts: t(40000) });
const e4 = ev({ type: 'status', lead_id: 'DL-T3', campaign: 'Leads', from: 'NEW', to: 'GB', patch: { status_code: 'GB' }, source: 'tap', device_ts: t(30000) });
const e5 = ev({ type: 'undo', lead_id: 'DL-T3', campaign: 'Leads', patch: { status_code: 'NEW' }, undo_of: e4.event_id, device_ts: t(20000) });
const s1 = post({ session: ra.session, events: [e1, e2, e3, e4, e5], day_start: new Date(new Date().setHours(0, 0, 0, 0)).toISOString(), week_start: new Date(now - 3 * 864e5).toISOString() });
const me = (s1.lb && s1.lb.today || []).find(x => x.rep === 'rep-a') || {};
ok(s1.ok && me.doors === 2 && me.contacts === 2 && me.sales === 1, 'leaderboard today: 2 doors (door 1 counted once), 2 contacts, 1 sale; undone tap ignored', s1.lb);
ok((s1.lb.week || []).find(x => x.rep === 'rep-a').doors === 2, 'leaderboard week view returned in the same sync');
const bulk = post({ session: own.session, events: [ev({ type: 'status', lead_id: 'DL-T2', campaign: 'Leads', from: 'NI', to: 'NH2', patch: { status_code: 'NH2' }, source: 'bulk' })] });
ok(!(bulk.lb.today.find(x => x.rep === 'owner')), 'bulk status changes never count on the leaderboard');

// API keys
const key = crypto.randomBytes(24).toString('base64url');
ok(get({ r: 'doors', key }).error === 'auth', 'GET without a registered key → auth');
const bad = post({ session: ra.session, events: [ev({ type: 'api_key', h: sha(key), label: 'Zap' })] });
ok(bad.rejected.length === 1, 'a rep cannot create an API key (owner only)');
post({ session: own.session, events: [ev({ type: 'api_key', h: sha(key), label: 'CRM feed' })] });
const keyRow = G.books[G.store.FIELD_DB_SHEET_ID]._sheets.ApiKeys._rows[1];
ok(keyRow[0] === sha(key) && !keyRow.join().includes(key), 'ApiKeys tab stores only the SHA-256 of the key');
const doors = get({ r: 'doors', key, limit: '2' });
ok(doors.ok && doors.data.length === 2 && doors.next_cursor === '2' && doors.total === 3, 'GET doors: paging (limit 2 → next_cursor 2, total 3)', doors);
const d1 = get({ r: 'doors', key, pack: 'DEMO-P01' }).data;
ok(d1.length === 2 && d1.every(d => d.pack_id === 'DEMO-P01' && d.luid && isFinite(d.lat)), 'GET doors?pack= filters by pack; rows carry luid + lat/lng');
ok(d1.find(d => d.lead_id === 'DL-T1').status === 'SOLD' && d1.find(d => d.lead_id === 'DL-T1').last_knock_at, 'door status + last_knock_at reflect the dispositions');
const evs = get({ r: 'events', key });
ok(evs.ok && evs.data.length === 5 && evs.data.every(e => e.rep_id && e.server_ts && e.to) && evs.data[0].pack_id === 'DEMO-P01' && evs.data.filter(e => e.undone).length === 1 && evs.data.some(e => e.source === 'bulk'), 'GET events: every disposition with rep, time, status, pack; undone + bulk flagged', evs.data);
const later = get({ r: 'events', key, since: evs.data[evs.data.length - 1].server_ts });
ok(later.ok && later.data.length === 0, 'GET events?since= returns only newer rows');
const bp = get({ r: 'stats_by_pack', key }).data, p1 = bp.find(x => x.pack_id === 'DEMO-P01');
ok(p1 && p1.doors === 2 && p1.knocked === 2 && p1.sales === 1, 'GET stats_by_pack: doors, knocked, sales per pack', bp);
const br = get({ r: 'stats_by_rep', key }).data.find(x => x.rep_id === 'rep-a');
ok(br && br.doors === 2 && br.sales === 1, 'GET stats_by_rep: per-rep totals', br);
ok(get({ r: 'nope', key }).error === 'unknown_route', 'unknown route refused');
post({ session: own.session, events: [ev({ type: 'api_key_revoke', h: sha(key) })] });
ok(get({ r: 'doors', key }).error === 'auth', 'revoked key → auth');

// webhook
const wh = post({ session: own.session, events: [ev({ type: 'webhook', url: 'https://hooks.example.test/canvass', secret: 'demo-secret' })] });
post({ session: ra.session, events: [ev({ type: 'status', lead_id: 'DL-T3', campaign: 'Leads', from: 'NEW', to: 'APPT', patch: { status_code: 'APPT' }, source: 'tap' })] });
const q = G.books[G.store.FIELD_DB_SHEET_ID]._sheets.Webhook_Queue._rows;
ok(wh.ok && q.length === 2 && !posts.length, 'webhook: a disposition is queued during sync, nothing is sent inside the sync');
const fl = G.ctx.cdFlushWebhooks(), sent = posts[0], body = sent && sent.o.payload;
ok(fl.sent === 1 && JSON.parse(body).to === 'APPT' && sent.o.headers['X-Canvass-Signature'] === crypto.createHmac('sha256', 'demo-secret').update(body).digest('hex'), 'cdFlushWebhooks posts the JSON with an HMAC-SHA256 signature');
ok(G.ctx.cdFlushWebhooks().sent === 0, 'sent rows are not re-sent');
ok(!G.ctx.ScriptApp._t.length, 'webhook trigger is NOT installed by setup (cdInstallWebhookTrigger is a separate, approved step)');
console.log('\n' + (fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
