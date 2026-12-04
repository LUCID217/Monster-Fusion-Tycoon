#!/usr/bin/env bash
# Monster Fusion check: the one command that must pass before any commit.
# 1. rebuilds the shipped bundle,
# 2. fails if the COMMITTED bundle is stale (sources match HEAD but the fresh
#    build doesn't match HEAD's dist), and notes when the bundle changed so it
#    gets committed with the source change,
# 3. runs the Playwright suite (needs the `playwright` package + Chromium).
set -euo pipefail
cd "$(dirname "$0")/.."
DIST=dist/monster-fusion-tycoon.html
bash tools/release_guard.sh   # brief 026: no provisional art on main
SOURCES=(js css index.html tools/build-single.mjs)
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
  if [ "$committed" != "$after" ]; then
    echo "FAIL: the committed $DIST does not match a fresh build of the committed sources. Commit the rebuilt bundle." >&2
    exit 1
  fi
fi
node tests/run.mjs
echo "CHECK: OK"
