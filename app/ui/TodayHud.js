// Turf Signal 3.9 — "My Today" HUD on the map. A pill (Active Territory: <zip> • N% Knocked) opens a card with Contacts, Closes / Upgrades, the daily benchmark and the
// latest signal. Uses data the app already has (leaderboard totals for today, the leads on this phone, this phone's events). Only brands with `hud: true` show it.
(function () {
  'use strict';
  const DF = window.DF, $ = s => DF.$(s);
  const mine = () => { const d = DF.board && DF.board.data('today'); return (d && d.rows.find(r => r.rep === DF.auth.id)) || { doors: 0, contacts: 0, sales: 0 }; };
  function territory() {
    const rows = DF.sync.all().filter(r => r.zip), by = {};
    rows.forEach(r => { const o = by[r.zip] = by[r.zip] || { n: 0, k: 0 }; o.n++; if (DF.sync.knock(r.status_code)) o.k++; });
    const top = Object.keys(by).sort((a, b) => by[b].n - by[a].n)[0];
    return top ? { zip: top, pct: Math.round(100 * by[top].k / by[top].n) } : null;
  }
  function latest() {
    const from = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
    const e = DF.sync.events().filter(x => x.type === 'status' && x.rep === DF.auth.id && x.device_ts >= from && !x.undo_of).sort((a, b) => a.device_ts < b.device_ts ? 1 : -1)[0];
    if (!e) return 'Nothing logged yet today';
    const r = DF.sync.get(e.lead_id) || {}, st = DF.sync.BY_CODE[e.to] || { short: e.to };
    return st.short + (r.address ? ' · ' + r.address : '');
  }
  function render() {
    const m = mine(), t = territory(), goal = Math.max(1, Number(DF.cfg.DAILY_GOAL) || 2);
    $('#hud-pill-text').textContent = t ? 'Active Territory: ' + t.zip + ' • ' + t.pct + '% Knocked' : 'My Today';
    $('#hud-contacts').textContent = m.contacts; $('#hud-closes').textContent = m.sales;
    $('#hud-bench-text').textContent = 'Optional Target: ' + goal + '-a-day · ' + Math.min(m.sales, goal) + ' / ' + goal;
    const bar = $('#hud-bench'); bar.max = goal; bar.value = Math.min(m.sales, goal);
    $('#hud-signal').textContent = latest();
  }
  function open(on) { const c = $('#hud-card'); c.hidden = !on; $('#hud-pill').setAttribute('aria-expanded', String(on)); if (on) render(); }
  function init() {
    if (!$('#hud-pill')) return;
    $('#hud-pill').addEventListener('click', () => open($('#hud-card').hidden));
    $('#hud-close').addEventListener('click', () => open(false));
    ['pins:changed', 'lb:changed', 'dispo:queued', 'auth:changed'].forEach(ev => DF.bus.on(ev, render));
    render();
  }
  DF.todayHud = { init, render, open, mine, territory };
})();
