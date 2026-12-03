#!/usr/bin/env node
// e2e · v3.3 map chrome: a clear map (≥ 75% of the phone), one Filter sheet, Settings / Key,
// a compact door-card peek (≤ 38% of a 390×844 screen) that expands, and rotate-then-tap / lasso.
const H = require('./harness.js');
const path = require('path');
const SHOT = f => path.join('preview', 'v3.3', 'ui', f);
const fly = (p, z, c, bearing) => p.evaluate(([z, c, b]) => new Promise(r => {
  const m = DF.map.instance; DF.map.moved = true;
  m.jumpTo({ center: c, zoom: z, bearing: b || 0, pitch: 0 }); m.triggerRepaint();
  let n = 0; const w = () => (++n > 30 || (m.loaded() && !m.isMoving())) ? setTimeout(r, 120) : setTimeout(w, 100); setTimeout(w, 150);
}), [z, c, bearing || 0]);
const scr = (p, d) => p.evaluate(d => { const m = DF.map.instance, q = m.project([d.lng, d.lat]), r = m.getContainer().getBoundingClientRect(); return { x: q.x + r.left, y: q.y + r.top }; }, d);
(async () => {
  const t = await H.start('map UI: chrome, peek card, filter, rotate'), p = t.page, ok = t.ok;
  await H.signIn(p, 'owner', '123456'); await H.idle(p);
  await p.evaluate(() => { if (DF.pwa && DF.pwa.hide) DF.pwa.hide(true); const b = DF.$('#install-banner'); if (b) b.hidden = true; });

  // ---------- 1. clean map owns the screen ----------
  const share = await p.evaluate(() => {
    const map = DF.$('#map').getBoundingClientRect(), screen = window.innerHeight;
    const onMap = ['#qf-bar', '#map-legend', '#ring-legend', '#settings-layers', '.top-seg.in-map'].filter(s => {
      const e = DF.$(s); if (!e) return false;
      const b = e.getBoundingClientRect(), mb = DF.$('#view-map').getBoundingClientRect();
      return !e.hidden && getComputedStyle(e).display !== 'none' && b.width > 0 && b.top >= mb.top && b.bottom <= mb.bottom + 1 && b.height > 8;
    });
    return { mapH: map.height, screen, share: map.height / screen, cardOpen: DF.$('#card').classList.contains('open'),
      tools: ['#pill-filter', '#pill-search', '#pill-lasso', '#pill-layers', '#pill-add', '#pill-compass', '#pill-gps'].every(s => !!DF.$(s)),
      clutter: onMap };
  });
  ok(share.share >= 0.75 && !share.cardOpen, 'with no card open the map owns ' + Math.round(share.share * 100) + '% of the ' + share.screen + ' px screen (≥ 75%)', share);
  ok(share.tools, 'original Field chrome is on the map: Filter, Search, Lasso, Layers, Add, Compass, Locate');
  ok(share.clutter.length === 0, 'legend, overlay switches, Status/Rep/Pack chips and the Map|List switch are not on the map', share.clutter);
  const attrib = await p.evaluate(() => {
    const el = DF.$('.maplibregl-ctrl-attrib'); if (!el) return { missing: true };
    const b = el.getBoundingClientRect(), btn = el.querySelector('.maplibregl-ctrl-attrib-button'), bb = btn && btn.getBoundingClientRect();
    return { compact: el.classList.contains('maplibregl-compact'), expanded: el.classList.contains('maplibregl-compact-show'),
      w: Math.round(b.width), h: Math.round(b.height),
      btn: !!(btn && getComputedStyle(btn).display !== 'none' && bb && bb.width >= 16),
      text: (el.textContent || '').trim() };
  });
  ok(attrib.compact && !attrib.expanded && attrib.btn && attrib.w <= 36 && attrib.h <= 36, 'map attribution is a compact (i) button, collapsed by default', attrib);
  await t.shot(SHOT('clean-map.png'));

  // ---------- 2. Filter sheet ----------
  await p.click('#pill-filter'); await p.waitForSelector('#filter-drawer.open');
  ok(await p.evaluate(() => DF.$('#filter-drawer').classList.contains('open') && !!DF.$('#qf-status') && !!DF.$('#qf-rep') && !!DF.$('#qf-pack')), 'Filter opens a sheet with Status, Rep and Pack');
  await p.click('#qf-status'); await p.waitForTimeout(150);
  await p.click('#qf-menu .qf-opt[data-v="SOLD"]'); await p.waitForTimeout(150);
  ok(await p.evaluate(() => DF.$('#pill-filter').classList.contains('on') && DF.$('#filter-badge').textContent === '1' && !DF.$('#filter-badge').hidden), 'an active filter lights the Filter button and its badge');
  await t.shot(SHOT('filter-sheet.png'));
  await p.click('#qf-clear'); await p.waitForTimeout(100);
  ok(await p.evaluate(() => !DF.$('#pill-filter').classList.contains('on') && DF.$('#filter-badge').hidden), 'clearing filters turns the badge off');
  await p.evaluate(() => DF.closeModal('filter-drawer'));

  // ---------- 3. Settings / More tab ----------
  await H.tab(p, 'admin'); await p.waitForSelector('#view-admin.active');
  const settings = await p.evaluate(() => ({
    tab: /Settings/.test(DF.$('#tab-admin').textContent || ''),
    pane: !DF.$('.team-pane[data-pane="settings"]').hidden,
    team: !!DF.$('.team-seg [data-team="reps"]'),
    import: !!DF.$('.team-seg [data-team="import"]'),
    history: !!DF.$('.team-seg [data-team="history"]'),
    connect: !!DF.$('.team-seg [data-team="connect"]'),
    key: !!DF.$('#view-admin #map-legend') && !DF.$('#map-legend').hidden,
    overlays: DF.$$('#settings-layers [data-layer], #settings-areas [data-layer]').map(c => c.dataset.layer),
    lock: !!DF.$('#set-lock') && !DF.$('#set-lock').checked,
    brand: !!DF.$('#set-brand') && DF.$('#set-brand').closest('.preview-only')
  }));
  ok(settings.tab && settings.pane, 'the Settings tab opens on the Settings pane', settings);
  ok(settings.team && settings.import && settings.history && settings.connect, 'Team, Import, History and Connect live inside Settings', settings);
  ok(settings.key && settings.overlays.join() === 'hn,bld,adm,pack,comp' && settings.lock, 'Settings has the Key, overlay switches, and Lock north off', settings);
  ok(settings.brand, 'the brand switcher is under Demo, not on the map', settings);
  await t.shot(SHOT('settings-tab.png'));
  await H.tab(p, 'map'); await H.idle(p);

  // ---------- 4. compact peek card + expand ----------
  const door = await p.evaluate(() => { const r = DF.sync.all()[8]; return { id: r.lead_id, lat: r.lat, lng: r.lng }; });
  await fly(p, 17, [door.lng, door.lat]);
  await H.pickDoor(p, door.id); await p.waitForSelector('#card.open'); await H.raf2(p);
  const peek = await p.evaluate(() => {
    const c = DF.$('#card'), b = c.getBoundingClientRect(), vis = s => { const e = DF.$(s); if (!e) return false; const r = e.getBoundingClientRect(); return !e.hidden && getComputedStyle(e).display !== 'none' && r.height > 0; };
    return { h: b.height, screen: window.innerHeight, share: b.height / window.innerHeight, peek: c.classList.contains('peek') && !c.classList.contains('expanded'),
      name: vis('#card-name'), status: vis('#card-status'), addr: vis('#card-address'),
      btns: DF.$$('#lead-menu .top5 > .dispo[data-code]').length,
      next: vis('#card-next'), note: vis('#card-note'), more: vis('#card-more') };
  });
  ok(peek.peek && peek.share <= 0.38, 'peek card is ' + Math.round(peek.share * 100) + '% of the screen (≤ 38%)', peek);
  ok(peek.name && peek.status && peek.addr && peek.btns === 5 && peek.more && !peek.next && !peek.note, 'peek shows name, status, address, 5 outcome buttons; Prev/Next and Note wait behind Show more', peek);
  await t.shot(SHOT('card-peek.png'));
  await p.click('#card-more'); await H.raf2(p); await p.waitForTimeout(200);
  const exp = await p.evaluate(() => {
    const c = DF.$('#card'), vis = s => { const e = DF.$(s); if (!e) return false; const r = e.getBoundingClientRect(); return !e.hidden && getComputedStyle(e).display !== 'none' && r.height > 0; };
    return { expanded: c.classList.contains('expanded'), next: vis('#card-next'), note: vis('#card-note'), more: (DF.$('#card-more').textContent || '').toLowerCase().indexOf('less') >= 0 };
  });
  ok(exp.expanded && exp.next && exp.note && exp.more, 'Show more expands the card: Prev/Next and Note are visible', exp);
  await t.shot(SHOT('card-expanded.png'));
  await p.click('#card-more'); await H.raf2(p);
  ok(await p.evaluate(() => DF.$('#card').classList.contains('peek') && !DF.$('#card').classList.contains('expanded')), 'Show less returns to the peek');
  await H.cardGone(p);

  // ---------- 5. rotate 45°, then tap a pin and lasso ----------
  await fly(p, 16.4, [door.lng, door.lat], 45);
  ok(await p.evaluate(() => Math.abs(DF.map.instance.getBearing() - 45) < 1 && DF.map.instance.getPitch() === 0), 'map is rotated 45° and still flat');
  await t.shot(SHOT('rotated-map.png'));
  const s = await scr(p, door);
  await p.mouse.click(s.x, s.y); await H.until(p, () => DF.map.selected().length, null, 2000);
  ok(await p.evaluate(id => DF.map.selected()[0] === id, door.id), 'after a 45° rotate, tapping the pin still selects that door');
  await H.cardGone(p);
  await fly(p, 16.4, [door.lng, door.lat], 45); await H.idle(p);
  const around = await p.evaluate(() => {
    const m = DF.map.instance, box = m.getContainer().getBoundingClientRect();
    // stay clear of the side pills (Filter / Layers stacks) so the pointer hits the canvas
    const x0 = 70, x1 = box.width - 70, y0 = 120, y1 = box.height - 50;
    let xs = [], ys = [];
    DF.sync.all().forEach(r => { const q = m.project([r.lng, r.lat]); if (q.x > x0 && q.x < x1 && q.y > y0 && q.y < y1) { xs.push(q.x + box.left); ys.push(q.y + box.top); } });
    return xs.length ? [Math.min.apply(null, xs) - 12, Math.min.apply(null, ys) - 12, Math.max.apply(null, xs) + 12, Math.max.apply(null, ys) + 12, xs.length] : null;
  });
  ok(around && around[4] >= 3, 'enough doors are on screen to lasso after the rotate', around);
  await p.click('#pill-lasso'); await p.waitForSelector('#turf-badge:not([hidden])');
  await p.mouse.move(around[0], around[1]); await p.mouse.down();
  await p.mouse.move(around[2], around[1], { steps: 8 });
  await p.mouse.move(around[2], around[3], { steps: 8 });
  await p.mouse.move(around[0], around[3], { steps: 8 });
  await p.mouse.move(around[0], around[1] + 2, { steps: 6 });
  await p.mouse.up();
  await H.until(p, () => DF.$('#bulk-sheet').classList.contains('open') && DF.bulk.ids().length > 0, null, 4000);
  ok(await p.evaluate(() => DF.$('#bulk-sheet').classList.contains('open') && DF.bulk.ids().length > 0), 'after a 45° rotate, a lasso around the pins still opens the bulk sheet', await p.evaluate(() => DF.$('#bk-title') && DF.$('#bk-title').textContent));
  if (await p.evaluate(() => DF.$('#bulk-sheet').classList.contains('open'))) await p.click('#bk-close');
  if (await p.evaluate(() => DF.turflasso && DF.turflasso.active())) await p.click('#pill-lasso');
  await p.click('#pill-compass');
  await H.until(p, () => Math.abs(DF.map.instance.getBearing()) < 1 && !DF.map.instance.isMoving(), null, 3000);
  ok(await p.evaluate(() => Math.abs(DF.map.instance.getBearing()) < 1 && DF.map.instance.getPitch() === 0), 'the compass eases the map back to north');

  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
