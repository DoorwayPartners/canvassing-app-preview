#!/usr/bin/env node
// Canvassing App 2.1 — paged pull: a 10,000-door pull returns every door for Owner and Manager (and an Agent's own doors), pages in (updated_at, lead_id) order,
// `since` only advances when the last page is in, and a door edited mid-pull is picked up by the next pull. Server on the Apps Script mock, fake data only.
const path = require('path'), fs = require('fs');
const { makeGas } = require('./gas_mock.js');
const SRV = path.resolve(__dirname, '..', process.env.CA_SERVER_DIR || 'server');
let pass = 0, fail = 0;
const ok = (c, name, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info !== undefined ? '  → ' + JSON.stringify(info).slice(0, 300) : '')); } };
console.log('Paged pull (cursor) — 10,000 doors');
const G = makeGas({ OWNER_ID: 'owner', OWNER_NAME: 'Test Owner', FIELD_EXPORTS_FOLDER_ID: 'f', FIELD_OWNER_PIN: '246810' });
fs.readdirSync(SRV).filter(f => /\.gs$/.test(f)).sort().forEach(f => G.load(path.join(SRV, f)));
G.ctx.fieldSetup();
const ctx = G.ctx, tab = n => G.books[G.store.FIELD_DB_SHEET_ID]._sheets[n]._rows;
const post = b => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());
const NOW = Date.now(), ISO = ms => new Date(ms).toISOString(), N = 10000;
const sess = (rep, role) => { const tok = 'tok-' + rep + '-' + 'z'.repeat(40); tab('Sessions').push([ctx.faSha_(tok), rep, NOW + 20 * 864e5, ISO(NOW)]); return tok; };
tab('Roster').push(['mgr-1', 'Mgr 1', 'Manager', 'T', '*', '#2f80ed', 'x', true, ISO(NOW - 864e6), '', 1, '']);
tab('Roster').push(['rep-1', 'Rep 1', 'Agent', 'T', '*', '#00a3a3', 'x', true, ISO(NOW - 864e6), '', 1, '']);
const tokens = { owner: sess('owner'), mgr: sess('mgr-1'), rep: sess('rep-1') };
for (let i = 0; i < N; i++) {                                                           // 400 doors share each updated_at: page edges fall inside a same-timestamp group
  const id = 'DL-' + String(i).padStart(16, '0'), upd = ISO(NOW - 3 * 36e5 + Math.floor(i / 400) * 1000), rep = i % 5 === 0 ? 'rep-1' : 'rep-' + (2 + i % 4);
  tab('Leads').push([id, 'Demo', upd, JSON.stringify({ lead_id: id, campaign: 'Demo', address: i + ' TEST ST', lat: 43 + i / 1e5, lng: -70 - i / 1e5, status_code: 'NEW', assigned_rep_email: rep, updated_at: upd })]);
}
// the phone's loop (app/core/OfflineSync.js): send since + cursor, advance since only when a pull ends without `more`
function pull(tok, st, extra) {
  const got = new Map(), pages = []; let guard = 0;
  for (;;) {
    const j = post(Object.assign({ action: 'sync', session: tok, since: st.since, cursor: st.cursor || '', day_start: ISO(NOW - 864e5), events: [], want: [] }, extra || {}));
    if (!j.ok) throw new Error(JSON.stringify(j)); pages.push(j.leads.length); j.leads.forEach(o => got.set(o.lead_id, o));
    if (j.more && j.cursor) { st.cursor = j.cursor; st.pull_ts = st.pull_ts || j.server_ts; if (++guard > 50) throw new Error('paging loop'); continue; }
    st.since = st.pull_ts || j.server_ts; st.cursor = ''; st.pull_ts = ''; return { got, pages };
  }
}
for (const who of ['owner', 'mgr']) {
  const st = { since: '', cursor: '' }, r = pull(tokens[who], st);
  ok(r.got.size === N, who + ': a ' + N + '-door first pull returns every door (' + r.pages.length + ' pages: ' + r.pages.join('+') + ')', r.got.size);
  ok(r.pages.length >= 4 && r.pages.every(n => n <= 3000) && st.cursor === '' && st.since !== '', who + ': pages are capped at 3,000, the cursor clears and since advances only at the end');
  const again = pull(tokens[who], st);
  ok(again.got.size === 0 && again.pages.length === 1, who + ': an immediate second pull is empty (one request)');
}
{ const st = { since: '', cursor: '' }, r = pull(tokens.rep, st), mine = Array.from(r.got.values());
  ok(r.got.size === N / 5 && mine.every(o => o.assigned_rep_email === 'rep-1'), 'agent: only the 2,000 doors assigned to rep-1, nothing else', r.got.size); }
// no page is skipped even when the first request's cursor never advances `since`: a lead edited between pages is returned again by the next pull
{ const st = { since: '', cursor: '' }, first = post({ action: 'sync', session: tokens.owner, since: '', day_start: ISO(NOW - 864e5), events: [], want: [] });
  ok(first.more === true && typeof first.cursor === 'string' && first.leads.length === 3000, 'first page: 3,000 doors, more:true and a cursor');
  const mid = 'DL-' + String(9999).padStart(16, '0');                                // edit a late door while the phone is between pages
  const row = tab('Leads').find(r => r[0] === mid); const o = JSON.parse(row[3]); o.status_code = 'NI'; row[2] = ISO(Date.now() + 5); row[3] = JSON.stringify(Object.assign(o, { updated_at: row[2] }));
  st.cursor = first.cursor; st.pull_ts = first.server_ts; const rest = pull(tokens.owner, st);
  const ids = new Set(first.leads.map(x => x.lead_id)); rest.got.forEach((v, k) => ids.add(k));
  ok(ids.size === N, 'finishing the pull after the first page still yields all doors', ids.size);
  const next = pull(tokens.owner, st);
  ok(next.got.size === 1 && next.got.has(mid) && next.got.get(mid).status_code === 'NI', 'the door edited between pages arrives in the next pull (since = first page time)', Array.from(next.got.keys())); }
console.log('\n' + (fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
