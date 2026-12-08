#!/usr/bin/env bash
# Brief 056 (review 076 E1): the game's oldest browsers are Chrome / Android WebView 80 and Safari / iOS 13.4
# (CODING_STANDARDS.md). Refuse JavaScript features newer than those in the game's own code (js/ only; tools/ and
# tests/ run in Node or Playwright). Exit 1 and name each line found.
#   MFT_FLOOR_DIR  overrides the folder scanned (for tests).
set -euo pipefail
cd "$(dirname "$0")/.."
dir=${MFT_FLOOR_DIR:-js}
# .at( (Chrome 92, iOS 15.4), structuredClone (98, 15.4), replaceAll (Chrome 85),
# findLast / findLastIndex (97, 15.4), logical assignment ??= ||= &&= (85, 14).
pattern='\.at\(|structuredClone|replaceAll|findLast|\?\?=|\|\|=|&&='
if hits=$(grep -rnE --include='*.js' --include='*.mjs' "$pattern" "$dir"); then
  echo "FAIL: JavaScript newer than the oldest supported browsers (Chrome 80, iOS 13.4; CODING_STANDARDS.md):" >&2
  echo "$hits" >&2
  exit 1
fi
echo "browser floor: OK (no .at(, structuredClone, replaceAll, findLast, ??=, ||=, &&= in $dir/)"
