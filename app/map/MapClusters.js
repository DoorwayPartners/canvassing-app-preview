// Canvassing App 3.2 — MapClusters: SalesRabbit-style count clusters (theme colour: map.cluster) from national through neighbourhood zoom ('62', '1K+', '2K+'; MapLibre's built-in
// Supercluster in a web worker, 40 px radius and clusterMaxZoom 15 in MapEngine, so overlapping pins merge at z15 and below), badges grow a little with the count, images drawn once per label and kept across zooms (no stutter).
// Clusters are not recomputed on the main thread or on every frame (no map 'render'/'move' hook); the worker updates on data changes and camera settle. No idle pin animations.
// Preview-only stress mode: ?stress=3000 adds 3,000 seeded FAKE doors (70 % around the turf, 30 % over other metros) without touching the phone's data.
// DF.perf.measure(fn) records requestAnimationFrame frame times while fn runs (FPS / jank numbers for tests/e2e/map_layers.js).
(function () {
  'use strict';
  const DF = window.DF, G = window.CA_MAPGEO;
  if (!DF || !DF.map || !G) return;
  const ICON = ['concat', 'clr-', G.CLUSTER_LABEL_EXPR];
  // v3.9.1: bubbles follow the theme's primary (orange in Turf Signal); shape, size and behaviour unchanged
  const brandColor = () => (getComputedStyle(document.documentElement).getPropertyValue('--map-cluster') || getComputedStyle(document.documentElement).getPropertyValue('--brand') || '').trim() || '#FF6B1A';
  const size = label => /K\+$/.test(label) ? 46 : label.length >= 3 ? 40 : 34;
  function icon(label) {
    const d = size(label) + 10, c = document.createElement('canvas'); c.width = c.height = d * 2; const x = c.getContext('2d'); x.scale(2, 2);
    const r = size(label) / 2 - 1.25, o = d / 2;
    x.save(); x.shadowColor = 'rgba(0,0,0,0.4)'; x.shadowBlur = 10; x.shadowOffsetY = 3; x.beginPath(); x.arc(o, o, r, 0, Math.PI * 2); x.fillStyle = brandColor(); x.fill(); x.restore();
    x.lineWidth = 2.5; x.strokeStyle = '#ffffff'; x.stroke();
    x.fillStyle = '#ffffff'; x.font = '700 ' + (label.length > 3 ? 12 : 14) + 'px Arial, Helvetica, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(label, o, o + 0.5);
    return x.getImageData(0, 0, d * 2, d * 2);
  }
  let bound = null;
  function style() {
    const m = DF.map.instance; if (!m || !m.getLayer('clusters')) return;
    m.setLayoutProperty('clusters', 'icon-image', ICON);
    if (bound !== m) { bound = m; m.on('styleimagemissing', e => { if (/^clr-/.test(e.id) && !m.hasImage(e.id)) m.addImage(e.id, icon(e.id.slice(4)), { pixelRatio: 2 }); }); }
  }
  DF.bus.on('map:layers', style);
  DF.bus.on('brand:change', () => { const m = DF.map.instance; if (m && m.listImages) m.listImages().filter(i => /^clr-/.test(i)).forEach(i => m.removeImage(i)); });

  // ---- stress mode (preview only): rows live in memory, are never saved or synced, and vanish on reload ----
  let rows = [], byId = new Map();
  const all = DF.sync.all, get = DF.sync.get;
  DF.sync.all = function () { const a = all.apply(this, arguments); return rows.length ? a.concat(rows) : a; };
  DF.sync.get = function (id) { return byId.get(id) || get.apply(this, arguments); };
  function stress(n) {
    if (DF.cfg.DEMO !== 'on') return 0;
    n = Math.max(0, Math.min(20000, Math.round(+n || 0)));
    const base = all.call(DF.sync), center = base.length ? G.centroid(base.map(r => [r.lng, r.lat])) : [-104.774, 39.611];
    const reps = [''].concat(DF.roster.all().filter(r => r.role === 'Agent').map(r => r.id));
    rows = n ? G.stressRows(n, center, { seed: 7, reps, codes: DF.sync.STATUS.map(s => s.code) }) : []; byId = new Map(rows.map(r => [r.lead_id, r]));
    DF.bus.emit('pins:changed', { all: true, stress: n });
    return rows.length;
  }
  const flag = +new URLSearchParams(location.search).get('stress') || 0;
  if (flag) DF.bus.on('app:ready', () => { const k = stress(flag); if (k) setTimeout(() => DF.toast('Stress test: ' + k.toLocaleString() + ' fake pins added (not saved)'), 600); });

  // ---- frame timing ----
  function measure(run) {
    const ts = []; let on = true;
    const tick = t => { ts.push(t); if (on) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    return Promise.resolve().then(run).then(() => { on = false; return G.frameStats(ts); });
  }
  DF.clusters = { ICON, icon, size, label: G.clusterLabel, stress, stressCount: () => rows.length };
  DF.perf = { measure };
})();
