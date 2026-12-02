// Canvassing App — GeoCore (pure, no DOM, no network): the address-first rules for a CSV pin. Works in the browser (window.CA_GEO) and in Node (tests).
// Rule: the CSV latitude / longitude is PRIMARY; an address geocode is the REFERENCE. d = distance between them.
//   d <= 25 m  -> verified          25-75 m -> accepted_check (kept, flagged)       > 75 m -> mismatch_review (kept, flagged), or
//   corrected (moved to the reference) only when the reference is rooftop-grade AND the CSV point is known NOT to be inside a building.
//   No usable CSV point -> geocoded from the address (street-interpolated references are marked geocoded_approx; weak matches are not drawn).
// The original CSV point is always kept (lat_src / lng_src) next to a per-row geo_status.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.CA_GEO = factory(); })(this, function () {
  'use strict';
  const T = { VERIFIED_M: 25, CHECK_M: 75, ROOFTOP_SCORE: 95, MIN_GEOCODE_SCORE: 85, SHARED_N: 3, SHARED_M: 2 };
  const STATUS = {   // flag = what the map badge shows: '' none, check (amber), review (red), fixed (blue)
    verified: { label: 'Verified', flag: '' }, accepted_check: { label: 'Check pin', flag: 'check' }, mismatch_review: { label: 'Pin off address', flag: 'review' },
    corrected: { label: 'Corrected', flag: 'fixed' }, geocoded: { label: 'Geocoded', flag: '' }, geocoded_approx: { label: 'Geocoded (approx.)', flag: 'check' },
    unchecked: { label: 'Not checked', flag: '' }, needs_review: { label: 'Needs review', flag: 'review' }, geocode_failed: { label: 'Address not found', flag: 'review' },
    moved: { label: 'Moved by hand', flag: '' }
  };
  const rad = Math.PI / 180;
  function haversine(a, b) {
    const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad, s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  // ---- address text ----
  const SUFFIX = { STREET: 'ST', AVENUE: 'AVE', AV: 'AVE', DRIVE: 'DR', ROAD: 'RD', LANE: 'LN', COURT: 'CT', CIRCLE: 'CIR', BOULEVARD: 'BLVD', PLACE: 'PL', TRAIL: 'TRL', PARKWAY: 'PKWY', TERRACE: 'TER', HIGHWAY: 'HWY' };
  const DIR = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', NORTHEAST: 'NE', NORTHWEST: 'NW', SOUTHEAST: 'SE', SOUTHWEST: 'SW' };
  const zip5 = z => { z = String(z == null ? '' : z).replace(/\D/g, ''); return z ? z.slice(0, 5).padStart(5, '0') : ''; };
  function normStreet(s) {
    return String(s || '').toUpperCase().replace(/[.,#]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').map(w => SUFFIX[w] || DIR[w] || w).join(' ');
  }
  const houseNumber = s => { const m = String(s || '').trim().match(/^(\d+[A-Za-z]?)\b/); return m ? m[1].toUpperCase() : ''; };
  const addrKey = a => [normStreet(a.address), normStreet(a.city), String(a.state || '').toUpperCase().slice(0, 2), zip5(a.zip)].join('|');
  const hasAddress = a => !!(a && houseNumber(a.address) && normStreet(a.address).split(' ').length >= 2 && !/^PIN\b/.test(normStreet(a.address)));
  // ---- coordinates ----
  const inUS = (lat, lng) => lat >= 17 && lat <= 72 && lng >= -180 && lng <= -64;
  // text cells -> { state: ok | swapped | missing | bad, lat, lng }. A reversed pair that lands in the US is fixed; 0,0 / out of range / outside the US is "bad" (treated as missing).
  function coords(latText, lngText) {
    const blank = v => v == null || String(v).trim() === '', lat = Number(latText), lng = Number(lngText);
    if (blank(latText) || blank(lngText)) return { state: 'missing' };
    if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) return { state: 'bad' };
    if (inUS(lat, lng)) return { state: 'ok', lat, lng };
    if (inUS(lng, lat)) return { state: 'swapped', lat: lng, lng: lat };
    return { state: 'bad' };
  }
  function inRing(pt, ring) {          // pt = [lng, lat], ring = [[lng, lat], ...]
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  const isRooftop = ref => !!ref && ref.type === 'rooftop' && (ref.score == null || ref.score >= T.ROOFTOP_SCORE);
  // ---- the decision ----
  // o = { csv: {lat,lng} | null, ref: {lat,lng,type,score,source} | null, csvInBuilding: true | false | null, autoCorrect: true }
  function decide(o) {
    const csv = o.csv, ref = o.ref;
    if (!csv) {
      if (!ref) return { status: 'geocode_failed', lat: NaN, lng: NaN, dist_m: null };
      if ((ref.score == null ? 100 : ref.score) < T.MIN_GEOCODE_SCORE || ref.type === 'street') return { status: 'needs_review', lat: NaN, lng: NaN, dist_m: null };
      return { status: ref.type === 'rooftop' ? 'geocoded' : 'geocoded_approx', lat: ref.lat, lng: ref.lng, dist_m: null };
    }
    if (!ref) return { status: 'unchecked', lat: csv.lat, lng: csv.lng, dist_m: null };
    const d = haversine(csv, ref), r1 = Math.round(d * 10) / 10;
    if (d <= T.VERIFIED_M) return { status: 'verified', lat: csv.lat, lng: csv.lng, dist_m: r1 };
    if (d <= T.CHECK_M) return { status: 'accepted_check', lat: csv.lat, lng: csv.lng, dist_m: r1 };
    if (o.autoCorrect !== false && isRooftop(ref) && o.csvInBuilding === false) return { status: 'corrected', lat: ref.lat, lng: ref.lng, dist_m: r1 };
    return { status: 'mismatch_review', lat: csv.lat, lng: csv.lng, dist_m: r1 };
  }
  // more than SHARED_N different addresses within SHARED_M metres of one point = a centroid geocode, not rooftops. rows: [{key, lat, lng}] -> Set of keys
  function sharedPoints(rows) {
    const cell = {}, bad = new Set(), g = 1e5;   // ~1 m grid cells
    rows.forEach(r => { const k = Math.round(r.lat * g) + ',' + Math.round(r.lng * g); (cell[k] = cell[k] || new Set()).add(r.key); });
    Object.keys(cell).forEach(k => { if (cell[k].size > T.SHARED_N) cell[k].forEach(x => bad.add(x)); });
    return bad;
  }
  function summarize(rows) {       // rows: [{ geo: {status, ...} }] (rows without geo are ignored)
    const s = { total: 0, verified: 0, flagged: 0, accepted_check: 0, mismatch_review: 0, corrected: 0, geocoded: 0, geocoded_approx: 0, unchecked: 0, failed: 0, moved: 0, swapped: 0, shared: 0 };
    rows.forEach(r => {
      const g = r.geo; if (!g) return; s.total++;
      if (g.status === 'verified') s.verified++; else if (g.status === 'accepted_check') { s.accepted_check++; s.flagged++; } else if (g.status === 'mismatch_review') { s.mismatch_review++; s.flagged++; }
      else if (g.status === 'corrected') s.corrected++; else if (g.status === 'geocoded') s.geocoded++; else if (g.status === 'geocoded_approx') { s.geocoded_approx++; s.geocoded++; }
      else if (g.status === 'unchecked') s.unchecked++; else if (g.status === 'moved') s.moved++; else s.failed++;
      if (g.swapped) s.swapped++; if (g.shared) s.shared++;
    });
    return s;
  }
  return { T, STATUS, haversine, normStreet, houseNumber, addrKey, hasAddress, zip5, coords, inUS, inRing, isRooftop, decide, sharedPoints, summarize };
});
