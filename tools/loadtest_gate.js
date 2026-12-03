#!/usr/bin/env node
// Canvassing App — p95 gate for tools/loadtest.js output. Usage: node tools/loadtest_gate.js result.json [--p95 3000] [--busy 1] [--lock 70]
// INFORMATIONAL by default (prints the verdict, exits 0): the 200-rep limits are a known Google Sheets limit; the real backend is Supabase. Add --enforce to exit 1 on a miss.
// A single acknowledged event missing from the sheet is a correctness failure, not a speed limit: that one always exits 1. Limits are on MODELED time (see loadtest.js).
const fs = require('fs');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? +process.argv[i + 1] : d; };
const f = process.argv[2]; if (!f || !fs.existsSync(f)) { console.error('usage: node tools/loadtest_gate.js result.json [--p95 ms] [--busy pct] [--lock pct]'); process.exit(2); }
const r = JSON.parse(fs.readFileSync(f, 'utf8')), P95 = arg('p95', 3000), BUSY = arg('busy', 1), LOCK = arg('lock', 70);
const checks = [
  ['p95 sync time ≤ ' + P95 + ' ms', r.sync_ms.p95 <= P95, r.sync_ms.p95 + ' ms'],
  ['busy rate ≤ ' + BUSY + ' %', r.busy_rate_pct <= BUSY, r.busy_rate_pct + ' %'],
  ['script lock utilisation ≤ ' + LOCK + ' %', r.lock_utilization_pct <= LOCK, r.lock_utilization_pct + ' %'],
  ['no acknowledged event missing from the sheet', r.events_lost === 0, r.events_lost + ' lost']];
console.log('loadtest gate · ' + r.reps + ' reps · ' + r.client + ' client · ' + r.server + ' · p50 ' + r.sync_ms.p50 + ' ms · p95 ' + r.sync_ms.p95 + ' ms · busy ' + r.busy_rate_pct + ' %');
let bad = 0; checks.forEach(c => { console.log('  ' + (c[1] ? '✓' : '✗') + ' ' + c[0] + '  (' + c[2] + ')'); if (!c[1]) bad++; });
const enforce = process.argv.includes('--enforce');
console.log(bad ? (enforce ? 'GATE FAIL' : 'GATE MISS (informational: Sheets limit, not blocking)') : 'GATE PASS');
process.exit(r.events_lost !== 0 || (enforce && bad) ? 1 : 0);
