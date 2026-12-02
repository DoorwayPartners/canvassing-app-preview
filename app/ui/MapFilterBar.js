// Canvassing App 3.2 — MapFilterBar: one-tap quick filters on the map (Status ▾ · Rep ▾ · Pack ▾ · ✕) with live counts, driving the same predicate as the
// Filters drawer (DF.filters), plus a persistent compact legend box (#map-legend): a count per status of the doors on the map, tap a row to show only that
// status, "+N more" to expand, and keys for the pack outlines / competitor-fiber layers when they are on.
(function () {
  'use strict';
  const DF = window.DF;
  if (!DF) return;
  const $ = s => DF.$(s);
  let open = '', expanded = false, renderT = null;
  const F = () => DF.filters.state;
  // count rows for one dimension while ignoring that dimension's own filter (so the menu shows what you would get)
  function countsWithout(key, by) {
    const st = F(), keep = st[key], out = {};
    st[key] = key === 'pack' ? '' : null;
    try { DF.sync.all().forEach(r => { if (DF.filters.match(r)) { const k = by(r); out[k] = (out[k] || 0) + 1; } }); } finally { st[key] = keep; }
    return out;
  }
  const DIM = {
    status: { key: 'statuses', by: r => r.status_code, title: 'Status',
      opts: n => DF.sync.STATUS.map(s => ({ v: s.code, t: s.label, n: n[s.code] || 0, dot: 'dispo-' + s.code })).filter(o => o.n || (F().statuses && F().statuses.has(o.v))),
      on: v => !!(F().statuses && F().statuses.size === 1 && F().statuses.has(v)), pick: v => ({ statuses: v ? new Set([v]) : null }),
      text: () => { const s = F().statuses; return !s ? 'Status' : s.size === 1 ? (DF.sync.BY_CODE[Array.from(s)[0]] || {}).short || 'Status' : s.size + ' statuses'; } },
    rep: { key: 'users', by: r => DF.filters.repKey(r), title: 'Rep',
      opts: n => { const keys = new Set(Object.keys(n)); DF.roster.all().forEach(r => keys.add(r.id));
        return Array.from(keys).map(k => ({ v: k || '~', t: k ? DF.roster.name(k) : 'Unassigned', n: n[k] || 0, dot: 'rc-' + (k || 'none').replace(/[^a-z0-9-]/gi, '') })).filter(o => o.n).sort((a, b) => b.n - a.n); },
      on: v => !!(F().users && F().users.size === 1 && F().users.has(v === '~' ? '' : v)), pick: v => ({ users: v ? new Set([v === '~' ? '' : v]) : null }),   // '~' = Unassigned
      text: () => { const u = F().users; return !u ? 'Rep' : u.size === 1 ? DF.firstName(Array.from(u)[0]) || 'Unassigned' : u.size + ' reps'; } },
    pack: { key: 'pack', by: r => r.pack_id || '(none)', title: 'Pack',
      opts: n => Object.keys(n).sort().map(k => ({ v: k, t: k === '(none)' ? 'No pack' : (window.CA_MAPGEO ? window.CA_MAPGEO.packLabel(k) + ' · ' : '') + k, n: n[k] })),
      on: v => F().pack === v, pick: v => ({ pack: v || '' }), text: () => F().pack ? (window.CA_MAPGEO ? window.CA_MAPGEO.packLabel(F().pack) : F().pack) : 'Pack' }
  };
  const activeDim = d => d === 'status' ? !!F().statuses : d === 'rep' ? !!F().users : !!F().pack;
  function paintBar() {
    Object.keys(DIM).forEach(d => { const b = $('#qf-' + d); if (!b) return; b.textContent = DIM[d].text() + ' ▾'; b.classList.toggle('on', activeDim(d)); b.setAttribute('aria-expanded', String(open === d)); });
    $('#qf-clear').hidden = !Object.keys(DIM).some(activeDim);
  }
  function menu(d) {
    const el = $('#qf-menu');
    if (!d || open === d) { open = ''; el.hidden = true; paintBar(); return; }
    open = d; const D = DIM[d], n = countsWithout(D.key, D.by), opts = D.opts(n), total = Object.keys(n).reduce((a, k) => a + n[k], 0);
    el.innerHTML = '<p class="qf-title">' + D.title + '</p><button type="button" class="qf-opt' + (activeDim(d) ? '' : ' on') + '" data-v="">All<b>' + total + '</b></button>' +
      opts.map(o => '<button type="button" class="qf-opt' + (D.on(o.v) ? ' on' : '') + '" data-v="' + DF.esc(o.v) + '"><i class="ml-dot ' + DF.esc(o.dot || '') + '"></i><span>' + DF.esc(o.t) + '</span><b>' + o.n + '</b></button>').join('');
    DF.$$('.qf-opt', el).forEach(b => b.addEventListener('click', () => { const v = b.dataset.v; DF.filters.set(DIM[d].pick(v)); open = ''; el.hidden = true; paintBar(); }));
    el.hidden = false; DF.ringCss && DF.ringCss(); paintBar();
  }
  // ---- compact legend box ----
  function legend() {
    const el = $('#map-legend'); if (!el) return;
    const n = {}; let total = 0;
    DF.sync.all().forEach(r => { if (DF.map.visible(r)) { n[r.status_code] = (n[r.status_code] || 0) + 1; total++; } });
    const rows = DF.sync.STATUS.filter(s => n[s.code]).sort((a, b) => n[b.code] - n[a.code]), cap = expanded ? rows.length : 4, L = DF.layers ? DF.layers.state : {};
    const packs = DF.layers ? DF.layers.packs().features.length / 2 : 0, comp = DF.layers ? DF.layers.competitor().features.length : 0;
    el.innerHTML = '<p class="ml-head"><span>Doors on map</span><b id="ml-total">' + total.toLocaleString() + '</b></p>' +
      rows.slice(0, cap).map(s => '<button type="button" class="ml-row' + (DIM.status.on(s.code) ? ' on' : '') + '" data-code="' + s.code + '"><i class="ml-dot dispo-' + s.code + '"></i><span>' + DF.esc(s.short) + '</span><b>' + n[s.code].toLocaleString() + '</b></button>').join('') +
      (rows.length > 4 ? '<button type="button" class="ml-more" id="ml-more">' + (expanded ? 'Less' : '+' + (rows.length - 4) + ' more') + '</button>' : '') +
      (L.pack && packs ? '<p class="ml-key"><i class="ml-pack"></i><span>Pack outline</span><b>' + packs + '</b></p>' : '') +
      (L.comp && comp ? '<p class="ml-key"><i class="ml-comp"></i><span>Comp. fiber</span></p>' : '');
    DF.$$('.ml-row', el).forEach(b => b.addEventListener('click', () => { DF.filters.set(DIM.status.pick(DIM.status.on(b.dataset.code) ? '' : b.dataset.code)); }));
    const more = $('#ml-more'); if (more) more.addEventListener('click', () => { expanded = !expanded; legend(); });
    el.hidden = !total && !F().statuses; DF.ringCss && DF.ringCss();
  }
  const soon = () => { clearTimeout(renderT); renderT = setTimeout(() => { legend(); paintBar(); }, 40); };
  function init() {
    Object.keys(DIM).forEach(d => { const b = $('#qf-' + d); if (b) b.addEventListener('click', e => { e.stopPropagation(); menu(d); }); });
    $('#qf-clear').addEventListener('click', () => { DF.filters.set({ statuses: null, users: null, pack: '' }); menu(''); });
    DF.bus.on('map:blank', () => menu(''));
    legend(); paintBar();
  }
  ['filters:changed', 'pins:changed', 'statuses:changed', 'auth:changed', 'roster:changed', 'map:ready', 'layers:changed', 'layers:data', 'dispo:queued'].forEach(ev => DF.bus.on(ev, soon));
  DF.bus.on('app:ready', init);
  DF.quickFilters = { menu, legend, paintBar, countsWithout, DIM, open: () => open };
})();
