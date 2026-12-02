#!/usr/bin/env node
// e2e · leaderboard on a phone: Today | This week from the server (whole team), my row highlighted, team total, a new knock shows up after sync,
// doors counted once per door per day, a rep sees everyone's totals but only their own doors.
const H = require('./harness.js');
(async () => {
  const t = await H.start('leaderboard'), p = t.page, ok = t.ok;
  await H.signIn(p, 'agent-2', '222222');
  await H.tab(p, 'board'); await p.waitForFunction(() => DF.$$('#lb-body tr').length >= 1 && /updated/.test(DF.$('#lb-at').textContent), null, { timeout: 8000 });
  const today = await p.evaluate(() => DF.board.render());
  const blake = today.rows.find(r => r.rep === 'agent-2');
  ok(today.src === 'server' && blake && blake.doors === 4 && blake.sales === 1, 'Today (server): Blake 4 doors, 1 sale from the seeded knocks', today.rows);
  ok(await p.evaluate(() => !!DF.$('#lb-body tr.lb-me') && /you/.test(DF.$('#lb-body tr.lb-me').textContent)), 'my row is highlighted');
  ok(/Team/.test(await p.textContent('#lb-foot')), 'team total row');
  await t.shot('10-leaderboard-today.png');
  await p.click('.lb-seg [data-lb="week"]');
  const week = await p.evaluate(() => DF.board.render());
  const bw = week.rows.find(r => r.rep === 'agent-2'), aw = week.rows.find(r => r.rep === 'agent-1');
  ok(week.range === 'week' && bw && bw.doors >= blake.doors && aw && aw.doors >= 1, 'This week: more knocks than today; Avery\'s earlier knocks are there too', week.rows);
  await t.shot('11-leaderboard-week.png');
  ok(await p.evaluate(() => DF.sync.all().every(r => r.assigned_rep_email === 'agent-2')), 'rep sees only their own doors (but everyone on the board)');
  // a new knock: same door twice = 1 door
  const id = await p.evaluate(() => DF.sync.all().find(r => r.status_code === 'NEW').lead_id);
  await H.tab(p, 'map'); await H.pickDoor(p, id); await p.click('#lead-menu [data-code="NH"]');
  await H.pickDoor(p, id); await p.click('#lead-menu [data-code="NH"]');
  await H.tab(p, 'board'); await p.click('.lb-seg [data-lb="today"]');
  await p.waitForFunction(n => { const r = (DF.sync.meta('lb').today || []).find(x => x.rep === 'agent-2'); return r && r.doors === n; }, blake.doors + 1, { timeout: 8000 }).catch(() => {});
  const now = await p.evaluate(() => DF.board.render().rows.find(r => r.rep === 'agent-2'));
  ok(now.doors === blake.doors + 1, 'two taps on one door today = 1 more door (not 2)', now);
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
