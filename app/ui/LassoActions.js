// Canvassing App 3.2 — LassoActions: the bulk-actions sheet that opens after a lasso (managers). Count + a per-status breakdown, then five actions:
// Assign · Change Status · Create Route (an ORDERED walk list, nearest-door-first with a 2-opt tidy) · Create Lead (a new door at the middle of the loop,
// address from the reverse geocoder) · Delete (always behind a confirm dialog; preview data only). The doors come from the DATA (DF.sync via MapTools.pointsIn),
// never from the markers the map happens to be drawing, so doors hidden inside a cluster at low zoom are selected too.
(function () {
  'use strict';
  const DF = window.DF, $ = s => DF.$(s);
  let ids = [], poly = null, pane = '', route = [];
  const leads = () => ids.map(DF.sync.get).filter(r => r && !r._deleted);
  const st = c => DF.sync.BY_CODE[c] || { label: c, short: c, icon: '?', color: '#888' };
  const hav = (a, b) => DF.card.haversine(a, b);
  const pt = r => [r.lng, r.lat];

  // ---- breakdown: one row per status present, in status-set order, with its count + a share bar ----
  function breakdown(list) {
    const n = {}; list.forEach(r => { n[r.status_code] = (n[r.status_code] || 0) + 1; });
    const order = DF.sync.STATUS.map(s => s.code).concat(Object.keys(n).filter(c => !DF.sync.BY_CODE[c]));
    return order.filter(c => n[c]).map(c => ({ code: c, n: n[c], label: st(c).label, icon: st(c).icon }));
  }
  const reps = list => { const n = {}; list.forEach(r => { const k = DF.filters.repKey(r) || ''; n[k] = (n[k] || 0) + 1; }); return Object.keys(n).map(k => ({ k, n: n[k] })); };

  // ---- route: nearest-neighbour from the start point, then a 2-opt pass so the walk has no crossings; returns the ordered rows ----
  function order(rows, from) {
    if (rows.length < 3) return rows.slice();
    const pool = rows.slice(), out = []; let here = from;
    while (pool.length) { let b = 0, bd = Infinity; pool.forEach((r, i) => { const d = hav(here, pt(r)); if (d < bd) { bd = d; b = i; } }); here = pt(pool[b]); out.push(pool.splice(b, 1)[0]); }
    const d = (a, b) => hav(pt(a), pt(b));
    for (let pass = 0, improved = true; improved && pass < 8; pass++) {
      improved = false;
      for (let i = 0; i < out.length - 2; i++) for (let j = i + 2; j < out.length; j++) {
        const a = out[i], b = out[i + 1], c = out[j], e = out[j + 1];
        if (d(a, c) + (e ? d(b, e) : 0) < d(a, b) + (e ? d(c, e) : 0) - 0.5) { out.splice(i + 1, j - i, ...out.slice(i + 1, j + 1).reverse()); improved = true; }
      }
    }
    return out;
  }
  const length = rows => rows.reduce((s, r, i) => s + (i ? hav(pt(rows[i - 1]), pt(r)) : 0), 0);
  const ll = r => r.lat + ',' + r.lng;
  function legs(rows) {
    const out = [];
    for (let i = 0; i < rows.length; i += 10) { const leg = rows.slice(i, i + 10);
      out.push('https://www.google.com/maps/dir/?api=1&travelmode=walking' + (i ? '&origin=' + encodeURIComponent(ll(rows[i - 1])) : '') + '&destination=' + encodeURIComponent(ll(leg[leg.length - 1])) +
        (leg.length > 1 ? '&waypoints=' + encodeURIComponent(leg.slice(0, -1).map(ll).join('|')) : '')); }
    return out;
  }
  async function startPoint() {
    let fix = null; try { fix = await DF.tools.locateOnce(30000, true); } catch (e) { fix = null; }
    if (fix && fix.ll) return fix.ll;
    const p = poly && poly[0] ? poly[0] : pt(leads()[0]);                   // no GPS: start at the door nearest where the loop was started
    return pt(leads().map(r => ({ r, d: hav(p, pt(r)) })).sort((a, b) => a.d - b.d)[0].r);
  }
  async function createRoute() {
    const rows = leads(); if (!rows.length) return null;
    route = order(rows, await startPoint()).slice(0, 200);
    DF.map.setRoute(route.slice(0, 99).map(pt)); $('#route-clear').hidden = false;
    const L = legs(route), mi = length(route) / 1609.34;
    $('#bk-panel').innerHTML = '<h4>Walk list · ' + route.length + ' doors · ' + mi.toFixed(2) + ' mi</h4><div class="legs">' + L.map((u, i) => '<a class="btn" target="_blank" rel="noopener" href="' + DF.esc(u) + '">Directions' +
      (L.length > 1 ? ' · ' + (i * 10 + 1) + '–' + Math.min(route.length, i * 10 + 10) : '') + '</a>').join('') + '</div><ol class="stops" id="bk-stops">' +
      route.map(r => '<li data-id="' + DF.esc(r.lead_id) + '"><b>' + DF.esc(r.address + (r.apt ? ' ' + r.apt : '')) + '</b> <span class="status-chip chip-' + r.status_code + '">' + DF.esc(st(r.status_code).short) + '</span></li>').join('') + '</ol>';
    DF.ringCss(); toggle('route', true);
    return { ids: route.map(r => r.lead_id), miles: mi };
  }
  // ---- create lead: a new door in the middle of the loop (the reverse geocoder names it) ----
  async function createLead() {
    const p = poly && poly.length > 2 ? poly : null; if (!p) return null;
    const c = [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
    const id = await DF.tools.createPinAt({ lng: c[0], lat: c[1] }, 'NEW', '', 'lasso');
    if (id) { DF.turflasso.clear(); close(); DF.toast('Lead created in the loop'); }
    return id;
  }
  // ---- assign / change status / delete ----
  function assign() {
    const rep = $('#bk-rep').value, list = leads().filter(r => (r.assigned_rep_email || '') !== rep);
    list.forEach(r => { DF.sync.mutate(r.lead_id, { assigned_rep_email: rep }, 'assign', { source: 'lasso' }); DF.map.setRing(r.lead_id); });
    DF.map.refresh(); DF.sync.flush(); DF.toast(list.length + ' doors → ' + (rep ? DF.roster.name(rep) : 'unassigned')); done(); return list.length;
  }
  function changeStatus() {
    const code = $('#bk-status').value, todo = leads().filter(r => r.status_code !== code);
    const n = todo.map(r => DF.card.dispose(r.lead_id, code, { source: 'bulk' })).filter(Boolean).length;
    DF.toast(n + ' doors → ' + st(code).label + (n < todo.length ? ' (' + (todo.length - n) + ' locked, skipped)' : '')); done(); return n;
  }
  function askDelete() { const n = leads().length; $('#bk-confirm-text').textContent = 'Delete ' + n + ' door' + (n === 1 ? '' : 's') + '? Preview data only: doors stay in the history.'; DF.openModal('bk-confirm'); }
  function doDelete() { const n = DF.sync.removeMany(ids, 'lasso').length; DF.closeModal('bk-confirm'); DF.map.refresh(); DF.toast(n + ' doors deleted (kept in history)'); done(); return n; }

  function paneHtml(p) {
    if (p === 'assign') return '<label><span>Assign to</span><select id="bk-rep"><option value="">Unassigned</option>' + DF.roster.all().map(r => '<option value="' + DF.esc(r.id) + '">' + DF.esc(r.name) + ' (' + DF.esc(r.role) + ')</option>').join('') + '</select></label><button type="button" class="btn primary wide" id="bk-assign-go">Assign ' + leads().length + ' doors</button>';
    if (p === 'status') {
      const S = DF.statusSet, grp = (label, codes) => '<optgroup label="' + DF.esc(label) + '">' + codes.filter(c => DF.sync.BY_CODE[c]).map(c => '<option value="' + c + '">' + DF.esc(st(c).label) + '</option>').join('') + '</optgroup>';
      return '<label><span>New status</span><select id="bk-status">' + grp('Top outcomes', S.TOP.map(c => c === 'NH' ? 'NH1' : c)) + S.GROUPS.map(g => grp(g.label, g.codes)).join('') + '</select></label><button type="button" class="btn primary wide" id="bk-status-go">Change status</button>';
    }
    return '';
  }
  function toggle(p, keep) {
    pane = !keep && pane === p ? '' : p;
    DF.$$('#bk-actions .bk-act').forEach(b => { b.classList.toggle('on', b.dataset.act === pane); b.setAttribute('aria-pressed', String(b.dataset.act === pane)); });
    if (p === 'assign' || p === 'status') { $('#bk-panel').innerHTML = pane ? paneHtml(p) : ''; const go = $('#bk-assign-go') || $('#bk-status-go'); if (go) go.addEventListener('click', p === 'assign' ? assign : changeStatus); }
    if (!pane) $('#bk-panel').innerHTML = '';
  }
  function render() {
    const L = leads(), b = breakdown(L), top = Math.max.apply(null, b.map(x => x.n).concat([1]));
    $('#bk-title').textContent = L.length + ' door' + (L.length === 1 ? '' : 's') + ' selected';
    $('#bk-reps').textContent = reps(L).map(x => (x.k ? DF.roster.name(x.k) : 'Unassigned') + ' ' + x.n).join(' · ');
    $('#bk-break').innerHTML = b.map(x => '<li class="bk-row dispo-' + x.code + '"><i>' + DF.esc(x.icon) + '</i><b>' + DF.esc(x.label) + '</b><progress max="' + top + '" value="' + x.n + '"></progress><span>' + x.n + '</span></li>').join('');
    DF.ringCss();
  }
  function open(list, shape) {
    ids = list.slice(); poly = shape || null; pane = ''; route = [];
    $('#bk-panel').innerHTML = ''; DF.$$('#bk-actions .bk-act').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
    render(); DF.openModal('bulk-sheet'); DF.bus.emit('lasso:open', poly);
    return ids;
  }
  function close() { DF.closeModal('bulk-sheet'); DF.closeModal('bk-confirm'); ids = []; poly = null; pane = ''; }
  function done() { DF.turflasso.clear(); close(); }
  function init() {
    DF.$$('#bk-actions .bk-act').forEach(b => b.addEventListener('click', () => { const a = b.dataset.act;
      if (a === 'route') createRoute(); else if (a === 'lead') createLead(); else if (a === 'delete') askDelete(); else toggle(a); }));
    $('#bk-close').addEventListener('click', () => { DF.turflasso.clear(); close(); });
    $('#bk-confirm-yes').addEventListener('click', doDelete); $('#bk-confirm-no').addEventListener('click', () => DF.closeModal('bk-confirm'));
  }
  DF.bulk = { init, open, close, render, breakdown, order, length, createRoute, createLead, assign, changeStatus, askDelete, doDelete, ids: () => ids.slice(), route: () => route.map(r => r.lead_id) };
})();
