#!/usr/bin/env node
// e2e · 2.1 paged pull on a phone: with a small server page the phone asks for page after page (cursor), keeps `since` where it was until the last page is in,
// ends with every door the server holds (nothing skipped), and a power-cut mid-pull resumes from the saved cursor. Fake data, the real client + the real server code.
const H = require('./harness.js');
(async () => {
  const t = await H.start('sync_paging'), p = t.page, ok = t.ok;
  await H.signIn(p, 'owner', '123456');
  await p.waitForFunction(() => DF.sync.count() >= 50 && !DF.sync.queueSize(), null, { timeout: 20000 }); await p.evaluate(() => DF.sync.flush());   // let sign-in's own sync finish first
  const total = await p.evaluate(() => DF.sync.count());
  ok(total >= 50, 'owner holds the whole demo area after sign-in (' + total + ' doors)');
  const r = await p.evaluate(async () => {
    const quiet = async () => { for (let i = 0; i < 40; i++) { const r = await DF.sync.flush(); if (!(r && r.skipped)) break; await new Promise(x => setTimeout(x, 100)); } await new Promise(x => setTimeout(x, 400)); };
    await quiet(); DF.demo.props.setProperty('PULL_PAGE', '7');
    const ids = DF.sync.all().map(x => x.lead_id); DF.sync.drop(ids);                  // forget every door locally, as a fresh install would
    await DF.sync.setMeta('since', ''); await DF.sync.setMeta('pull_cursor', ''); await DF.sync.setMeta('pull_ts', '');
    const reqs = [], real = window.fetch; window.fetch = async (u, o) => {              // what actually went over the wire, whoever triggered it (timer, focus, this loop)
      const rec = o && o.body ? JSON.parse(o.body) : null, res = await real(u, o);
      if (rec && rec.action === 'sync') { const j = await res.clone().json(); reqs.push({ since: rec.since, cursor: rec.cursor, more: !!j.more, next: j.cursor || '', n: (j.leads || []).length }); }
      return res; };
    for (let i = 0; i < 200; i++) { await DF.sync.flush(); await new Promise(r => setTimeout(r, 60)); if (reqs.length && !DF.sync.meta('pull_cursor') && !reqs[reqs.length - 1].more) break; }
    window.fetch = real; return { reqs, have: DF.sync.count(), since: DF.sync.meta('since') };
  });
  const pages = Math.ceil(total / 7), q = r.reqs;
  ok(r.have === total, 'a fresh phone paging at 7 doors/page ends with all ' + total + ' doors', { have: r.have, total });
  ok(q.length === pages, pages + ' page requests were made (' + q.length + ')', q.length);
  ok(q.every(x => x.since === ''), 'every page request kept `since` empty until the pull was complete', q.map(x => x.since));
  ok(q.every((x, i) => i === 0 ? x.cursor === '' : x.cursor === q[i - 1].next && q[i - 1].more), 'each request carries the cursor the previous page returned');
  ok(!q[q.length - 1].more && !!r.since, 'the last page has no `more`, and only then does `since` advance', r.since);
  // power cut: reload after 2 pages, the cursor is in IndexedDB and the pull resumes
  const mid = await p.evaluate(async () => {
    const quiet = async () => { for (let i = 0; i < 40; i++) { const r = await DF.sync.flush(); if (!(r && r.skipped)) break; await new Promise(x => setTimeout(x, 100)); } await new Promise(x => setTimeout(x, 400)); };
    await quiet(); DF.sync.drop(DF.sync.all().map(x => x.lead_id)); await DF.sync.setMeta('since', ''); await DF.sync.setMeta('pull_cursor', ''); await DF.sync.setMeta('pull_ts', '');
    await DF.sync.flush(); await DF.sync.flush(); return { cursor: DF.sync.meta('pull_cursor'), have: DF.sync.count(), since: DF.sync.meta('since') || '' };
  });
  ok(mid.cursor && mid.since === '' && mid.have === 14, 'two pages in: cursor saved, since still empty', mid);
  await p.reload(); await p.waitForFunction(() => window.DF && DF.ready && DF.map && DF.map.ready, null, { timeout: 30000 });
  const resumed = await p.evaluate(async () => { for (let i = 0; i < 100 && (DF.sync.meta('pull_cursor') || i === 0); i++) { await DF.sync.flush(); await new Promise(r => setTimeout(r, 50)); } return { have: DF.sync.count(), cursor: DF.sync.meta('pull_cursor') || '', since: DF.sync.meta('since') || '' }; });
  ok(resumed.have === total && !resumed.cursor && !!resumed.since, 'after a reload the pull resumes from the saved cursor and completes (' + resumed.have + '/' + total + ')', resumed);
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
