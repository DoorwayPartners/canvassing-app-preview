#!/usr/bin/env node
// e2e · import gates on a phone (Owner), fake data only: a 1,614-row CSV goes TEST_10 (10 doors) → confirm → batch of 1,500 → last batch of 100; rows with an address
// but no GPS are held as NEEDS_GEOCODE (own tab + CSV download) and never become pins. The gate state survives, nothing is imported twice.
const H = require('./harness.js'), C = require('../../app/import/CsvFormat.js'), fs = require('fs');
(async () => {
  const t = await H.start('import gates', { gates: true }), p = t.page, ok = t.ok;
  await p.route(/nominatim\.openstreetmap\.org/, r => r.fulfill({ json: /\/reverse/.test(r.request().url()) ? { error: 'Unable to geocode' } : [], headers: { 'access-control-allow-origin': '*' } }));
  await t.context.addInitScript(() => { window.DF_CONFIG_OVERRIDE = Object.assign(window.DF_CONFIG_OVERRIDE || {}, { GEO_MAX_REMOTE: 0 }); });   // no address lookups (1 per second): the gates, not the geocoder, are under test
  await p.reload();
  await H.signIn(p, 'owner', '123456');
  const d0 = await p.evaluate(() => { const r = DF.sync.all()[0]; return { lat: +r.lat, lng: +r.lng, c: r.city, s: r.state }; });
  const N = +process.env.GN || 1610, rows = [C.HEADERS];
  const BASE = { 'Status': 'Prospects', 'First Name': 'Gate', 'City': d0.c, 'State/Region': d0.s, 'Campaign Name': 'GATE TEST', 'Pack_ID': 'DEMO-PACK-1' }, row = o => C.HEADERS.map(h => o[h] !== undefined ? o[h] : (BASE[h] || ''));
  for (let i = 0; i < N; i++) rows.push(row({ 'Last Name': 'G' + i, 'Address': (9000 + i) + ' GATETEST ST', 'Latitude': (d0.lat + (i % 40) * 1e-4).toFixed(6), 'Longitude': (d0.lng + Math.floor(i / 40) * 1e-4).toFixed(6) }));
  for (let i = 0; i < 4; i++) rows.push(row({ 'Last Name': 'NG' + i, 'Address': (7700 + i) + ' NOGPS AVE' }));                                // address, no GPS → NEEDS_GEOCODE
  rows.push(row({ 'Last Name': 'Bad', 'Address': '1 DEMO BADSTATUS ST', 'Latitude': d0.lat.toFixed(6), 'Longitude': d0.lng.toFixed(6), 'Status': 'Not A Status' }));   // plain invalid
  const gateDoors = () => p.evaluate(() => DF.sync.all().filter(r => /GATETEST ST/.test(r.address)).length);
  await H.tab(p, 'admin'); await p.click('.team-seg [data-team="import"]');
  const T0 = Date.now();
  await p.setInputFiles('#csv-input', { name: 'gate_test.csv', mimeType: 'text/csv', buffer: Buffer.from(C.toCsv(rows)) });
  await p.waitForSelector('#import-preview:not([hidden])', { timeout: 90000 });
  await p.waitForFunction(() => DF.imports.gatePlan() && DF.imports.gatePlan().pending, null, { timeout: 90000 });
  console.log('  (preview ready after ' + (Date.now() - T0) + ' ms for ' + (N + 5) + ' rows)');
  let g = await p.evaluate(() => { const x = DF.imports.gatePlan(); return { stage: x.stage, take: x.take.length, held: x.held.length, pending: x.pending, batches: x.batches }; });
  ok(g.stage === 'TEST_10' && g.take === 10 && g.pending === N && g.held === 4 && g.batches === 2, 'a fresh file starts at TEST_10: 10 doors now, 1,600 more in 2 batches, 4 rows held', g);
  ok(/Import test: 10 doors/.test(await p.textContent('#pv-submit')) && /first 10 doors/.test(await p.textContent('#pv-gate')) && /2 batches of up to 1500/.test(await p.textContent('#pv-gate')) && /4 rows NEEDS_GEOCODE/.test(await p.textContent('#pv-gate')), 'the button and banner say test / batches / held', await p.textContent('#pv-gate'));
  ok(await p.isVisible('#pv-tab-geo') && /Needs geocode \(4\)/.test(await p.textContent('#pv-tab-geo')), 'a "Needs geocode (4)" tab appears');
  await p.click('#pv-tab-geo');
  ok(await p.locator('#pv-body tr').count() === 4 && (await p.textContent('#pv-body')).split('NEEDS_GEOCODE').length === 5, 'that tab lists exactly the 4 held rows, tagged NEEDS_GEOCODE');
  ok(/Invalid/.test(await p.textContent('#pv-tab-invalid')) && (await p.textContent('#pv-tab-invalid')).includes('5'), 'Invalid counts the 4 held rows + the bad status (5)', await p.textContent('#pv-tab-invalid'));
  await p.click('#pv-tab-all'); await p.evaluate(() => document.getElementById('pv-gate').scrollIntoView({ block: 'center' })); await p.waitForTimeout(400);
  await t.shot('gate-01-test10.png');                                              // banner: test of 10, 2 batches, 4 rows NEEDS_GEOCODE
  await p.click('#pv-tab-geo');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#pv-geo-csv')]), csv = fs.readFileSync(await dl.path(), 'utf8'), L = csv.split('\r\n').filter(Boolean);
  ok(csv.charCodeAt(0) === 0xFEFF && /^\uFEFFLine,Geo_status,Reason,/.test(L[0]) && L.length === 5 && L.slice(1).every(l => /NEEDS_GEOCODE/.test(l) && /NOGPS AVE/.test(l)), 'the geocode CSV has the 4 held rows with status NEEDS_GEOCODE', L.slice(0, 2));
  // TEST_10
  await p.click('#pv-submit'); await p.waitForFunction(() => DF.imports.gatePlan() && DF.imports.gatePlan().stage === 'CONFIRM', null, { timeout: 60000 });
  ok(await gateDoors() === 10, 'the test import put exactly 10 doors on the map', await gateDoors());
  ok(await p.isDisabled('#pv-submit') && /Confirm the test first/.test(await p.textContent('#pv-submit')) && await p.isVisible('#pv-confirm'), 'before confirming, Import is locked and "Test looks right: continue" shows');
  await p.evaluate(() => document.getElementById('pv-confirm').scrollIntoView({ block: 'end' })); await p.waitForTimeout(3500);
  await t.shot('gate-02-confirm.png');                                             // Import locked, "Test looks right: continue"
  await p.evaluate(() => document.getElementById('pv-submit').click()); await p.waitForTimeout(300);
  ok(await gateDoors() === 10, 'a forced click on the locked Import changes nothing');
  await p.click('#pv-confirm'); await p.waitForFunction(() => /^Import batch/.test(document.getElementById('pv-submit').textContent), null, { timeout: 15000 });
  ok(/Import batch 1 of 2 \(1500 doors\)/.test(await p.textContent('#pv-submit')) && !(await p.isVisible('#pv-confirm')), 'after confirming: "Import batch 1 of 2 (1500 doors)"', await p.textContent('#pv-submit'));
  // batch 1
  await p.click('#pv-submit'); await p.waitForFunction(() => DF.sync.all().filter(r => /GATETEST ST/.test(r.address)).length >= 1510, null, { timeout: 120000 });
  await p.waitForFunction(() => /Import batch 2 of 2 \(100 doors\)/.test(document.getElementById('pv-submit').textContent), null, { timeout: 30000 });
  ok(await gateDoors() === 1510, 'batch 1 added 1,500 doors (1,510 total); batch 2 is 100', await gateDoors());
  await p.click('#pv-submit'); await p.waitForFunction(() => DF.sync.all().filter(r => /GATETEST ST/.test(r.address)).length >= 1610, null, { timeout: 60000 });
  await p.waitForFunction(() => /All imported/.test(document.getElementById('pv-submit').textContent), null, { timeout: 30000 });
  ok(await gateDoors() === 1610 && await p.isDisabled('#pv-submit') && /All imported/.test(await p.textContent('#pv-submit')), 'batch 2 finishes the file: 1,610 doors, none twice; Import now says "All imported"', await gateDoors());
  ok(await p.evaluate(() => DF.sync.all().filter(r => /NOGPS AVE|BADSTATUS/.test(r.address)).length) === 0, 'the held and invalid rows never became pins');
  ok(await p.isVisible('#pv-geo-csv') && await p.isVisible('#pv-tab-geo'), 'the held rows stay downloadable after the file is done');
  await p.evaluate(() => document.getElementById('pv-geo-csv').scrollIntoView({ block: 'end' })); await p.waitForTimeout(3500);
  await t.shot('gate-03-done.png');                                                // All imported, held rows still downloadable
  await H.flush(p);
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
