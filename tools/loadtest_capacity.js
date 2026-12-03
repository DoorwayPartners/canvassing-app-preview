#!/usr/bin/env node
// Canvassing App — how many virtual reps can a server take before the load-test limits break? Runs tools/loadtest.js at several rep counts for the NEW server+phone and the
// v3.4.0 server+phone, in parallel, and prints the highest rep count that meets (a) the speed gate (p95 ≤ 3000 ms, busy ≤ 1 %, lock ≤ 70 %, nothing lost) and (b) "no contention"
// (busy ≤ 1 %, nothing lost). Modeled time on the Apps Script mock (see loadtest.js), NOT measured on Google. Usage: node tools/loadtest_capacity.js [--new 10,25,50,...] [--old 5,10,...] [--minutes 8] [--jobs 4]
const { spawn } = require('child_process'), fs = require('fs'), path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const NEW = arg('new', '10,25,50,60,70,80,90,100,150,200').split(',').map(Number), OLD = arg('old', '5,8,10,12,14,16,18,20,30,50').split(',').map(Number), MIN = arg('minutes', '8'), JOBS = +arg('jobs', '4');
const out = path.join(__dirname, '..', 'test-logs', 'capacity'); fs.mkdirSync(out, { recursive: true });
const jobs = NEW.map(n => ({ kind: 'new', n })).concat(OLD.map(n => ({ kind: 'old', n }))), res = [];
let i = 0, running = 0;
function next() {
  if (i >= jobs.length && !running) return report();
  while (running < JOBS && i < jobs.length) {
    const j = jobs[i++], f = path.join(out, j.kind + '_' + j.n + '.json'), a = [path.join(__dirname, 'loadtest.js'), '--reps', String(j.n), '--minutes', MIN, '--json', f];
    if (j.kind === 'old') a.push('--server', path.join(__dirname, '..', 'tests', 'fixtures', 'server_v340'), '--client', 'old');
    running++; spawn('node', a, { stdio: 'ignore' }).on('exit', () => { running--; try { res.push(Object.assign({}, j, JSON.parse(fs.readFileSync(f, 'utf8')))); } catch (e) { console.error('no result for', j); } next(); });
  }
}
function report() {
  const row = r => ({ reps: r.n, busy: r.busy_rate_pct, p50: r.sync_ms.p50, p95: r.sync_ms.p95, lock: r.lock_utilization_pct, lost: r.events_lost });
  const speed = r => r.sync_ms.p95 <= 3000 && r.busy_rate_pct <= 1 && r.lock_utilization_pct <= 70 && r.events_lost === 0, calm = r => r.busy_rate_pct <= 1 && r.events_lost === 0;
  const summary = {};
  ['new', 'old'].forEach(k => {
    const rs = res.filter(r => r.kind === k).sort((a, b) => a.n - b.n); console.log('\n' + (k === 'new' ? 'NEW (2.1 server + phone)' : 'OLD (v3.4.0 server + phone)') + '   reps · busy % · p50 ms · p95 ms · lock % · lost');
    rs.forEach(r => { const x = row(r); console.log('  ' + [x.reps, x.busy, x.p50, x.p95, x.lock, x.lost].join(' · ') + (speed(r) ? '   ✓ speed gate' : calm(r) ? '   ✓ no contention' : '   ✗')); });
    const best = f => { const ok = rs.filter(f); return ok.length ? Math.max(...ok.map(r => r.n)) : 0; };
    summary[k] = { max_reps_speed_gate: best(speed), max_reps_no_contention: best(calm), tested: rs.map(r => r.n) };
  });
  console.log('\nmax reps passing the speed gate (p95 ≤ 3 s, busy ≤ 1 %, lock ≤ 70 %): new ' + summary.new.max_reps_speed_gate + ' · old ' + summary.old.max_reps_speed_gate);
  console.log('max reps with no contention (busy ≤ 1 %, nothing lost):                 new ' + summary.new.max_reps_no_contention + ' · old ' + summary.old.max_reps_no_contention);
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 1));
}
next();
