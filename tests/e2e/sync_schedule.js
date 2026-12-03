#!/usr/bin/env node
// e2e · 2.1 sync scheduler on a phone: no push without queued taps, a queued tap is pushed after the push interval (not instantly, not never), pulls come on the pull
// interval with random jitter, the team board is only requested on the Board tab, and a hidden app makes no requests at all. Fake data, real client + real server code.
const H = require('./harness.js');
(async () => {
  const t = await H.start('sync_schedule'), p = t.page, ok = t.ok;
  await H.signIn(p, 'agent-1', '111111');
  await p.waitForFunction(() => DF.sync.count() >= 5 && !DF.sync.queueSize(), null, { timeout: 20000 });
  await p.evaluate(() => {
    DF.cfg.PUSH_EVERY_MS = 2500; DF.cfg.PULL_EVERY_MS = 1600; DF.cfg.SYNC_JITTER = 0.25; DF.cfg.FLUSH_EVERY_MS = 2500;
    window.__req = []; const real = window.fetch; window.fetch = async (u, o) => { if (o && o.body) { try { const b = JSON.parse(o.body); if (b.action === 'sync') window.__req.push({ t: Date.now(), n: (b.events || []).length, want: b.want, since: b.since }); } catch (e) { /* not ours */ } } return real(u, o); };
  });
  await p.evaluate(() => DF.sync.flush());                                         // re-plan with the short test intervals
  await p.waitForTimeout(7000);
  const idle = await p.evaluate(() => window.__req.slice());
  ok(idle.length >= 2 && idle.length <= 6, 'idle phone: only pull-only syncs, on the pull interval (' + idle.length + ' in 7 s)', idle.length);
  ok(idle.every(r => r.n === 0), 'nothing queued → nothing pushed (every request has 0 events)');
  const gaps = idle.slice(1).map((r, i) => r.t - idle[i].t);
  ok(gaps.every(g => g >= 1100), 'jittered delays never fire early (min gap ' + Math.min.apply(null, gaps) + ' ms ≥ 1,100)', gaps);
  ok(idle.every(r => Array.isArray(r.want) && r.want.length === 0), 'off the Board tab the phone sends want:[] (no team totals computed for it)', idle.map(r => r.want));
  // a tap: pushed after the push interval, in one request, with the other taps batched
  const id = await p.evaluate(() => DF.sync.all().find(r => r.status_code === 'NEW').lead_id);
  await p.evaluate(() => { window.__req.length = 0; window.__tap = Date.now(); });
  await H.tab(p, 'map'); await H.pickDoor(p, id); await p.click('#lead-menu [data-code="NH"]');
  await p.waitForFunction(() => window.__req.some(r => r.n > 0), null, { timeout: 9000 });
  const push = await p.evaluate(() => ({ r: window.__req.find(r => r.n > 0), d: window.__req.find(r => r.n > 0).t - window.__tap }));
  ok(push.d >= 1500 && push.d <= 4500, 'a queued tap is pushed after the push interval (' + push.d + ' ms, interval 2,500 ±25%)', push);
  await p.waitForFunction(() => !DF.sync.queueSize(), null, { timeout: 8000 });
  // Board tab: asks for the team totals (want omitted = everything)
  await p.evaluate(() => { window.__req.length = 0; }); await H.tab(p, 'board');
  await p.waitForFunction(() => window.__req.length >= 1, null, { timeout: 8000 });
  const bd = await p.evaluate(() => window.__req[0]);
  ok(bd.want === undefined, 'opening the Board tab syncs at once and asks for the board + leaderboard (no want filter)', bd);
  await p.waitForFunction(() => DF.sync.meta('lb') && DF.sync.meta('lb').today, null, { timeout: 8000 });
  // hidden app: no timers, no requests
  await H.tab(p, 'map');
  const quietReq = await p.evaluate(async () => {
    window.__req.length = 0; Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange'));
    const on = DF.sync.flushIntervalOn(); await new Promise(r => setTimeout(r, 4500));
    return { on, n: window.__req.length };
  });
  ok(quietReq.on === false && quietReq.n === 0, 'hidden app: timers off, zero requests in 4.5 s', quietReq);
  const back = await p.evaluate(async () => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); window.__req.length = 0; document.dispatchEvent(new Event('visibilitychange')); await new Promise(r => setTimeout(r, 1500)); return { on: DF.sync.flushIntervalOn(), n: window.__req.length }; });
  ok(back.on === true && back.n >= 1, 'back in the foreground: timers on and a pull goes out at once', back);
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
