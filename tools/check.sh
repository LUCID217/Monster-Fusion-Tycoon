#!/usr/bin/env bash
# Monster Fusion check: the one command that must pass before any commit.
# 1. rebuilds the shipped bundle,
# 2. fails if the COMMITTED bundle is stale (sources match HEAD but the fresh
#    build doesn't match HEAD's dist), and notes when the bundle changed so it
#    gets committed with the source change,
# 3. checks the brief 028 budgets: the page under 1 MB, every creature picture under its size's budget,
# 4. runs the Playwright suite (needs the `playwright` package + Chromium).
set -euo pipefail
cd "$(dirname "$0")/.."
# Brief 051 (review 070 E3): an overall time limit, so a hung browser or server can't stall a run (or the Stop hook)
# for ever. Exit code 124 means the limit was hit; CHECK_TIMEOUT_S overrides it.
# Brief 072 (report 093 F7): the limits nest, innermost shortest, so this one fires first and says a test hung:
# this check 780 s (13 min) < tools/hook_check.sh 840 s < the Stop hook's own 900 s (.claude/settings.json).
# The check measured 7 min 32 s on 2026-12-10 (139 tests; brief 072). MFT_RELEASE=1 adds the five
# long-wait picture tests (tests/run.mjs RELEASE_ONLY) and gets 1500 s; it is run by hand, never by the hook.
# 2026-12-18: the suite now takes ~950 s, so the default is 1200 s (that plus 25%); the Stop hook (840/900 s) now cuts a full run short.
if [ "${MFT_RELEASE:-}" = "1" ]; then DEFAULT_LIMIT=1500; else DEFAULT_LIMIT=1200; fi
if [ -z "${MFT_CHECK_TIMED:-}" ] && command -v timeout >/dev/null 2>&1; then
  export MFT_CHECK_TIMED=1
  set +e
  timeout --kill-after=30 "${CHECK_TIMEOUT_S:-$DEFAULT_LIMIT}" bash "$0" "$@"
  code=$?
  set -e
  if [ "$code" -eq 124 ] || [ "$code" -eq 137 ]; then
    echo "FAIL: tools/check.sh hit its ${CHECK_TIMEOUT_S:-$DEFAULT_LIMIT} s time limit (a test or the build hung)." >&2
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
SOURCES=(js css assets/music index.html moved.html manifest.webmanifest tools/build-single.mjs tools/strip-comments.mjs tools/sw.template.js tools/sw.kill.js tools/moved-forward.js tools/moved-save.html assets/creatures assets/app)
MOVED=dist-moved/index.html   # brief 085: the old address's hand-over build, rebuilt and checked with dist/
before=$(git hash-object "$DIST" 2>/dev/null || echo none)
moved_before=$(git hash-object "$MOVED" 2>/dev/null || echo none)
node tools/build-single.mjs >/dev/null
node tools/build-single.mjs --moved >/dev/null
after=$(git hash-object "$DIST")
moved_after=$(git hash-object "$MOVED")
if [ "$moved_before" != "$moved_after" ]; then
  echo "NOTE: dist-moved/ (the hand-over build) was out of date and has been rebuilt; commit it with your change."
fi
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
  moved_committed=$(git rev-parse -q "HEAD:./$MOVED" 2>/dev/null || echo none)
  if [ "$moved_committed" != "$moved_after" ] || [ -n "$(git status --porcelain -- dist-moved)" ]; then
    echo "FAIL: the committed dist-moved/ does not match a fresh --moved build of the committed sources. Commit the rebuilt dist-moved/." >&2
    exit 1
  fi
fi
# Brief 028 budgets.
MAX_PAGE=$((1024 * 1024))
page=$(wc -c < "$DIST")
if [ "$page" -gt "$MAX_PAGE" ]; then
  echo "FAIL: $DIST is $page bytes, over the 1 MB first-load budget (brief 028)." >&2
  exit 1
fi
big=$(for row in 128:60 512:100 1024:260; do find "dist/assets/creatures/${row%:*}" -name '*.webp' -size +$((${row#*:} * 1024))c 2>/dev/null; done | head -5)
if [ -n "$big" ]; then
  echo "FAIL: creature pictures over budget (tools/art/build_creature_art.py BUDGETS): $big" >&2
  exit 1
fi
echo "budgets: page $((page / 1024)) KiB (max 1024), creature pictures within 60/100/260 KiB" 
node tests/moved.mjs   # ADR 0027: the old address hands the save over (no browser needed)
node tests/run.mjs
echo "CHECK: OK"
