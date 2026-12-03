#!/usr/bin/env bash
# Canvassing App — the one command for every change.
#   bash tools/ship.sh build     brand files + server bundle + version stamp (+ fast scan)
#   bash tools/ship.sh test      build, then ALL checks in parallel: scan, server + map-helper suites, mobile browser specs (incl. map layers), then map speed alone
#   bash tools/ship.sh smoke     build + scan + 2 quick browser specs (door_flow, map_ui) in parallel: the ~30 s publish gate (fast-deploy runs exactly this)
#   bash tools/ship.sh preview   = bash tools/deploy.sh "msg": scan (fail closed) + test + publish to the preview repo; every deploy is a git tag
#   bash tools/ship.sh prod      NOT wired: needs the owner's yes (own Apps Script deploy + host). Prints the checklist.
# Brand: edit app/themes/<id>/theme.json (or `--theme summit`), then run any of the above.
set -euo pipefail
cd "$(dirname "$0")/.."
CMD="${1:-build}"; shift || true
BRAND_ARGS=(); [[ "${1:-}" == "--brand" || "${1:-}" == "--theme" ]] && BRAND_ARGS=(--theme "$2")
SITE=preview-site
PREVIEW_REPO="${PREVIEW_REPO:-DoorwayPartners/canvassing-app-preview}"
VER=$(sed -n "s/.*VERSION: '\([^']*\)'.*/\1/p" app/config.public.js | head -1)

build() {
  node tools/check_publish_files.js
  node tools/brand.js "${BRAND_ARGS[@]}"
  node tools/bundle_server.js
  node tools/stamp.js
  rm -rf "$SITE" && mkdir -p "$SITE" && cp -R app/. "$SITE"/
  printf "window.DF_ENV = { API_URL: 'demo', DEMO: 'on', ORG_ID: 'demo' };\n" > "$SITE/config.env.js"
  printf 'User-agent: *\nDisallow: /\n' > "$SITE/robots.txt"; touch "$SITE/.nojekyll"
  node tests/scan_app.js
}
tests() {
  mkdir -p test-logs; local pids=() names=() rc=0
  local T0=$(date +%s); rm -f test-logs/timing.tsv
  export CA_GEO_FIX="$PWD/test-logs/geo-fixtures"; node tools/make_geo_test_csvs.js > /dev/null   # fake importer CSVs are generated per run from the demo doors (not published)
  # each spec is timed (seconds) so the self-audit below can flag slow ones; stand-in map tiles are the default (CA_REAL_TILES=1 opts in)
  # at most CA_JOBS specs at a time (default: half the cores, min 2): a 4-core CI runner starved by 20 parallel browsers timed out; frame-time specs run alone
  local JOBS=${CA_JOBS:-$(( $(nproc) / 2 < 2 ? 2 : $(nproc) / 2 ))}
  run() { local n="$1"; shift; while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do sleep 0.4; done; ( local s=$(date +%s); "$@" > "test-logs/$n.log" 2>&1; local r=$?; printf '%s\t%s\t%s\n' "$n" "$(( $(date +%s) - s ))" "$r" >> test-logs/timing.tsv; exit $r ) & pids+=($!); names+=("$n"); }
  if compgen -G "server/*.gs" > /dev/null; then
    run api        node tests/test_canvass_api.js
    run api_core   node tests/test_field_api.js
    run api_v122   node tests/test_field_api_v122.js
    run pull_cursor node tests/test_pull_cursor.js
    run srv_ident  node tests/test_server_identity.js
    run srv_store  node tests/test_store_scale.js
  else
    echo "  skip server/*.gs suites (Apps Script sources live in the Field repo)"
  fi
  run imp_gates  node tests/test_import_gates.js
  run demo_doors node tests/test_demo_doors.js
  run acc_camps  node tests/test_access_campaigns.js
  run geo_import node tests/test_geo_import.js
  run e2e_door   node tests/e2e/door_flow.js
  run e2e_csv    node tests/e2e/csv_export.js
  run e2e_board  node tests/e2e/leaderboard.js
  run e2e_brand  node tests/e2e/branding.js
  [[ "${CA_HEAVY:-1}" == 1 ]] && run e2e_map0   node tests/e2e/map_p0.js   # heavy: CA_HEAVY=0 skips it + map_perf (full-suite on push); nightly / on-demand / deploy.sh --full run them
  run e2e_map0b  node tests/e2e/map_p0b.js
  run e2e_status node tests/e2e/door_status.js
  run e2e_lasso  node tests/e2e/lasso_bulk.js
  run e2e_quick  node tests/e2e/quick_add.js
  run e2e_geo    node tests/e2e/geo_import.js
  run e2e_csvst  node tests/e2e/csv_status.js
  run e2e_ui     node tests/e2e/map_ui.js
  run e2e_batt   node tests/e2e/map_battery.js
  run e2e_paging node tests/e2e/sync_paging.js
  run e2e_sched  node tests/e2e/sync_schedule.js
  run e2e_gates  node tests/e2e/import_gates.js
  # tests/e2e/tiles_smoke.js (real Esri tiles) runs only against the live URL after a deploy: CA_LIVE_URL=… node tests/e2e/tiles_smoke.js
  run map_geo    node tests/test_map_layers.js
  run e2e_layers node tests/e2e/map_layers.js   # locate now asserts final centre after idle, not frame counts, so it can share the pool
  report() { for i in "${!pids[@]}"; do
    if wait "${pids[$i]}"; then echo "  PASS ${names[$i]}  $(tail -1 "test-logs/${names[$i]}.log")"; else rc=1; echo "  FAIL ${names[$i]}  (test-logs/${names[$i]}.log)"; grep -E '✗' "test-logs/${names[$i]}.log" | head -8 || tail -5 "test-logs/${names[$i]}.log"; fi
  done; pids=(); names=(); }
  report
  [[ "${CA_HEAVY:-1}" == 1 ]] && run e2e_perf   node tests/e2e/map_perf.js     # map speed (tile counts, clusters, 3,000-pin FPS) runs alone: frame times need a quiet CPU
  report
  audit $(( $(date +%s) - T0 ))
  return $rc
}
# the publish gate: scan is already part of build; two phone-size specs prove the app boots, a door can be logged and the map draws. ~30 s.
smoke() {
  mkdir -p test-logs; local rc=0 T0=$(date +%s) pids=() names=(); : > test-logs/smoke.tsv
  for spec in door_flow map_ui; do ( s=$(date +%s); node "tests/e2e/$spec.js" > "test-logs/smoke_$spec.log" 2>&1; r=$?; printf '%s\t%s\t%s\n' "$spec" "$(( $(date +%s) - s ))" "$r" >> test-logs/smoke.tsv; exit $r ) & pids+=($!); names+=($spec); done
  for i in "${!pids[@]}"; do if wait "${pids[$i]}"; then echo "  PASS smoke ${names[$i]}  $(tail -1 "test-logs/smoke_${names[$i]}.log")"; else rc=1; echo "  FAIL smoke ${names[$i]}"; grep -E '✗' "test-logs/smoke_${names[$i]}.log" | head -8 || tail -5 "test-logs/smoke_${names[$i]}.log"; fi; done
  echo "  smoke wall $(( $(date +%s) - T0 ))s"; return $rc
}
# self-audit: wall time of the whole suite + any spec over SLOW_SPEC_S (60) seconds; appended to test-logs/audit.log (deploy.sh adds the deploy time)
audit() {
  local wall="$1" lim="${SLOW_SPEC_S:-60}" slow; slow=$(awk -F'\t' -v l="$lim" '$2 > l { printf "%s(%ss) ", $1, $2 }' test-logs/timing.tsv 2>/dev/null)
  echo "  AUDIT ship.sh test wall ${wall}s · specs over ${lim}s: ${slow:-none}"
  printf '%s\ttest_wall=%ss\tslow=%s\n' "$(date '+%F %T %Z')" "$wall" "${slow:-none}" >> test-logs/audit.log
  sort -t$'\t' -k2 -nr test-logs/timing.tsv | head -5 | awk -F'\t' '{ printf "    slowest: %s %ss\n", $1, $2 }'
}
case "$CMD" in
  build) build ;;
  test) build; tests ;;
  test-only) tests ;;
  smoke) build; node tools/scan_real_data.js; smoke ;;
  preview) shift || true; bash tools/deploy.sh "${1:-preview update}" ;;
  prod) echo "prod is not wired on purpose. Needs the owner: (1) new Apps Script project + web-app deploy (his consent), (2) API_URL in config.env.js, (3) host/domain, (4) cutover plan."; exit 2 ;;
  *) echo "usage: tools/ship.sh build|smoke|test|preview|prod [--brand <id>]"; exit 2 ;;
esac
