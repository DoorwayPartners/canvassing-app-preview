#!/usr/bin/env node
// e2e · piece C part 1: the SalesRabbit+ status set, teardrop pins (tip = rooftop), and the door card (big colour grid for the top 5 + grouped More outcomes).
const { H, fly, pixels, hex, near } = require('./door_lib.js');
const WANT = { NEW: 'Prospects', NH1: 'Not Home 1', NH2: 'Not Home 2', NH3: 'Not Home 3', GB: 'Go Back', P_GB: 'Priority Go Back', SOLD: 'Fiber Slap!', NI: 'Not Interested', CELL: 'Cell Phone', APPT: 'Appointment Set',
  APPT_MISS: 'Appointment Missed', NQ: 'Not Qualified', CST: 'Customer', NREL: 'New Release', CCI: 'CCI', PVL: 'Possible Vacant Lot', EREL: 'Earlier Release', WRL: 'Wireless Likely', WRM: 'Wireless Maybe', CDSL: 'Current DSL', WCUST: 'Wireless Customer' };
(async () => {
  const t = await H.start('piece C: statuses, teardrop pins, door card'), p = t.page, ok = t.ok;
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
  // ---- 2. teardrop pins ----
  const img = await p.evaluate(() => { const d = DF.pindrop, o = { w: d.W, h: d.H }, im = d.image(DF.sync.BY_CODE.WRL, '#ffffff'), a = (x, y) => im.data[((y * im.width) + x) * 4 + 3];
    o.iw = im.width; o.ih = im.height; o.tip = a(im.width / 2, im.height - 8); o.last = a(im.width / 2, im.height - 1); o.tipRowLeft = a(10, im.height - 8); o.headTop = a(im.width / 2, 2 * 5); o.widest = a(2 * 6, 2 * 19);
    const px = (x, y) => Array.from(im.data.slice(((y * im.width) + x) * 4, ((y * im.width) + x) * 4 + 4)); o.disc = px(2 * 20, 2 * 11); o.glyph = px(2 * 20, 2 * 19); return o; });
  ok(img.iw === 80 && img.ih === 104 && img.tip > 200 && img.last > 0 && img.tipRowLeft === 0, 'teardrop image: pointed at the bottom centre (tip is the last pixel row), nothing either side of it', img);
  ok(img.headTop > 200 && img.widest > 200 && near(img.disc, hex('#8b0000'), 6), 'round head above the tip; the disc is the status colour (Wireless Likely = dark red)', img);
  ok(await p.evaluate(() => DF.map.instance.getLayoutProperty('pins', 'icon-anchor') === 'bottom'), 'the pin layer anchors at the BOTTOM of the image (the tip is on the rooftop coordinate)');
  const wrl = await p.evaluate(() => DF.sync.all().find(r => r.status_code === 'WRL'));
  await fly(p, 19, [wrl.lng, wrl.lat]); await H.quiet(p);
  const scr = await p.evaluate(d => { const q = DF.map.instance.project([d.lng, d.lat]), r = DF.map.instance.getContainer().getBoundingClientRect(); return { x: q.x + r.left, y: q.y + r.top, dy: DF.pindrop.headDy(DF.map.instance.getZoom()) }; }, wrl);
  const [tipPx, headPx, belowPx] = await pixels(p, [[scr.x, scr.y - 3], [scr.x, scr.y - scr.dy - 10], [scr.x, scr.y + 14]]);
  ok(near(headPx, hex('#8b0000'), 60), 'on screen at z19: the dark-red head sits ' + Math.round(scr.dy) + ' px ABOVE the rooftop point', headPx);
  ok(tipPx.slice(0, 3).every(v => v > 225) && !belowPx.slice(0, 3).every(v => v > 225) && !near(belowPx, hex('#8b0000'), 30), 'the pin ends at the rooftop point: the tip is drawn 3 px above it, nothing 14 px below it', { tipPx, belowPx });
  await p.mouse.click(scr.x, scr.y - scr.dy);                                                  // tap the HEAD (not the tip)
  await H.quiet(p);
  ok(await p.evaluate(id => DF.map.selected()[0] === id, wrl.lead_id), 'tapping the pin HEAD selects the door (the whole teardrop is the tap target)');
  await H.quiet(p);   // the card opened and the map eased the pin above it
  const at = await p.evaluate(d => { const q = DF.map.instance.project([d.lng, d.lat]), r = DF.map.instance.getContainer().getBoundingClientRect(); return { x: q.x + r.left, y: q.y + r.top }; }, wrl);
  const sel = await pixels(p, [[at.x + 6, at.y]]);
  await t.shot('c1-teardrop-pins-z19.png');
  ok(sel[0][0] > 150 && sel[0][1] < 90, 'the selected door shows a red target dot exactly on the rooftop point', sel);
  await fly(p, 17, [wrl.lng, wrl.lat]); await H.quiet(p); await t.shot('c2-teardrop-pins-z17.png');
  // ---- 3. door card: colour grid + grouped outcomes ----
  const d1 = await p.evaluate(() => DF.sync.all().find(r => r.status_code === 'NEW').lead_id);
  await p.evaluate(id => { DF.map.jumpTo(id); }, d1); await H.quiet(p); await H.pickDoor(p, d1); await p.waitForSelector('#card.open'); await H.quiet(p);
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
