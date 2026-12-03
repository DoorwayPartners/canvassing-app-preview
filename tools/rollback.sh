#!/usr/bin/env bash
# Roll the preview back to an earlier deploy.   bash tools/rollback.sh --list   |   bash tools/rollback.sh <tag>
# Re-publishes that tag's exact files as a NEW commit on main (history is kept; fast-deploy gate + Pages run as usual, ~1-2 min).
set -euo pipefail
REPO="${PREVIEW_REPO:-DoorwayPartners/canvassing-app-preview}"; OWNER="${REPO%%/*}"; NAME="${REPO##*/}"
URL=$(gh api "repos/$REPO/pages" --jq .html_url 2>/dev/null || echo "https://github.com/$REPO (Pages URL: gh api repos/$REPO/pages --jq .html_url)")
[[ -z "${1:-}" ]] && { echo 'usage: bash tools/rollback.sh --list | <tag>'; exit 2; }
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
git clone -q "https://github.com/$REPO.git" "$TMP/pub"
if [[ "$1" == "--list" ]]; then git -C "$TMP/pub" for-each-ref --sort=-creatordate --format='%(refname:short)  %(creatordate:iso)  %(subject)' refs/tags | head -20; exit 0; fi
cd "$TMP/pub"; git rev-parse -q --verify "refs/tags/$1" >/dev/null || { echo "no such tag: $1 (try --list)"; exit 1; }
T0=$(date +%s)
git rm -rq . >/dev/null; git checkout "$1" -- . 
git -c user.name="Kim (Grok Bot)" -c user.email="canvassing-preview@users.noreply.github.com" commit -qm "rollback to $1" --allow-empty && git push -q origin HEAD:main
HEADSHA=$(git rev-parse HEAD); RUN=''; for i in $(seq 1 30); do RUN=$(gh run list -R "$REPO" --workflow fast-deploy.yml -L 3 --json databaseId,headSha -q ".[]|select(.headSha==\"$HEADSHA\")|.databaseId" 2>/dev/null || true); [[ -n "$RUN" ]] && break; sleep 2; done
gh run watch "$RUN" -R "$REPO" --exit-status --interval 5 >/dev/null && echo "ROLLED BACK to $1 — live: $URL ($(( $(date +%s)-T0 ))s)" || { echo "CI failed: gh run view $RUN -R $REPO --log-failed"; exit 1; }
