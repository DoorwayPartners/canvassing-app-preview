#!/usr/bin/env node
// e2e · piece C part 2: the lasso bulk-actions sheet. A finger lasso drawn at a zoom where every door is hidden inside a cluster still selects them
// (from the data, not the markers); count + per-status breakdown; Assign · Change Status · Create Route (ordered walk list) · Create Lead · Delete (confirm).
const { H, fly, pixels } = require('./door_lib.js');
(async () => {
  const t = await H.start('piece C: lasso bulk actions'), p = t.page, ok = t.ok;
  await p.context().route(/nominatim\.openstreetmap\.org\/reverse/, r => r.fulfill({ json: { address: { house_number: '4321', road: 'Test Way', city: 'Centennial', postcode: '80015', 'ISO3166-2-lvl4': 'US-CO' } }, headers: { 'access-control-allow-origin': '*' } }));
  await H.signIn(p, 'manager-1', '333333'); await H.quiet(p);
  const doors = await p.evaluate(() => DF.sync.all().map(r => ({ id: r.lead_id, lng: r.lng, lat: r.lat })));
  const mid = [doors.reduce((a, d) => a + d.lng, 0) / doors.length, doors.reduce((a, d) => a + d.lat, 0) / doors.length];
  // ---- lasso at a clustered zoom ----
  await fly(p, 10.5, mid); await H.quiet(p);
  const rend = await p.evaluate(() => { const m = DF.map.instance; return { pins: m.queryRenderedFeatures({ layers: ['pins'] }).length, clusters: m.queryRenderedFeatures({ layers: ['clusters'] }).length }; });
  ok(rend.pins === 0 && rend.clusters >= 1, 'at zoom 10.5 every door is inside a cluster: 0 single pins drawn, ' + rend.clusters + ' cluster badge(s)', rend);
  const drag = async pts => { await p.mouse.move(pts[0][0], pts[0][1]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(q[0], q[1], { steps: 4 }); await p.mouse.up(); await H.quiet(p); };
  await p.click('#pill-lasso'); await p.waitForSelector('#turf-badge:not([hidden])');
  const c = await p.evaluate(m => { const q = DF.map.instance.project(m); return [q.x, q.y]; }, mid);
  await drag([[c[0] - 110, c[1] - 110], [c[0] + 110, c[1] - 110], [c[0] + 110, c[1] + 110], [c[0] - 110, c[1] + 110], [c[0] - 110, c[1] - 106]]);
  await p.waitForSelector('#bulk-sheet.open', { timeout: 4000 }).catch(() => {});
  const sel = await p.evaluate(() => { const poly = DF.map.instance.getSource('turf-draw')._data.geometry.coordinates, want = DF.sync.all().filter(r => DF.map.visible(r) && DF.tools.pip([r.lng, r.lat], poly)).map(r => r.lead_id);
    return { open: DF.$('#bulk-sheet').classList.contains('open'), ids: DF.bulk.ids(), want, title: DF.$('#bk-title').textContent }; });
  ok(sel.open && sel.ids.length === sel.want.length && sel.ids.length === doors.length, 'the lasso selected ALL ' + sel.ids.length + ' doors that sit inside clusters (selected from the data, not the drawn markers)', { got: sel.ids.length, want: sel.want.length, total: doors.length });
  ok(/^60 doors selected$/.test(sel.title), 'the sheet shows the count: "' + sel.title + '"');
  // ---- breakdown + buttons ----
  const bd = await p.evaluate(() => ({ rows: DF.$$('#bk-break li').map(li => [li.querySelector('b').textContent, +li.querySelector('span').textContent]), acts: DF.$$('#bk-actions .bk-act').map(b => b.querySelector('span').textContent.trim()), bars: DF.$$('#bk-break progress').length }));
  const truth = await p.evaluate(() => { const n = {}; DF.bulk.ids().forEach(id => { const l = DF.sync.BY_CODE[DF.sync.get(id).status_code].label; n[l] = (n[l] || 0) + 1; }); return n; });
  ok(bd.rows.length >= 8 && bd.rows.every(([l, n]) => truth[l] === n) && bd.rows.reduce((a, r) => a + r[1], 0) === 60 && bd.bars === bd.rows.length, 'per-status breakdown: one row per status (' + bd.rows.length + ' statuses), counts add up to 60, each with a bar', bd.rows);
  ok(bd.acts.join('|') === 'Assign|Change Status|Create Route|Create Lead|Delete', 'buttons: Assign · Change Status · Create Route · Create Lead · Delete', bd.acts);
  await t.shot('c5-lasso-bulk-sheet.png');
  const poly = await p.evaluate(() => DF.map.instance.getSource('turf-draw')._data.geometry.coordinates), ids = sel.ids;
  const reopen = async () => { await p.evaluate(([i, q]) => { DF.bulk.open(i, q); }, [await p.evaluate(() => DF.sync.all().map(r => r.lead_id)), poly]); };
  // ---- Assign ----
  await p.click('#bk-actions [data-act="assign"]'); await p.selectOption('#bk-rep', 'agent-2'); await t.shot('c6-lasso-assign.png'); await p.click('#bk-assign-go'); await H.quiet(p);
  ok(await p.evaluate(i => i.every(id => DF.sync.get(id).assigned_rep_email === 'agent-2') && !DF.$('#bulk-sheet').classList.contains('open'), ids), 'Assign: all 60 doors now belong to Blake Rep; sheet closed, outline cleared');
  // ---- Change status ----
  await reopen(); await p.click('#bk-actions [data-act="status"]');
  const opts = await p.evaluate(() => ({ groups: DF.$$('#bk-status optgroup').map(g => g.label), n: DF.$$('#bk-status option').length }));
  ok(opts.groups.join() === 'Top outcomes,No Contact,Pitched,Closed,Other' && opts.n >= 19, 'Change Status: grouped picker (Top outcomes · No Contact · Pitched · Closed · Other)', opts);
  await p.selectOption('#bk-status', 'WRM'); await t.shot('c7-lasso-status.png'); await p.click('#bk-status-go'); await H.quiet(p);
  ok(await p.evaluate(i => i.every(id => DF.sync.get(id).status_code === 'WRM'), ids), 'Change Status: all 60 doors are now Wireless Maybe');
  // ---- Create route ----
  await reopen(); await p.click('#bk-actions [data-act="route"]'); await p.waitForSelector('#bk-stops li', { timeout: 6000 });
  const rt = await p.evaluate(() => { const r = DF.bulk.route(), rows = r.map(DF.sync.get), naive = DF.sync.all().slice().sort((a, b) => a.lead_id < b.lead_id ? -1 : 1);
    return { n: r.length, uniq: new Set(r).size, list: DF.$$('#bk-stops li').length, mi: +DF.bulk.length(rows) / 1609.34, naive: DF.bulk.length(naive) / 1609.34, line: DF.map.instance.getSource('route')._data.features.filter(f => f.geometry.type === 'LineString')[0].geometry.coordinates.length,
      head: DF.$('#bk-panel h4').textContent, links: DF.$$('#bk-panel .legs a').length, clear: !DF.$('#route-clear').hidden }; });
  ok(rt.n === 60 && rt.uniq === 60 && rt.list === 60 && rt.line === 60 && rt.links === 6 && rt.clear, 'Create Route: an ordered walk list of all 60 doors (each once), numbered stops + line on the map, 6 directions legs', rt);
  ok(rt.mi < rt.naive * 0.5, 'the walk list is a real route: ' + rt.mi.toFixed(2) + ' mi vs ' + rt.naive.toFixed(2) + ' mi in list order', rt);
  await t.shot('c8-lasso-route.png');
  await p.click('#bk-close'); await H.quiet(p); await p.click('#route-clear'); await H.quiet(p);
  // ---- Create lead (new door in the middle of the loop, reverse-geocoded) ----
  await reopen(); const n0 = await p.evaluate(() => DF.sync.all().length);
  await p.click('#bk-actions [data-act="lead"]'); await p.waitForFunction(n => DF.sync.all().length > n, n0, { timeout: 8000 }).catch(() => {});
  const lead = await p.evaluate(poly => { const r = DF.sync.all().find(x => x.address === '4321 TEST WAY'); const cx = poly.reduce((s, q) => s + q[0], 0) / poly.length, cy = poly.reduce((s, q) => s + q[1], 0) / poly.length; return r ? { city: r.city, zip: r.zip, st: r.status_code, d: Math.hypot(r.lng - cx, r.lat - cy), n: DF.sync.all().length, open: DF.$('#card').classList.contains('open') } : null; }, poly);
  ok(lead && lead.n === n0 + 1 && lead.d < 1e-5 && lead.city === 'CENTENNIAL' && lead.zip === '80015' && lead.st === 'NEW', 'Create Lead: a new door at the middle of the loop, address "4321 TEST WAY" from the reverse geocoder', lead);
  // ---- Delete: confirm dialog ----
  await H.quiet(p); await reopen(); const n1 = await p.evaluate(() => DF.sync.all().length);
  await p.click('#bk-actions [data-act="delete"]'); await p.waitForSelector('#bk-confirm.open');
  const ct = await p.textContent('#bk-confirm-text'); await t.shot('c9-lasso-delete-confirm.png');
  ok(/Delete 61 doors\?/.test(ct) && await p.evaluate(n => DF.sync.all().length === n, n1), 'Delete asks first: "' + ct + '" (nothing deleted yet)');
  await p.click('#bk-confirm-no'); await H.quiet(p);
  ok(await p.evaluate(n => DF.sync.all().length === n && DF.$('#bulk-sheet').classList.contains('open') && !DF.$('#bk-confirm').classList.contains('open'), n1), 'Cancel keeps every door and keeps the sheet open');
  await p.click('#bk-actions [data-act="delete"]'); await p.click('#bk-confirm-yes'); await H.quiet(p);
  ok(await p.evaluate(() => DF.sync.all().length === 0 && !DF.$('#bulk-sheet').classList.contains('open')), 'Delete → confirm: all 61 doors removed (kept in history); sheet closed');
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
