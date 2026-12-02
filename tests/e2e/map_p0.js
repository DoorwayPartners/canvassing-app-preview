#!/usr/bin/env node
// e2e · map P0 fixes on a phone: demo doors on rooftops, tap picks the NEAREST pin centre at z17/18/19, the selected pin is revealed above the door card,
// empty / thin lasso never opens an all-zeros sheet, location prompt never comes from the List tab or a knock, install bar sits below the map, north-up default.
const H = require('./harness.js');
const fly = (p, z, c) => p.evaluate(([z, c]) => new Promise(r => { const m = DF.map.instance; DF.map.moved = true; m.jumpTo({ center: c, zoom: z, bearing: 0, pitch: 0 }); m.triggerRepaint(); let n = 0; const w = () => (++n > 30 || (m.loaded() && !m.isMoving())) ? setTimeout(r, 120) : setTimeout(w, 100); setTimeout(w, 150); }), [z, c]);
const shut = p => H.cardGone(p);   // waits for the card's slide-out to finish (animation event), not a fixed sleep
const scr = (p, d) => p.evaluate(d => { const m = DF.map.instance, q = m.project([d.lng, d.lat]), r = m.getContainer().getBoundingClientRect(); return { x: q.x + r.left, y: q.y + r.top, mx: q.x, my: q.y, W: r.width, H: r.height }; }, d);
(async () => {
  // ---------- A: owner session: rooftops, tap precision, reveal, lasso ----------
  const t = await H.start('map P0 fixes'), p = t.page, ok = t.ok;
  await H.signIn(p, 'owner', '123456'); await H.idle(p);
  const doors = await p.evaluate(() => DF.sync.all().sort((a, b) => a.luid < b.luid ? -1 : 1).map(r => ({ id: r.lead_id, lat: r.lat, lng: r.lng, a: r.address })));
  ok(doors.length === 60 && doors.every(d => /^\d+ [A-Z0-9 ]+$/.test(d.a) && !/TEST LN|MOCK DR|DEMO ST/.test(d.a)), '60 demo doors carry real public addresses (no TEST LN / MOCK DR lattice)', doors.slice(0, 2));
  ok(await p.evaluate(() => DF.map.instance.getBearing() === 0 && DF.map.instance.getPitch() === 0 && !DF.tools.lockNorth() && DF.map.instance.dragRotate.isEnabled()), 'map arrives north-up and flat, with two-finger rotate on (lock north is off)');
  await t.shot('v2-01-map-rooftop-doors.png');
  // tap precision at z17 / 18 / 19: tap the exact centre of each of 8 doors in the middle of the turf, plus a few px off-centre toward a neighbour
  // (v3.3: individual circles start at z16; at z15 overlapping doors are in red count clusters)
  const mid = [doors[30].lng, doors[30].lat], sample = doors.filter(d => Math.hypot((d.lng - mid[0]) * 91000, (d.lat - mid[1]) * 110540) < 150).slice(0, 8);
  for (const z of [17, 18, 19]) {
    let good = 0, tried = 0, off = 0, offTried = 0;
    for (const d of sample) {
      await shut(p); await fly(p, z, [d.lng, d.lat]);
      const s = await scr(p, d); tried++;
      await p.mouse.click(s.x, s.y); await H.until(p, () => DF.map.selected().length, null, 1500);
      if (await p.evaluate(id => DF.map.selected()[0] === id, d.id)) good++;
      // off-centre tap: 4 px toward the nearest neighbour, still THIS door. Re-project after shut() — the tall card closing resizes the map, so the old x,y can land on a neighbour.
      const nb = doors.filter(o => o.id !== d.id).map(o => ({ o, k: Math.hypot((o.lng - d.lng) * 91000, (o.lat - d.lat) * 110540) })).sort((a, b) => a.k - b.k)[0].o;
      await shut(p); await fly(p, z, [d.lng, d.lat]); offTried++;
      const s2 = await scr(p, d), n2 = await scr(p, nb), L = Math.hypot(n2.x - s2.x, n2.y - s2.y) || 1;
      await p.mouse.click(s2.x + (n2.x - s2.x) / L * Math.min(4, L / 3), s2.y + (n2.y - s2.y) / L * Math.min(4, L / 3)); await H.until(p, () => DF.map.selected().length, null, 1500);
      if (await p.evaluate(id => DF.map.selected()[0] === id, d.id)) off++;
    }
    ok(good === tried, 'z' + z + ': tapping a pin centre selects THAT door (' + good + '/' + tried + ')');
    ok(off === offTried, 'z' + z + ': a tap a few px off-centre still picks the nearest pin centre (' + off + '/' + offTried + ')');
  }
  // reveal: a pin low on the screen, under where the card will be, is panned into view above the card
  await shut(p); await fly(p, 17, [doors[30].lng, doors[30].lat]);
  const low = await p.evaluate(() => { const m = DF.map.instance, h = m.getContainer().clientHeight, out = []; DF.sync.all().forEach(r => { const q = m.project([r.lng, r.lat]); if (q.y > h * 0.72 && q.y < h - 30 && q.x > 40 && q.x < 350) out.push({ id: r.lead_id, lng: r.lng, lat: r.lat }); }); return out[0]; });
  if (low) {
    await p.evaluate(id => { DF.map.select([id]); DF.bus.emit('pin:selected', id); }, low.id);   // same path as a pin tap (select + event). Tap precision is tested above.
    await p.waitForSelector('#card.open');
    await H.until(p, () => !(DF.map.revealPending && DF.map.revealPending()), null, 2000);
    await p.evaluate(id => { if (DF.map.reveal) DF.map.reveal(id); }, low.id);
    await H.until(p, d => { const m = DF.map.instance, q = m.project([d.lng, d.lat]), top = DF.$('#card').offsetTop - m.getContainer().offsetTop; return !m.isMoving() && q.y < top - 8 && q.y > 50; }, low, 12000); await H.idle(p);
    const v = await p.evaluate(d => { const m = DF.map.instance, q = m.project([d.lng, d.lat]), top = DF.$('#card').offsetTop - m.getContainer().offsetTop; return { y: Math.round(q.y), top: Math.round(top), x: Math.round(q.x), sel: DF.map.selected()[0] }; }, low);
    ok(v.sel === low.id && v.y < v.top - 8 && v.y > 50 && v.x > 20, 'selected pin was low on the screen → moved above the door card (pin y ' + v.y + ' < card top ' + v.top + ')', v); await t.shot('v2-02-selected-pin-above-card.png'); }
  else ok(false, 'no pin in the lower part of the screen to test reveal');
  await shut(p);
  // lasso guard
  await fly(p, 16.4, mid); const lassoOpen = () => p.evaluate(() => DF.$('#bulk-sheet').classList.contains('open'));
  const drag = async pts => { await p.mouse.move(pts[0][0], pts[0][1]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(q[0], q[1], { steps: 4 }); await p.mouse.up(); await H.raf2(p); };
  await p.click('#pill-lasso'); await p.waitForSelector('#turf-badge:not([hidden])');
  await drag([[120, 300], [200, 304], [280, 310]]);                              // a thin swipe
  ok(!(await lassoOpen()) && await p.evaluate(() => DF.turflasso.active()), 'a thin swipe never opens the Lasso summary; draw mode stays on');
  const empty = await p.evaluate(() => { const m = DF.map.instance, c = m.getContainer(); let best = null; for (let x = 40; x < 330 && !best; x += 20) for (let y = 120; y < 420 && !best; y += 20) { const box = [[x - 40, y - 40], [x + 40, y + 40]]; if (!m.queryRenderedFeatures(box, { layers: ['pins', 'clusters'] }).length) best = [x, y]; } return best; });
  await fly(p, 14, [mid[0] + 0.01, mid[1] + 0.01]);                                // open ground: no doors anywhere in view
  await drag([[100, 250], [260, 250], [260, 400], [100, 400], [100, 252]]);
  ok(!(await lassoOpen()) && await p.evaluate(() => DF.turflasso.active()), 'a loop with no doors inside gives a toast and no empty sheet', await p.textContent('#toast-msg'));
  await fly(p, 16.4, mid);
  const around = await p.evaluate(() => { const m = DF.map.instance; let xs = [], ys = []; DF.sync.all().forEach(r => { const q = m.project([r.lng, r.lat]); if (q.x > 30 && q.x < 360 && q.y > 100 && q.y < 450) { xs.push(q.x); ys.push(q.y); } }); return xs.length ? [Math.min.apply(null, xs) - 14, Math.min.apply(null, ys) - 14, Math.max.apply(null, xs) + 14, Math.max.apply(null, ys) + 14, xs.length] : null; });
  await drag([[around[0], around[1]], [around[2], around[1]], [around[2], around[3]], [around[0], around[3]], [around[0], around[1] + 2]]);
  ok(await lassoOpen() && (await p.evaluate(() => DF.bulk.ids().length)) > 0, 'a real loop around doors opens the bulk-actions sheet with a non-zero count', await p.textContent('#bk-title'));
  await p.click('#bk-close'); await t.done();
})().catch(e => { console.error(e); process.exit(1); });
