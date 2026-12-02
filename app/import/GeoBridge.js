// Canvassing App — GeoBridge: connects the address-first pipeline (GeoCore / Geocoders / GeoImport) to the import screen. Exposes DF.geoimport:
//   reset() · run(pending) -> look up every address of the previewed file (progress on DF.bus 'geo:progress') · apply(raw, lead) -> per-row decision used by LeadImport.check()
//   summary(rows) · badge(row) · reportHtml(summary) · skipRest() · setProviders(geocoder) (tests) · config.
// Settings (all optional, config.env.js): GEO_MAX_REMOTE (verification lookups per import, 200), SEARCH_URL (Nominatim /search), CENSUS_URL (a CORS proxy for the Census API), ESRI_KEY (enables the Esri stub).
(function () {
  'use strict';
  const DF = window.DF, G = window.CA_GEO, GI = window.CA_GEOIMPORT, GC = window.CA_GEOCODERS;
  if (!DF || !G || !GI || !GC) return;
  let geocoder = null, pipe = null, active = false, last = null;
  const num = v => { const n = Number(v); return isFinite(n) ? n : NaN; };
  function storage() { try { return window.localStorage; } catch (e) { return null; } }
  function make() {
    if (!geocoder) geocoder = GC.create({ storage: storage(), demo: window.CA_DEMO_DOORS, esriKey: DF.cfg.ESRI_KEY || '', censusUrl: DF.cfg.CENSUS_URL || undefined,
      nominatimUrl: /^https?:\/\//.test(DF.cfg.SEARCH_URL || '') ? String(DF.cfg.SEARCH_URL).replace(/\/search\/?$/, '') : undefined });
    pipe = GI.pipeline({ geocoder, maxRemote: num(DF.cfg.GEO_MAX_REMOTE) >= 0 ? num(DF.cfg.GEO_MAX_REMOTE) : 200 });
    return pipe;
  }
  const itemOf = raw => ({ key: G.addrKey(raw), addr: { address: raw.address, city: raw.city, state: raw.state, zip: raw.zip }, latText: raw.lat, lngText: raw.lng });
  function reset() { active = false; }
  async function run(pending) {
    if (!pending || !pending.rows.length) return null;
    const p = make(); active = false;
    const items = pending.rows.map(r => itemOf(r.raw));
    last = await p.run(items, e => DF.bus.emit('geo:progress', e));
    active = true; DF.bus.emit('geo:progress', { phase: 'done' });
    return last;
  }
  function apply(raw, lead) {
    if (!active || !pipe) return null;
    const info = pipe.decide(itemOf(raw)); if (!info) return null;
    if (isFinite(info.lat) && isFinite(info.lng)) { lead.lat = Math.round(info.lat * 1e6) / 1e6; lead.lng = Math.round(info.lng * 1e6) / 1e6; } else { lead.lat = NaN; lead.lng = NaN; }
    Object.assign(lead, GI.leadFields(info));
    return { info, error: info.error || '' };
  }
  const summary = rows => G.summarize(rows);
  const badge = r => r.geo && r.geo.status !== 'unchecked' ? ' <small class="geo-tag geo-' + (r.geo.flag || 'ok') + '">' + DF.esc(G.STATUS[r.geo.status].label + (r.geo.dist_m != null ? ' · ' + Math.round(r.geo.dist_m) + ' m' : '')) + '</small>' : '';
  function reportHtml(s) {
    if (!s || !s.total) return '';
    return '<p class="geo-report">Pins checked against their addresses: ' + s.verified + ' verified · ' + s.flagged + ' flagged · ' + s.corrected + ' corrected · ' + s.geocoded + ' placed from the address' +
      (s.unchecked ? ' · ' + s.unchecked + ' not checked' : '') + '</p>';
  }
  DF.geoimport = { reset, run, apply, summary, badge, reportHtml, skipRest: () => { if (pipe) pipe.cancel(); }, last: () => last, setProviders(g) { geocoder = g; pipe = null; },
    geocoder: () => geocoder || (make(), geocoder) };
})();
