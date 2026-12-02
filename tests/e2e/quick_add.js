#!/usr/bin/env node
// e2e · piece C part 3: the + quick-add button (crosshair at the map centre → MapTools.createPinAt with reverse geocode) and the Map | List top switch.
const { H, fly } = require('./door_lib.js');
(async () => {
  const t = await H.start('piece C: quick add + Map|List tabs'), p = t.page, ok = t.ok;
  await p.context().route(/nominatim\.openstreetmap\.org\/reverse/, r => r.fulfill({ json: { address: { house_number: '4321', road: 'Test Way', city: 'Centennial', postcode: '80015', 'ISO3166-2-lvl4': 'US-CO' } }, headers: { 'access-control-allow-origin': '*' } }));
  await H.signIn(p, 'agent-1', '111111'); await H.quiet(p);
  // ---- Map | List switch ----
  const seg = await p.evaluate(() => { const s = DF.$('#view-map .top-seg'), b = s.getBoundingClientRect(), me = DF.$('#me-name').getBoundingClientRect(), br = DF.$('#view-map .topbar .brand').getBoundingClientRect();
    return { labels: DF.$$('button', s).map(x => x.textContent), on: DF.$$('button.on', s).map(x => x.textContent), clearOfMe: b.right <= me.left, clearOfBrand: b.left >= br.right, inside: b.left >= 0 && b.right <= 390 }; });
  ok(seg.labels.join() === 'Map,List' && seg.on.join() === 'Map' && seg.clearOfMe && seg.clearOfBrand && seg.inside, 'top bar has a Map | List switch (Map on), clear of the logo and the Me button', seg);
  await t.shot('c10-map-list-switch-map.png');
  await p.click('#view-map .top-seg [data-top="list"]'); await H.quiet(p);
  const lv = await p.evaluate(() => ({ list: DF.$('#view-list').classList.contains('active'), tab: DF.$('.tabs .tab.active').dataset.tab, on: DF.$$('#view-list .top-seg button.on').map(x => x.textContent), vis: DF.$('#view-list .top-seg').getBoundingClientRect().height > 0, cur: DF.currentTab }));
  ok(lv.list && lv.tab === 'list' && lv.on.join() === 'List' && lv.vis && lv.cur === 'list', 'tapping List opens the List view; the bottom bar and the switch in the List header follow', lv);
  await t.shot('c11-map-list-switch-list.png');
  await p.click('#view-list .top-seg [data-top="map"]'); await H.quiet(p);
  ok(await p.evaluate(() => DF.$('#view-map').classList.contains('active') && DF.$('.tabs .tab.active').dataset.tab === 'map' && DF.$$('#view-map .top-seg button.on')[0].textContent === 'Map'), 'tapping Map in the List header goes back to the map');
  await p.click('.tabs [data-tab="list"]'); await H.quiet(p);
  ok(await p.evaluate(() => DF.$$('#view-map .top-seg button.on')[0].textContent === 'List'), 'switching with the bottom bar updates the top switch too');
  await p.click('.tabs [data-tab="map"]'); await H.quiet(p);
  // ---- quick add ----
  ok(await p.isVisible('#pill-add'), 'the + button is on the map for reps too');
  const doors = await p.evaluate(() => DF.sync.all().map(r => ({ lng: r.lng, lat: r.lat }))), mid = [doors[10].lng, doors[10].lat];
  await fly(p, 18, mid); const n0 = await p.evaluate(() => DF.sync.all().length);
  await p.click('#pill-add'); await H.quiet(p);
  ok(await p.isVisible('#xhair i') && await p.isVisible('#xhair-drop') && await p.evaluate(() => DF.quickadd.active()), 'tapping + shows the crosshair and a "Drop pin here" button');
  const cr = await p.evaluate(() => { const c = DF.$('#xhair i').getBoundingClientRect(), m = DF.$('#map').getBoundingClientRect(); return { dx: Math.abs(c.left + c.width / 2 - (m.left + m.width / 2)), dy: Math.abs(c.top + c.height / 2 - (m.top + m.height / 2)) }; });
  ok(cr.dx < 1.5 && cr.dy < 1.5, 'the crosshair is exactly on the map centre', cr);
  await t.shot('c12-quick-add-crosshair.png');
  await p.click('#xhair-cancel'); await H.quiet(p);
  ok(await p.evaluate(n => !DF.quickadd.active() && DF.$('#xhair').hidden && DF.sync.all().length === n, n0), 'Cancel hides the crosshair and adds nothing');
  await p.click('#pill-add'); const c0 = await p.evaluate(() => { const c = DF.map.instance.getCenter(); return [c.lng, c.lat]; });
  await p.click('#xhair-drop'); await p.waitForFunction(n => DF.sync.all().length > n, n0, { timeout: 8000 }).catch(() => {}); await H.quiet(p);
  const nd = await p.evaluate(() => { const r = DF.sync.all().find(x => x.address === '4321 TEST WAY'); return r ? { lng: r.lng, lat: r.lat, city: r.city, zip: r.zip, st: r.status_code, rep: r.assigned_rep_email, n: DF.sync.all().length, card: DF.$('#card').classList.contains('open') && DF.card.current() === r.lead_id, xh: DF.$('#xhair').hidden } : null; });
  ok(nd && nd.n === n0 + 1 && Math.abs(nd.lng - c0[0]) < 1e-5 && Math.abs(nd.lat - c0[1]) < 1e-5, 'Drop pin here creates ONE door at the crosshair (within 1 m of the map centre)', { nd, c0 });
  ok(nd && nd.city === 'CENTENNIAL' && nd.zip === '80015' && nd.st === 'NEW' && nd.rep === 'agent-1', 'its address came from the reverse geocoder (4321 TEST WAY, CENTENNIAL 80015); it is New and belongs to the rep who dropped it', nd);
  ok(nd && nd.card && nd.xh, 'the door card opens on the new door and the crosshair is gone');
  await t.shot('c13-quick-add-new-door-card.png');
  await H.flush(p); ok(await p.evaluate(() => DF.sync.queueSize() === 0), 'the new door synced to the server');
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
