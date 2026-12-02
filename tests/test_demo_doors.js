#!/usr/bin/env node
// Demo doors are PUBLIC address points on real rooftops (app/demo/doors.js): every door must sit INSIDE its own building footprint, each footprint is a
// house-sized polygon, no two doors share an address or a roof, and the whole set is one walkable neighbourhood (so auto-advance walks a real street).
const fs = require('fs'), vm = require('vm'), path = require('path');
const win = {}; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'demo', 'doors.js'), 'utf8'), { window: win });
const D = win.CA_DEMO_DOORS; let pass = 0, fail = 0;
const ok = (c, n, i) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (i !== undefined ? ' → ' + JSON.stringify(i).slice(0, 300) : '')); } };
const K = 111320 * Math.cos(39.61 * Math.PI / 180), KY = 110540;
const inside = (pt, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c; } return c; };
const area = ring => Math.abs(ring.reduce((a, p, i) => { const n = ring[(i + 1) % ring.length]; return a + (p[0] * K) * (n[1] * KY) - (n[0] * K) * (p[1] * KY); }, 0)) / 2;
console.log('Demo doors (public address points on rooftops)');
ok(D && D.rows.length === 60, '60 demo doors', D && D.rows.length);
const out = D.rows.filter(r => !inside([r[1], r[0]], r[5]));
ok(out.length === 0, 'every demo pin circle centre (the door lat/lng) lies INSIDE its building footprint (' + (60 - out.length) + '/60)', out.map(r => r[2] + ' ' + r[3]));
const areas = D.rows.map(r => area(r[5]));
ok(areas.every(a => a > 60 && a < 600), 'every footprint is house-sized (60–600 m²; min ' + Math.round(Math.min.apply(null, areas)) + ', max ' + Math.round(Math.max.apply(null, areas)) + ')');
ok(new Set(D.rows.map(r => r[2] + ' ' + r[3])).size === 60, 'no two doors share an address');
ok(new Set(D.rows.map(r => r[5].map(p => p.join(',')).join(';'))).size === 60, 'no two doors share a roof');
const cx = D.rows.reduce((a, r) => a + r[1], 0) / 60, cy = D.rows.reduce((a, r) => a + r[0], 0) / 60, far = Math.max.apply(null, D.rows.map(r => Math.hypot((r[1] - cx) * K, (r[0] - cy) * KY)));
ok(far < 450, 'one walkable neighbourhood (farthest door ' + Math.round(far) + ' m from the centre)');
ok(D.rows.every(r => /^\d{1,5}$/.test(r[2]) && /^[A-Z0-9 ]+$/.test(r[3]) && /^\d{5}$/.test(r[4])), 'house numbers, street names (USPS form) and zips are well formed');
const nn = D.rows.map((a, i) => Math.min.apply(null, D.rows.filter((b, j) => j !== i).map(b => Math.hypot((a[1] - b[1]) * K, (a[0] - b[0]) * KY))));
ok(Math.min.apply(null, nn) > 6, 'doors are at least 6 m apart (min ' + Math.min.apply(null, nn).toFixed(1) + ' m, median ' + nn.sort((a, b) => a - b)[30].toFixed(1) + ' m)');
ok(!/(first|last)_?name|phone|email/i.test(JSON.stringify(D)), 'no resident fields in the data file');

// SalesRabbit close-zoom (benchmark_small.mp4, frames sr_t30 / sr_t32 / sr_t33, 720 px wide):
// clear unobstructed pin diameter 70 px; median longer roof side 70 px (range 60–90). Ratio 1.00.
// Compare at the zoom where a demo house occupies a similar fraction of a 390 CSS-px iPhone viewport.
// MapLibre project() uses worldSize = 512 × 2^z (Transform.tileSize is 512).
const SR_PIN = 70, SR_HOUSE = 70, SR_SCREEN = 720, SR_RATIO = SR_PIN / SR_HOUSE, VIEW = 390;
const src = fs.readFileSync(path.join(__dirname, '..', 'app', 'map', 'MapEngine.js'), 'utf8');
const stopsM = src.match(/const PIN_STOPS = (\[\[.*?\]\]);/);
ok(!!stopsM, 'MapEngine.js exports a PIN_STOPS table');
const PIN_STOPS = stopsM ? JSON.parse(stopsM[1]) : [];
const DISC = 25, RING = 2, HAIR = 1, PIN_DIAM = DISC + 2 * (RING + HAIR);   // 31 CSS px at scale 1 (PinStudio geometry)
const scaleAt = z => {
  if (z <= PIN_STOPS[0][0]) return PIN_STOPS[0][1];
  if (z >= PIN_STOPS[PIN_STOPS.length - 1][0]) return PIN_STOPS[PIN_STOPS.length - 1][1];
  for (let i = 1; i < PIN_STOPS.length; i++) if (z <= PIN_STOPS[i][0]) {
    const a = PIN_STOPS[i - 1], b = PIN_STOPS[i]; return a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0]);
  }
  return 1;
};
const project = (lng, lat, z) => {
  const s = 512 * Math.pow(2, z), sin = Math.sin(lat * Math.PI / 180);
  return [(lng + 180) / 360 * s, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s];
};
const houseLong = (ring, z) => {
  const pts = ring.map(p => project(p[0], p[1], z));
  const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
  return Math.max(Math.max.apply(null, xs) - Math.min.apply(null, xs), Math.max.apply(null, ys) - Math.min.apply(null, ys));
};
const med = a => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const SR_FRAC = SR_HOUSE / SR_SCREEN;
const at = [16, 17, 18, 19].map(z => {
  const house = med(D.rows.map(r => houseLong(r[5], z))), diam = PIN_DIAM * scaleAt(z);
  return { z, house, diam, ratio: diam / house, frac: house / VIEW, scale: scaleAt(z) };
}).sort((a, b) => Math.abs(a.frac - SR_FRAC) - Math.abs(b.frac - SR_FRAC))[0];
const err = Math.abs(at.ratio - SR_RATIO) / SR_RATIO;
ok(err <= 0.20, 'pin/house at z' + at.z + ' (house ' + (at.frac * 100).toFixed(1) + '% of screen, matching SR close-zoom ' + (SR_FRAC * 100).toFixed(1) + '%) is ' + at.ratio.toFixed(2) + ' = within ±20% of SalesRabbit ' + SR_RATIO.toFixed(2) + ' (err ' + (err * 100).toFixed(1) + '%)', at);

console.log('\n' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
