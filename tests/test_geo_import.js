#!/usr/bin/env node
// Address-first CSV importer: rules (GeoCore), Doorway CSV format, geocoder chain (index -> cache -> Nominatim 1 req/s -> Census -> Esri stub), pipeline + fixtures.
// No network: fetch is mocked, the clock is virtual. Fake data only (tests/fixtures/geo, built by tools/make_geo_test_csvs.js).
const fs = require('fs'), vm = require('vm'), path = require('path');
const G = require('../app/import/GeoCore.js'), C = require('../app/import/CsvFormat.js'), GC = require('../app/import/Geocoders.js'), GI = require('../app/import/GeoImport.js');
const win = {}; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'demo', 'doors.js'), 'utf8'), { window: win });
const D = win.CA_DEMO_DOORS, doors = D.rows, FIX = process.env.CA_GEO_FIX || path.join(__dirname, 'fixtures', 'geo');
let pass = 0, fail = 0;
const ok = (c, n, i) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (i !== undefined ? ' → ' + JSON.stringify(i).slice(0, 400) : '')); } };
const eq = (a, b, n) => ok(JSON.stringify(a) === JSON.stringify(b), n, { got: a, want: b });
const east = (p, m) => ({ lat: p.lat, lng: p.lng + m / (111320 * Math.cos(p.lat * Math.PI / 180)) });
const P = { lat: 39.6118, lng: -104.7742 };
const run = async f => { await f(); };

(async () => {
  console.log('GeoCore: thresholds and decisions');
  const rooftop = { lat: P.lat, lng: P.lng, type: 'rooftop', score: 98, source: 'x' }, interp = { lat: P.lat, lng: P.lng, type: 'street_interpolated', score: 85, source: 'census' };
  const st = (m, ref, bld) => G.decide({ csv: east(P, m), ref: ref || rooftop, csvInBuilding: bld === undefined ? null : bld }).status;
  eq([st(0), st(24.5), st(25.5), st(74.5), st(75.5)], ['verified', 'verified', 'accepted_check', 'accepted_check', 'mismatch_review'], '0 / 24.5 m verified · 25.5 and 74.5 m accepted + flagged · 75.5 m flagged (building unknown)');
  ok(Math.abs(G.haversine(P, east(P, 100)) - 100) < 0.5, 'haversine: 100 m east = 100 m (±0.5)');
  eq(st(150, rooftop, false), 'corrected', '> 75 m, rooftop reference, CSV point not in a building -> corrected');
  eq(st(150, rooftop, true), 'mismatch_review', '> 75 m but the CSV point is inside a building -> flagged, not moved');
  eq(st(150, rooftop, null), 'mismatch_review', '> 75 m, building unknown -> flagged, not moved');
  eq(st(150, interp, false), 'mismatch_review', '> 75 m, street-interpolated reference -> never auto-corrected');
  eq(st(150, Object.assign({}, rooftop, { score: 80 }), false), 'mismatch_review', '> 75 m, rooftop type but score < 95 -> not auto-corrected');
  ok(G.decide({ csv: east(P, 150), ref: rooftop, csvInBuilding: false, autoCorrect: false }).status === 'mismatch_review', 'auto-correct can be switched off');
  const c = G.decide({ csv: east(P, 150), ref: rooftop, csvInBuilding: false });
  ok(Math.abs(c.lat - P.lat) < 1e-9 && c.dist_m > 149 && c.dist_m < 151, 'corrected point = the reference; distance recorded', c);
  eq(G.decide({ csv: null, ref: rooftop }).status, 'geocoded', 'no CSV point + rooftop reference -> geocoded');
  eq(G.decide({ csv: null, ref: interp }).status, 'geocoded_approx', 'no CSV point + street-interpolated reference -> geocoded_approx (marked)');
  eq(G.decide({ csv: null, ref: { lat: 1, lng: 1, type: 'street', score: 50 } }).status, 'needs_review', 'street-only match is not drawn');
  eq(G.decide({ csv: null, ref: null }).status, 'geocode_failed', 'no CSV point and no match -> geocode_failed');
  eq(G.decide({ csv: P, ref: null }).status, 'unchecked', 'CSV point, no reference found -> unchecked (CSV point kept)');
  console.log('GeoCore: coordinates, addresses');
  eq(G.coords('39.61', '-104.77').state, 'ok', 'valid pair');
  const sw = G.coords('-104.77', '39.61'); ok(sw.state === 'swapped' && sw.lat === 39.61 && sw.lng === -104.77, 'reversed pair that lands in the US is swapped', sw);
  eq([G.coords('0', '0').state, G.coords('', '').state, G.coords('abc', '1').state, G.coords('10', '10').state, G.coords('95', '-104').state], ['bad', 'missing', 'bad', 'bad', 'bad'], '0,0 · blank · text · outside the US · out of range');
  eq(G.addrKey({ address: '100 South Demo Street.', city: 'Centennial', state: 'co', zip: '80015-1234' }), G.addrKey({ address: '100 S DEMO ST', city: 'CENTENNIAL', state: 'CO', zip: '80015' }), 'address key ignores case, punctuation, South/S, Street/ST and zip+4');
  ok(G.zip5('2134') === '02134' && G.zip5(2134) === '02134' && G.zip5('80013-1234') === '80013' && G.zip5('') === '', 'zip is always 5-digit text');
  ok(G.hasAddress({ address: '12 DEMO ST' }) && !G.hasAddress({ address: 'Pin 39.1, -104.1' }) && !G.hasAddress({ address: 'MAIN ST' }) && !G.hasAddress({ address: '' }), 'hasAddress: needs a house number + street; coordinate-only labels do not count');
  const sh = G.sharedPoints([1, 2, 3, 4, 5].map(i => ({ key: 'a' + i, lat: 39.1, lng: -104.1 })).concat([{ key: 'b', lat: 39.2, lng: -104.2 }]));
  ok(sh.size === 5 && !sh.has('b'), 'more than 3 addresses on one point are flagged as shared');

  console.log('Doorway CSV format');
  eq(C.HEADERS_21.length + C.EXTRAS.length, 28, '21 columns + 7 extras');
  eq(C.HEADERS_21.slice(0, 3).concat(C.HEADERS_21.slice(-3)), ['Assigned to (email)', 'Assigned to (name)', 'Status', 'Appointment', 'Date Created', 'Date Updated'], 'column order');
  eq(C.EXTRAS, ['Pack_ID', 'LUID', 'Wireless_Tier', 'Wireless_activation_date', 'Possible_stale_address', 'Release_date', 'Newly_released'], 'extras');
  const mixedText = fs.readFileSync(path.join(FIX, 'geo_mixed_28col.csv'), 'utf8'), mixed = C.parse(mixedText);
  ok(mixedText.charCodeAt(0) === 0xFEFF && /\r\n/.test(mixedText), 'fixture is UTF-8 with BOM and CRLF');
  eq(C.detect(mixed[0]).format, 'doorway28', 'detect: 28-column file');
  eq(C.detect(C.parse(fs.readFileSync(path.join(FIX, 'geo_21col_core.csv'), 'utf8'))[0]).format, 'doorway21', 'detect: 21-column file');
  eq(C.detect(C.HEADERS_21.filter(h => !/Campaign|Updated/.test(h))).format, 'salesrabbit', 'detect: old 19-column SalesRabbit file');
  eq(C.detect(['address', 'lat']).format, 'other', 'detect: anything else');
  const zi = mixed[0].indexOf('Postal Code'), bos = mixed.find(r => r[mixed[0].indexOf('Address')] === '10 FAKE ST');
  ok(bos && bos[zi] === '02134' && mixed.slice(1).every(r => /^\d{5}$/.test(r[zi])), 'zips are 5-digit text (02134 keeps its zero)', bos && bos[zi]);
  eq(C.parse(C.toCsv([['a', 'b,c', 'd"e', 'x\ny']])), [['a', 'b,c', 'd"e', 'x\ny']], 'quotes, commas, newlines round-trip; BOM stripped on read');
  ok(mixed.slice(1).every(r => r.length === 28), 'every fixture row has 28 cells');

  eq([C.statusAlias('Prospects'), C.statusAlias(' wireless likely '), C.statusAlias('Wireless Maybe'), C.statusAlias('Sold')], ['NEW', 'WRL', 'WRM', ''], 'Doorway statuses Prospects / Wireless Likely / Wireless Maybe map to NEW / WRL / WRM (original kept by the importer)');
  console.log('Geocoders: local index, cache, rate limit, providers');
  let clock = 1e12; const now = () => clock, sleep = ms => { clock += ms; return Promise.resolve(); };
  const jres = (o, status) => ({ ok: !status || status < 400, status: status || 200, json: async () => o });
  const calls = [], mk = handler => async url => { calls.push({ url: String(url), at: clock }); return handler(String(url)); };
  const idx = GC.demoIndex(D), d5 = doors[5], a5 = { address: d5[2] + ' ' + d5[3], city: D.city, state: D.state, zip: d5[4] };
  const r5 = idx.lookup(a5); ok(r5 && r5.type === 'rooftop' && Math.abs(r5.lat - d5[0]) < 1e-9 && r5.ring, 'demo index: finds a door by address (case / suffix insensitive)');
  ok(idx.lookup({ address: d5[2] + ' South ' + 'NOWHERE', zip: d5[4] }) === null, 'demo index: unknown address -> null');
  ok(await idx.buildingAt({ lat: d5[0], lng: d5[1] }) === true && await idx.buildingAt({ lat: 39.5, lng: -104.5 }) === null, 'demo index: inside a footprint = true, elsewhere = unknown (null)');

  const nomHit = polygon => jres([{ lat: '39.6118', lon: '-104.7742', address: { house_number: '77' }, geojson: polygon || { type: 'Polygon', coordinates: [[[-104.7743, 39.6117], [-104.7741, 39.6117], [-104.7741, 39.6119], [-104.7743, 39.6119], [-104.7743, 39.6117]]] } }]);
  const A = { address: '77 TEST WAY', city: 'AURORA', state: 'CO', zip: '80013' };
  let g = GC.create({ fetch: mk(() => nomHit()), now, sleep, demo: { rows: [] } });
  let t0 = clock; const ref = await g.locate(A);
  ok(ref && ref.type === 'rooftop' && ref.source === 'nominatim' && ref.score === 98 && ref.ring.length === 5, 'Nominatim building polygon -> rooftop, with the footprint ring', ref);
  ok(/nominatim\.openstreetmap\.org\/search\?/.test(calls[0].url) && /polygon_geojson=1/.test(calls[0].url) && /street=77\+TEST\+WAY|street=77%20TEST%20WAY/.test(calls[0].url) && /countrycodes=us/.test(calls[0].url), 'Nominatim request: structured street, US only, polygon', calls[0].url);
  const before = calls.length; await g.locate(Object.assign({}, A, { address: '77 Test Way.' })); ok(calls.length === before, 'second lookup of the same address (spelled differently) is served from the cache');
  g = GC.create({ fetch: mk(() => jres([])), now, sleep, demo: { rows: [] }, providers: null }); calls.length = 0;
  await g.locate(A); const afterMiss = calls.length; await g.locate(A); ok(calls.length === afterMiss && g.cache.size() === 1, 'a miss is cached too (no repeat lookups for an unknown address)');
  // rate limit: 6 lookups, each spaced >= 1000 ms between Nominatim starts
  calls.length = 0; g = GC.create({ fetch: mk(u => /nominatim/.test(u) ? jres([]) : jres({ result: { addressMatches: [] } })), now, sleep, demo: { rows: [] }, censusMs: 0 });
  await Promise.all([1, 2, 3, 4, 5, 6].map(i => g.locate({ address: i + ' RATE ST', city: 'AURORA', state: 'CO', zip: '80013' })));
  const nom = calls.filter(x => /nominatim/.test(x.url)), gaps = nom.slice(1).map((x, i) => x.at - nom[i].at);
  ok(nom.length === 6 && gaps.every(x => x >= 1000), 'Nominatim: 6 parallel lookups run one at a time, >= 1000 ms apart (min gap ' + Math.min.apply(null, gaps) + ' ms)', gaps);
  // street-only Nominatim answer, then Census fills in (interpolated)
  calls.length = 0;
  g = GC.create({ fetch: mk(u => /nominatim/.test(u) ? jres([{ lat: '39.6', lon: '-104.7', address: { road: 'X' }, geojson: { type: 'LineString', coordinates: [] } }]) : jres({ result: { addressMatches: [{ coordinates: { x: -104.7745, y: 39.6119 } }] } })), now, sleep, demo: { rows: [] } });
  const ci = await g.locate(A); ok(ci && ci.type === 'street_interpolated' && ci.source === 'census', 'no house-number match at Nominatim -> Census answer, marked street_interpolated', ci);
  g = GC.create({ fetch: mk(() => jres([{ lat: '39.6', lon: '-104.7', address: { house_number: '77' }, geojson: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } }])), now, sleep, demo: { rows: [] } });
  const li = await g.locate(A); ok(li && li.type === 'street_interpolated' && li.score === 85, 'Nominatim address-range line = street_interpolated, not rooftop', li);
  g = GC.create({ fetch: mk(() => jres([{ lat: '39.6', lon: '-104.7', address: { house_number: '77' }, geojson: { type: 'Point', coordinates: [-104.7, 39.6] } }])), now, sleep, demo: { rows: [] } });
  const pt = await g.locate(A); ok(pt && pt.type === 'rooftop' && pt.score === 95 && !pt.ring, 'Nominatim address node = rooftop (95)', pt);
  // Census blocked by CORS in a browser: TypeError, provider switches itself off, chain returns nothing, no crash
  calls.length = 0; g = GC.create({ fetch: mk(u => { if (/census/.test(u)) throw new TypeError('Failed to fetch'); return jres([]); }), now, sleep, demo: { rows: [] } });
  const cb = await g.locate(A); await g.locate({ address: '78 TEST WAY', city: 'AURORA', state: 'CO', zip: '80013' });
  ok(cb === null && g.blocked().includes('census:cors') && calls.filter(x => /census/.test(x.url)).length === 1, 'Census CORS failure: provider marked blocked (cors) after one try; lookups still finish', g.blocked());
  calls.length = 0; g = GC.create({ fetch: mk(() => { throw new Error('offline'); }), now, sleep, demo: { rows: [] }, providers: null });
  await g.locate(A); await g.locate(A); ok(calls.length >= 2 && g.cache.size() === 0, 'a failed request (offline) is never cached as "not found"');
  // Nominatim 429 -> stop calling it
  calls.length = 0; g = GC.create({ fetch: mk(u => /nominatim/.test(u) ? jres({}, 429) : jres({ result: { addressMatches: [] } })), now, sleep, demo: { rows: [] } });
  await g.locate(A); await g.locate({ address: '78 TEST WAY', city: 'AURORA', state: 'CO', zip: '80013' });
  ok(g.blocked().includes('nominatim:rate_limited') && calls.filter(x => /nominatim/.test(x.url)).length === 1, 'Nominatim 429: provider backs off for the session', g.blocked());
  // Esri stub
  calls.length = 0; g = GC.create({ fetch: mk(() => jres([])), now, sleep, demo: { rows: [] } });
  const es = g.providers.find(p => p.id === 'esri'); ok(!es.enabled() && await es.geocode(A) === null && !calls.some(x => /arcgis/.test(x.url)), 'Esri stub: disabled without a key, never calls the network');
  calls.length = 0; g = GC.create({ fetch: mk(u => /arcgis/.test(u) ? jres({ candidates: [{ location: { x: -104.7, y: 39.6 }, score: 99, attributes: { Addr_type: 'PointAddress' } }] }) : jres([])), now, sleep, demo: { rows: [] }, esriKey: 'TEST-KEY', providers: null });
  const eg = await g.providers.find(p => p.id === 'esri').geocode(A); ok(eg && eg.type === 'rooftop' && eg.nocache === true, 'Esri stub with a key: rooftop result flagged do-not-cache (storage terms)', eg);
  // persistence
  const store = {}, ls = { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } };
  g = GC.create({ fetch: mk(() => nomHit()), now, sleep, demo: { rows: [] }, storage: ls }); await g.locate(A); g.cache.flush();
  calls.length = 0; const g2 = GC.create({ fetch: mk(() => { throw new Error('offline'); }), now, sleep, demo: { rows: [] }, storage: ls });
  ok((await g2.locate(A)).source === 'nominatim' && !calls.length, 'cache survives a reload (localStorage) and works offline');
  clock += 100 * 864e5; ok(GC.create({ fetch: mk(() => jres([])), now, sleep, demo: { rows: [] }, storage: ls }).peek(A) === undefined, 'cache entries expire (90 days)');

  console.log('Pipeline: the fixture files');
  const toItems = (text) => { const g = C.parse(text), h = g[0], ix = n => h.indexOf(n); return g.slice(1).map(c => ({ key: G.addrKey({ address: c[ix('Address')], city: c[ix('City')], state: c[ix('State/Region')], zip: c[ix('Postal Code')] }),
    addr: { address: c[ix('Address')], city: c[ix('City')], state: c[ix('State/Region')], zip: c[ix('Postal Code')] }, latText: c[ix('Latitude')], lngText: c[ix('Longitude')], note: c[ix('Notes')] })); };
  const items = toItems(mixedText); calls.length = 0;
  const geoNet = u => /nominatim\.openstreetmap\.org\/reverse/.test(u) ? jres({ error: 'Unable to geocode' }) : /nominatim/.test(u) ? jres([]) : jres({ result: { addressMatches: [] } });   // nothing mapped off the demo index
  const ge = GC.create({ fetch: mk(geoNet), now, sleep, demo: D, censusMs: 0 }), pl = GI.pipeline({ geocoder: ge, maxRemote: 200 });
  const info = await pl.run(items), dec = items.map(it => Object.assign({ it }, { geo: pl.decide(it) })), S = G.summarize(dec);
  const by = {}; dec.forEach(d => { by[d.geo.status] = (by[d.geo.status] || 0) + 1; });
  console.log('    statuses: ' + JSON.stringify(by));
  eq([S.total, S.verified, S.accepted_check, S.mismatch_review, S.corrected, S.geocoded, S.unchecked, S.failed, S.swapped], [25, 8 + 2, 3, 2, 3, 3, 3, 1, 2], 'summary: 25 rows -> 10 verified (8 + 2 reversed fixed) · 3 check · 2 mismatch · 3 corrected · 3 geocoded · 3 not checked · 1 not found · 2 swapped');
  ok(S.flagged === 5, 'flagged = 25-75 m + > 75 m (5)', S.flagged);
  const row = n => dec.find(d => d.it.note.includes(n)).geo;
  const cor = row('corrected: about 150'), ver = row('verified: 3.6'), swp = row('lat/lng reversed'), mis = row('mismatch_review'), zero = row('0,0');
  ok(cor.status === 'corrected' && cor.dist_m > 140 && cor.dist_m < 160 && cor.orig.lat !== '' && Number(cor.orig.lat) !== cor.lat, 'corrected row: point moved to the address, ORIGINAL CSV coordinates kept as text', cor);
  ok(ver.status === 'verified' && Number(ver.orig.lat) === ver.lat && ver.dist_m < 5, 'verified row keeps its CSV point', ver);
  ok(swp.swapped && swp.status === 'verified' && swp.lat > 39 && swp.lng < -104, 'swapped row: fixed, then verified', swp);
  ok(mis.status === 'mismatch_review' && mis.lat === Number(mis.orig.lat), 'point on another roof 150+ m away: flagged, CSV point kept (never moved)', mis);
  ok(zero.bad_coords && zero.status === 'geocoded' && zero.orig.lat === '0', '0,0 treated as missing: geocoded from the address; "0" kept as the original', zero);
  const un = row('not checked'), nf = row('cannot be placed'), bst = row('zip keeps'); ok(un.status === 'unchecked' && nf.status === 'geocode_failed' && nf.error && bst.status === 'unchecked', 'fake addresses: unchecked (CSV point kept) / not found (error shown)', [un.status, nf.status, nf.error, bst.status]);
  const fields = GI.leadFields(cor); ok(fields.geo_status === 'corrected' && fields.lat_src === cor.orig.lat && /^[\d.-]+,[\d.-]+$/.test(fields.geo_ref) && fields.geo_src === 'demo_index/rooftop' && Object.values(fields).every(v => typeof v === 'string'), 'lead fields are text: geo_status, geo_dist_m, geo_src, geo_ref, lat_src, lng_src, geo_note', fields);
  ok(calls.filter(x => /nominatim\.openstreetmap\.org\/search/.test(x.url)).length === 4, 'remote lookups only for addresses the index did not know (3 fake + 1 not found = 4 searches)', calls.map(x => x.url.slice(0, 80)));
  ok(calls.filter(x => /\/reverse/.test(x.url)).length === 3, 'building check (reverse) only for the 3 far rooftop rows that were not on a known roof', calls.filter(x => /\/reverse/.test(x.url)).length);
  // budget + skip-the-rest
  const many = []; for (let i = 0; i < 40; i++) many.push({ key: 'k' + i, addr: { address: (100 + i) + ' MANY ST', city: 'AURORA', state: 'CO', zip: '80013' }, latText: '39.6' + i, lngText: '-104.7', note: '' });
  calls.length = 0; const gb = GC.create({ fetch: mk(geoNet), now, sleep, demo: { rows: [] }, censusMs: 0 }), pb = GI.pipeline({ geocoder: gb, maxRemote: 10 }), rb = await pb.run(many);
  ok(calls.filter(x => /search/.test(x.url)).length === 10 && rb.skipped === 30 && many.every(it => pb.decide(it).status === 'unchecked'), 'budget: 40 rows with coordinates -> 10 looked up (an even sample), 30 reported as not checked', [rb.skipped]);
  const ms = []; for (let i = 0; i < 12; i++) ms.push({ key: 'm' + i, addr: { address: (200 + i) + ' MISS ST', city: 'AURORA', state: 'CO', zip: '80013' }, latText: '', lngText: '', note: '' });
  calls.length = 0; const pm = GI.pipeline({ geocoder: GC.create({ fetch: mk(geoNet), now, sleep, demo: { rows: [] } }), maxRemote: 0 }); await pm.run(ms);
  ok(calls.filter(x => /search/.test(x.url)).length === 12, 'rows with NO coordinates are always geocoded, whatever the budget (12/12)');
  calls.length = 0; const pc = GI.pipeline({ geocoder: GC.create({ fetch: mk(geoNet), now, sleep, demo: { rows: [] } }), maxRemote: 50 }); let n = 0; const rp = pc.run(many.slice(0, 20).map(x => Object.assign({}, x, { key: 'c' + x.key })), () => { if (++n === 4) pc.cancel(); }); await rp;
  ok(calls.filter(x => /search/.test(x.url)).length < 20, 'Skip the rest stops the lookups early', calls.length);
  // offline / no remote: demo index only
  const po = GI.pipeline({ geocoder: GC.create({ fetch: null, now, sleep, demo: D, providers: [GC.demoIndex(D)] }) }); await po.run(items);
  ok(items.filter(it => po.decide(it).status === 'verified').length === 10 && items.some(it => po.decide(it).status === 'unchecked'), 'no network: index rows still verify; the rest stay unchecked (no crash)');
  // 21-column file works the same
  const core = toItems(fs.readFileSync(path.join(FIX, 'geo_21col_core.csv'), 'utf8')), pk = GI.pipeline({ geocoder: ge }); await pk.run(core);
  eq(core.map(it => pk.decide(it).status), ['verified', 'accepted_check'], '21-column file: exact point verified, 33 m point accepted + flagged');
  const ao = toItems(fs.readFileSync(path.join(FIX, 'geo_address_only_28col.csv'), 'utf8')), pa = GI.pipeline({ geocoder: ge }); await pa.run(ao);
  eq(ao.map(it => pa.decide(it).status), ['geocoded', 'geocoded', 'geocoded', 'geocoded', 'geocoded', 'geocode_failed'], 'address-only file: 5 placed from the address, 1 not found');

  console.log('Fixtures are fake');
  const known = new Set(doors.map(d => d[2] + ' ' + d[3])), addrs = mixed.slice(1).map(r => r[mixed[0].indexOf('Address')]);
  ok(addrs.every(a => known.has(a) || /DEMO|FAKE/.test(a)), 'every fixture address is a public demo-index point or an obviously fake one');
  const all = fs.readdirSync(FIX).map(f => fs.readFileSync(path.join(FIX, f), 'utf8')).join('\n');
  ok(!/@/.test(all) && /303-555-/.test(all) && !/\b(?!303-555)\d{3}-\d{3}-\d{4}\b/.test(all), 'no emails; phones are all 303-555-xxxx');
  console.log('\n' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
