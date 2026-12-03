#!/usr/bin/env node
// e2e · rep door flow on a phone: sign in (fake rep), 5 big buttons + grouped More outcomes, 1 tap = status + auto-advance, Not Home counts NH1 → NH2 → NH3,
// Undo, Sold form → advance, Auto-next off stays put, Lock north stops rotate / tilt (and survives a reload), every tap reaches the (demo) server.
const H = require('./harness.js');
(async () => {
  const t = await H.start('door flow'), p = t.page, ok = t.ok;
  await t.shot('01-sign-in.png');
  await H.signIn(p, 'agent-1', '111111');
  ok(await p.evaluate(() => DF.auth.id === 'agent-1' && DF.sync.all().length === 30), 'Avery Rep signed in with PIN; sees only the 30 doors assigned to them');
  await H.quiet(p); await t.shot('01b-map-demo-pins.png');
  const d1 = await p.evaluate(() => DF.sync.all().find(r => r.luid === 'DEMO000001').lead_id);
  await p.evaluate(id => { DF.map.jumpTo(id); }, d1); await H.quiet(p);
  await H.pickDoor(p, d1); await p.waitForSelector('#card.open');
  const btns = await p.$$eval('#lead-menu .top5 > .dispo[data-code]', b => b.map(x => x.dataset.code));
  ok(btns.join() === 'NH,NI,GB,APPT,SOLD', '5 big colour buttons (Not Home, Not Interested, Go Back, Appointment Set, Fiber Slap!) on the peek card', btns);
  await H.expandCard(p); await H.raf2(p);
  ok(await p.isVisible('#more-btn'), 'Show more reveals More outcomes on the expanded card');
  ok(await p.evaluate(() => { const r = DF.$('#lead-menu [data-code="NH"]').getBoundingClientRect(); return r.height >= 56 && r.width >= 100; }), 'buttons are thumb-size (≥ 56 px tall)');
  await t.shot('02-door-card.png');
  // 1 tap → NH1 + auto-advance
  await p.click('#lead-menu [data-code="NH"]');
  ok(await p.evaluate(id => DF.sync.get(id).status_code, d1) === 'NH1', '1 tap: Not Home → NH1');
  await p.waitForFunction(id => DF.card.current() && DF.card.current() !== id, d1, { timeout: 3000 }).catch(() => {});
  const nextId = await p.evaluate(() => DF.card.current());
  ok(nextId && nextId !== d1, 'auto-advance: the card moved to the next unknocked door by itself', nextId);
  await t.shot('03-after-tap-auto-next.png');
  // NH counter
  for (const want of ['NH2', 'NH3']) { await H.pickDoor(p, d1); await p.click('#lead-menu [data-code="NH"]'); ok(await p.evaluate(id => DF.sync.get(id).status_code, d1) === want, 'Not Home again → ' + want); }
  await H.pickDoor(p, d1); await H.quiet(p);
  ok((await p.textContent('#lead-menu [data-code="NH"] span')).includes('3'), 'the Not Home button shows the current count', await p.textContent('#lead-menu [data-code="NH"] span'));
  // Undo
  const d2 = nextId; await H.pickDoor(p, d2); await p.click('#lead-menu [data-code="NI"]');
  await p.click('#toast-action');
  ok(await p.evaluate(id => DF.sync.get(id).status_code, d2) === 'NEW', 'Undo puts the door back (NI → NEW)');
  // Sold → form → advance
  await H.pickDoor(p, d2); await p.click('#lead-menu [data-code="SOLD"]');
  await p.waitForSelector('#modal-forms.open'); await t.shot('04-sold-form.png');
  await p.fill('#forms-fields input[name="customer_name"]', 'Pat Sample');
  await p.click('#forms-form button[type="submit"]');
  await p.waitForFunction(id => DF.card.current() !== id, d2, { timeout: 3000 }).catch(() => {});
  ok(await p.evaluate(id => DF.sync.get(id).status_code === 'SOLD' && DF.sync.events(id).some(e => e.type === 'sold_form' && e.form.customer_name === 'Pat Sample'), d2), 'Sold: sale form saved with the SOLD knock');
  ok(await p.evaluate(id => DF.card.current() !== id, d2), 'after the sale the card moves on');
  // auto-next off
  await p.click('#me-name'); await p.waitForSelector('#modal-me.open'); await t.shot('05-me-sheet.png');
  await p.uncheck('#me-auto'); await p.click('#modal-me [data-close="modal-me"]');
  const d3 = await p.evaluate(() => DF.card.current()); await p.click('#lead-menu [data-code="GB"]'); await H.quiet(p);
  ok(await p.evaluate(id => DF.card.current() === id && DF.sync.get(id).status_code === 'GB', d3), 'Auto-next off: the card stays on the door');
  // lock north
  await p.click('#me-name'); await p.check('#me-lock'); await p.click('#modal-me [data-close="modal-me"]');
  ok(await p.evaluate(() => !DF.map.instance.dragRotate.isEnabled() && !DF.map.instance.touchPitch.isEnabled() && DF.map.instance.getBearing() === 0 && document.body.classList.contains('lock-north')), 'Lock north: no rotate, no tilt, bearing 0');
  // server
  await H.flush(p);
  await H.tab(p, 'board'); await p.waitForFunction(() => { const l = DF.sync.meta('lb'); return l && (l.today || []).some(x => x.rep === 'agent-1'); }, null, { timeout: 15000 });   // 2.1: board totals are only fetched while the Leaderboard tab is open
  const srv = await p.evaluate(() => ({ q: DF.sync.queueSize(), lb: (DF.sync.meta('lb').today || []).find(x => x.rep === 'agent-1') }));
  ok(srv.q === 0 && srv.lb && srv.lb.doors >= 3 && srv.lb.sales >= 1, 'every tap synced; server leaderboard counts Avery (doors once per door, the sale)', srv);
  await p.reload(); await p.waitForFunction(() => window.DF && DF.ready && DF.map && DF.map.ready, null, { timeout: 30000 });
  ok(await p.evaluate(() => DF.auth.id === 'agent-1' && !DF.map.instance.dragRotate.isEnabled() && DF.store.get('auto_next', true) === false), 'after reload: still signed in, Lock north + Auto-next settings kept');
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
