#!/usr/bin/env bash
# Canvassing App — the one command for every change.
#   bash tools/ship.sh build     brand files + server bundle + version stamp (+ fast scan)
#   bash tools/ship.sh test      build, then ALL checks in parallel: scan, 3 server suites, 4 mobile browser specs
#   bash tools/ship.sh preview   = bash tools/deploy.sh "msg": scan (fail closed) + test + publish to the preview repo; every deploy is a git tag
#   bash tools/ship.sh prod      NOT wired: needs the owner's yes (own Apps Script deploy + host). Prints the checklist.
# Brand: edit app/brand/brands.js (or `--brand summit`), then run any of the above.
set -euo pipefail
cd "$(dirname "$0")/.."
CMD="${1:-build}"; shift || true
BRAND_ARGS=(); [[ "${1:-}" == "--brand" ]] && BRAND_ARGS=(--brand "$2")
SITE=preview-site
PREVIEW_REPO="${PREVIEW_REPO:-DoorwayPartners/canvassing-app-preview}"
VER=$(sed -n "s/.*VERSION: '\([^']*\)'.*/\1/p" app/config.public.js | head -1)

build() {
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
  run() { local n="$1"; shift; ( "$@" > "test-logs/$n.log" 2>&1 ) & pids+=($!); names+=("$n"); }
  run api        node tests/test_canvass_api.js
  run api_core   node tests/test_field_api.js
  run api_v122   node tests/test_field_api_v122.js
  run demo_doors node tests/test_demo_doors.js
  run e2e_door   node tests/e2e/door_flow.js
  run e2e_csv    node tests/e2e/csv_export.js
  run e2e_board  node tests/e2e/leaderboard.js
  run e2e_brand  node tests/e2e/branding.js
  run e2e_map0   node tests/e2e/map_p0.js
  run e2e_map0b  node tests/e2e/map_p0b.js
  for i in "${!pids[@]}"; do
    if wait "${pids[$i]}"; then echo "  PASS ${names[$i]}  $(tail -1 "test-logs/${names[$i]}.log")"; else rc=1; echo "  FAIL ${names[$i]}  (test-logs/${names[$i]}.log)"; grep -E '✗' "test-logs/${names[$i]}.log" | head -8 || tail -5 "test-logs/${names[$i]}.log"; fi
  done
  return $rc
}
case "$CMD" in
  build) build ;;
  test) build; tests ;;
  test-only) tests ;;
  preview) shift || true; bash tools/deploy.sh "${1:-preview update}" ;;
  prod) echo "prod is not wired on purpose. Needs the owner: (1) new Apps Script project + web-app deploy (his consent), (2) API_URL in config.env.js, (3) host/domain, (4) cutover plan."; exit 2 ;;
  *) echo "usage: tools/ship.sh build|test|preview|prod [--brand <id>]"; exit 2 ;;
esac
