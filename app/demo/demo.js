// Canvassing App 3.0 — PREVIEW ONLY (config DEMO = 'on', API_URL = 'demo'): answers the app's server calls in the browser by running the real server
// code (demo/server.bundle.js) on demo/gas_browser.js. First run seeds FAKE data only: 4 demo reps, 60 doors on public address points near Centennial CO (real rooftops from OpenStreetMap, fake
// residents, DEMO packs and LUIDs), and some earlier knocks so the leaderboard has rows. Me › Reset preview data starts over. Never calls any real server.
(function () {
  'use strict';
  const DF = window.DF;
  if (!DF || DF.cfg.DEMO !== 'on' || !window.CA_GAS || !window.CA_SERVER_FACTORY || !window.CA_DEMO_DOORS) return;
  // Seed version: a phone that already holds an older fake data set (the v3.0 lattice) wipes it once and starts clean.
  const SEED_V = '4';
  if (localStorage.getItem('ca_demo_seed') !== SEED_V) {
    const had = Object.keys(localStorage).some(k => /^(ca_demo_db|df\.(user|session|campaign))/.test(k));
    localStorage.clear(); localStorage.setItem('ca_demo_seed', SEED_V);
    if (had) { const done = () => location.reload(), q = indexedDB.deleteDatabase(DF.cfg.DB_NAME); q.onsuccess = q.onerror = q.onblocked = done; return; }
  }
  const PINS = { owner: '123456', 'manager-1': '333333', 'agent-1': '111111', 'agent-2': '222222' };
  const ROSTER = [
    { id: 'owner', name: 'Demo Owner', role: 'Owner', team: 'Leadership', campaigns: ['*'], color: '#2f80ed' },
    { id: 'manager-1', name: 'Morgan Manager', role: 'Manager', team: 'Team 1', campaigns: ['*'], color: '#9b51e0' },
    { id: 'agent-1', name: 'Avery Rep', role: 'Agent', team: 'Team 1', campaigns: ['*'], color: '#00a3a3' },
    { id: 'agent-2', name: 'Blake Rep', role: 'Agent', team: 'Team 1', campaigns: ['*'], color: '#f2994a' }
  ];
  DF.cfg.ROSTER = ROSTER.map(r => Object.assign({}, r));          // the sign-in list before the first sync
  const gas = window.CA_GAS.makeGas({ OWNER_ID: 'owner', OWNER_NAME: 'Demo Owner', DB_NAME: 'Canvassing_App_DEMO', FIELD_EXPORTS_FOLDER_ID: 'demo-folder', FIELD_OWNER_PIN: PINS.owner });
  const S = window.CA_SERVER_FACTORY(gas.G);
  const post = b => JSON.parse(S.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());
  const ev = o => Object.assign({ event_id: 'E-' + crypto.randomUUID(), device_ts: new Date().toISOString(), org_id: DF.cfg.ORG_ID }, o);
  const normAddr = v => String(v || '').toUpperCase().replace(/[.,#]/g, ' ').replace(/\s+/g, ' ').trim();   // same id rule as core/OfflineSync.js
  const leadId = (a, apt, zip) => 'DL-' + DF.hash([normAddr(a), normAddr(apt), String(zip || '').trim()].join('|'));
  const login = id => post({ action: 'pin_login', rep_id: id, pin_hash: DF.hash(id + ':' + PINS[id]) });

  function seed() {
    S.fieldSetup();
    const own = login('owner');
    post({ session: own.session, events: [ev({ type: 'roster', roster: ROSTER.filter(r => r.id !== 'owner').map(r => Object.assign({}, r, { pin: DF.hash(r.id + ':' + PINS[r.id]), pin_digits: 6, pin_set_at: new Date().toISOString(), updated_at: new Date().toISOString() })) })] });
    const first = ['Alex', 'Jamie', 'Riley', 'Quinn', 'Taylor', 'Jordan', 'Casey', 'Morgan', 'Drew', 'Sky'];
    const doors = [];                                                                       // v3.1: PUBLIC address points on real rooftops (demo/doors.js); names, phones, emails are fake
    const streets = [];                                                                      // v3.2: packs are geographic: one pack per street (P1 Yampa, P2 Alamo, P3 Walden), so every pack outline is one contiguous area and none overlap
    window.CA_DEMO_DOORS.rows.forEach((d, i) => {
      if (!streets.includes(d[3])) streets.push(d[3]);
      const pack = 'DEMO-PACK-' + Math.min(3, streets.indexOf(d[3]) + 1), address = d[2] + ' ' + d[3], zip = d[4];
      doors.push({ lead_id: leadId(address, '', zip), address, city: window.CA_DEMO_DOORS.city, state: window.CA_DEMO_DOORS.state, zip,
        lat: d[0], lng: d[1], status_code: (window.CA_DEMO_STATUSES || {})[i] || 'NEW', first_name: first[i % 10], last_name: 'Sample',
        phone: '303-555-' + String(1000 + i), assigned_rep_email: i < 30 ? 'agent-1' : i < 50 ? 'agent-2' : '', pack_id: pack, luid: 'DEMO' + String(i + 1).padStart(6, '0'), campaign: 'Leads', created_at: new Date(Date.now() - 6 * 864e5).toISOString() });
    });
    post({ session: own.session, events: doors.map(d => ev({ type: 'upsert', lead_id: d.lead_id, campaign: 'Leads', patch: d, source: 'csv' })) });
    // earlier knocks: Blake today + earlier this week, Avery yesterday-ish, so Today and This week differ
    const now = Date.now(), week = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); })(), at = ms => new Date(Math.min(day - 6e4, Math.max(week + 36e5, now - ms))).toISOString();   // earlier this week (before today when possible)
    const day = new Date().setHours(0, 0, 0, 0), today = k => new Date(day + (now - day) * (k + 1) / 6).toISOString();   // inside today, even just after midnight
    const b = login('agent-2'), plan = [['NH1', 3], ['NI', 2], ['GB', 4], ['SOLD', 5], ['NH1', 1], ['APPT', 2], ['NI', 6], ['NH2', 7]];
    post({ session: b.session, events: plan.map((p, k) => ev({ type: 'status', lead_id: doors[30 + k].lead_id, campaign: 'Leads', from: 'NEW', to: p[0], patch: { status_code: p[0] }, source: 'tap',
      device_ts: k < 4 ? today(k) : at((k - 2) * 864e5) })) });
    const a = login('agent-1');
    post({ session: a.session, events: ['NI', 'SOLD', 'NH1'].map((to, k) => ev({ type: 'status', lead_id: doors[20 + k].lead_id, campaign: 'Leads', from: 'NEW', to, patch: { status_code: to }, source: 'tap', device_ts: at(864e5 + k * 6e5) })) });
    gas.save();
  }
  if (gas.fresh || !gas.G.PropertiesService.getScriptProperties().getProperty('FIELD_DB_SHEET_ID')) seed();

  const real = window.fetch.bind(window);
  const isDemo = u => /^(\.\/)?demo(\?|$)/.test(String(u)) || String(u).startsWith(location.origin + location.pathname.replace(/[^/]*$/, '') + 'demo');
  window.fetch = async function (u, o) {
    const url = typeof u === 'string' ? u : u && u.url;
    if (!isDemo(url)) return real(u, o);
    await new Promise(r => setTimeout(r, 120));                  // a little network feel
    let out;
    try {
      if (o && o.method === 'POST') out = S.doPost({ postData: { contents: String(o.body || '{}') } }).getContent();
      else { const q = {}; new URL(url, location.href).searchParams.forEach((v, k) => { q[k] = v; }); out = S.doGet({ parameter: q }).getContent(); }
    } catch (e) { out = JSON.stringify({ ok: false, error: 'server: ' + (e.message || e) }); console.error('[demo server]', e); }
    gas.save();
    return new Response(out, { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  async function reset() {
    gas.reset(); localStorage.clear();
    try { await new Promise(r => { const q = indexedDB.deleteDatabase(DF.cfg.DB_NAME); q.onsuccess = q.onerror = q.onblocked = r; }); } catch (e) { /* ignore */ }
    location.reload();
  }
  DF.demo = { PINS, ROSTER, reset, post, server: S, props: gas.G.PropertiesService.getScriptProperties(), flushWebhooks: () => S.cdFlushWebhooks && S.cdFlushWebhooks() };
  document.addEventListener('DOMContentLoaded', () => {
    const foot = DF.$('.signin-foot');
    if (foot) { const p = document.createElement('p'); p.className = 'demo-hint'; p.textContent = 'Preview with fake data. PINs: Demo Owner 123456 · Morgan Manager 333333 · Avery Rep 111111 · Blake Rep 222222'; foot.after(p); }
  });
})();
