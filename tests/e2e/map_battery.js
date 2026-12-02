#!/usr/bin/env node
// e2e · battery: while the screen is hidden the app does no work — no rAF or setInterval callbacks, and the GPS watch is cleared.
// Also: Field opts still on (fadeDuration 0, no expired-tile refresh, 4 m GPS jitter, flush-on-hide), and the 120 ms raster fade is gone.
const H = require('./harness.js');
(async () => {
  const t = await H.start('battery: no work when hidden'), p = t.page, ok = t.ok;
  await H.signIn(p, 'owner', '123456'); await H.idle(p);

  const opts = await p.evaluate(() => {
    const m = DF.map.instance, s = m.getStyle();
    const fades = s.layers.filter(l => l.type === 'raster').map(l => m.getPaintProperty(l.id, 'raster-fade-duration'));
    const expired = m.refreshExpiredTiles != null ? m.refreshExpiredTiles
      : (m._refreshExpiredTiles != null ? m._refreshExpiredTiles
      : (m.style && m.style.refreshExpiredTiles));
    return {
      fadeDuration: m._fadeDuration, expired, maxPitch: m.getMaxPitch(),
      fades, bg: !!m.getLayer('ov-bg'),
      watch: DF.gps && DF.gps.watching, flushOn: DF.sync.flushIntervalOn()
    };
  });
  ok(opts.fadeDuration === 0 && opts.expired !== true, 'MapEngine keeps fadeDuration 0 and does not refresh expired tiles', opts);
  ok(opts.fades.every(f => f === 0 || f == null) && opts.bg, 'raster fade is 0 ms; the neutral background is still under the imagery', opts);
  ok(opts.flushOn, 'OfflineSync background flush is armed while the app is visible', opts);

  const jit = await p.evaluate(() => {
    const a = { latitude: 39.6105, longitude: -104.7759, accuracy: 8 };
    DF.gps.onFix(a);
    return [DF.gps.onFix({ latitude: 39.61052, longitude: -104.7759, accuracy: 8 }), DF.gps.onFix({ latitude: 39.6107, longitude: -104.7759, accuracy: 8 })];
  });
  ok(jit[0] === false && jit[1] === true, 'GPS jitter filter: a ~2 m wobble is ignored, a larger move is drawn', jit);

  await p.click('#pill-gps');
  await p.waitForFunction(() => DF.gps && DF.gps.watching, null, { timeout: 8000 });
  ok(await p.evaluate(() => DF.gps.watching && DF.gps.following), 'Locate starts a GPS watch');

  await p.evaluate(() => {
    DF.power.stats.rafFired = 0;
    DF.power.stats.ivFired = 0;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.waitForTimeout(500);
  const hid = await p.evaluate(() => ({
    watching: DF.gps.watching, hidden: DF.power.hidden(), raf: DF.power.stats.rafFired, iv: DF.power.stats.ivFired,
    flushOn: DF.sync.flushIntervalOn(), cls: document.documentElement.classList.contains('df-hidden')
  }));
  ok(hid.hidden && hid.cls && !hid.watching, 'hidden screen: Power is on, GPS watch is cleared', hid);
  ok(hid.raf === 0 && hid.iv === 0 && !hid.flushOn, 'hidden screen: no rAF or setInterval callbacks, flush poll is cleared', hid);

  await p.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await H.raf2(p);
  const vis = await p.evaluate(() => ({ watching: DF.gps.watching, hidden: DF.power.hidden(), flushOn: DF.sync.flushIntervalOn() }));
  ok(!vis.hidden && vis.watching && vis.flushOn, 'visible again: GPS watch and flush poll resume', vis);

  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
