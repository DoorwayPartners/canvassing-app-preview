#!/usr/bin/env node
// e2e · a Doorway-format (28-column) CSV whose Status column carries SalesRabbit names imports with the app's REAL status codes and icons
// (Prospects -> NEW, Wireless Likely -> WRL, Wireless Maybe -> WRM, ...), keeps the original text as "CSV Status", and the codes survive the round trip to the door card.
// Rows are built from the demo doors already on the map (fake data); Nominatim is stubbed.
const H = require('./harness.js'), C = require('../../app/import/CsvFormat.js');
const CASES = [['Prospects', 'NEW'], ['Wireless Likely', 'WRL'], ['Wireless Maybe', 'WRM'], ['Wireless Customer', 'WCUST'], ['Current DSL', 'CDSL'], ['Cell Phone', 'CELL'], ['Fiber Slap!', 'SOLD'],
  ['Priority Go Back', 'P_GB'], ['Appointment Set', 'APPT'], ['Appointment Missed', 'APPT_MISS'], ['Not Qualified', 'NQ'], ['New Release', 'NREL'], ['Earlier Release', 'EREL'],
  ['Possible Vacant Lot', 'PVL'], ['Customer', 'CST'], ['Not Home 2', 'NH2'], ['Not Interested', 'NI'], ['Go Back', 'GB'], ['CCI', 'CCI']];
(async () => {
  const t = await H.start('csv status names'), p = t.page, ok = t.ok;
  await p.route(/nominatim\.openstreetmap\.org/, r => r.fulfill({ json: /\/reverse/.test(r.request().url()) ? { error: 'Unable to geocode' } : [], headers: { 'access-control-allow-origin': '*' } }));
  await H.signIn(p, 'owner', '123456');
  const doors = await p.evaluate(n => DF.sync.all().sort((a, b) => a.luid < b.luid ? -1 : 1).slice(0, n).map(r => ({ lat: r.lat, lng: r.lng, a: r.address, z: r.zip, c: r.city, s: r.state, id: r.lead_id, luid: r.luid })), CASES.length);
  const rows = [C.HEADERS].concat(doors.map((d, i) => { const o = {}; C.HEADERS.forEach(h => { o[h] = ''; });
    return C.HEADERS.map(h => ({ 'Status': CASES[i][0], 'First Name': 'Test', 'Last Name': 'Door' + i, 'Address': d.a.replace(/^(\d+)/, (m, n) => String(+n + 7000)), 'City': d.c, 'State/Region': d.s, 'Postal Code': d.z, 'Country': 'US', 'Latitude': d.lat, 'Longitude': d.lng,
      'Campaign Name': 'STATUS TEST', 'Pack_ID': 'DEMO-PACK-1'}[h] || '')); }));
  ok(CASES.every(c => C.statusAlias(c[0]) === c[1] || ['Not Interested', 'Go Back', 'CCI'].includes(c[0])), 'CsvFormat alias table gives the expected codes');
  await H.tab(p, 'admin'); await p.click('.team-seg [data-team="import"]');
  await p.setInputFiles('#csv-input', { name: 'status_names.csv', mimeType: 'text/csv', buffer: Buffer.from(C.toCsv(rows)) });
  await p.waitForSelector('#import-preview:not([hidden])', { timeout: 60000 });
  const got = await p.evaluate(() => DF.imports.pending().rows.map(r => ({ code: r.lead.status_code, csv: r.lead.extra && r.lead.extra['CSV Status'], icon: (DF.sync.BY_CODE[r.lead.status_code] || {}).icon, color: (DF.sync.BY_CODE[r.lead.status_code] || {}).color, label: (DF.sync.BY_CODE[r.lead.status_code] || {}).label })));
  const bad = CASES.map((c, i) => ({ c, g: got[i] })).filter(x => !x.g || x.g.code !== x.c[1]);
  ok(got.length === CASES.length && !bad.length, 'every SalesRabbit status name imports as its real code (' + (CASES.length - bad.length) + '/' + CASES.length + ')', bad);
  ok(got.every(g => g.icon && g.color), 'every imported status has an icon + colour in the status set');
  const wl = got[1], wm = got[2], pr = got[0];
  ok(wl.icon === '☎' && wl.color === '#8b0000' && wm.icon === '☎' && wm.color === '#5ec8f2' && pr.code === 'NEW', 'Wireless Likely = dark-red phone (WRL), Wireless Maybe = light-blue phone (WRM), Prospects = NEW', { wl, wm, pr });
  ok(got.slice(0, 4).every((g, i) => g.csv === CASES[i][0]) && got[6].csv === 'Fiber Slap!', 'the original status text is kept as "CSV Status"', got.slice(0, 7).map(g => g.csv));
  await p.click('#pv-submit'); await p.waitForFunction(() => /updated|added/.test(DF.$('#import-report').textContent), null, { timeout: 20000 });
  const after = await p.evaluate(() => DF.sync.all().filter(r => /^Door\d+$/.test(r.last_name)).map(r => ({ id: r.lead_id, n: +r.last_name.replace(/\D/g, ''), c: r.status_code })).sort((a, b) => a.n - b.n));
  ok(after.length === CASES.length && after.every((x, i) => x.c === CASES[i][1]), 'after Import the new doors carry those codes (an update never overwrites a door\'s status)', after);
  await H.tab(p, 'map'); await p.evaluate(id => DF.map.jumpTo(id), after[1].id); await p.waitForSelector('#card.open'); await p.waitForTimeout(500);
  ok(/Wireless Likely/.test(await p.textContent('#card-status')), 'door card shows "Wireless Likely"', await p.textContent('#card-status'));
  await t.shot('status-01-wireless-card.png');
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
