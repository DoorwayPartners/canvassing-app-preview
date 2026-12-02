#!/usr/bin/env bash
# One command: edit → check → publish the unlisted fake-data preview.   bash tools/deploy.sh "what changed" [--fast]
#   1 build + real-data scan (fails closed: nothing is pushed if anything real shows up)
#   2 all tests locally (skip with --fast; GitHub runs them again and only deploys if they pass)
#   3 snapshot the publishable files (tools/publish_files.txt only) → preview repo main, tagged v<version>-<n>-<sha> (the roll-back points)
#   4 wait for the GitHub Actions run (lint + scan + tests → Pages) and print the live URL + how long it took
# Never touches the live app, real data, a webhook, a domain or production.
set -euo pipefail
cd "$(dirname "$0")/.."
MSG="${1:-}"; [[ -z "$MSG" || "$MSG" == --* ]] && { echo 'usage: bash tools/deploy.sh "what changed" [--fast]'; exit 2; }
FAST=0; [[ "${2:-}" == "--fast" ]] && FAST=1
REPO="${PREVIEW_REPO:-DoorwayPartners/canvassing-app-preview}"; OWNER="${REPO%%/*}"; NAME="${REPO##*/}"
URL=$(gh api "repos/$REPO/pages" --jq .html_url 2>/dev/null || echo "https://github.com/$REPO (Pages URL: gh api repos/$REPO/pages --jq .html_url)")
T0=$(date +%s)
[[ -n "$(git status --porcelain -- app server tools tests package.json .github README.md)" ]] && { git add -A; git -c user.name="Kim (Grok Bot)" -c user.email="canvassing-preview@users.noreply.github.com" commit -qm "$MSG"; }
bash tools/ship.sh build
node tools/scan_real_data.js
TB=$(date +%s)
[[ $FAST == 0 ]] && bash tools/ship.sh test-only
TT=$(date +%s)
VER=$(sed -n "s/.*VERSION: '\([^']*\)'.*/\1/p" app/config.public.js | head -1); SHA=$(git rev-parse --short HEAD)
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
git clone -q "https://github.com/$REPO.git" "$TMP/pub"
N=$(git -C "$TMP/pub" tag -l "v$VER-*" | wc -l | tr -d ' '); TAG="v$VER-$((N+1))-$SHA"
(cd "$TMP/pub" && git rm -rq --ignore-unmatch . >/dev/null 2>&1 || true)
grep -v '^#' tools/publish_files.txt | grep -v '^\s*$' | while read -r p; do [[ -e "$p" ]] && mkdir -p "$TMP/pub/$(dirname "$p")" && cp -R "$p" "$TMP/pub/$(dirname "$p")/"; done
rm -rf "$TMP/pub/app/node_modules"
# fail closed on the exact tree being pushed (source only; the site is rebuilt + scanned by CI as well)
( cd "$TMP/pub" && mkdir -p preview-site && cp -R "$OLDPWD/preview-site/." preview-site/ && node tools/scan_real_data.js && rm -rf preview-site )
(cd "$TMP/pub" && git add -A && git -c user.name="Kim (Grok Bot)" -c user.email="canvassing-preview@users.noreply.github.com" commit -qm "$MSG [$TAG]" --allow-empty && git tag "$TAG" && git push -q origin HEAD:main && git push -q origin "$TAG")
HEADSHA=$(git -C "$TMP/pub" rev-parse HEAD)
echo "pushed $TAG — waiting for CI (lint + scan + tests → Pages)…"
RUN=''; for i in $(seq 1 30); do RUN=$(gh run list -R "$REPO" -L 1 --json databaseId,headSha -q ".[]|select(.headSha==\"$HEADSHA\")|.databaseId" 2>/dev/null || true); [[ -n "$RUN" ]] && break; sleep 2; done
gh run watch "$RUN" -R "$REPO" --exit-status --interval 5 >/dev/null && R=ok || R=fail
T1=$(date +%s)
# self-audit (every deploy): where the minutes went + slow specs, appended to test-logs/audit.log so deploy time keeps shrinking
SLOW=$(awk -F'\t' '$2 > 60 { printf "%s(%ss) ", $1, $2 }' test-logs/timing.tsv 2>/dev/null || true)
AUD="deploy_total=$((T1-T0))s build+scan=$((TB-T0))s local_tests=$((TT-TB))s push+CI=$((T1-TT))s fast=$FAST slow_specs=${SLOW:-none}"
echo "  AUDIT $AUD"; mkdir -p test-logs; printf '%s\t%s\t%s\n' "$(date '+%F %T %Z')" "${TAG:-?}" "$AUD" >> test-logs/audit.log
[[ -n "$SLOW" ]] && echo "  ⚠ specs over 60 s: $SLOW (split, drop fixed sleeps, or stub the network)"
if [[ $R == ok ]]; then echo "LIVE: $URL   ($TAG, edit→live in $((T1-T0))s)"; else echo "CI FAILED — nothing deployed. gh run view $RUN -R $REPO --log-failed"; exit 1; fi
