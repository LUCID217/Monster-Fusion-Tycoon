#!/usr/bin/env bash
# Monster Fusion check: the one command that must pass before any commit.
# 1. rebuilds the shipped bundle,
# 2. fails if the COMMITTED bundle is stale (sources match HEAD but the fresh
#    build doesn't match HEAD's dist), and notes when the bundle changed so it
#    gets committed with the source change,
# 3. checks the brief 028 budgets: the page under 1 MB, every creature picture under 60 KB,
# 4. runs the Playwright suite (needs the `playwright` package + Chromium).
set -euo pipefail
cd "$(dirname "$0")/.."
# Brief 051 (review 070 E3): an overall time limit, so a hung browser or server can't stall a run (or the Stop hook)
# for ever. The whole check normally takes 7 to 10 minutes; CHECK_TIMEOUT_S overrides the 25-minute limit.
# Exit code 124 means the limit was hit.
if [ -z "${MFT_CHECK_TIMED:-}" ] && command -v timeout >/dev/null 2>&1; then
  export MFT_CHECK_TIMED=1
  set +e
  timeout --kill-after=30 "${CHECK_TIMEOUT_S:-1500}" bash "$0" "$@"
  code=$?
  set -e
  if [ "$code" -eq 124 ] || [ "$code" -eq 137 ]; then
    echo "FAIL: tools/check.sh hit its ${CHECK_TIMEOUT_S:-1500} s time limit (a test or the build hung)." >&2
  fi
  exit "$code"
fi
# Playbook section 10 step 1: say plainly what's missing, never a bare "command not found".
if ! command -v node >/dev/null 2>&1; then
  echo "Node not found: install Node LTS from nodejs.org" >&2
  exit 1
fi
DIST=dist/monster-fusion-tycoon.html
bash tools/release_guard.sh   # brief 026: no provisional art on main
bash tools/browser_floor.sh   # briefs 056, 061: nothing newer than Chrome 89 / iOS 16.4 in js/ or the service worker; floor line vs import map
SOURCES=(js css index.html tools/build-single.mjs tools/sw.template.js assets/creatures)
before=$(git hash-object "$DIST" 2>/dev/null || echo none)
node tools/build-single.mjs >/dev/null
after=$(git hash-object "$DIST")
if [ "$before" != "$after" ]; then
  echo "NOTE: dist bundle was out of date and has been rebuilt; commit it with your change."
fi
# Committed-bundle staleness: only decidable when the sources are unchanged
# from HEAD (otherwise a differing bundle is just the pending change).
if git rev-parse --verify -q HEAD >/dev/null \
   && git diff --quiet HEAD -- "${SOURCES[@]}" \
   && [ -z "$(git ls-files --others --exclude-standard -- "${SOURCES[@]}")" ]; then
  committed=$(git rev-parse -q "HEAD:./$DIST" 2>/dev/null || echo none)
  if [ "$committed" != "$after" ] || [ -n "$(git status --porcelain -- dist)" ]; then
    echo "FAIL: the committed dist/ does not match a fresh build of the committed sources. Commit the rebuilt dist/." >&2
    exit 1
  fi
fi
# Brief 028 budgets.
MAX_PAGE=$((1024 * 1024)); MAX_IMG=$((60 * 1024))
page=$(wc -c < "$DIST")
if [ "$page" -gt "$MAX_PAGE" ]; then
  echo "FAIL: $DIST is $page bytes, over the 1 MB first-load budget (brief 028)." >&2
  exit 1
fi
big=$(find dist/assets/creatures -name '*.webp' -size +${MAX_IMG}c 2>/dev/null | head -5)
if [ -n "$big" ]; then
  echo "FAIL: creature pictures over 60 KB (brief 028): $big" >&2
  exit 1
fi
echo "budgets: page $((page / 1024)) KiB (max 1024), creature pictures all <= 60 KiB" 
node tests/run.mjs
echo "CHECK: OK"
