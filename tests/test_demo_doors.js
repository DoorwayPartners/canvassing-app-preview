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
ok(out.length === 0, 'every demo door is INSIDE its building footprint (' + (60 - out.length) + '/60)', out.map(r => r[2] + ' ' + r[3]));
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
console.log('\n' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
