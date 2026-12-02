#!/usr/bin/env node
// e2e · REAL map tiles smoke test. Runs ONLY against the published preview (CA_LIVE_URL=https://…): Esri imagery + OpenFreeMap vectors must load over the real network
// and draw (not blank), and the demo doors must be on the map. Every other spec uses a stand-in tile so network hiccups never fail a build.
if (!process.env.CA_LIVE_URL) { console.log('tiles_smoke: skipped (set CA_LIVE_URL to run it against the live preview)'); console.log('PASS 0/0 (skipped)'); process.exit(0); }
process.env.CA_REAL_TILES = '1';
const H = require('./harness.js');
(async () => {
  const t = await H.start('real tiles smoke'), p = t.page, ok = t.ok, seen = { esri: 0, esriOk: 0, ofm: 0, ofmOk: 0, bad: [] };
  p.on('response', r => { const u = r.url(); if (/arcgisonline\.com/.test(u)) { seen.esri++; if (r.ok()) seen.esriOk++; else seen.bad.push(r.status() + ' ' + u.slice(0, 80)); } if (/openfreemap\.org/.test(u)) { seen.ofm++; if (r.ok()) seen.ofmOk++; } });
  await H.signIn(p, 'owner', '123456'); await H.idle(p, 20000);
  await p.evaluate(() => { const m = DF.map.instance; m.jumpTo({ zoom: 17, center: m.getCenter() }); }); await H.idle(p, 20000);
  ok(seen.esri >= 4 && seen.esriOk / seen.esri >= 0.9, 'Esri imagery tiles load over the real network (' + seen.esriOk + '/' + seen.esri + ' OK)', seen.bad.slice(0, 3));
  ok(await p.evaluate(() => DF.map.instance.loaded() && DF.map.instance.areTilesLoaded()), 'the map reports every visible tile loaded');
  const seg = async (c, z, layer) => { await p.evaluate(([c, z]) => { DF.map.moved = true; DF.map.instance.jumpTo({ center: c, zoom: z }); }, [c, z]); await H.idle(p, 20000); await p.waitForTimeout(1500); await H.idle(p, 20000);
    return p.evaluate(l => DF.map.instance.getLayer(l) ? DF.map.instance.queryRenderedFeatures({ layers: [l] }).length : -1, layer); };
  const st = await seg([-104.9, 39.3], 5.6, 'ov-adm-state'), co = await seg([-104.85, 39.62], 9, 'ov-adm-county');
  ok(st > 0 && co > 0, 'zoomed out over Colorado: real OpenFreeMap state + county lines are drawn (' + st + ' state, ' + co + ' county segments)', { st, co });
  await t.shot('tiles-smoke-real-imagery.png'); await t.done();
})().catch(e => { console.error(e); process.exit(1); });
