#!/usr/bin/env node
// e2e · map P0 fixes, part B (own browser, location permission NOT granted, install prompt allowed):
// the browser location prompt never comes from sign-in, the List tab or a knock (one gentle nudge after the first knock; the ◎ button asks);
// the install bar sits below the map and never covers the legend or the map controls.
const H = require('./harness.js');
(async () => {
  const t = await H.start('map P0 part B: location + install', { noGeo: true, install: true, countGeo: true, permState: 'prompt' }), p = t.page, ok = t.ok;
  await H.signIn(p, 'owner', '123456'); await p.waitForTimeout(1500);
  const geo = () => p.evaluate(() => window.__geo);
  ok((await geo()) === 0 && await p.evaluate(() => DF.gps.state() === 'prompt'), 'sign-in + first map view: no geolocation request (permission state: prompt)', await geo());
  await H.tab(p, 'list'); await p.waitForTimeout(1500);
  ok((await geo()) === 0, 'opening the List tab does not ask for location', await geo());
  ok(await p.isVisible('#list-near'), 'List has an explicit "Near me" button');
  await H.tab(p, 'map'); await p.waitForTimeout(500);
  // install bar
  await p.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => {}; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); });
  await p.waitForSelector('#install-banner:not([hidden])'); await p.waitForTimeout(600);
  const g = await p.evaluate(() => { const R = s => { const e = DF.$(s); if (!e) return null; const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right, vis: getComputedStyle(e).display !== 'none' && !e.hidden }; };
    return { map: R('#map'), ban: R('#install-banner'), leg: R('#ring-legend'), gps: R('#pill-gps'), tabs: R('.tabs'), mapH: DF.map.instance.getContainer().clientHeight, canvasH: DF.map.instance.getCanvas().clientHeight }; });
  ok(g.ban.vis && g.ban.t >= g.map.b - 1 && g.ban.b <= g.tabs.t + 1, 'install bar sits between the map and the tab bar (map bottom ' + Math.round(g.map.b) + ' ≤ bar top ' + Math.round(g.ban.t) + ')', g);
  ok(g.leg && g.leg.vis && g.leg.b <= g.ban.t && g.gps.b <= g.ban.t, 'rep legend stays visible and clear of the install bar; ◎ button not covered', g);
  ok(Math.abs(g.canvasH - g.mapH) <= 1, 'the map canvas resized with its box (no stretched / cropped tiles)', g);
  await t.shot('v2-03-install-bar-below-map.png');
  await p.click('#install-x'); await p.waitForTimeout(500);
  ok(await p.evaluate(() => DF.$('#install-banner').hidden && DF.map.instance.getContainer().clientHeight > 0), 'dismissing the install bar gives the map its height back');
  // a knock: no prompt, one nudge after the Undo toast
  const door = await p.evaluate(() => DF.sync.all()[3].lead_id); await p.evaluate(id => DF.bus.emit('pin:selected', id), door); await p.waitForSelector('#card.open');
  await p.click('#lead-menu [data-code="NH"]'); await p.waitForTimeout(1200);
  ok((await geo()) === 0, 'a knock (disposition tap) does not trigger the location prompt', await geo());
  await p.waitForFunction(() => /location/i.test(DF.$('#toast-msg').textContent), null, { timeout: 9000 }).catch(() => {});
  ok(/location/i.test(await p.textContent('#toast-msg')) && await p.evaluate(() => DF.store.get('geo_nudged', 0) === 1), 'one gentle nudge ("Turn on location…" with an Enable button) shows after the first knock', await p.textContent('#toast-msg'));
  await p.evaluate(() => { DF.map.select([]); DF.$('#card').classList.remove('open'); }); await p.waitForTimeout(600);
  await p.click('#pill-gps'); await p.waitForTimeout(800);
  ok((await geo()) > 0, 'the ◎ button is what asks for location');
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
