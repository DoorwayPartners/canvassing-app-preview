#!/usr/bin/env node
// e2e · piece C part 1: the SalesRabbit+ status set, circle pins (centre = rooftop), and the door card (big colour grid for the top 5 + grouped More outcomes).
const { H, fly, pixels, hex, near } = require('./door_lib.js');
const WANT = { NEW: 'Prospects', NH1: 'Not Home 1', NH2: 'Not Home 2', NH3: 'Not Home 3', GB: 'Go Back', P_GB: 'Priority Go Back', SOLD: 'Fiber Slap!', NI: 'Not Interested', CELL: 'Cell Phone', APPT: 'Appointment Set',
  APPT_MISS: 'Appointment Missed', NQ: 'Not Qualified', CST: 'Customer', NREL: 'New Release', CCI: 'CCI', PVL: 'Possible Vacant Lot', EREL: 'Earlier Release', WRL: 'Wireless Likely', WRM: 'Wireless Maybe', CDSL: 'Current DSL', WCUST: 'Wireless Customer' };
(async () => {
  const t = await H.start('piece C: statuses, circle pins, door card'), p = t.page, ok = t.ok;
  await H.signIn(p, 'agent-1', '111111'); await H.quiet(p);
  // ---- 1. the status set ----
  const set = await p.evaluate(() => { const o = {}; DF.sync.STATUS.forEach(s => { o[s.code] = { label: s.label, icon: s.icon, color: s.color }; }); return o; });
  ok(Object.keys(WANT).every(c => set[c] && set[c].label === WANT[c]) && Object.keys(set).length === 21, 'all 21 SalesRabbit+ statuses with their exact names (Fiber Slap! = the sale; old codes kept)', Object.keys(set).filter(c => !set[c] || set[c].label !== WANT[c]));
  ok(['WRL', 'WRM', 'CDSL', 'WCUST'].every(c => set[c].icon === '☎'), 'Wireless Likely / Wireless Maybe / Current DSL / Wireless Customer all use the phone icon');
  const lum = h => hex(h).reduce((a, v) => a + v, 0);
  ok(set.WRL.color === '#8b0000' && set.WRM.color === '#5ec8f2' && hex(set.CDSL.color)[0] > 230 && hex(set.CDSL.color)[1] < 90 && lum(set.WCUST.color) > lum(set.CDSL.color), 'dark red / light blue / red / light red phone colours', [set.WRL.color, set.WRM.color, set.CDSL.color, set.WCUST.color]);
  const alias = await p.evaluate(() => ['Fiber Slap!', 'Priority Go Back', 'Wireless Likely', 'wireless maybe', 'Appointment Missed', 'Current DSL', 'Existing Customer', 'P GB', 'Prospects (New)', 'Possible Vacant Lot', 'Not Home'].map(DF.sync.statusCode));
  ok(alias.join() === 'SOLD,P_GB,WRL,WRM,APPT_MISS,CDSL,CST,P_GB,NEW,PVL,NH1', 'CSV status names map to the right codes (old + new names)', alias);
  const demo = await p.evaluate(() => { const n = {}; DF.demo.post; return Object.keys(DF.sync.BY_CODE); });
  const owner = await p.evaluate(async () => { const o = {}; DF.sync.all().forEach(r => { o[r.status_code] = (o[r.status_code] || 0) + 1; }); return o; });
  ok(Object.keys(owner).every(c => set[c]) && Object.keys(owner).length >= 8, 'demo data migrated: every demo door carries a valid status; several of the new ones show', owner);
  // ---- 2. circle pins (centre = the house) ----
  const img = await p.evaluate(() => { const d = DF.pindrop, o = { w: d.W, h: d.H, shape: d.SHAPE, anchor: d.ANCHOR, r: d.RADIUS, headDy: d.HEAD_DY }, im = d.image(DF.sync.BY_CODE.WRL, '#ffffff'), a = (x, y) => im.data[((y * im.width) + x) * 4 + 3];
    o.iw = im.width; o.ih = im.height; const mid = im.width / 2;
    const px = (x, y) => Array.from(im.data.slice(((y * im.width) + x) * 4, ((y * im.width) + x) * 4 + 4));
    o.disc = px(mid - 16, mid - 16); o.border = px(mid, Math.round((d.CY - (d.DISC / 2 + (d.RING || 2) / 2)) * 2)); o.outside = a(2, mid); o.corner = a(2, 2); o.hair = px(mid, Math.round((d.CY - d.RADIUS + 0.4) * 2));
    let minX = im.width, minY = im.height, maxX = 0, maxY = 0;
    for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) if (a(x, y) > 40) { if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; }
    o.bw = maxX - minX; o.bh = maxY - minY; o.cx = (minX + maxX) / 2; o.cy = (minY + maxY) / 2; return o; });
  ok(img.w === img.h && img.iw === img.ih && img.iw === 88 && img.shape === 'circle' && img.anchor === 'center' && img.headDy === 0, 'pin image is a square circle sprite, anchored at its centre (no teardrop tail)', img);
  ok(img.outside === 0 && img.corner === 0 && Math.abs(img.bw - img.bh) < 16 && Math.abs(img.cx - 44) < 4 && Math.abs(img.cy - 44) < 6, 'opaque pixels form a centred circle (not a taller teardrop)', img);
  ok(near(img.disc, hex('#8b0000'), 30) && img.border.slice(0, 3).every(v => v > 200), 'Wireless Likely = dark-red disc with a thin white border (v3.1 dual-ring)', img);
  ok(await p.evaluate(() => DF.map.instance.getLayoutProperty('pins', 'icon-anchor') === 'center'), 'the pin layer anchors at the CENTRE of the image (the circle centre is the rooftop coordinate)');
  const wrl = await p.evaluate(() => DF.sync.all().find(r => r.status_code === 'WRL'));
  await fly(p, 19, [wrl.lng, wrl.lat]); await H.quiet(p);
  const scr = await p.evaluate(d => { const q = DF.map.instance.project([d.lng, d.lat]), r = DF.map.instance.getContainer().getBoundingClientRect(), z = DF.map.instance.getZoom(); return { x: q.x + r.left, y: q.y + r.top, rad: DF.pindrop.radiusAt(z) }; }, wrl);
  const [ctrPx, abovePx, belowPx] = await pixels(p, [[scr.x - scr.rad * 0.4, scr.y - scr.rad * 0.4], [scr.x, scr.y - scr.rad - 10], [scr.x, scr.y + scr.rad + 10]]);
  ok(near(ctrPx, hex('#8b0000'), 70), 'on screen at z19: the dark-red disc is centred on the rooftop point (sampled in the fill, off the white icon)', ctrPx);
  ok(!near(abovePx, hex('#8b0000'), 40) && !near(belowPx, hex('#8b0000'), 40), 'nothing is drawn 10 px above or below the circle (no tail)', { abovePx, belowPx, rad: scr.rad });
  await p.mouse.click(scr.x, scr.y);                                                              // tap the CENTRE
  await H.quiet(p);
  ok(await p.evaluate(id => DF.map.selected()[0] === id, wrl.lead_id), 'tapping the circle centre selects the door');
  await H.quiet(p);   // the card opened and the map eased the pin above it
  const at = await p.evaluate(d => { const q = DF.map.instance.project([d.lng, d.lat]), r = DF.map.instance.getContainer().getBoundingClientRect(), rad = DF.pindrop.radiusAt(DF.map.instance.getZoom()); return { x: q.x + r.left, y: q.y + r.top, rad }; }, wrl);
  const sel = await pixels(p, [[at.x, at.y - at.rad - 2]]);
  await t.shot('c1-circle-pins-z19.png');
  const halo = await p.evaluate(() => DF.map.instance.getPaintProperty('pin-sel', 'circle-color'));
  ok(halo === '#1d1d1f', 'the selected-pin layer is the v3.1 dark halo', halo);
  ok(sel[0][0] < 80 && sel[0][1] < 80 && sel[0][2] < 80, 'a dark halo is visible just outside the selected circle', sel);
  await fly(p, 17, [wrl.lng, wrl.lat]); await H.quiet(p); await t.shot('c2-circle-pins-z17.png');
  // every demo pin's circle centre lies inside its building footprint (anchor = centre, so the lead lat/lng is the centre)
  const feet = await p.evaluate(() => {
    const inside = (pt, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c; } return c; };
    const rows = (window.CA_DEMO_DOORS && CA_DEMO_DOORS.rows) || [];
    const out = [];
    DF.sync.all().filter(r => !r.stress).forEach(r => {
      const row = rows.find(d => Math.abs(d[0] - r.lat) < 1e-8 && Math.abs(d[1] - r.lng) < 1e-8);
      if (!row) { out.push({ id: r.lead_id, why: 'no footprint row' }); return; }
      if (!inside([r.lng, r.lat], row[5])) out.push({ id: r.lead_id, a: r.address });
    });
    const seedOut = rows.filter(d => !inside([d[1], d[0]], d[5])).map(d => d[2] + ' ' + d[3]);
    return { doors: DF.sync.all().filter(r => !r.stress).length, rows: rows.length, miss: out, seedOut, anchor: DF.map.instance.getLayoutProperty('pins', 'icon-anchor') };
  });
  ok(feet.anchor === 'center' && feet.rows === 60 && feet.seedOut.length === 0 && feet.doors >= 20 && feet.miss.length === 0, 'every demo pin circle centre sits inside its building footprint (all 60 seed points; ' + feet.doors + ' visible doors checked)', feet);
  // at z14–15, rendered individual pins must not heavily overlap (they should have clustered)
  const midPt = [wrl.lng, wrl.lat];
  const overlapAt = async z => {
    await fly(p, z, midPt); await H.quiet(p);
    return p.evaluate(() => {
      const m = DF.map.instance, pins = m.queryRenderedFeatures({ layers: ['pins'] }), clusters = m.queryRenderedFeatures({ layers: ['clusters'] }).length;
      const seen = new Set(), pts = [];
      pins.forEach(f => { const id = f.properties.lead_id; if (seen.has(id)) return; seen.add(id); const q = m.project(f.geometry.coordinates); pts.push({ x: q.x, y: q.y }); });
      const r = DF.pindrop.radiusAt(m.getZoom()), allow = r * 2 * 0.25;   // at most 25 % of a diameter may overlap
      let worst = 0, pairs = 0;
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y), ov = r * 2 - d;
        if (ov > worst) worst = ov;
        if (ov > allow) pairs++;
      }
      return { z: m.getZoom(), pins: pts.length, clusters, radius: r, worst, pairs, allow };
    });
  };
  const overlap = { z14: await overlapAt(14), z15: await overlapAt(15) };
  ok(overlap.z14.pairs === 0 && overlap.z15.pairs === 0, 'z14–15: no more than a small overlap between rendered individual pins (heavy overlaps have clustered)', overlap);
  ok(overlap.z15.clusters >= 1, 'z15: overlapping neighbourhood doors have merged into red count clusters', overlap.z15);
  // pin diameter / house-width vs SalesRabbit close-zoom frames (sr_t30, sr_t32, sr_t33)
  const SR = { pin: 70, house: 70, screen: 720 };
  const size = {};
  for (const z of [16, 17, 18, 19]) {
    await fly(p, z, midPt); await H.quiet(p);
    size[z] = await p.evaluate(() => {
      const m = DF.map.instance, z = m.getZoom(), view = m.getContainer().clientWidth;
      const longs = CA_DEMO_DOORS.rows.map(r => {
        const pts = r[5].map(pt => m.project(pt));
        const xs = pts.map(q => q.x), ys = pts.map(q => q.y);
        return Math.max(Math.max.apply(null, xs) - Math.min.apply(null, xs), Math.max.apply(null, ys) - Math.min.apply(null, ys));
      }).sort((a, b) => a - b);
      const house = longs[(longs.length - 1) >> 1], diam = 2 * DF.pindrop.radiusAt(z);
      return { z, view, house, diam, ratio: diam / house, frac: house / view, scale: DF.pindrop.scaleAt(z) };
    });
  }
  const srFrac = SR.house / SR.screen, srRatio = SR.pin / SR.house;
  const picked = [16, 17, 18, 19].map(z => size[z]).sort((a, b) => Math.abs(a.frac - srFrac) - Math.abs(b.frac - srFrac))[0];
  ok(Math.abs(picked.ratio - srRatio) / srRatio <= 0.20, 'rendered pin/house at z' + picked.z + ' is within ±20% of the measured SalesRabbit close-zoom ratio', { picked, size, SR, srFrac, srRatio });
  // ---- preview shots (iPhone 13 viewport) ----
  const fs = require('fs'), path = require('path');
  const shotDir = path.join(process.env.CA_SHOTS || '/workspace/canvassing-app-screens', 'preview/v3.3/pins');
  fs.mkdirSync(shotDir, { recursive: true });
  await p.evaluate(() => { if (DF.card && DF.card.close) DF.card.close(); DF.map.select([]); }); await H.quiet(p);
  const midDoor = await p.evaluate(() => { const r = DF.sync.all().find(x => x.status_code === 'WRL') || DF.sync.all()[10]; return [r.lng, r.lat]; });
  await fly(p, 19, midDoor); await H.quiet(p); await t.shot('preview/v3.3/pins/z19-close.png');
  await fly(p, 18, midDoor); await H.quiet(p); await t.shot('preview/v3.3/pins/z18.png');
  await fly(p, 17, midDoor); await H.quiet(p); await t.shot('preview/v3.3/pins/z17.png');
  await fly(p, 15, midDoor); await H.quiet(p); await t.shot('preview/v3.3/pins/z15-clusters.png');
  await fly(p, 11, midDoor); await H.quiet(p); await t.shot('preview/v3.3/pins/z11.png');
  await fly(p, 17, midDoor); await H.quiet(p);
  await p.evaluate(() => { const el = DF.$('#map-legend'); if (el) el.hidden = false; });
  await t.shot('preview/v3.3/pins/legend.png');
  const DEST = '/workspace/canvassing-app-screens/preview/v3.3/pins';
  // t.shot already wrote under CA_SHOTS; copy to the box folder only when that path exists and is writable (CI uses qa-shots)
  if (path.resolve(shotDir) !== path.resolve(DEST)) {
    try {
      fs.mkdirSync(DEST, { recursive: true });
      for (const f of ['z19-close.png', 'z18.png', 'z17.png', 'z15-clusters.png', 'z11.png', 'legend.png']) {
        const src = path.join(shotDir, f); if (fs.existsSync(src)) fs.copyFileSync(src, path.join(DEST, f));
      }
    } catch (e) { if (e && e.code !== 'EACCES' && e.code !== 'ENOENT') throw e; }
  }
  // ---- 3. door card: colour grid + grouped outcomes ----
  const d1 = await p.evaluate(() => DF.sync.all().find(r => r.status_code === 'NEW').lead_id);
  await p.evaluate(id => { DF.map.jumpTo(id); }, d1); await H.quiet(p); await H.pickDoor(p, d1); await p.waitForSelector('#card.open'); await H.expandCard(p); await H.quiet(p);
  const grid = await p.evaluate(() => DF.$$('#lead-menu .top5 > .dispo').map(b => { const cs = getComputedStyle(b), r = b.getBoundingClientRect(); return { code: b.dataset.code, label: b.textContent.trim(), bg: cs.backgroundColor, w: Math.round(r.width), h: Math.round(r.height) }; }));
  ok(grid.map(g => g.code).join() === 'NH,NI,GB,APPT,SOLD' && grid[4].label.includes('Fiber Slap!') && grid[3].label.includes('Appointment Set'), 'top 5 = Not Home, Not Interested, Go Back, Appointment Set, Fiber Slap!', grid.map(g => g.label));
  ok(grid.every(g => g.bg !== 'rgba(0, 0, 0, 0)' && g.bg !== 'rgb(255, 255, 255)' && g.h >= 56 && g.w >= 100), 'the top 5 are big colour tiles (filled with their status colour, ≥ 56 px tall)', grid);
  ok(new Set(grid.map(g => g.bg)).size === 5, 'five different colours');
  const hidden0 = await p.evaluate(() => DF.$('#more-row').hidden);
  await p.click('#more-btn'); await H.quiet(p);
  const groups = await p.evaluate(() => ({ open: !DF.$('#more-row').hidden, tabs: DF.$$('#more-row .grp-tab').map(b => b.firstChild.textContent), sets: DF.$$('#more-row .grp-items').map(g => ({ g: g.dataset.grp, vis: !g.hidden, codes: DF.$$('.dispo', g).map(b => b.dataset.code) })) }));
  ok(hidden0 && groups.open && groups.tabs.join() === 'No Contact,Pitched,Closed,Other' && groups.sets.length === 4, 'More outcomes opens the groups: No Contact · Pitched · Closed · Other', groups);
  const all = groups.sets.flatMap(g => g.codes).concat(grid.map(g => g.code === 'NH' ? 'NH1' : g.code));
  ok(groups.sets.filter(g => g.vis).length === 1 && Object.keys(WANT).filter(c => !['NH2', 'NH3'].includes(c)).every(c => all.includes(c)) && new Set(all).size === all.length, 'every status is reachable (5 tiles + 14 grouped), none twice, only ONE group shown at a time (never a flat list)', all);
  await t.shot('c3-door-card-more-outcomes.png');
  await p.click('#more-row .grp-tab[data-grp="closed"]');
  ok(await p.evaluate(() => DF.$$('#more-row .grp-items').filter(g => !g.hidden).map(g => g.dataset.grp).join() === 'closed'), 'tapping a group tab switches the group');
  await p.click('#more-row .grp-tab[data-grp="pitched"]'); await t.shot('c4-door-card-pitched.png');
  // one tap + auto-advance from the grouped list
  const before = await p.evaluate(() => DF.card.current());
  await p.click('#more-row [data-code="WRL"]'); await H.quiet(p);
  ok(await p.evaluate(id => DF.sync.get(id).status_code === 'WRL', before), 'one tap on a grouped outcome sets the status (Wireless Likely)');
  ok(await p.evaluate(id => DF.card.current() !== id && DF.$('#card').classList.contains('open'), before), 'auto-advance: the next door opened by itself');
  ok(await p.evaluate(() => !DF.$('#toast-action').hidden), 'the 5 s Undo is still offered');
  await p.click('#toast-action'); await H.quiet(p);
  ok(await p.evaluate(id => DF.sync.get(id).status_code === 'NEW', before), 'Undo puts the door back');
  await H.flush(p);
  const lb = await p.evaluate(() => DF.sync.queueSize()); ok(lb === 0, 'new statuses sync to the server without errors');
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
