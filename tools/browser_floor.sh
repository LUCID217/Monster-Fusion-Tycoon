#!/usr/bin/env bash
# Brief 056 (review 076 E1), brief 061 (review 078 E1, E2): the game's oldest browsers are the ones written on the
# "Oldest browsers:" line of CODING_STANDARDS.md. Two checks; exit 1 and say what was found.
#  1. Code that runs on players' phones uses no JavaScript feature from the list below: the game's own code (js/)
#     and the service worker (tools/sw.template.js, tools/sw.kill.js, and dist/sw.js when it exists). tools/ and
#     tests/ otherwise run in Node or Playwright.
#  2. The written floor is not older than the shipped page can run on. The build loads the game through
#     <script type="importmap"> (tools/build-single.mjs), which needs Chrome / Android WebView 89 and Safari / iOS
#     16.4: an older browser can't resolve the game's bare imports and shows a blank page. While the build (or
#     index.html, or dist/) uses an import map, the floor line must name at least Chrome 89 and iOS 16.4.
# For tests:
#   MFT_FLOOR_DIR       overrides the folder scanned in place of js/
#   MFT_FLOOR_SW        overrides the service worker files scanned (space-separated)
#   MFT_FLOOR_STANDARDS overrides the standards file read for the floor line
set -euo pipefail
cd "$(dirname "$0")/.."
dir=${MFT_FLOOR_DIR:-js}
sw_default="tools/sw.template.js tools/sw.kill.js"
[ -f dist/sw.js ] && sw_default="$sw_default dist/sw.js"
read -r -a sw_files <<< "${MFT_FLOOR_SW:-$sw_default}"
standards=${MFT_FLOOR_STANDARDS:-CODING_STANDARDS.md}
fail=0

# 1. Features past the floor: .at( (Chrome 92, iOS 15.4), structuredClone (98, 15.4), findLast / findLastIndex
# (97, 15.4). replaceAll (Chrome 85, iOS 13.1) and logical assignment ??= ||= &&= (85, 14) are inside the
# Chrome 89 / iOS 16.4 floor; they stay refused because nothing needs them and the list was written that way
# (brief 056). Drop them from the pattern only with Eugene's OK.
pattern='\.at\(|structuredClone|replaceAll|findLast|\?\?=|\|\|=|&&='
hits=$(grep -rnE --include='*.js' --include='*.mjs' "$pattern" "$dir" "${sw_files[@]}" 2>/dev/null || true)
if [ -n "$hits" ]; then
  echo "FAIL: JavaScript newer than the oldest supported browsers ($standards, 'Oldest browsers:'):" >&2
  echo "$hits" >&2
  fail=1
fi

# 2. The written floor against the import map.
line=$(grep -m1 -E '^- Oldest browsers:' "$standards" || true)
if [ -z "$line" ]; then
  echo "FAIL: no '- Oldest browsers:' line in $standards" >&2
  fail=1
elif grep -qs 'type="importmap"' tools/build-single.mjs index.html dist/monster-fusion-tycoon.html; then
  chrome=$(sed -nE 's/.*Chrome[^0-9]*([0-9]+).*/\1/p' <<< "$line")
  ios=$(sed -nE 's/.*iOS[^0-9]*([0-9]+(\.[0-9]+)?).*/\1/p' <<< "$line")
  ios_major=${ios%%.*}; ios_minor=0; [[ $ios == *.* ]] && ios_minor=${ios#*.}
  if [ -z "$chrome" ] || [ -z "$ios" ] || [ "$chrome" -lt 89 ] \
     || [ "$ios_major" -lt 16 ] || { [ "$ios_major" -eq 16 ] && [ "$ios_minor" -lt 4 ]; }; then
    echo "FAIL: $standards says the oldest browsers are Chrome ${chrome:-?} / iOS ${ios:-?}, but the shipped page loads" >&2
    echo "      through <script type=\"importmap\">, which needs Chrome / Android WebView 89 and Safari / iOS 16.4." >&2
    echo "      Line: $line" >&2
    fail=1
  fi
fi

[ "$fail" -eq 0 ] || exit 1
echo "browser floor: OK (Chrome ${chrome:-?} / iOS ${ios:-?} with the import map; no .at(, structuredClone, replaceAll, findLast, ??=, ||=, &&= in $dir/ or ${sw_files[*]})"
