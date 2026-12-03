#!/usr/bin/env node
// Canvassing App 2.1 — import gates (app/import/ImportGates.js): TEST_10 first, confirm, batches of at most 1,500, NEEDS_GEOCODE rows held and exported. Pure logic, fake rows only.
const GT = require('../app/import/ImportGates.js');
let pass = 0, fail = 0;
const ok = (c, n, i) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (i !== undefined ? ' → ' + JSON.stringify(i).slice(0, 300) : '')); } };
console.log('Import gates');
const mk = (n, bad) => Array.from({ length: n }, (_, i) => ({ line: i + 2, ok: true, errors: [], raw: { address: (100 + i) + ' DEMO ST' } })).concat((bad || []).map((e, j) => ({ line: n + 2 + j, ok: false, errors: [e.err], raw: { address: e.addr }, cells: ['x'] })));
let rows = mk(3200), st = GT.fresh();
let p = GT.plan(rows, st);
ok(p.stage === 'TEST_10' && p.take.length === 10 && p.take[0].line === 2 && p.take[9].line === 11, 'a 3,200-row file starts with TEST_10: the first 10 valid rows only');
st = GT.record(st, p.stage, p.take); p = GT.plan(rows, st);
ok(p.stage === 'CONFIRM' && p.take.length === 0, 'after the test nothing more is importable until the owner confirms');
st = GT.confirm(st); p = GT.plan(rows, st);
ok(p.stage === 'BATCH' && p.take.length === 1500 && p.batchNo === 1 && p.batches === 3 && p.take[0].line === 12, 'then batches of at most 1,500 (3 batches for the remaining 3,190)', { n: p.take.length, no: p.batchNo, of: p.batches });
const sizes = [];
for (let guard = 0; guard < 10 && p.stage === 'BATCH'; guard++) { sizes.push(p.take.length); st = GT.record(st, 'BATCH', p.take); p = GT.plan(rows, st); }
ok(sizes.join() === '1500,1500,190' && p.stage === 'DONE' && st.lines.length === 3200, 'batches 1,500 + 1,500 + 190, then DONE; every row imported exactly once', { sizes, imported: st.lines.length });
ok(new Set(st.lines).size === 3200, 'no row is in two batches');
const small = mk(7); p = GT.plan(small, GT.fresh()); st = GT.record(GT.fresh(), p.stage, p.take);
ok(p.stage === 'TEST_10' && p.take.length === 7 && GT.plan(small, st).stage === 'DONE', 'a file of 10 rows or fewer is just the test (7 rows → import → DONE, no confirm step)');
ok(GT.plan(mk(50), GT.fresh(), { batchMax: 99999 }).batches <= 1 && GT.plan(mk(5000), GT.confirm(GT.record(GT.fresh(), 'TEST_10', [])), { batchMax: 99999 }).take.length === 1500, 'a batch limit above 1,500 is ignored');
// NEEDS_GEOCODE
const mixed = mk(20, [{ err: 'needs Latitude/Longitude to place the pin (no free geocoder)', addr: '55 DEMO ELM ST' }, { err: 'address not found and no usable Latitude / Longitude', addr: '9 DEMO OAK AVE' },
  { err: 'missing Address and Latitude/Longitude', addr: '' }, { err: 'unknown status XYZ', addr: '3 DEMO PINE RD' }, { err: 'invalid coordinates', addr: 'Pin 1, 2' }, { err: 'bad Postal Code', addr: '7 DEMO BIRCH LN' }]);
const held = mixed.filter(GT.needsGeocode);
ok(held.length === 2 && held.map(r => r.raw.address).join() === '55 DEMO ELM ST,9 DEMO OAK AVE', 'NEEDS_GEOCODE = address present, only the pin position is missing/unfound (not: no address, bad status, bad zip, pin-label rows)', held.map(r => r.raw.address));
p = GT.plan(mixed, GT.fresh());
ok(p.take.length === 10 && p.take.every(r => r.ok) && p.held.length === 2 && p.pending === 20, 'held rows are never part of a batch; they are listed beside it');
const csv = GT.geocodeCsv(mixed, ['Address']);
ok(csv.charCodeAt(0) === 0xFEFF && /^\uFEFFLine,Geo_status,Reason,Address\r\n/.test(csv) && (csv.match(/NEEDS_GEOCODE/g) || []).length === 2, 'the export is a BOM CSV with the two held rows, status NEEDS_GEOCODE, and the reason');
console.log('\n' + (fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
