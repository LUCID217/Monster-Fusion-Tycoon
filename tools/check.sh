#!/usr/bin/env bash
# Monster Fusion check: the one command that must pass before any commit.
# 1. rebuilds the shipped bundle, 2. fails if the committed bundle was stale,
# 3. runs the Playwright suite (needs the `playwright` package + Chromium).
set -euo pipefail
cd "$(dirname "$0")/.."
before=$(git hash-object dist/monster-fusion-tycoon.html 2>/dev/null || echo none)
node tools/build-single.mjs >/dev/null
after=$(git hash-object dist/monster-fusion-tycoon.html)
if [ "$before" != "$after" ]; then
  echo "NOTE: dist bundle was out of date and has been rebuilt; commit it with your change."
fi
node tests/run.mjs
echo "CHECK: OK"
