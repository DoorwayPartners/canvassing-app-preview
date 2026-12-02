// Canvassing App 3.2 — LocateTurf: the ◎ button glides to the rep (flyTo, 0.6–2.4 s by distance, instead of a 0.6 s hop), and when the rep is
// more than 1 mile from the turf (the nearest door they can see) a prompt offers "Jump to turf". Called by map/GpsTracker.js after each ◎ fix.
(function () {
  'use strict';
  const DF = window.DF, G = window.CA_MAPGEO;
  if (!DF || !DF.map || !G) return;
  const FAR_M = 1609.344;
  const turf = () => DF.sync.all().filter(r => !r.stress && DF.map.visible(r) && isFinite(r.lat) && isFinite(r.lng));
  function nearest(ll) {
    let best = Infinity; turf().forEach(r => { const d = G.meters(ll, [r.lng, r.lat]); if (d < best) best = d; });
    return best;
  }
  function jump() {
    const m = DF.map.instance, rs = turf(); if (!m || !rs.length) return false;
    if (DF.gps) { DF.gps.following = false; if (DF.gps.watching) DF.gps.watch(true); }   // stop following the rep, keep the blue dot (repaints ◎)
    DF.map.moved = true;
    const b = new maplibregl.LngLatBounds(); rs.forEach(r => b.extend([r.lng, r.lat]));
    m.fitBounds(b, { padding: 60, maxZoom: 16.5, bearing: 0, pitch: 0, linear: false, duration: 1800, essential: true });
    DF.bus.emit('turf:jump'); return true;
  }
  function fly(ll) {
    const m = DF.map.instance; if (!m || !ll) return;
    DF.map.moved = true;
    const c = m.getCenter(), km = G.meters([c.lng, c.lat], ll) / 1000;   // glide time grows with distance: ~0.6 s next door, ~2 s across town, never over 2.4 s (MapLibre's maxDuration would jump instead)
    m.flyTo({ center: ll, zoom: Math.max(m.getZoom(), 17), curve: 1.42, duration: Math.round(Math.min(2400, 600 + 320 * Math.log2(1 + km))), essential: true });
    const d = nearest(ll);
    DF.locate.last = { m: d, far: d > FAR_M };
    if (d > FAR_M && isFinite(d)) DF.toast('You are ' + G.miles(d).toFixed(1) + ' mi from your turf', 'Jump to turf', jump, 9000);
    DF.bus.emit('gps:located', { ll, turf_m: d });
  }
  DF.locate = { fly, jump, nearest, FAR_M, last: null };
})();
