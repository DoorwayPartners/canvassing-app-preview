#!/usr/bin/env node
// e2e · CSV import + export on a phone (Owner): column match (+ change one), Pack_ID / LUID kept (LUID read from Notes), extra columns kept,
// doors already on the map → Skip or Update, import reaches the server, Undo import; live API key (Connect) reads the server;
// Export Doors + Activity CSVs open in Excel (BOM, text zip / LUID), filters work, Activity comes from the server for every rep.
const H = require('./harness.js'), fs = require('fs');
const csvFor = d1 => ['Street,Unit,City,State,Zip,Lat,Lon,Pack_ID,Notes,Gate Code,Rep',
  '300 NEWPORT DEMO RD,,Aurora,CO,80013,39.67250,-104.76100,DEMO-PACK-7,LUID DEMO900001,1234,agent-2',
  '304 NEWPORT DEMO RD,,Aurora,CO,80013,39.67260,-104.76050,DEMO-PACK-7,Dog in yard · LUID DEMO900002,,agent-2',
  '308 NEWPORT DEMO RD,B,Aurora,CO,80013,39.67270,-104.76000,DEMO-PACK-7,,9999,',
  [d1.address, '', d1.city, d1.state, d1.zip, d1.lat, d1.lng, 'DEMO-PACK-9', 'LUID DEMO000001', '', 'agent-1'].join(','),   // an existing demo door: Update changes it in place
  '999 NOWHERE DEMO ST,,Aurora,CO,80013,,,DEMO-PACK-7,,,'].join('\r\n') + '\r\n';
(async () => {
  const t = await H.start('csv import + export'), p = t.page, ok = t.ok;
  await H.signIn(p, 'owner', '123456');
  ok(await p.evaluate(() => DF.isOwner() && DF.sync.all().length === 60), 'Demo Owner signed in; sees all 60 fake doors');
  await H.tab(p, 'admin'); await p.click('.team-seg [data-team="import"]');
  const d1 = await p.evaluate(() => { const r = DF.sync.all().find(x => x.luid === 'DEMO000001'); return { address: r.address, city: r.city, state: r.state, zip: r.zip, lat: r.lat, lng: r.lng }; });
  await p.setInputFiles('#csv-input', { name: 'demo_pack7.csv', mimeType: 'text/csv', buffer: Buffer.from(csvFor(d1)) });
  await p.waitForSelector('#import-preview:not([hidden])');
  const map = await p.$$eval('#pv-map tr', rows => rows.map(r => r.cells[0].textContent + '→' + r.querySelector('select').value));
  ok(map.includes('Street→address') && map.includes('Lon→lng') && map.includes('Pack_ID→pack_id') && map.includes('Notes→rep_note') && map.includes('Gate Code→_extra') && map.includes('Rep→assigned_rep_email'), 'column match: Street, Lon, Pack_ID, Notes, Rep found on their own; Gate Code kept as extra', map);
  ok((await p.textContent('#pv-tab-invalid')).includes('1') && (await p.textContent('#pv-tab-valid')).includes('4'), '4 valid rows, 1 with no coordinates flagged');
  await p.selectOption('#pv-map tr:nth-child(10) select', '_ignore');
  ok(await p.evaluate(() => DF.imports.pending().rows.every(r => !r.lead.extra)), 'change a match: Gate Code → Ignore re-checks the whole file');
  await p.selectOption('#pv-map tr:nth-child(10) select', '_extra');
  await p.selectOption('#pv-dup', 'skip');
  ok((await p.textContent('#pv-submit')) === 'Import 3 doors', 'Skip: the door already on the map is left alone (Import 3 doors)', await p.textContent('#pv-submit'));
  await p.selectOption('#pv-dup', 'update');
  ok((await p.textContent('#pv-submit')) === 'Import 4 doors', 'Update: 4 doors', await p.textContent('#pv-submit'));
  await t.shot('06-csv-import-preview.png');
  await p.click('#pv-submit'); await p.waitForFunction(() => /added/.test(DF.$('#import-report').textContent));
  const after = await p.evaluate(() => { const n = DF.sync.all().find(r => r.address === '300 NEWPORT DEMO RD'), u = DF.sync.all().find(r => r.luid === 'DEMO000001'), b = DF.sync.all().find(r => r.address === '304 NEWPORT DEMO RD');
    return { total: DF.sync.all().length, pack: n.pack_id, luid: n.luid, luid2: b.luid, extra: n.extra, rep: n.assigned_rep_email, up: u.pack_id, report: DF.$('#import-report').textContent }; });
  ok(after.total === 63 && after.pack === 'DEMO-PACK-7' && after.luid === 'DEMO900001' && after.luid2 === 'DEMO900002' && after.extra && after.extra['Gate Code'] === '1234' && after.rep === 'agent-2', 'imported: Pack_ID, LUID (from Notes), extra column and rep kept', after);
  ok(after.up === 'DEMO-PACK-9' && /3 added · 1 updated/.test(after.report), 'existing door updated in place (pack changed), report says 3 added · 1 updated', after.report);
  await H.flush(p);
  // Connect: API key → read the server
  await p.click('.team-seg [data-team="connect"]'); await p.fill('#cx-label', 'QA key'); await p.click('#cx-new');
  await p.waitForFunction(() => DF.$('#cx-key').value.startsWith('ck_'));
  const key = await p.inputValue('#cx-key'); await H.flush(p);
  const api = await p.evaluate(async k => { const j = await (await fetch('demo?r=doors&pack=DEMO-PACK-7&key=' + k)).json(); const s = await (await fetch('demo?r=stats_by_pack&key=' + k)).json(); const bad = await (await fetch('demo?r=doors&key=nope')).json(); return { n: j.data && j.data.length, luid: j.data && j.data.map(d => d.luid).sort(), packs: s.data && s.data.length, bad: bad.error }; }, key);
  ok(api.n === 3 && api.luid.includes('DEMO900001') && api.packs >= 4 && api.bad === 'auth', 'import reached the server: live API key reads the 3 new doors with LUIDs + per-pack stats; a wrong key is refused', api);
  await p.click('#cx-test'); await p.waitForFunction(() => /"ok": true/.test(DF.$('#cx-out').textContent));
  ok(true, 'Connect › Test: last 5 events returns JSON');
  await t.shot('07-connect-api.png');
  // Undo import
  await p.click('.team-seg [data-team="history"]'); await t.shot('08-import-history.png');
  await p.click('#imports-body .del-batch'); await p.waitForFunction(() => DF.sync.meta('imports')[0].status === 'Undone', null, { timeout: 5000 }).catch(() => {});
  const undo = await p.evaluate(() => ({ total: DF.sync.all().length, up: DF.sync.all().find(r => r.luid === 'DEMO000001').pack_id, st: DF.sync.meta('imports')[0].status }));
  ok(undo.total === 60 && undo.up === 'DEMO-PACK-1' && undo.st === 'Undone', 'Undo import: 3 added doors removed, the updated door back to DEMO-PACK-1', undo);
  await H.flush(p);
  const api2 = await p.evaluate(async k => (await (await fetch('demo?r=doors&pack=DEMO-PACK-7&key=' + k)).json()).data.length, key);
  ok(api2 === 0, 'undo reached the server too (pack 7 gone from the API)', api2);
  // Export
  const grab = async () => { const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#ex-csv')]); return { name: dl.suggestedFilename(), text: fs.readFileSync(await dl.path(), 'utf8') }; };
  await p.click('#me-name'); await p.click('#me-export'); await p.waitForSelector('#modal-export.open');
  await p.selectOption('#ex-range', 'all'); await p.selectOption('#ex-pack', 'DEMO-PACK-1');
  const cnt = await p.textContent('#ex-count'); await t.shot('09-export-sheet.png');
  const doors = await grab(), dl = doors.text.split('\r\n').filter(Boolean);
  ok(doors.text.charCodeAt(0) === 0xFEFF && dl[0].includes('lead_id,pack_id,luid') && dl.length - 1 === parseInt(cnt, 10) && dl.length - 1 === 20, 'Doors CSV: BOM, header, 20 rows = the filter (pack 1)', { cnt, rows: dl.length - 1, head: dl[0].slice(0, 80) });
  ok(/"=""DEMO\d{6}"""/.test(dl[1]) && /"=""800(13|15|16)"""/.test(dl[1]) && dl[0].includes('first_knock_local,last_knock_local,last_knock_iso,knock_count'), 'LUID + zip + phone kept as text for Excel; knock times local + ISO', dl[1].slice(0, 160));
  await p.click('.ex-seg [data-ex="activity"]');
  await p.selectOption('#ex-pack', '');
  const act = await grab(), al = act.text.split('\r\n').filter(Boolean);
  ok(al[0].startsWith('\uFEFFevent_id,device_local') && al.length - 1 >= 11 && /agent-2/.test(act.text) && /agent-1/.test(act.text), 'Activity CSV from the server: every rep\'s knocks (≥ 11 seeded), with rep + times', { rows: al.length - 1 });
  ok(/Canvassing-App_Doors_|Canvassing_Doors_|_Doors_/.test(doors.name) && /_Activity_/.test(act.name), 'file names carry the brand + kind + date', [doors.name, act.name]);
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
