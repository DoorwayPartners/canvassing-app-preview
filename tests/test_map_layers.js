#!/usr/bin/env node
// Unit tests (node, no browser) for app/map/MapGeo.js: pack outline hull + buffer, P-labels, cluster count labels, miles, frame stats, stress rows.
const G = require('../app/map/MapGeo.js');
let pass = 0, fail = 0;
const ok = (c, n, info) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (info !== undefined ? '  → ' + JSON.stringify(info).slice(0, 400) : '')); } };
console.log('Canvassing App · map layer helpers');
// demo doors from app/demo/doors.js (public address points), grouped like demo.js: one pack per street (25 / 24 / 11 doors)
const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'app', 'demo', 'doors.js'), 'utf8'), win = {}; new Function('window', src)(win);
const streets = [], rows = win.CA_DEMO_DOORS.rows.map(d => { if (!streets.includes(d[3])) streets.push(d[3]); return { lat: d[0], lng: d[1], pack: 'DEMO-PACK-' + Math.min(3, streets.indexOf(d[3]) + 1) }; });
['DEMO-PACK-1', 'DEMO-PACK-2', 'DEMO-PACK-3'].forEach(id => {
  const pts = rows.filter(r => r.pack === id).map(r => [r.lng, r.lat]), ring = G.packRing(pts, 8);
  const inside = pts.filter(p => G.inRing(p, ring)).length, minEdge = Math.min.apply(null, pts.map(p => G.edgeDist(p, ring)));
  ok(ring.length > 8 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1], id + ': outline is a closed ring (' + ring.length + ' points)');
  ok(inside === pts.length, id + ': every door of the pack is inside its outline (' + inside + '/' + pts.length + ')');
  ok(minEdge >= 2, id + ': outline keeps an ~8 m buffer around the doors (closest door ' + minEdge.toFixed(1) + ' m from the edge)');
  ok(G.inRing(G.centroid(pts), ring), id + ': the P-label point sits inside the outline');
});
const one = G.packRing([[-104.77, 39.61]], 18), two = G.packRing([[-104.77, 39.61], [-104.769, 39.61]], 18);
ok(one.length >= 16 && G.inRing([-104.77, 39.61], one), 'a one-door pack still gets a small round outline');
ok(two.length >= 16 && G.inRing([-104.7695, 39.61], two), 'a two-door pack gets a capsule outline');
ok(G.packRing([], 18) === null, 'no doors → no outline');
ok(G.packLabel('DEMO-PACK-1') === 'P1' && G.packLabel('00000-P02') === 'P02' && G.packLabel('P3 Highpoint') === 'P3' && G.packLabel('00000-P06 Fiber') === 'P06', 'P-labels: DEMO-PACK-1 → P1, 00000-P02 → P02, "P3 Highpoint" → P3, 00000-P06 Fiber → P06');
ok(['62', '999', '1K+', '1K+', '2K+', '12K+'].join() === [62, 999, 1000, 1999, 2400, 12345].map(G.clusterLabel).join(), "cluster labels: exact below 1,000, then '1K+', '2K+' …", [62, 999, 1000, 1999, 2400, 12345].map(G.clusterLabel));
ok(JSON.stringify(G.CLUSTER_LABEL_EXPR).includes('K+') && G.CLUSTER_LABEL_EXPR[0] === 'case', 'the map expression uses the same 1K+ rule');
ok(Math.abs(G.miles(G.meters([-104.9903, 39.7392], [-104.774, 39.611])) - 14.9) < 0.6, 'distance: downtown Denver → the demo turf ≈ 15 mi', G.miles(G.meters([-104.9903, 39.7392], [-104.774, 39.611])));
ok(Math.abs(G.meters([-104.774, 39.611], [-104.774, 39.6200]) - 1000) < 15, 'distance: 0.009° of latitude ≈ 1 km');
const fs = G.frameStats([0, 16, 33, 50, 66, 200, 216]);
ok(fs.frames === 6 && fs.max === 134 && fs.long === 1 && fs.jank === 1 && fs.p50 >= 16 && fs.p50 <= 17, 'frame stats: frames, max, janky (> 50 ms) and long (> 100 ms) frames', fs);
const s1 = G.stressRows(3000, [-104.774, 39.611], { seed: 7, codes: ['NEW', 'NH1'], reps: ['', 'agent-1'] }), s2 = G.stressRows(3000, [-104.774, 39.611], { seed: 7, codes: ['NEW', 'NH1'], reps: ['', 'agent-1'] });
ok(s1.length === 3000 && JSON.stringify(s1) === JSON.stringify(s2), 'stress mode: 3,000 seeded rows, identical every run');
ok(s1.every(r => /^STRESS-\d{6}$/.test(r.lead_id) && r.stress === 1 && /STRESS TEST AVE$/.test(r.address) && r.zip === '00000' && !r.phone && !r.email), 'stress rows are obviously fake (STRESS ids, STRESS TEST AVE, zip 00000, no phone / email)');
const near = s1.filter(r => G.meters([r.lng, r.lat], [-104.774, 39.611]) < 5000).length, far = s1.filter(r => G.meters([r.lng, r.lat], [-104.774, 39.611]) > 50000).length;
ok(near >= 2000 && far >= 700, 'stress spread: ≈70 % around the turf (' + near + '), ≈30 % across other metros (' + far + ') → national-to-neighbourhood clusters');
// concave outline: no two demo packs overlap, an L-shaped street pair stays an L (not a convex blob)
const rings = ['DEMO-PACK-1', 'DEMO-PACK-2', 'DEMO-PACK-3'].map(id => G.packRing(rows.filter(r => r.pack === id).map(r => [r.lng, r.lat]), 8));
const touch = (A, B) => A.some(q => G.inRing(q, B)) || B.some(q => G.inRing(q, A));
ok(!touch(rings[0], rings[1]) && !touch(rings[1], rings[2]) && !touch(rings[0], rings[2]), 'demo packs P1 / P2 / P3 do not overlap (each is one contiguous street area)');
const arm = (dx, dy) => [0, 1, 2, 3].map(i => [i * 0.0004 * dx, i * 0.0004 * dy]), side = (a, e1, e2) => a.map(p => [p[0] + e1, p[1] + e2]);   // two-sided streets: a row along x and a row along y
  const L = side(arm(1, 0), 0, 0.00005).concat(side(arm(1, 0), 0, -0.00005), side(arm(0, 1), 0.00005, 0), side(arm(0, 1), -0.00005, 0)).map(p => [-104.77 + p[0], 39.61 + p[1]]);
const lr = G.packRing(L, 8), area = r => { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return Math.abs(a / 2); };
const cx = G.hull(L); cx.push(cx[0]);
ok(L.every(q => G.inRing(q, lr)) && !G.inRing([-104.77 + 0.0009, 39.61 + 0.0009], lr) && area(lr) < 0.9 * area(cx), 'an L-shaped street pair gets an L outline: every door inside, the empty inner corner left out');
console.log('\n' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
