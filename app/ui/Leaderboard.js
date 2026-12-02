// Canvassing App 3.0 — Leaderboard: Today | This week. Rep · Doors · Contacts · Sales, sorted by Sales then Doors, your row highlighted, team total.
// Source = the server's totals for every rep (sync reply `lb`), so a rep's phone shows the whole team. With no server (or before the first sync)
// it falls back to the events on this phone and says so. Doors = one per door per day from a field tap; bulk changes and undone taps don't count.
(function () {
  'use strict';
  const DF = window.DF;
  const $ = s => DF.$(s);
  let range = 'today';
  function local(rg) {
    const from = rg === 'week' ? DF.sync.weekStart() : new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
    const evs = DF.sync.events(), undone = new Set(evs.filter(e => e.undo_of).map(e => e.undo_of)), by = {}, seen = new Set();
    evs.forEach(e => {
      if (e.type !== 'status' || e.source === 'bulk' || undone.has(e.event_id) || e.device_ts < from || !DF.sync.knock(e.to)) return;
      const o = by[e.rep] = by[e.rep] || { rep: e.rep, doors: 0, contacts: 0, sales: 0 }, k = e.rep + '|' + e.lead_id + '|' + e.device_ts.slice(0, 10);
      if (!seen.has(k)) { seen.add(k); o.doors++; }
      if (DF.sync.contact(e.to) && !seen.has(k + 'c')) { seen.add(k + 'c'); o.contacts++; }
      if (e.to === 'SOLD' && !seen.has(k + 's')) { seen.add(k + 's'); o.sales++; }
    });
    return Object.values(by).sort((a, b) => b.sales - a.sales || b.doors - a.doors);
  }
  function data(rg) {
    const lb = DF.sync.meta('lb'), fresh = lb && lb.at && Date.now() - Date.parse(lb.at) < 6 * 36e5 && new Date(lb.at).toDateString() === new Date().toDateString();
    return fresh && Array.isArray(lb[rg]) ? { rows: lb[rg], src: 'server', at: lb.at } : { rows: local(rg), src: 'phone', at: '' };
  }
  function ago(iso) { const m = Math.round((Date.now() - Date.parse(iso)) / 6e4); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; }
  function render() {
    const d = data(range), rows = d.rows, tot = rows.reduce((t, r) => ({ doors: t.doors + r.doors, contacts: t.contacts + r.contacts, sales: t.sales + r.sales }), { doors: 0, contacts: 0, sales: 0 });
    DF.$$('.lb-seg button').forEach(b => b.classList.toggle('on', b.dataset.lb === range));
    $('#lb-body').innerHTML = rows.map((r, i) => '<tr class="' + (r.rep === DF.auth.id ? 'lb-me' : '') + '"><td><span class="rank">' + (i + 1) + '</span></td><td><i class="dot rc-' + DF.esc(DF.roster.get(r.rep) ? r.rep : 'none') + '"></i>' +
      DF.esc(DF.roster.name(r.rep)) + (r.rep === DF.auth.id ? '<small class="you">you</small>' : '') + '</td><td>' + r.doors + '</td><td>' + r.contacts + '</td><td><b>' + r.sales + '</b></td></tr>').join('') ||
      '<tr><td colspan="5" class="empty">No doors knocked ' + (range === 'week' ? 'this week' : 'today') + ' yet</td></tr>';
    $('#lb-foot').innerHTML = rows.length ? '<tr><td></td><td>Team</td><td>' + tot.doors + '</td><td>' + tot.contacts + '</td><td><b>' + tot.sales + '</b></td></tr>' : '';
    $('#lb-at').textContent = d.src === 'server' ? 'Everyone · updated ' + ago(d.at) : 'This phone only (not synced yet)';
    if (DF.ringCss) DF.ringCss();
    return { range, src: d.src, rows };
  }
  function init() {
    DF.$$('.lb-seg button').forEach(b => b.addEventListener('click', () => { range = b.dataset.lb; render(); }));
    DF.bus.on('tab:changed', t => { if (t === 'board') { render(); DF.sync.flush().then(() => { if (DF.currentTab === 'board') render(); }); } });
    ['lb:changed', 'dispo:queued'].forEach(ev => DF.bus.on(ev, () => { if (DF.currentTab === 'board') render(); }));
  }
  DF.board = { init, render, local, data, setRange: r => { range = r; } };
})();
