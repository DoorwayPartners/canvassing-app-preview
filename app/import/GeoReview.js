// Canvassing App — GeoReview: what the address check looks like. (1) progress while addresses are looked up, (2) the import summary (verified / flagged / corrected /
// placed from the address) with a download of the flagged rows, (3) a mismatch badge on flagged pins (own map layer, zoom 12+), (4) a note on the door card and
// (5) Move pin (Owner / Manager): pan the map under the crosshair, or snap to the address point. Every move is an audited 'move_pin' event (from, to, metres, who, when)
// through DF.sync.mutate, so it syncs, shows in Notes & History and can be undone.
(function () {
  'use strict';
  const DF = window.DF, G = window.CA_GEO, CSV = window.CA_CSV;
  if (!DF || !G || !DF.geoimport) return;
  const $ = s => DF.$(s), FLAG_COLOR = { check: '#f2b705', review: '#e53935', fixed: '#2f80ed' };
  let moving = null, lastMove = null;

  // ---- 1 + 2 · import screen ----
  DF.bus.on('geo:progress', e => {
    const box = $('#import-report'); if (!box) return;
    if (e.phase === 'done') { box.textContent = ''; return; }
    box.innerHTML = 'Checking ' + (e.phase === 'buildings' ? 'pins against buildings' : 'addresses') + ': ' + e.done + ' / ' + e.total + ' <button type="button" class="btn" id="geo-skip">Skip the rest</button>';
    const b = $('#geo-skip'); if (b) b.addEventListener('click', () => { DF.geoimport.skipRest(); b.disabled = true; });
  });
  const chip = (cls, n, text) => '<span class="geo-chip geo-' + cls + '"><b>' + n + '</b> ' + text + '</span>';
  function renderSummary(pending) {
    let box = $('#geo-summary');
    if (!pending || !pending.rows.some(r => r.geo)) { if (box) box.hidden = true; return; }
    if (!box) { $('#pv-missing').insertAdjacentHTML('afterend', '<div id="geo-summary" class="geo-summary"></div>'); box = $('#geo-summary'); }
    box.hidden = false;
    const s = DF.geoimport.summary(pending.rows), run = DF.geoimport.last() || {}, blocked = (run.blocked || []).map(x => x.replace(/^census:cors$/, 'Census is blocked by the browser (CORS)').replace(/^nominatim:rate_limited$/, 'Nominatim asked us to slow down'));
    box.innerHTML = '<h4>Address check</h4><div class="geo-chips">' + chip('ok', s.verified, 'verified (within 25 m)') + chip('flag', s.flagged, 'flagged (' + s.accepted_check + ' 25–75 m · ' + s.mismatch_review + ' over 75 m)') +
      chip('fixed', s.corrected, 'corrected') + chip('ok', s.geocoded, 'placed from the address' + (s.geocoded_approx ? ' (' + s.geocoded_approx + ' approximate)' : '')) +
      (s.unchecked ? chip('none', s.unchecked, 'not checked') : '') + (s.swapped ? chip('fixed', s.swapped, 'lat / lng swapped') : '') + (s.shared ? chip('flag', s.shared, 'on a shared point') : '') + '</div>' +
      (blocked.length ? '<p class="muted small">' + DF.esc(blocked.join(' · ')) + '</p>' : '') +
      (s.flagged + s.corrected ? '<button type="button" class="btn" id="geo-dl">Download flagged rows (CSV)</button>' : '');
    const dl = $('#geo-dl'); if (dl) dl.addEventListener('click', () => download(flaggedCsv(pending.rows), 'Flagged_pins_' + new Date().toISOString().slice(0, 10) + '.csv'));
  }
  function flaggedCsv(rows) {
    const head = ['Line', 'Geo_status', 'Distance_m', 'Address', 'City', 'State', 'Postal Code', 'CSV_Latitude', 'CSV_Longitude', 'Reference_Latitude', 'Reference_Longitude', 'Reference_source', 'Pack_ID', 'LUID', 'Note'];
    return CSV.toCsv([head].concat(rows.filter(r => r.geo && (r.geo.flag === 'check' || r.geo.flag === 'review' || r.geo.status === 'corrected')).map(r => [r.line, r.geo.status, r.geo.dist_m == null ? '' : r.geo.dist_m,
      r.raw.address, r.raw.city, r.raw.state, G.zip5(r.raw.zip), r.geo.orig.lat, r.geo.orig.lng, r.geo.ref ? r.geo.ref.lat : '', r.geo.ref ? r.geo.ref.lng : '', r.geo.ref ? r.geo.ref.source + '/' + r.geo.ref.type : '',
      r.lead.pack_id, r.lead.luid, r.lead.geo_note])));
  }
  function download(text, name) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  DF.bus.on('import:rendered', renderSummary);

  // ---- 3 · mismatch badge layer ----
  function badgeImage(color) {
    const c = document.createElement('canvas'); c.width = c.height = 40; const x = c.getContext('2d');
    x.beginPath(); x.arc(20, 20, 17, 0, 7); x.fillStyle = color; x.fill(); x.lineWidth = 3; x.strokeStyle = '#fff'; x.stroke();
    x.fillStyle = '#fff'; x.fillRect(18, 9, 4, 14); x.fillRect(18, 26, 4, 4);          // "!"
    return x.getImageData(0, 0, 40, 40);
  }
  const flagOf = r => (G.STATUS[r.geo_status] || {}).flag || '';
  function flagData() {
    const feats = DF.sync.all().filter(r => !r._deleted && flagOf(r) && isFinite(r.lat) && isFinite(r.lng)).map(r => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [r.lng, r.lat] }, properties: { lead_id: r.lead_id, kind: flagOf(r) } }));
    return { type: 'FeatureCollection', features: feats };
  }
  function addBadgeLayer() {
    const map = DF.map.instance; if (!map || map.getSource('geo-flags')) return;
    Object.keys(FLAG_COLOR).forEach(k => { if (!map.hasImage('geo-' + k)) map.addImage('geo-' + k, badgeImage(FLAG_COLOR[k]), { pixelRatio: 2 }); });
    map.addSource('geo-flags', { type: 'geojson', data: flagData() });
    map.addLayer({ id: 'pin-geo-flag', type: 'symbol', source: 'geo-flags', minzoom: 12, layout: { 'icon-image': ['concat', 'geo-', ['get', 'kind']], 'icon-allow-overlap': true, 'icon-ignore-placement': true,
      'icon-size': DF.map.zoomScale(0.5), 'icon-offset': [26, -26] } });
  }
  function refreshBadges() { const map = DF.map.instance, s = map && map.getSource && map.getSource('geo-flags'); if (s) s.setData(flagData()); }
  DF.bus.on('map:layers', addBadgeLayer);
  DF.bus.on('pins:changed', refreshBadges);

  // ---- 4 · door card note ----
  const cardNote = () => { let n = $('#geo-note'); if (!n && $('#card-meta')) { $('#card-meta').insertAdjacentHTML('afterend', '<div id="geo-note" class="geo-note" hidden></div>'); n = $('#geo-note'); } return n; };
  function paintNote(id) {
    const n = cardNote(), r = id && DF.sync.get(id); if (!n) return;
    const f = r && flagOf(r), mgr = DF.isManager();
    if (!r || (!f && !mgr)) { n.hidden = true; return; }
    const m = r.geo_dist_m ? Math.round(Number(r.geo_dist_m)) : 0, st = r.geo_status;
    const msg = st === 'mismatch_review' ? 'Pin is ' + m + ' m from this address: check the house' : st === 'accepted_check' ? 'Pin is ' + m + ' m from this address' : st === 'corrected' ? 'Pin was moved to the address (CSV point was ' + m + ' m away)' :
      st === 'geocoded_approx' ? 'Approximate pin (placed from the street range)' : st === 'needs_review' || st === 'geocode_failed' ? 'Pin could not be checked against the address' : '';
    n.hidden = false; n.className = 'geo-note' + (f ? ' geo-' + f : '');
    n.innerHTML = '<span>' + DF.esc(msg) + '</span>' + (mgr ? '<button type="button" class="btn" id="geo-move">Move pin</button>' : '');
    const b = $('#geo-move'); if (b) b.addEventListener('click', () => startMove(id));
  }
  DF.bus.on('pin:selected', paintNote);

  // ---- 5 · Move pin ----
  function barHtml() { return '<div id="geo-move-ui" class="geo-move" hidden><div class="geo-cross"></div><div class="geo-move-bar"><p id="geo-move-msg"></p>' +
    '<div class="pv-actions"><button type="button" class="btn" id="geo-move-ref">Use address point</button><button type="button" class="btn primary" id="geo-move-here">Place pin here</button><button type="button" class="btn" id="geo-move-x">Cancel</button></div></div></div>'; }
  function startMove(id) {
    const r = DF.sync.get(id), map = DF.map.instance; if (!r || !map || !DF.isManager()) return;
    if (!$('#geo-move-ui')) {
      $('#view-map').insertAdjacentHTML('beforeend', barHtml());
      $('#geo-move-here').addEventListener('click', () => { const c = DF.map.instance.getCenter(); finishMove(c.lat, c.lng, 'map'); });
      $('#geo-move-ref').addEventListener('click', () => { const ref = refOf(moving && DF.sync.get(moving)); if (ref) finishMove(ref.lat, ref.lng, 'address'); });
      $('#geo-move-x').addEventListener('click', endMove);
    }
    moving = id; $('#card').classList.remove('open');
    map.jumpTo({ center: [r.lng, r.lat], zoom: Math.max(map.getZoom(), 19) });
    $('#geo-move-msg').textContent = 'Pan the map so the crosshair is on the house, then tap Place pin here. ' + (r.address || '');
    $('#geo-move-ref').hidden = !refOf(r); $('#geo-move-ui').hidden = false;
  }
  function refOf(r) { const p = r && String(r.geo_ref || '').split(',').map(Number); return p && p.length === 2 && isFinite(p[0]) && isFinite(p[1]) ? { lat: p[0], lng: p[1] } : null; }
  function endMove() { moving = null; const u = $('#geo-move-ui'); if (u) u.hidden = true; }
  // exported for tests: move a door and write the audit event
  function movePin(id, lat, lng, how) {
    const r = DF.sync.get(id); if (!r || !DF.isManager() || !isFinite(lat) || !isFinite(lng)) return null;
    const from = { lat: r.lat, lng: r.lng }, to = { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 }, ref = refOf(r), prev = { geo_status: r.geo_status, geo_dist_m: r.geo_dist_m, geo_note: r.geo_note };
    const patch = { lat: to.lat, lng: to.lng, geo_status: 'moved', geo_dist_m: ref ? String(Math.round(G.haversine(to, ref) * 10) / 10) : '', geo_note: 'moved by hand',
      lat_src: r.lat_src || String(from.lat), lng_src: r.lng_src || String(from.lng) };
    const ev = DF.sync.mutate(id, patch, 'move_pin', { kind: 'move_pin', how: how || 'map', from, to, moved_m: Math.round(G.haversine(from, to) * 10) / 10, prev });
    lastMove = ev; DF.map.refresh(); refreshBadges(); return ev;
  }
  function undoMove(ev) {
    if (!ev || !DF.isManager()) return null;
    const e2 = DF.sync.mutate(ev.lead_id, Object.assign({ lat: ev.from.lat, lng: ev.from.lng }, ev.prev), 'move_pin', { kind: 'move_pin', how: 'undo', undo_of: ev.event_id, from: ev.to, to: ev.from, moved_m: ev.moved_m, prev: {} });
    DF.map.refresh(); refreshBadges(); paintNote(ev.lead_id); return e2;
  }
  function finishMove(lat, lng, how) {
    const id = moving, ev = id && movePin(id, lat, lng, how); endMove(); if (!ev) return;
    DF.map.jumpTo(id); paintNote(id);
    DF.toast('Pin moved ' + Math.round(ev.moved_m) + ' m', 'Undo', () => undoMove(ev), 6000);
  }
  DF.geoReview = { movePin, undoMove, startMove, refreshBadges, flaggedCsv, last: () => lastMove };
})();
