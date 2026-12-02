#!/usr/bin/env node
// e2e · address-first CSV import on a phone (Owner): the 28-column Doorway file is checked against its addresses (demo index first, Nominatim at <= 1 req/s, stubbed),
// the summary shows verified / flagged / corrected / geocoded, flagged rows download as CSV, rows with no lat/lng are placed from the address, imported doors keep their original
// CSV point + geo_status, flagged pins get a badge layer, and Move pin writes an audited, undoable event that reaches the server. Fake data only.
const H = require('./harness.js'), fs = require('fs'), path = require('path');
const FIX = process.env.CA_GEO_FIX || path.join(__dirname, '..', 'fixtures', 'geo');
(async () => {
  const t = await H.start('address-first CSV import'), p = t.page, ok = t.ok, hits = [];
  await p.route(/nominatim\.openstreetmap\.org/, r => { const u = r.request().url(); hits.push({ u, at: Date.now() });
    return r.fulfill({ json: /\/reverse/.test(u) ? { error: 'Unable to geocode' } : [], headers: { 'access-control-allow-origin': '*' } }); });   // nothing mapped outside the demo index
  await H.signIn(p, 'owner', '123456');
  await H.tab(p, 'admin'); await p.click('.team-seg [data-team="import"]');
  const mixed = fs.readFileSync(path.join(FIX, 'geo_mixed_28col.csv'));
  await p.setInputFiles('#csv-input', { name: 'geo_mixed_28col.csv', mimeType: 'text/csv', buffer: mixed });
  await p.waitForSelector('#import-preview:not([hidden])', { timeout: 60000 });
  ok(/SalesRabbit 19-column format/.test(await p.textContent('#pv-file')), 'the 28-column Doorway file is recognised (21 columns + extras)', await p.textContent('#pv-file'));
  const S = await p.evaluate(() => DF.geoimport.summary(DF.imports.pending().rows));
  ok(S.verified === 10 && S.flagged === 5 && S.accepted_check === 3 && S.mismatch_review === 2 && S.corrected === 3 && S.geocoded === 3 && S.unchecked === 3 && S.swapped === 2, 'summary: 10 verified · 5 flagged · 3 corrected · 3 placed from the address · 3 not checked · 2 swapped', S);
  const chips = await p.textContent('#geo-summary');
  ok(/10\s*verified/.test(chips) && /5\s*flagged/.test(chips) && /3\s*corrected/.test(chips) && /3\s*placed from the address/.test(chips), 'the summary panel shows the four counts', chips);
  ok((await p.textContent('#pv-tab-invalid')).includes('1') && /address not found/.test(await p.textContent('#pv-body')), 'the one address that cannot be placed is Invalid with a reason');
  ok(await p.locator('#pv-body .geo-tag.geo-review').count() === 3 && await p.locator('#pv-body .geo-tag.geo-check').count() === 3 && await p.locator('#pv-body .geo-tag.geo-fixed').count() === 3, 'rows carry a tag: 2 pin off address + 1 address not found · 3 check pin · 3 corrected');
  const search = hits.filter(h => /\/search/.test(h.u)), gaps = search.slice(1).map((h, i) => h.at - search[i].at);
  ok(search.length === 4 && gaps.every(g => g >= 950), 'Nominatim: only the 4 addresses the index did not know, at least 1 s apart (' + gaps.join(', ') + ' ms)', gaps);
  ok(hits.filter(h => /\/reverse/.test(h.u)).length === 3, 'building check (reverse) only for the 3 far rooftop rows');
  ok(!(await p.evaluate(() => DF.imports.pending().rows.some(r => r.lead.extra && Object.keys(r.lead.extra).some(k => /^geo_|_src$/.test(k))))), 'geo fields are lead fields, not mixed into the CSV extras');
  const x = await p.evaluate(() => DF.imports.pending().rows.map(r => ({ n: r.raw.address, e: r.lead.extra })).filter(r => r.e && r.e['CSV Status'] === 'Wireless Likely')[0]);
  ok(x && x.e.Wireless_Tier && x.e.Newly_released !== undefined && x.e['Campaign Name'] === 'DEMO GEO TEST' && x.e['Date Updated'], 'Doorway statuses (Prospects, Wireless Likely) import with their real codes (see csv_status.js) and the original is kept (CSV Status); the extras (Wireless_Tier, Newly_released, Campaign Name, Date Updated…) ride along', x);
  await t.shot('geo-01-import-summary.png', '#import-preview');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#geo-dl')]), rep = fs.readFileSync(await dl.path(), 'utf8'), lines = rep.split('\r\n').filter(Boolean);
  ok(rep.charCodeAt(0) === 0xFEFF && /Geo_status,Distance_m,Address/.test(lines[0]) && lines.length - 1 === 9 && lines.some(l => /,corrected,/.test(l)) && lines.some(l => /,mismatch_review,/.test(l)), 'flagged-rows CSV: BOM, original + reference coordinates, 9 rows (5 flagged + 3 corrected + the address that was not found)', lines.length);
  await p.click('#pv-submit'); await p.waitForFunction(() => /added/.test(DF.$('#import-report').textContent), null, { timeout: 15000 });
  const rpt = await p.textContent('#import-report'); ok(/3 added · 21 updated/.test(rpt) && /verified/.test(rpt) && /flagged/.test(rpt), 'import report says what was checked (21 of the 24 doors are the demo doors already on the map: Update)', rpt);
  const L = await p.evaluate(() => { const by = {}; DF.sync.all().filter(r => r.pack_id === 'DEMO-GEO-P01').forEach(r => { by[r.luid] = r; });
    const pick = s => Object.values(by).find(r => r.geo_status === s); const cor = pick('corrected'), ver = pick('verified'), bos = by.DEMOG000025;
    return { n: Object.keys(by).length, cor: cor && { lat: cor.lat, src: cor.lat_src, ref: cor.geo_ref, d: cor.geo_dist_m, srcName: cor.geo_src }, ver: ver && { lat: ver.lat, src: ver.lat_src }, zip: bos && bos.zip, bosStatus: bos && bos.geo_status, noCoords: by.DEMOG000019 && { lat: by.DEMOG000019.lat, st: by.DEMOG000019.geo_status, src: by.DEMOG000019.lat_src } }; });
  ok(L.n === 24 && L.cor && String(L.cor.lat) !== L.cor.src && L.cor.ref.startsWith(String(L.cor.lat)) && L.cor.srcName === 'demo_index/rooftop' && Number(L.cor.d) > 100, 'corrected door: pin at the address point, original CSV latitude kept in lat_src, distance + source stored', L.cor);
  ok(L.ver && String(L.ver.lat) === String(Number(L.ver.src)) && L.zip === '02134' && L.bosStatus === 'unchecked', 'verified door keeps its CSV point; zip 02134 stays 5-digit text; unknown address stays "unchecked"', L);
  ok(L.noCoords && isFinite(L.noCoords.lat) && L.noCoords.st === 'geocoded' && L.noCoords.src === '', 'a row with no lat/lng is placed from its address (geocoded)', L.noCoords);
  await H.flush(p);
  // ---- map: badge layer, door note, Move pin ----
  await H.tab(p, 'map'); await H.quiet(p);
  const flagged = await p.evaluate(() => DF.sync.all().filter(r => ['accepted_check', 'mismatch_review', 'corrected'].includes(r.geo_status)).map(r => ({ id: r.lead_id, st: r.geo_status })));
  ok(flagged.length === 8, '8 imported doors are flagged on the map', flagged.length);
  const mis = flagged.find(f => f.st === 'mismatch_review');
  await p.evaluate(id => DF.map.jumpTo(id), mis.id); await p.waitForSelector('#card.open'); await H.expandCard(p); await H.quiet(p);
  const layer = await p.evaluate(() => { const m = DF.map.instance; return { has: !!m.getLayer('pin-geo-flag'), src: !!m.getSource('geo-flags'), n: m.queryRenderedFeatures({ layers: ['pin-geo-flag'] }).length, kinds: Array.from(new Set(m.queryRenderedFeatures({ layers: ['pin-geo-flag'] }).map(f => f.properties.kind))) }; });
  ok(layer.has && layer.src && layer.n >= 1, 'mismatch badge layer is on the map and drawing (' + layer.n + ' badges in view)', layer);
  const note = await p.textContent('#geo-note'); ok(/Pin is \d+ m from this address/.test(note) && await p.isVisible('#geo-move'), 'door card: "Pin is N m from this address" + Move pin (manager)', note);
  await t.shot('geo-02-flagged-pin-card.png');
  const before = await p.evaluate(id => { const r = DF.sync.get(id); return { lat: r.lat, lng: r.lng, ref: r.geo_ref, src: r.lat_src }; }, mis.id);
  await p.click('#geo-move'); await p.waitForSelector('#geo-move-ui:not([hidden])');
  ok(!(await p.evaluate(() => DF.$('#card').classList.contains('open'))), 'Move pin: the card steps aside, crosshair + bar appear');
  await p.evaluate(b => DF.map.instance.jumpTo({ center: [b.lng + 0.00012, b.lat + 0.00008] }), before); await H.quiet(p);
  await t.shot('geo-03-move-pin.png');
  await p.click('#geo-move-here'); await H.quiet(p);
  const mv = await p.evaluate(id => { const r = DF.sync.get(id), e = DF.sync.events(id).filter(x => x.type === 'move_pin'); return { lat: r.lat, lng: r.lng, st: r.geo_status, src: r.lat_src, ev: e.length, last: e[e.length - 1] }; }, mis.id);
  ok(mv.ev === 1 && mv.st === 'moved' && mv.src === before.src && mv.last.moved_m > 8 && mv.last.from.lat === before.lat && mv.last.to.lat === mv.lat && mv.last.how === 'map' && mv.last.rep, 'Move pin: door moved, status "moved", original CSV point kept, audit event has from / to / metres / who', mv);
  ok(await p.evaluate(() => /Pin moved \d+ m/.test(DF.$('#toast-msg').textContent) && !DF.$('#toast-action').hidden), 'toast offers Undo');
  await H.expandCard(p);
  await p.click('#card-details'); await p.waitForSelector('#details.open'); await p.click('.dtab[data-dtab="history"]');
  const hist = await p.textContent('#details-body'); ok(/Pin moved \d+ m \(by hand\)/.test(hist), 'Notes & History shows the move', hist.slice(0, 200)); await p.evaluate(() => DF.closeModal('details'));
  await H.flush(p);
  await p.click('#toast-action').catch(() => {});
  await p.evaluate(() => DF.geoReview.undoMove(DF.geoReview.last()));
  const un = await p.evaluate(id => { const r = DF.sync.get(id), e = DF.sync.events(id).filter(x => x.type === 'move_pin'); return { lat: r.lat, st: r.geo_status, n: e.length, how: e[e.length - 1].how }; }, mis.id);
  ok(un.lat === before.lat && un.st === 'mismatch_review' && un.n >= 2 && un.how === 'undo', 'Undo puts the pin and its status back and is logged too', un);
  // snap to the address point
  const off = flagged.find(f => f.st === 'accepted_check');
  await p.evaluate(id => { DF.map.jumpTo(id); }, off.id); await p.waitForSelector('#card.open'); await H.expandCard(p); await p.click('#geo-move'); await p.waitForSelector('#geo-move-ui:not([hidden])');
  await p.click('#geo-move-ref'); await H.quiet(p);
  const snap = await p.evaluate(id => { const r = DF.sync.get(id), e = DF.sync.events(id).filter(x => x.type === 'move_pin').pop(); return { lat: r.lat, lng: r.lng, ref: r.geo_ref, how: e.how }; }, off.id);
  ok(snap.how === 'address' && snap.ref === snap.lat + ',' + snap.lng, 'Use address point: pin snaps to the reference point', snap);
  // synced to the server (same event log): the API sees geo fields + the moved pin
  await H.flush(p);
  const left = await H.flush(p); ok(left === 0, 'the audit events were accepted by the server (outbox empty after sync)', left);
  // address-only file
  await H.tab(p, 'admin'); await p.click('.team-seg [data-team="import"]');
  await p.setInputFiles('#csv-input', { name: 'geo_address_only_28col.csv', mimeType: 'text/csv', buffer: fs.readFileSync(path.join(FIX, 'geo_address_only_28col.csv')) });
  await p.waitForFunction(() => DF.imports.pending() && DF.imports.pending().rows.length === 6 && DF.imports.pending().rows.some(r => r.geo), null, { timeout: 60000 });
  const ao = await p.evaluate(() => { const s = DF.geoimport.summary(DF.imports.pending().rows); return { s, valid: DF.imports.pending().rows.filter(r => r.ok).length, ll: DF.imports.pending().rows.filter(r => r.ok).every(r => isFinite(r.lead.lat) && isFinite(r.lead.lng)) }; });
  ok(ao.s.geocoded === 5 && ao.valid === 5 && ao.ll, 'address-only file: 5 doors placed from their addresses (no lat/lng in the file), 1 invalid', ao);
  await p.click('#pv-cancel');
  ok(await p.evaluate(() => !DF.imports.pending()), 'Cancel clears the preview');
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
