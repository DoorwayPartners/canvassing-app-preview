// Canvassing App 3.2 — MapGeo: pure helpers for the map layers (no DOM, no map, no network), unit-tested in node by tests/test_map_layers.js.
// Pack outlines = convex hull of a pack's doors + a rounded buffer (the look of the old pack maps), P-labels, cluster count labels ('62', '1K+', '2K+'),
// distances in miles, frame-time (FPS / jank) stats, and the seeded FAKE rows of the 3,000-pin stress mode (?stress=3000, preview only).
(function (root) {
  'use strict';
  const K = Math.PI / 180, R = 6371000;
  const meters = (a, b) => { const x = (b[0] - a[0]) * K * Math.cos((a[1] + b[1]) * K / 2), y = (b[1] - a[1]) * K; return Math.hypot(x, y) * R; };   // [lng, lat]
  const miles = m => m / 1609.344;
  const centroid = pts => { let x = 0, y = 0; pts.forEach(p => { x += p[0]; y += p[1]; }); return [x / pts.length, y / pts.length]; };
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  function hull(pts, keep) {                                                   // Andrew monotone chain, counter-clockwise, no repeated first point
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]).filter((q, i, a) => !i || q[0] !== a[i - 1][0] || q[1] !== a[i - 1][1]);
    if (p.length < 3) return p;
    const lo = [], up = [];
    p.forEach(q => { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= (keep ? -1e-9 : 0)) lo.pop(); lo.push(q); });
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= (keep ? -1e-9 : 0)) up.pop(); up.push(q); }
    lo.pop(); up.pop(); return lo.concat(up);
  }
  // ---- concave outline ("edge digging"): start from the convex hull, then cut the longest edge (> maxEdge m) in by the inner point that sees it at the widest angle
  // (no other door can then fall inside the cut), unless the new edges would cross the outline. Local metres. Letters-of-the-alphabet streets stay L-shaped instead of a blob.
  const seg = (a, b, c, d) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
  function concave(P, maxEdge) {
    let ring = hull(P, true); if (ring.length < 3) return ring;   // collinear doors stay on the outline
    const key = q => q[0] + ',' + q[1], skip = new Set(), ek = (a, b) => key(a) + '|' + key(b), onRing = new Set(ring.map(key)); let inner = P.filter(q => !onRing.has(key(q)));
    for (let guard = 0; guard < 200 && inner.length; guard++) {
      let bi = -1, bl = maxEdge;
      ring.forEach((q, i) => { const l = Math.hypot(ring[(i + 1) % ring.length][0] - q[0], ring[(i + 1) % ring.length][1] - q[1]); if (l > bl && !skip.has(ek(q, ring[(i + 1) % ring.length]))) { bl = l; bi = i; } });
      if (bi < 0) break;
      const a = ring[bi], b = ring[(bi + 1) % ring.length]; let best = null, ba = -1;
      inner.forEach(c => {                                                       // widest viewing angle a-c-b, left of a→b is the inside (counter-clockwise ring)
        if (cross(a, b, c) <= 0) return;
        const ux = a[0] - c[0], uy = a[1] - c[1], vx = b[0] - c[0], vy = b[1] - c[1], ang = Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1))));
        if (Math.hypot(ux, uy) >= bl || Math.hypot(vx, vy) >= bl) return;        // both new edges must be shorter than the one they replace
        const bad = ring.some((q, i) => { const r = ring[(i + 1) % ring.length]; return i !== bi && (seg(a, c, q, r) || seg(c, b, q, r)); });
        if (!bad && ang > ba) { ba = ang; best = c; }
      });
      if (!best) { skip.add(ek(a, b)); continue; }   // cannot cut this edge: leave it and move on to the next longest
      ring.splice(bi + 1, 0, best); inner = inner.filter(q => q !== best);
    }
    return ring;
  }
  // push every vertex of a counter-clockwise ring outward by `buf` m along its mitred bisector (capped), densify the corners: a rounded-ish outline that keeps the concave shape
  function grow(ring, buf) {
    const n = ring.length, out = [];
    for (let i = 0; i < n; i++) {
      const p = ring[(i + n - 1) % n], q = ring[i], r = ring[(i + 1) % n], n1 = norm(p, q), n2 = norm(q, r), bx = n1[0] + n2[0], by = n1[1] + n2[1], bl = Math.hypot(bx, by) || 1;
      const k = Math.min(3, 2 / bl) ; out.push([q[0] + bx / bl * buf * k, q[1] + by / bl * buf * k]);
    }
    return out;
  }
  const norm = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; };   // outward normal of a counter-clockwise edge
  // Pack outline: concave hull of the doors + a buffer of `buf` m ([lng, lat] in, closed ring out). One or two doors: a rounded capsule.
  function packRing(lnglats, buf, maxEdge) {
    if (!lnglats || !lnglats.length) return null;
    buf = buf || 18;
    const c = centroid(lnglats), kx = 111320 * Math.cos(c[1] * K), ky = 110540, P = lnglats.map(p => [(p[0] - c[0]) * kx, (p[1] - c[1]) * ky]);
    let ring = P.length >= 4 ? concave(P, maxEdge || 90) : hull(P);
    if (ring.length >= 3) ring = grow(ring, buf);
    else { const cap = []; ring.forEach(v => { for (let i = 0; i < 16; i++) { const t = i / 16 * 2 * Math.PI; cap.push([v[0] + buf * Math.cos(t), v[1] + buf * Math.sin(t)]); } }); ring = hull(cap); }
    const out = ring.map(q => [+(c[0] + q[0] / kx).toFixed(6), +(c[1] + q[1] / ky).toFixed(6)]);
    out.push(out[0].slice()); return out;
  }
  function inRing(pt, ring) {                                            // point in polygon (ray cast), ring = [[lng, lat]...]
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) inside = !inside; }
    return inside;
  }
  // distance (m) from a point to the nearest edge of a ring (local metres; fine at turf scale)
  function edgeDist(pt, ring) {
    const kx = 111320 * Math.cos(pt[1] * K), ky = 110540, L = q => [(q[0] - pt[0]) * kx, (q[1] - pt[1]) * ky];
    let best = Infinity;
    for (let i = 0; i < ring.length - 1; i++) { const a = L(ring[i]), b = L(ring[i + 1]), dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / l2)) : 0; best = Math.min(best, Math.hypot(a[0] + t * dx, a[1] + t * dy)); }
    return best;
  }
  // 'DEMO-PACK-1' → 'P1', 'ZIP-P02' → 'P02', 'P3 Highpoint' → 'P3'
  function packLabel(id) {
    const s = String(id || ''), p = /\bP(\d+)\b/i.exec(s); if (p) return 'P' + p[1];
    const n = /(\d+)\s*$/.exec(s); return n ? 'P' + (+n[1]) : s.slice(0, 6);
  }
  // cluster badge text: the exact count below 1,000, then 1K+, 2K+ … (SalesRabbit-style)
  const clusterLabel = n => n < 1000 ? String(n) : Math.floor(n / 1000) + 'K+';
  const CLUSTER_LABEL_EXPR = ['case', ['<', ['get', 'point_count'], 1000], ['to-string', ['get', 'point_count']],
    ['concat', ['to-string', ['floor', ['/', ['get', 'point_count'], 1000]]], 'K+']];
  // frame stats from rAF timestamps (ms): fps, median / p95 / max frame, janky frames (> 50 ms) and long stalls (> 100 ms)
  function frameStats(ts) {
    const d = []; for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
    if (!d.length) return { frames: 0, fps: 0, p50: 0, p95: 0, max: 0, jank: 0, long: 0 };
    const s = d.slice().sort((a, b) => a - b), q = f => s[Math.min(s.length - 1, Math.floor(f * s.length))];
    const span = ts[ts.length - 1] - ts[0];
    return { frames: d.length, fps: +(d.length / (span / 1000)).toFixed(1), p50: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), max: +s[s.length - 1].toFixed(1),
      jank: d.filter(x => x > 50).length, long: d.filter(x => x > 100).length };
  }
  // ---- stress mode: seeded FAKE doors (no real data): 70 % in the turf neighbourhood, 30 % spread over other metros (national → neighbourhood clustering) ----
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const METROS = [[-104.99, 39.74], [-104.82, 38.83], [-105.08, 40.58], [-104.61, 38.25], [-108.55, 39.06], [-112.07, 33.45], [-96.80, 32.78], [-111.89, 40.76], [-97.74, 30.27], [-87.63, 41.88], [-84.39, 33.75], [-122.33, 47.61]];
  function stressRows(n, center, opts) {
    opts = opts || {}; const r = rng(opts.seed || 7), codes = opts.codes || ['NEW'], reps = opts.reps || [''], out = [];
    const gauss = () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
    for (let i = 0; i < n; i++) {
      const local = i < Math.round(n * 0.7), c = local ? center : METROS[i % METROS.length], sd = local ? 900 : 4000;
      const lat = c[1] + gauss() * sd / 110540, lng = c[0] + gauss() * sd / (111320 * Math.cos(c[1] * K));
      const id = String(i + 1).padStart(6, '0');
      out.push({ lead_id: 'STRESS-' + id, luid: 'STRESS' + id, address: (100 + i) + ' STRESS TEST AVE', city: 'STRESS', state: 'CO', zip: '00000', lat: +lat.toFixed(6), lng: +lng.toFixed(6),
        status_code: codes[Math.floor(r() * codes.length)], assigned_rep_email: reps[Math.floor(r() * reps.length)], pack_id: '', campaign: 'Leads', first_name: 'Stress', last_name: 'Pin', stress: 1 });
    }
    return out;
  }
  root.CA_MAPGEO = { meters, miles, centroid, hull, packRing, inRing, edgeDist, packLabel, clusterLabel, CLUSTER_LABEL_EXPR, frameStats, stressRows, rng, METROS };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.CA_MAPGEO;
})(typeof window !== 'undefined' ? window : globalThis);
