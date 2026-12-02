// Canvassing App — GeoImport: the address-first import pipeline. run(items) looks every address up (local index and cache first, then Nominatim at 1 req/s, then Census),
// decide(item) applies GeoCore's rules per row (sync), and DF.geoimport wires that into ui/LeadImport.js (preview -> run -> re-check -> apply per row).
// Budget: rows with no usable lat/lng are ALWAYS geocoded (the pin needs a place); verification lookups of rows that do have coordinates are limited to maxRemote per import
// (an even sample), because a public geocoder is not a bulk service. Unchecked rows keep their CSV point and say so. "Skip the rest" stops early.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./GeoCore.js'), require('./Geocoders.js')); else root.CA_GEOIMPORT = factory(root.CA_GEO, root.CA_GEOCODERS, root); })(this, function (G, GC, root) {
  'use strict';
  const round6 = v => Math.round(v * 1e6) / 1e6;
  function pipeline(o) {
    const geo = o.geocoder, maxRemote = o.maxRemote == null ? 200 : o.maxRemote, maxBuilding = o.maxBuilding == null ? 60 : o.maxBuilding, autoCorrect = o.autoCorrect !== false;
    let results = {}, cancelled = false;
    const emit = (cb, p) => { if (cb) try { cb(p); } catch (e) { /* UI only */ } };
    const usable = c => c.state === 'ok' || c.state === 'swapped';
    async function run(items, cb) {
      results = {}; cancelled = false;
      const todo = [];
      items.forEach(it => {
        const c = G.coords(it.latText, it.lngText), res = results[it.key] = { c, addressable: G.hasAddress(it.addr), ref: undefined, bld: null, skipped: false, addr: it.addr };
        if (res.addressable) { res.ref = geo.peek(it.addr); if (res.ref === undefined) todo.push({ it, res, need: !usable(c) }); }
      });
      const must = todo.filter(t => t.need), opt = todo.filter(t => !t.need), step = opt.length > maxRemote ? opt.length / maxRemote : 1, pick = [];
      if (geo.remoteReady()) for (let i = 0; i < opt.length && pick.length < maxRemote; i += step) pick.push(opt[Math.floor(i)]);
      todo.forEach(t => { if (!must.includes(t) && !pick.includes(t)) { t.res.skipped = true; t.res.ref = null; } });
      const queue = (geo.remoteReady() ? must : []).concat(pick); must.forEach(t => { if (!geo.remoteReady()) t.res.ref = null; });
      let done = 0; emit(cb, { phase: 'addresses', done, total: queue.length });
      for (const t of queue) {
        if (cancelled) { t.res.skipped = true; t.res.ref = null; continue; }
        t.res.ref = await geo.locate(t.it.addr); emit(cb, { phase: 'addresses', done: ++done, total: queue.length });
      }
      // a rooftop reference > 75 m from the CSV point: is the CSV point inside a building? (decides auto-correct vs flag only)
      const far = items.filter(it => { const r = results[it.key]; return usable(r.c) && G.isRooftop(r.ref) && G.haversine(r.c, r.ref) > G.T.CHECK_M && autoCorrect; });
      let used = 0; done = 0; emit(cb, { phase: 'buildings', done, total: Math.min(far.length, maxBuilding) });
      for (const it of far) {
        const r = results[it.key]; if (r.ref.ring && G.inRing([r.c.lng, r.c.lat], r.ref.ring)) { r.bld = true; continue; }
        if (cancelled || used >= maxBuilding) continue; used++;
        r.bld = await geo.buildingAt(r.c); emit(cb, { phase: 'buildings', done: ++done, total: Math.min(far.length, maxBuilding) });
      }
      const shared = G.sharedPoints(items.filter(it => usable(results[it.key].c)).map(it => ({ key: it.key, lat: results[it.key].c.lat, lng: results[it.key].c.lng })));
      shared.forEach(k => { results[k].shared = true; });
      if (geo.cache && geo.cache.flush) geo.cache.flush();
      const all = Object.keys(results).map(k => results[k]);
      return { rows: items.length, looked_up: queue.length, skipped: all.filter(r => r.skipped).length, blocked: geo.blocked() };
    }
    // one row -> { status, lat, lng, dist_m, flag, orig, ref, swapped, shared, error }
    function decide(it) {
      const r = results[it.key]; if (!r) return null;
      const csv = usable(r.c) ? { lat: round6(r.c.lat), lng: round6(r.c.lng) } : null;
      const ref = r.ref && r.ref.type !== 'street' ? r.ref : null;                    // a street-only match is no door: it neither verifies nor places a pin
      const d = G.decide({ csv, ref: csv ? ref : r.ref, csvInBuilding: r.bld, autoCorrect });
      const info = { status: d.status, flag: G.STATUS[d.status].flag, lat: d.lat, lng: d.lng, dist_m: d.dist_m, swapped: r.c.state === 'swapped', shared: !!r.shared,
        orig: { lat: String(it.latText == null ? '' : it.latText).trim(), lng: String(it.lngText == null ? '' : it.lngText).trim() }, bad_coords: r.c.state === 'bad',
        ref: r.ref && r.ref.type !== 'street' ? { lat: round6(r.ref.lat), lng: round6(r.ref.lng), type: r.ref.type, source: r.ref.source } : null, skipped: r.skipped };
      if (d.status === 'geocode_failed') info.error = csv || !r.addressable ? '' : r.skipped ? 'address was not looked up (stopped early); add Latitude / Longitude' : 'address not found and no usable Latitude / Longitude';
      if (d.status === 'needs_review') info.error = 'address only matched the street (no house number); add Latitude / Longitude';
      if (info.error === undefined && d.status === 'geocode_failed') info.error = 'no usable Latitude / Longitude';
      return info;
    }
    return { run, decide, cancel: () => { cancelled = true; }, results: () => results };
  }
  // fields written onto the lead (first-class lead fields: geo_status ... lat_src / lng_src / geo_note), all text
  function leadFields(info) {
    const note = [info.swapped ? 'lat/lng were reversed and were swapped' : '', info.bad_coords ? 'CSV coordinates were invalid' : '', info.shared ? 'shared coordinate (several addresses on one point)' : '',
      info.skipped ? 'not checked (check limit)' : '', info.status === 'geocoded_approx' ? 'street-interpolated: approximate' : ''].filter(Boolean).join('; ');
    return { geo_status: info.status, geo_dist_m: info.dist_m == null ? '' : String(info.dist_m), geo_src: info.ref ? info.ref.source + '/' + info.ref.type : '',
      geo_ref: info.ref ? info.ref.lat + ',' + info.ref.lng : '', lat_src: info.orig.lat, lng_src: info.orig.lng, geo_note: note };
  }
  return { pipeline, leadFields };
});
