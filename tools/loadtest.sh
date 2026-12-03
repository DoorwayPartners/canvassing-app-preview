#!/usr/bin/env bash
# Canvassing App — load test + p95 gate (fake data, Apps Script mock, virtual time). Not wired into .github/workflows (another owner): call it from CI with
#   bash tools/loadtest.sh            200 virtual reps vs the current server/ with the 2.1 phone, then the p95 gate (informational)
#   bash tools/loadtest.sh before     the v3.4.0 server + 3.4.0 phone (tests/fixtures/server_v340) for comparison, no gate
#   bash tools/loadtest.sh quick      40 reps, 3 virtual minutes, 5,000 seeded events (≈20 s) + gate: a smoke check for PRs
#   bash tools/loadtest.sh capacity   max reps that pass (new vs old server), via tools/loadtest_capacity.js
# The gate is INFORMATIONAL (exit 0 on a speed miss; --enforce makes it block): 200 reps is a known Sheets limit, the real backend is Supabase.
# Extra args go to tools/loadtest.js (e.g. --reps 300 --minutes 10). Results: test-logs/loadtest_<mode>.json
set -euo pipefail
cd "$(dirname "$0")/.."
MODE="${1:-after}"; shift || true
mkdir -p test-logs
case "$MODE" in
  before) node tools/loadtest.js --server tests/fixtures/server_v340 --client old --json test-logs/loadtest_before.json "$@" | node -e "const r=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log('before: '+r.requests+' requests · busy '+r.busy_rate_pct+'% · p50 '+r.sync_ms.p50+' ms · p95 '+r.sync_ms.p95+' ms · lock '+r.lock_utilization_pct+'%')"; ;;
  quick) node tools/loadtest.js --reps 40 --minutes 6 --events 5000 --leads 2000 --json test-logs/loadtest_quick.json "$@" > /dev/null && node tools/loadtest_gate.js test-logs/loadtest_quick.json ;;
  after|"") node tools/loadtest.js --json test-logs/loadtest_after.json "$@" > /dev/null && node tools/loadtest_gate.js test-logs/loadtest_after.json ;;
  capacity) node tools/loadtest_capacity.js "$@" ;;
  *) echo "usage: bash tools/loadtest.sh [after|before|quick] [loadtest.js args]"; exit 2 ;;
esac
