#!/usr/bin/env node
// e2e · map layers on a phone: the Layers sheet (Hybrid / Satellite / Street / Google), overlay switches in Settings, pack outlines (teal hull + buffer,
// P-labels), the hatched demo competitor-fiber area, state & county lines, the Key legend in Settings, the Filter-sheet chips, and the ◎ button
// (smooth glide, "Jump to turf" when the rep is more than 1 mile away).
const H = require('./harness.js');
const ready = p => p.waitForFunction(() => DF.map.ready && DF.map.instance.isStyleLoaded() !== false, null, { timeout: 20000 }).then(() => p.waitForTimeout(400));
const vis = (p, id) => p.evaluate(id => { const m = DF.map.instance; return m.getLayer(id) ? m.getLayoutProperty(id, 'visibility') || 'visible' : 'missing'; }, id);
const fcN = p => p.evaluate(() => DF.map.fc().features.length);
const realTiles = process.env.CA_REAL_TILES === '1';
// Node-capped idle wait: in-page setTimeout fallbacks were the 12 s / 8 s stalls (and, when the tab was throttled, the 677 s run). Stub tiles often never emit idle.
const waitIdle = (p, ms) => Promise.race([
  p.evaluate(t => new Promise(r => { const m = DF.map.instance; if (m.loaded() && !m.isMoving()) return r(); m.once('idle', r); setTimeout(r, t); }), ms),
  new Promise(r => setTimeout(r, (ms || 2000) + 200))
]);
const fitDoors = async p => {
  await p.evaluate(() => { const m = DF.map.instance, rs = DF.sync.all(), b = new maplibregl.LngLatBounds(); rs.forEach(x => b.extend([x.lng, x.lat])); DF.map.moved = true; m.fitBounds(b, { padding: 40, duration: 0 }); });
  await waitIdle(p, realTiles ? 8000 : 2000);
};
(async () => {
  const t = await H.start('map layers, legend, quick filters, locate'), p = t.page, ok = t.ok;
  await H.signIn(p, 'owner', '123456'); await p.waitForTimeout(1500); await H.settle(p);
  const tally = await p.evaluate(() => { const n = {}; DF.sync.all().forEach(r => { n[r.status_code] = (n[r.status_code] || 0) + 1; }); return n; });
  // ---------- 1. Layers sheet (map type) + Settings overlay switches ----------
  await p.click('#pill-layers'); await p.waitForTimeout(250);
  const sheet = await p.evaluate(() => ({ open: DF.$('#basemap-menu').classList.contains('open'), bases: DF.$$('#basemap-menu [data-base]').map(b => b.dataset.base), on: DF.$$('#basemap-menu [data-base].on').map(b => b.dataset.base),
    toggles: DF.$$('#basemap-menu [data-layer]').length, pill: DF.$('#pill-layers').getAttribute('aria-label') }));
  ok(sheet.open && sheet.bases.join() === 'hybrid,satellite,street,google' && sheet.on.join() === 'hybrid' && /Hybrid/.test(sheet.pill), 'Layers sheet: Hybrid · Satellite · Street · Google Hybrid, Hybrid selected', sheet);
  ok(sheet.toggles === 0, 'overlay switches are not on the map Layers sheet (they live in Settings)', sheet);
  await t.shot('v2-20-layers-sheet.png');
  await p.evaluate(() => DF.$('#basemap-menu').classList.remove('open'));
  await H.tab(p, 'admin'); await p.waitForSelector('#view-admin.active');
  const sw = await p.evaluate(() => DF.$$('#settings-layers [data-layer], #settings-areas [data-layer]').map(c => c.dataset.layer + ':' + c.checked));
  ok(sw.join() === 'hn:true,bld:true,adm:true,pack:false,comp:false', 'Settings: 5 overlay switches; house numbers, buildings and state/county lines on, the two area overlays OFF by default', sw);
  const sec = await p.evaluate(() => { const h = [...DF.$$('#view-admin h3')].find(x => /Area overlays/.test(x.textContent)), box = DF.$('#settings-areas');
    return { head: h && h.textContent, inBox: box.querySelectorAll('[data-layer]').length, names: [...box.querySelectorAll('span')].map(x => x.textContent.trim().replace(/\s+/g, ' ')), main: DF.$$('#settings-layers [data-layer]').map(c => c.dataset.layer).join(),
      demo: !DF.$('#settings-areas .ls-demo').hidden, inline: DF.$$('#settings-areas [style]').filter(e => e.getAttribute('style')).length }; });
  ok(sec.head === 'Area overlays (optional)' && sec.inBox === 2 && sec.main === 'hn,bld,adm' && sec.names.join('|') === 'Pack / area outlines|Fiber competitor overlay (demo data)' && sec.demo && sec.inline === 0,
    'Settings: own "Area overlays (optional)" section with "Pack / area outlines" and "Fiber competitor overlay (demo data)", kept apart from the map overlays', sec);
  const fresh = await p.evaluate(() => ['ov-pack-fill', 'ov-pack-line', 'ov-pack-label', 'ov-comp-fill', 'ov-comp-line'].map(id => DF.map.instance.getLayer(id) ? DF.map.instance.getLayoutProperty(id, 'visibility') : 'missing'));
  ok(fresh.every(v => v === 'none'), 'fresh load: no pack outlines and no competitor fiber area are visible on the map', fresh);
  await p.click('#lt-pack'); await p.waitForTimeout(200);
  ok((await vis(p, 'ov-pack-line')) === 'visible' && (await vis(p, 'ov-pack-label')) === 'visible' && (await vis(p, 'ov-comp-fill')) === 'none' && await p.evaluate(() => DF.store.get('layers').pack === true), 'Pack / area outlines switch on → outlines + P-labels show (fiber stays off) and it is saved on this phone');
  await p.click('#lt-comp'); await p.waitForTimeout(200);
  ok((await vis(p, 'ov-comp-fill')) === 'visible' && (await vis(p, 'ov-comp-line')) === 'visible', 'Fiber competitor overlay switch on → the hatched area shows');
  await p.click('#lt-pack'); await p.waitForTimeout(150);
  ok((await vis(p, 'ov-pack-line')) === 'none' && (await vis(p, 'ov-pack-label')) === 'none', 'Pack / area outlines off again → hidden');
  await p.click('#lt-pack'); await p.click('#lt-hn'); await p.waitForTimeout(150);
  ok((await vis(p, 'hy-housenumbers')) === 'none', 'House numbers off → the house-number labels hide');
  await p.click('#lt-hn'); await p.waitForTimeout(150);
  ok((await vis(p, 'ov-pack-line')) === 'visible' && (await vis(p, 'hy-housenumbers')) === 'visible', 'switches back on → layers visible again');
  await H.tab(p, 'map'); await H.idle(p);
  // ---------- 2. overlays under the pins ----------
  const ov = await p.evaluate(() => { const ids = DF.map.instance.getStyle().layers.map(l => l.id), at = id => ids.indexOf(id);
    return { ids: ['ov-bg', 'ov-buildings', 'ov-comp-fill', 'ov-adm-county', 'ov-adm-state', 'ov-pack-fill', 'ov-pack-line', 'ov-pack-label', 'hy-housenumbers'].map(id => [id, at(id)]), clusters: at('clusters'), pins: at('pins'),
      hatch: DF.map.instance.hasImage('ov-hatch'), labels: DF.map.instance.listImages().filter(i => /^pk-/.test(i)).sort(), teal: DF.map.instance.getPaintProperty('ov-pack-line', 'line-color') }; });
  ok(ov.ids.every(([, i]) => i >= 0 && i < ov.clusters), 'all overlays are on the map and drawn UNDER the clusters and pins', ov);
  ok(ov.hatch && ov.labels.join() === 'pk-P1,pk-P2,pk-P3' && ov.teal === '#0f9d9a', 'pack labels P1 · P2 · P3 (canvas badges) in teal, competitor area canvas-hatched', ov);
  const pk = await p.evaluate(() => { const G = window.CA_MAPGEO, polys = DF.layers.packs().features.filter(f => f.geometry.type === 'Polygon');
    return polys.map(f => { const rs = DF.sync.all().filter(r => r.pack_id === f.properties.pack); return { pack: f.properties.pack, label: f.properties.label, n: f.properties.n, inside: rs.filter(r => G.inRing([r.lng, r.lat], f.geometry.coordinates[0])).length, of: rs.length }; }); });
  ok(pk.length === 3 && pk.every(x => x.inside === x.of && [25, 24, 11].includes(x.n)), 'pack outlines: one per pack, every door inside its own outline (25 · 24 · 11 doors)', pk);
  await p.evaluate(() => DF.$('#basemap-menu').classList.remove('open'));
  await fitDoors(p);
  const drawn = await p.evaluate(() => { const m = DF.map.instance, q = id => m.queryRenderedFeatures({ layers: [id] }).length; return { line: q('ov-pack-line'), label: q('ov-pack-label'), comp: q('ov-comp-fill'), bld: q('ov-buildings') }; });
  ok(drawn.line > 0 && drawn.label === 3 && drawn.comp > 0, 'on screen: pack outlines, 3 P-labels and the competitor-fiber hatch are drawn', drawn);
  await t.shot('v2-21-pack-outlines-competitor.png');
  // ---------- 3. Satellite and Street keep the overlays + switches ----------
  await p.evaluate(() => DF.layers.set('comp', false));
  await p.click('#pill-layers'); await p.click('#basemap-menu [data-base=satellite]'); await ready(p);
  const sat = await p.evaluate(() => { const s = DF.map.instance.getStyle(); return { refs: !!s.sources['ref-roads'], img: !!s.sources.imagery, hn: !!DF.map.instance.getLayer('ov-housenumbers'), mode: DF.map.mode, pill: DF.$('#pill-layers').getAttribute('aria-label'),
    on: DF.$$('#basemap-menu [data-base].on').map(b => b.dataset.base).join(), pack: !!DF.map.instance.getLayer('ov-pack-line'), comp: DF.map.instance.getLayer('ov-comp-fill') && DF.map.instance.getLayoutProperty('ov-comp-fill', 'visibility') }; });
  ok(sat.img && !sat.refs && sat.mode === 'satellite' && /Satellite/.test(sat.pill) && sat.on === 'satellite', 'Satellite = imagery only (no road / place labels), pill says Satellite', sat);
  ok(sat.hn && sat.pack && sat.comp === 'none', 'after the basemap swap the overlays are back, house numbers included, and a switch left off stays off', sat);
  await p.evaluate(() => DF.layers.set('comp', true));
  await p.click('#pill-layers'); await p.click('#basemap-menu [data-base=street]'); await ready(p);
  const street = await p.evaluate(() => ({ base: DF.map.base, pack: !!DF.map.instance.getLayer('ov-pack-line'), adm: !!DF.map.instance.getLayer('ov-adm-state'), pill: DF.$('#pill-layers').getAttribute('aria-label'), pins: !!DF.map.instance.getLayer('pins') }));
  ok(street.base === 'osm' && street.pack && street.adm && street.pins && /Street/.test(street.pill), 'Street map: pack outlines, state lines and pins all there', street);
  await p.click('#pill-layers'); await p.click('#basemap-menu [data-base=hybrid]'); await ready(p);
  ok(await p.evaluate(() => DF.map.base === 'esri' && DF.map.mode === 'hybrid' && !!DF.map.instance.getLayer('ov-comp-fill')), 'back to Hybrid');
  // ---------- 4. state & county lines when zoomed out (vector boundaries) ----------
  // Stub tiles have no boundary data and often never go idle, so the 12 s waits were wasted (and could balloon if the tab's timers throttled). Live check: tiles_smoke.js.
  if (realTiles) {
    const at = async (c, z) => {
      await p.evaluate(([c, z]) => DF.map.instance.jumpTo({ center: c, zoom: z }), [c, z]);
      await waitIdle(p, 12000);
      return p.evaluate(() => { const m = DF.map.instance; return { state: m.queryRenderedFeatures({ layers: ['ov-adm-state'] }).length, county: m.queryRenderedFeatures({ layers: ['ov-adm-county'] }).length, zoom: m.getZoom() }; });
    };
    const s6 = await at([-104.9, 39.3], 5.6); await p.screenshot({ path: require('path').join(H.SHOTS, 'v2-22-state-lines-z5.png') });
    const c9 = await at([-104.85, 39.62], 9); await p.screenshot({ path: require('path').join(H.SHOTS, 'v2-22b-county-lines-z9.png') });
    ok(s6.state > 0 && c9.county > 0, 'zoomed out over Colorado: crisp state + county lines are drawn (' + s6.state + ' state, ' + c9.county + ' county segments)', { state: s6.state, county: c9.county });
    await fitDoors(p);
  } else {
    ok(true, 'zoomed out over Colorado: crisp state + county lines are drawn (offline tiles: skipped)');
  }
  // ---------- 5. legend / Key in Settings ----------
  await H.tab(p, 'admin'); await p.waitForSelector('#view-admin.active');
  ok(await p.evaluate(() => !DF.$('#view-map #map-legend') && !!DF.$('#view-admin #map-legend')), 'the Key lives in Settings, not on the map');
  const lg = await p.evaluate(() => ({ hidden: DF.$('#map-legend').hidden, total: DF.$('#ml-total').textContent, rows: DF.$$('#map-legend .ml-row').map(b => [b.dataset.code, +b.querySelector('b').textContent]), keys: DF.$$('#map-legend .ml-key span').map(s => s.textContent) }));
  ok(!lg.hidden && lg.total === '60' && lg.rows.length === 4 && lg.rows.every(([c, n]) => tally[c] === n), 'legend box: 60 doors, top 4 statuses with their exact counts', { lg, tally });
  ok(lg.keys.includes('Pack outline') && lg.keys.includes('Comp. fiber'), 'legend box: keys for the pack outlines and competitor fiber', lg.keys);
  await p.click('#ml-more'); await p.waitForTimeout(100);
  ok((await p.evaluate(() => DF.$$('#map-legend .ml-row').length)) === Object.keys(tally).length, '"+N more" shows every status on the map');
  const ni = await p.evaluate(() => DF.$$('#map-legend .ml-row').find(b => b.dataset.code === 'NI') ? 'NI' : DF.$('#map-legend .ml-row').dataset.code);
  await p.click('#map-legend .ml-row[data-code="' + ni + '"]'); await p.waitForTimeout(150);
  ok((await fcN(p)) === tally[ni] && await p.evaluate(c => DF.filters.state.statuses && DF.filters.state.statuses.has(c) && DF.$('#qf-status').classList.contains('on'), ni), 'tap a legend row → only that status on the map (' + tally[ni] + ' ' + ni + '), Status chip lit');
  await p.click('#map-legend .ml-row[data-code="' + ni + '"]'); await p.waitForTimeout(150);
  ok((await fcN(p)) === 60, 'tap it again → all 60 doors back');
  await H.tab(p, 'map'); await H.idle(p);
  // ---------- 6. Filter sheet (Status / Rep / Pack chips) ----------
  await p.click('#pill-filter'); await p.waitForSelector('#filter-drawer.open');
  await p.click('#qf-status'); await p.waitForTimeout(150);
  const menu = await p.evaluate(() => ({ open: !DF.$('#qf-menu').hidden, all: DF.$('#qf-menu .qf-opt[data-v=""] b').textContent, opts: DF.$$('#qf-menu .qf-opt').filter(b => b.dataset.v).map(b => [b.dataset.v, +b.querySelector('b').textContent]) }));
  ok(menu.open && menu.all === '60' && menu.opts.every(([c, n]) => tally[c] === n) && menu.opts.length === Object.keys(tally).length, 'Status ▾ lists every status on the map with its count', menu);
  await t.shot('v2-23-quick-filter-status.png');
  await p.click('#qf-menu .qf-opt[data-v="SOLD"]'); await p.waitForTimeout(150);
  ok((await fcN(p)) === tally.SOLD && /SOLD/.test(await p.textContent('#qf-status')) && await p.isVisible('#qf-clear') && (await p.textContent('#filter-badge')) === '1', 'pick Sold → ' + tally.SOLD + ' doors, chip reads SOLD, ✕ shows, the Filters badge agrees');
  await p.click('#qf-status'); await p.click('#qf-menu .qf-opt[data-v=""]'); await p.waitForTimeout(100);
  await p.click('#qf-rep'); await p.waitForTimeout(100);
  const reps = await p.evaluate(() => DF.$$('#qf-menu .qf-opt').filter(b => b.dataset.v).map(b => [b.dataset.v, +b.querySelector('b').textContent]));
  ok(JSON.stringify(reps) === JSON.stringify([['agent-1', 30], ['agent-2', 20], ['~', 10]]), 'Rep ▾: Avery 30 · Blake 20 · Unassigned 10', reps);
  await p.click('#qf-menu .qf-opt[data-v="~"]'); await p.waitForTimeout(150);
  ok((await fcN(p)) === 10 && /Unassigned/.test(await p.textContent('#qf-rep')), 'pick Unassigned → the 10 unassigned doors');
  await p.click('#qf-rep'); await p.click('#qf-menu .qf-opt[data-v="agent-1"]'); await p.waitForTimeout(100);
  await p.click('#qf-pack'); await p.waitForTimeout(100);
  const packs = await p.evaluate(() => DF.$$('#qf-menu .qf-opt').filter(b => b.dataset.v).map(b => [b.dataset.v, +b.querySelector('b').textContent]));
  ok(JSON.stringify(packs) === JSON.stringify([['DEMO-PACK-1', 25], ['DEMO-PACK-2', 5]]), 'Pack ▾ counts follow the rep filter (Avery: P1 25 · P2 5)', packs);
  await p.click('#qf-menu .qf-opt[data-v="DEMO-PACK-2"]'); await p.waitForTimeout(150);
  ok((await fcN(p)) === 5 && (await p.textContent('#qf-pack')).startsWith('P2') && (await p.textContent('#ml-total')) === '5', 'Avery + P2 → 5 doors; the legend total follows');
  await p.click('#qf-clear'); await p.waitForTimeout(150);
  ok((await fcN(p)) === 60 && !(await p.isVisible('#qf-clear')) && (await p.textContent('#filter-badge')) === '', '✕ clears the quick filters → 60 doors');
  await p.evaluate(() => DF.closeModal('filter-drawer'));
  // ---------- 7. ◎ locate: smooth glide + Jump to turf ----------
  // Wait for movestart then idle/moveend (15 s cap). Assert the final centre, not frame count: slow CI coalesced move events (8 frames in 2248 ms) and failed a >= 15 check even though the camera landed on the rep.
  const glide = () => p.evaluate(() => new Promise(res => {
    const m = DF.map.instance, c0 = m.getCenter(), t0 = performance.now();
    let started = m.isMoving();
    const snap = () => { const c = m.getCenter(); return { ms: Math.round(performance.now() - t0), c: [c.lng, c.lat], from: [c0.lng, c0.lat], last: DF.locate.last, toast: DF.$('#toast').classList.contains('show') ? DF.$('#toast-msg').textContent : '', action: DF.$('#toast-action').hidden ? '' : DF.$('#toast-action').textContent, moving: m.isMoving(), started }; };
    const finish = () => { m.off('movestart', onStart); m.off('moveend', onEnd); m.off('idle', onIdle); clearTimeout(timer); res(snap()); };
    const onStart = () => { started = true; };
    const onEnd = () => { if (started && !m.isMoving()) finish(); };
    const onIdle = () => { if (started) finish(); };
    const timer = setTimeout(finish, 15000);
    m.on('movestart', onStart); m.on('moveend', onEnd); m.on('idle', onIdle);
    DF.$('#pill-gps').click();
    if (m.isMoving()) started = true;
  }));
  const near = await glide();
  ok(near.started && !near.moving && near.last && !near.last.far && !/from your turf/.test(near.toast)
    && Math.abs(near.c[0] + 104.7759) < 0.002 && Math.abs(near.c[1] - 39.6105) < 0.002,
    'near the turf: ◎ glides to the rep and shows no prompt', near);
  await t.context.setGeolocation({ latitude: 39.7392, longitude: -104.9903 }); await p.waitForTimeout(1200);   // downtown Denver, ~15 mi away
  await p.evaluate(() => { DF.map.instance.jumpTo({ center: [-104.774, 39.611], zoom: 15 }); DF.$('#toast').classList.remove('show'); });
  const far = await glide();
  ok(!far.moving && far.started && far.ms >= 700
    && Math.abs(far.from[0] + 104.774) < 0.01 && Math.abs(far.from[1] - 39.611) < 0.01
    && Math.abs(far.c[0] + 104.9903) < 0.002 && Math.abs(far.c[1] - 39.7392) < 0.002,
    'far away: ◎ glides (flyTo ' + far.ms + ' ms) all the way to the rep', far);
  ok(far.last && far.last.far && /You are 1\d\.\d mi from your turf/.test(far.toast) && far.action === 'Jump to turf', 'more than 1 mile out: "' + far.toast + '" with a Jump to turf button', far);
  await t.shot('v2-24-jump-to-turf-prompt.png');
  await p.click('#toast-action');
  const jumped = await p.evaluate(() => new Promise(res => { const m = DF.map.instance; setTimeout(function w() { if (m.isMoving()) return setTimeout(w, 100);
    const b = m.getBounds(), inView = DF.sync.all().filter(r => b.contains([r.lng, r.lat])).length; res({ inView, following: DF.gps.following, zoom: m.getZoom() }); }, 400); }));
  ok(jumped.inView === 60 && !jumped.following && jumped.zoom >= 13, 'Jump to turf → all 60 doors in view, GPS follow released (blue dot stays)', jumped);
  await t.shot('v2-25-after-jump-to-turf.png');
  // ---------- 8. a rep's view: own packs only, no Rep chip, legend counts only their doors; switches remembered on this phone ----------
  await p.evaluate(() => DF.layers.set('bld', false));
  await p.evaluate(() => DF.signOut()); await p.waitForTimeout(800);
  await H.signIn(p, 'agent-1', '111111'); await p.waitForFunction(() => DF.sync.all().length >= 30, null, { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(800);
  const rep = await p.evaluate(() => ({ packs: DF.layers.packs().features.filter(f => f.geometry.type === 'Polygon').map(f => f.properties.label + ':' + f.properties.n), repChip: getComputedStyle(DF.$('#qf-rep')).display,
    total: DF.$('#ml-total').textContent, bld: DF.map.instance.getLayer('ov-buildings') && DF.map.instance.getLayoutProperty('ov-buildings', 'visibility'), box: !!DF.$('#lt-bld').checked }));
  ok(rep.packs.join() === 'P1:25,P2:5' && rep.total === '30', 'Avery (rep): outlines only for her own packs (P1 25 · P2 5), legend counts her 30 doors', rep);
  ok(rep.repChip === 'none', 'Avery (rep): no Rep ▾ chip (reps only see their own doors)', rep);
  ok(rep.bld === 'none' && !rep.box, 'layer switches are remembered on the phone across sign-ins (Building outlines stays off)', rep);
  await p.evaluate(() => DF.layers.set('bld', true));
  // ---------- 9. one-time migration: a phone that saved the old all-on default starts with the two area overlays off (hn / bld / adm kept) ----------
  await p.evaluate(() => { localStorage.setItem('df.layers', JSON.stringify({ hn: true, bld: false, adm: true, pack: true, comp: true })); localStorage.removeItem('df.layers_v'); });
  await p.reload(); await p.waitForFunction(() => window.DF && DF.ready && DF.map && DF.map.ready, null, { timeout: 30000 }); await p.waitForTimeout(800);
  const mig = await p.evaluate(() => ({ st: Object.assign({}, DF.layers.state), v: DF.store.get('layers_v', 0), saved: DF.store.get('layers'), pack: DF.map.instance.getLayer('ov-pack-line') && DF.map.instance.getLayoutProperty('ov-pack-line', 'visibility'),
    comp: DF.map.instance.getLayer('ov-comp-fill') && DF.map.instance.getLayoutProperty('ov-comp-fill', 'visibility') }));
  ok(mig.st.pack === false && mig.st.comp === false && mig.st.hn === true && mig.st.bld === false && mig.st.adm === true && mig.v === 2 && mig.saved.pack === false && mig.pack === 'none' && mig.comp === 'none',
    'old saved switches: pack + competitor start OFF once (migration), House numbers / Buildings / State lines keep the phone\'s choice', mig);
  await p.evaluate(() => DF.layers.set('pack', true));
  await p.reload(); await p.waitForFunction(() => window.DF && DF.ready && DF.map && DF.map.ready, null, { timeout: 30000 }); await p.waitForTimeout(500);
  ok(await p.evaluate(() => DF.layers.state.pack === true), 'after the migration a switched-on area overlay stays on across reloads');
  await p.evaluate(() => { DF.layers.set('pack', false); });
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
