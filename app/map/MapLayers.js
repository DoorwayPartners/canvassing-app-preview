// Canvassing App 3.2 — MapLayers: the Layers sheet (#basemap-menu): Hybrid / Satellite / Street (+ Google Hybrid opt-in) and 5 overlay toggles (in Settings) saved per phone;
// v3.4: Pack outlines and Competitor fiber are 'Area overlays (optional)': OFF by default, own Settings section:
// House numbers, Building outlines, State & county lines (OpenFreeMap vector boundaries), Pack outlines (teal hull + buffer + P-labels, like the old pack maps)
// and Competitor fiber (canvas-hatched area; the preview draws a DEMO area). Also the fast zoom-out fix: neutral background under the imagery (never a
// black / white void). Raster fade is 0 ms so tile loads do not keep the GPU compositing. Overlays sit under the pins and are re-added after every basemap swap ('map:layers').
(function () {
  'use strict';
  const DF = window.DF, G = window.CA_MAPGEO;
  if (!DF || !DF.map || !G) return;
  const DEF = { hn: true, bld: true, adm: true, pack: false, comp: false };   // area overlays (packs, competitor fiber) are opt-in: off until switched on in Settings
  const L = Object.assign({}, DEF, DF.store.get('layers', {}));
  if (DF.store.get('layers_v', 0) < 2) { L.pack = false; L.comp = false; DF.store.set('layers', L); DF.store.set('layers_v', 2); }   // one-time: phones that saved the old all-on default also start with the two area overlays off (hn / bld / adm untouched)
  const TEAL = '#0f9d9a', COMP = '#f97316', BG = '#d9ddd6';
  const GROUPS = { hn: ['ov-housenumbers', 'hy-housenumbers'], bld: ['ov-buildings'], adm: ['ov-adm-county', 'ov-adm-state-case', 'ov-adm-state'],
    pack: ['ov-pack-fill', 'ov-pack-line', 'ov-pack-label'], comp: ['ov-comp-fill', 'ov-comp-line'] };
  const SRC_LAYER = { hn: 'housenumber', adm: 'boundary' };            // the Street style's own layers follow the same toggles
  let extra = { hn: [], adm: [] }, packs = { type: 'FeatureCollection', features: [] }, comp = { type: 'FeatureCollection', features: [] }, compSet = null, packT = null;
  ['ov-packs', 'ov-comp', 'ov-omt'].forEach(k => { if (DF.map.APP_SRC) DF.map.APP_SRC[k] = 1; });   // never mistaken for the basemap by the tile watchdog
  const M = () => DF.map.instance;

  // ---- canvas images (no fonts: work offline) ----
  function img(w, h, draw) { const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; const x = c.getContext('2d'); x.scale(2, 2); draw(x); return x.getImageData(0, 0, w * 2, h * 2); }
  const hatch = () => img(12, 12, x => { x.fillStyle = 'rgba(249,115,22,0.16)'; x.fillRect(0, 0, 12, 12); x.strokeStyle = 'rgba(234,88,12,0.85)'; x.lineWidth = 1.6;
    x.beginPath(); x.moveTo(-3, 3); x.lineTo(3, -3); x.moveTo(0, 12); x.lineTo(12, 0); x.moveTo(9, 15); x.lineTo(15, 9); x.stroke(); });
  function packIcon(label) {
    const w = Math.max(30, 12 + label.length * 9);
    return img(w, 22, x => { x.fillStyle = TEAL; x.strokeStyle = '#ffffff'; x.lineWidth = 2; const r = 6;
      x.beginPath(); x.moveTo(r + 1, 1); x.arcTo(w - 1, 1, w - 1, 21, r); x.arcTo(w - 1, 21, 1, 21, r); x.arcTo(1, 21, 1, 1, r); x.arcTo(1, 1, w - 1, 1, r); x.closePath(); x.fill(); x.stroke();
      x.fillStyle = '#ffffff'; x.font = '700 12px Arial, Helvetica, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(label, w / 2, 11.5); });
  }
  function images(m) {
    if (!m.hasImage('ov-hatch')) m.addImage('ov-hatch', hatch(), { pixelRatio: 2 });
    packs.features.forEach(f => { const id = 'pk-' + f.properties.label; if (!m.hasImage(id)) m.addImage(id, packIcon(f.properties.label), { pixelRatio: 2 }); });
  }

  // ---- data: pack outlines from the doors this user may see (not the quick filters: a pack keeps its shape) ----
  function computePacks() {
    const by = {}, mine = r => DF.isManager() || (DF.filters && DF.filters.repKey(r) === DF.auth.id);
    DF.sync.all().forEach(r => { if (r.pack_id && !r.stress && mine(r) && isFinite(r.lat) && isFinite(r.lng)) (by[r.pack_id] = by[r.pack_id] || []).push(r); });
    const f = [];
    Object.keys(by).sort().forEach(id => { const rs = by[id], pts = rs.map(r => [r.lng, r.lat]), ring = G.packRing(pts, 8), label = G.packLabel(id);
      const props = { pack: id, label, n: rs.length, done: rs.filter(r => r.status_code !== 'NEW').length };
      f.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: props },
        { type: 'Feature', geometry: { type: 'Point', coordinates: G.centroid(pts) }, properties: props }); });
    packs = { type: 'FeatureCollection', features: f };
    if (!compSet && DF.cfg.DEMO === 'on') {                               // preview only: a made-up competitor-fiber area over the east end of the demo turf
      const east = DF.sync.all().filter(r => !r.stress && r.pack_id).sort((a, b) => b.lng - a.lng).slice(0, 10).map(r => [r.lng, r.lat]);
      comp = { type: 'FeatureCollection', features: east.length >= 3 ? [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [G.packRing(east, 28)] }, properties: { name: 'Competitor fiber (demo)' } }] : [] };
    }
  }
  function pushData() {
    const m = M(); if (!m) return; computePacks(); images(m);
    if (m.getSource('ov-packs')) m.getSource('ov-packs').setData(packs);
    if (m.getSource('ov-comp')) m.getSource('ov-comp').setData(comp);
    DF.bus.emit('layers:data', { packs: packs.features.length / 2, comp: comp.features.length });
  }

  // ---- overlays (under the pins; 'clusters' is MapEngine's first app layer) ----
  function vecSource(m) {
    const st = m.getStyle(), url = DF.cfg.TILES.vector, hit = Object.keys(st.sources).find(k => st.sources[k].type === 'vector' && st.sources[k].url === url);
    if (hit) return hit;
    if (!m.getSource('ov-omt')) m.addSource('ov-omt', { type: 'vector', url, attribution: DF.cfg.TILES.vectorAttr });
    return 'ov-omt';
  }
  function add(m, layer) { if (!m.getLayer(layer.id)) m.addLayer(layer, m.getLayer('clusters') ? 'clusters' : undefined); }
  function overlays() {
    const m = M(); if (!m || !m.getStyle()) return;
    const st = m.getStyle(), imagery = !!st.sources.imagery, t = DF.cfg.TILES, v = vecSource(m);
    // zoom-out fix: neutral ground under the imagery, so a fast zoom-out never shows a black / white void while tiles arrive (no raster cross-fade: it costs GPU time on every tile)
    if (imagery && !m.getLayer('ov-bg')) m.addLayer({ id: 'ov-bg', type: 'background', paint: { 'background-color': BG } }, 'imagery');
    st.layers.filter(l => l.type === 'raster').forEach(l => m.setPaintProperty(l.id, 'raster-fade-duration', 0));
    if (!m.getSource('ov-packs')) m.addSource('ov-packs', { type: 'geojson', data: packs });
    if (!m.getSource('ov-comp')) m.addSource('ov-comp', { type: 'geojson', data: comp });
    images(m);
    const line = imagery ? '#ffffff' : '#7a7f87', poly = ['==', ['geometry-type'], 'Polygon'];
    add(m, { id: 'ov-buildings', type: 'line', source: v, 'source-layer': 'building', minzoom: 15, paint: { 'line-color': line, 'line-opacity': imagery ? 0.6 : 0.8, 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 0.5, 19, 1.4] } });
    add(m, { id: 'ov-comp-fill', type: 'fill', source: 'ov-comp', paint: { 'fill-pattern': 'ov-hatch', 'fill-opacity': 0.9 } });
    add(m, { id: 'ov-comp-line', type: 'line', source: 'ov-comp', paint: { 'line-color': COMP, 'line-width': 2, 'line-dasharray': [2, 1.5] } });
    const admin = lv => ['all', ['==', ['get', 'admin_level'], lv], ['!=', ['get', 'maritime'], 1]];
    add(m, { id: 'ov-adm-county', type: 'line', source: v, 'source-layer': 'boundary', minzoom: 6, filter: admin(6),
      paint: { 'line-color': imagery ? '#ffffff' : '#8a8fa3', 'line-opacity': 0.75, 'line-dasharray': [3, 2], 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.6, 12, 1.4] } });
    add(m, { id: 'ov-adm-state-case', type: 'line', source: v, 'source-layer': 'boundary', minzoom: 2, filter: admin(4),
      paint: { 'line-color': '#000000', 'line-opacity': imagery ? 0.45 : 0.15, 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 2.2, 9, 4.5] } });
    add(m, { id: 'ov-adm-state', type: 'line', source: v, 'source-layer': 'boundary', minzoom: 2, filter: admin(4),
      paint: { 'line-color': imagery ? '#ffffff' : '#6b6f8a', 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.9, 9, 2.4] } });
    add(m, { id: 'ov-pack-fill', type: 'fill', source: 'ov-packs', filter: poly, minzoom: 9, paint: { 'fill-color': TEAL, 'fill-opacity': 0.1 } });
    add(m, { id: 'ov-pack-line', type: 'line', source: 'ov-packs', filter: poly, minzoom: 9, paint: { 'line-color': TEAL, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 17, 3] } });
    if (!m.getLayer('hy-housenumbers') && !st.layers.some(l => l['source-layer'] === 'housenumber'))
      add(m, { id: 'ov-housenumbers', type: 'symbol', source: v, 'source-layer': 'housenumber', minzoom: 17, layout: { 'text-field': ['get', 'housenumber'], 'text-font': [t.font], 'text-size': 10 },
        paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,0.8)', 'text-halo-width': 1.4 } });
    add(m, { id: 'ov-pack-label', type: 'symbol', source: 'ov-packs', filter: ['==', ['geometry-type'], 'Point'], minzoom: 10,
      layout: { 'icon-image': ['concat', 'pk-', ['get', 'label']], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
    extra = {}; Object.keys(SRC_LAYER).forEach(k => { extra[k] = m.getStyle().layers.filter(l => l['source-layer'] === SRC_LAYER[k] && !/^(ov|hy)-/.test(l.id)).map(l => l.id); });
    apply();
  }
  const ids = k => GROUPS[k].concat(extra[k] || []);
  function apply() {
    const m = M(); if (!m || !m.getStyle()) return;
    Object.keys(GROUPS).forEach(k => ids(k).forEach(id => { if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', L[k] ? 'visible' : 'none'); }));
    DF.$$('[data-layer]').forEach(c => { c.checked = !!L[c.dataset.layer]; });
  }
  function set(k, on) { if (!(k in DEF)) return; L[k] = !!on; DF.store.set('layers', L); apply(); DF.bus.emit('layers:changed', Object.assign({}, L)); }

  // ---- the Layers sheet: base buttons (MapTools keeps its data-b handlers) + Satellite (imagery only) + overlay switches ----
  const NAME = { hybrid: 'Hybrid', satellite: 'Satellite', street: 'Street', google: 'Google' };
  function current() { const b = DF.map.base, m = DF.map.mode; return b === 'google' ? 'google' : b === 'osm' || m === 'street' ? 'street' : m === 'satellite' ? 'satellite' : 'hybrid'; }
  function paint() {
    const c = current(), pill = DF.$('#pill-layers'); if (pill) pill.setAttribute('aria-label', 'Map type: ' + (NAME[c] || c));
    DF.$$('#basemap-menu [data-base]').forEach(b => b.classList.toggle('on', b.dataset.base === c));
  }
  function satellite() { DF.map.base = 'esri'; DF.store.set('basemap', 'esri'); DF.map.setMode('satellite'); }
  function init() {
    DF.$$('#basemap-menu [data-base="satellite"]').forEach(b => b.addEventListener('click', () => { DF.$('#basemap-menu').classList.remove('open'); satellite(); }));
    DF.$$('.ls-demo').forEach(el => { el.hidden = DF.cfg.DEMO !== 'on'; });          // the preview's competitor area is made up: say so next to the switch
    DF.$$('[data-layer]').forEach(c => c.addEventListener('change', () => set(c.dataset.layer, c.checked)));
    DF.$$('.ls-toggles').forEach(el => el.addEventListener('click', e => e.stopPropagation()));
    apply(); paint();
  }
  DF.bus.on('map:layers', () => { try { overlays(); } catch (e) { console.error('[layers]', e); } });
  DF.bus.on('map:ready', paint);
  DF.bus.on('pins:changed', () => { clearTimeout(packT); packT = setTimeout(pushData, 60); });
  ['auth:changed', 'roster:changed'].forEach(ev => DF.bus.on(ev, () => { clearTimeout(packT); packT = setTimeout(pushData, 60); }));
  DF.bus.on('app:ready', () => { init(); pushData(); });
  function setCompetitor(fc) { compSet = true; comp = fc && fc.features ? fc : { type: 'FeatureCollection', features: [] }; const s = M() && M().getSource('ov-comp'); if (s) s.setData(comp); }
  DF.layers = { state: L, set, apply, overlays, refresh: pushData, packs: () => packs, competitor: () => comp, setCompetitor, current, GROUPS, DEF };
})();
