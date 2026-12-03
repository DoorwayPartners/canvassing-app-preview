#!/usr/bin/env bash
# One command: edit → check → publish the unlisted fake-data preview.   bash tools/deploy.sh "what changed" [--full] [--no-wait]
#   default (FAST, ~1-2 min to live): build + real-data scan (fails closed) + 2-spec smoke test (door_flow, map_ui), snapshot the publishable files
#       (tools/publish_files.txt only) → preview repo main, tagged v<version>-<n>-<sha> (the roll-back points) → GitHub runs fast-deploy (same gate, then Pages)
#       and full-suite (every test, in parallel, never blocks). Prints push→live seconds, measured on the live version.json.
#   --full  run the WHOLE local suite first (≈ 3-4 min, incl. map_perf + map_p0), then the same push. The old fully gated Pages deploy also still exists as the
#           manual workflow ci-deploy:  gh workflow run ci-deploy -R DoorwayPartners/canvassing-app-preview
#   --fast  accepted for old habits (it is the default now)
# Never touches the live app, real data, a webhook, a domain or production.
set -euo pipefail
cd "$(dirname "$0")/.."
MSG="${1:-}"; [[ -z "$MSG" || "$MSG" == --* ]] && { echo 'usage: bash tools/deploy.sh "what changed" [--fast]'; exit 2; }
FULL=0; WAIT=1; for a in "${@:2}"; do case "$a" in --full) FULL=1;; --fast) ;; --no-wait) WAIT=0;; *) echo "unknown option $a"; exit 2;; esac; done
REPO="${PREVIEW_REPO:-DoorwayPartners/canvassing-app-preview}"; OWNER="${REPO%%/*}"; NAME="${REPO##*/}"
URL=$(gh api "repos/$REPO/pages" --jq .html_url 2>/dev/null || echo "https://github.com/$REPO (Pages URL: gh api repos/$REPO/pages --jq .html_url)")
T0=$(date +%s)
[[ -n "$(git status --porcelain -- app server tools tests package.json .github README.md)" ]] && { git add -A; git -c user.name="Kim (Grok Bot)" -c user.email="canvassing-preview@users.noreply.github.com" commit -qm "$MSG"; }
if [[ $FULL == 1 ]]; then bash tools/ship.sh test; else bash tools/ship.sh smoke; fi   # smoke = build + real-data scan + door_flow + map_ui; test = build + every spec
node tools/scan_real_data.js
TB=$(date +%s); TT=$TB
VER=$(sed -n "s/.*VERSION: '\([^']*\)'.*/\1/p" app/config.public.js | head -1); SHA=$(git rev-parse --short HEAD)
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
git clone -q "https://github.com/$REPO.git" "$TMP/pub"
N=$(git -C "$TMP/pub" tag -l "v$VER-*" | wc -l | tr -d ' '); TAG="v$VER-$((N+1))-$SHA"
(cd "$TMP/pub" && git rm -rq --ignore-unmatch . >/dev/null 2>&1 || true)
grep -v '^#' tools/publish_files.txt | grep -v '^\s*$' | while read -r p; do [[ -e "$p" ]] && mkdir -p "$TMP/pub/$(dirname "$p")" && cp -R "$p" "$TMP/pub/$(dirname "$p")/"; done
rm -rf "$TMP/pub/app/node_modules"
# fail closed on the exact tree being pushed (source only; the site is rebuilt + scanned by CI as well)
( cd "$TMP/pub" && mkdir -p preview-site && cp -R "$OLDPWD/preview-site/." preview-site/ && node tools/scan_real_data.js && rm -rf preview-site )
LIVE_VER() { curl -fsS --max-time 8 -H 'Cache-Control: no-cache' "${URL%/}/version.json?t=$RANDOM$RANDOM" 2>/dev/null | sed -n 's/.*"build":"\([^"]*\)".*/\1/p'; }
OLD_BUILD=$(LIVE_VER || true)
(cd "$TMP/pub" && git add -A && git -c user.name="Kim (Grok Bot)" -c user.email="canvassing-preview@users.noreply.github.com" commit -qm "$MSG [$TAG]" --allow-empty && git tag "$TAG" && git push -q origin HEAD:main && git push -q origin "$TAG")
T_PUSH=$(date +%s)   # the clock for "push → live" starts when the push has finished
HEADSHA=$(git -C "$TMP/pub" rev-parse HEAD)
echo "pushed $TAG — fast-deploy (gate + Pages) and full-suite (parallel, non-blocking) are running…"
[[ $WAIT == 0 ]] && { echo "not waiting (--no-wait). Watch: gh run list -R $REPO -L 4"; exit 0; }
FAST_RUN=''; FULL_RUN=''
for i in $(seq 1 40); do
  [[ -z "$FAST_RUN" ]] && FAST_RUN=$(gh run list -R "$REPO" --workflow fast-deploy.yml -L 5 --json databaseId,headSha -q ".[]|select(.headSha==\"$HEADSHA\")|.databaseId" 2>/dev/null | head -1 || true)
  [[ -z "$FULL_RUN" ]] && FULL_RUN=$(gh run list -R "$REPO" --workflow full-suite.yml -L 5 --json databaseId,headSha -q ".[]|select(.headSha==\"$HEADSHA\")|.databaseId" 2>/dev/null | head -1 || true)
  [[ -n "$FAST_RUN" && -n "$FULL_RUN" ]] && break; sleep 2
done
[[ -z "$FAST_RUN" ]] && { echo "fast-deploy run not found: gh run list -R $REPO -L 4"; exit 1; }
gh run watch "$FAST_RUN" -R "$REPO" --exit-status --interval 3 >/dev/null && R=ok || R=fail
T_CI=$(date +%s)
NEW_BUILD=''
if [[ $R == ok ]]; then for i in $(seq 1 60); do NEW_BUILD=$(LIVE_VER || true); [[ -n "$NEW_BUILD" && "$NEW_BUILD" != "$OLD_BUILD" ]] && break; NEW_BUILD=''; sleep 2; done; fi
T1=$(date +%s)
# self-audit (every deploy): where the time went, appended to test-logs/audit.log so deploy time keeps shrinking
AUD="deploy_total=$((T1-T0))s local_gate=$((TB-T0))s push=$((T_PUSH-TB))s push_to_ci_done=$((T_CI-T_PUSH))s push_to_live_version_json=$((T1-T_PUSH))s full=$FULL fast_run=$FAST_RUN full_run=${FULL_RUN:-none}"
echo "  AUDIT $AUD"; mkdir -p test-logs; printf '%s\t%s\t%s\n' "$(date '+%F %T %Z')" "${TAG:-?}" "$AUD" >> test-logs/audit.log
if [[ $R == ok && -n "$NEW_BUILD" ]]; then
  echo "LIVE: $URL   ($TAG; push→live $((T1-T_PUSH))s; whole command $((T1-T0))s; live build $NEW_BUILD)"
  echo "full-suite (running beside it, not blocking): gh run watch ${FULL_RUN:-?} -R $REPO   — red = summary names the rollback tag"
elif [[ $R == ok ]]; then echo "fast-deploy finished but live version.json has not changed yet (CDN lag): $URL — check again in a minute"
else echo "GATE FAILED — nothing was deployed (the real-data scan or a smoke spec failed). gh run view $FAST_RUN -R $REPO --log-failed"; exit 1; fi
