#!/usr/bin/env bash
# Portal packages (20 Dec 2026): builds the CrazyGames and itch.io uploads in one go.
#
#   bash tools/build-portals.sh            build both, check the limits, then test them in Chromium
#   bash tools/build-portals.sh --no-test  build and check the limits only (no Playwright needed)
#
# Writes (git-ignored, never committed):
#   out/crazygames/   the CrazyGames copy (index.html at the root, CrazyGames SDK v3 script tag)
#   out/crazygames-basic/   the same without ads or reward buttons (Basic Launch, where CrazyGames runs no ads)
#   out/itch/         the itch.io copy (index.html at the root, no SDK, no 128 px thumbnails)
#   out/monster-fusion-tycoon-crazygames-basic.zip (first upload), out/monster-fusion-tycoon-crazygames.zip (Full Launch) and out/monster-fusion-tycoon-itch.zip   the files to upload
# Each copy comes from `node tools/build-single.mjs --portal <name>`: no Store, no Add to Home Screen, no offline
# worker; the 1024 px card pictures packed into a few files. Our own dist/ is not touched.
# The limits below were checked on 20 Dec 2026 against the portals' docs (links in _reports/2026-12-20-portal-packages.md).
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v node >/dev/null 2>&1; then echo "Node not found: install Node LTS from nodejs.org" >&2; exit 1; fi
if ! command -v zip >/dev/null 2>&1; then echo "zip not found (Git Bash on Windows: use the zip from Git for Windows' extras, or 7-Zip's 7z a -tzip)" >&2; exit 1; fi

TEST=1
[ "${1:-}" = "--no-test" ] && TEST=0

#            name        max files  max total MB  max one file MB
LIMITS=("crazygames-basic 1500 250 250" "crazygames 1500 250 250" "itch 1000 500 200")

mkdir -p out
fail=0
for row in "${LIMITS[@]}"; do
  read -r name maxFiles maxMB maxFileMB <<<"$row"
  dir="out/$name"
  zipf="out/monster-fusion-tycoon-$name.zip"
  rm -rf "$dir" "$zipf"
  flags=""; [ "$name" = "crazygames-basic" ] && flags="--no-ads"
  node tools/build-single.mjs --portal "${name%-basic}" $flags --out "$dir" >/dev/null
  (cd "$dir" && zip -qr -X "../$(basename "$zipf")" .)
  files=$(find "$dir" -type f | wc -l | tr -d ' ')
  bytes=$(find "$dir" -type f -printf '%s\n' | awk '{s+=$1} END {print s+0}')
  biggest=$(find "$dir" -type f -printf '%s\n' | sort -n | tail -1)
  zipBytes=$(wc -c <"$zipf" | tr -d ' ')
  longest=$(cd "$dir" && find . -type f | sed 's|^\./||' | awk '{ if (length($0) > m) m = length($0) } END {print m+0}')
  mb() { awk -v b="$1" 'BEGIN { printf "%.1f", b / 1048576 }'; }
  echo "$name: $files files (limit $maxFiles), $(mb "$bytes") MB unzipped (limit $maxMB MB), largest file $(mb "$biggest") MB (limit $maxFileMB MB), longest path $longest chars, zip $(mb "$zipBytes") MB -> $zipf"
  [ -f "$dir/index.html" ] || { echo "FAIL $name: no index.html at the root" >&2; fail=1; }
  [ "$files" -le "$maxFiles" ] || { echo "FAIL $name: too many files" >&2; fail=1; }
  [ "$bytes" -le $((maxMB * 1048576)) ] || { echo "FAIL $name: too big" >&2; fail=1; }
  [ "$biggest" -le $((maxFileMB * 1048576)) ] || { echo "FAIL $name: a file is too big" >&2; fail=1; }
  [ "$longest" -lt 240 ] || { echo "FAIL $name: a path is 240 characters or longer (itch.io limit)" >&2; fail=1; }
  # Relative paths only, and nothing a portal must not ship.
  if grep -q 'src="/\|href="/' "$dir/index.html"; then echo "FAIL $name: an absolute path in index.html" >&2; fail=1; fi
  for f in sw.js _headers manifest.webmanifest monster-fusion-tycoon.html; do
    [ ! -e "$dir/$f" ] || { echo "FAIL $name: ships $f" >&2; fail=1; }
  done
  if grep -q 'rel="manifest"\|apple-touch-icon' "$dir/index.html"; then echo "FAIL $name: Add to Home Screen links left in" >&2; fail=1; fi
  ext=$(grep -o '<script [^>]*src="https\?://[^"]*"' "$dir/index.html" || true)
  if [ "${name%-basic}" = "crazygames" ]; then
    [ "$ext" = '<script async data-portal-sdk src="https://sdk.crazygames.com/crazygames-sdk-v3.js"' ] || { echo "FAIL $name: SDK script missing or another external script: $ext" >&2; fail=1; }
  else
    [ -z "$ext" ] || { echo "FAIL $name: external script: $ext" >&2; fail=1; }
  fi
  # The studio line: a link on itch.io, the name only on CrazyGames until they agree in writing.
  outlinks=$(grep -o '<a [^>]*href="https\?://[^"]*"' "$dir/index.html" | grep -o 'href="[^"]*"' || true)
  want=""; [ "$name" = "itch" ] && want='href="https://ebontidestudios.com/?ref=itch"'
  [ "$outlinks" = "$want" ] || { echo "FAIL $name: links out of the game are [$outlinks], expected [$want]" >&2; fail=1; }
  grep -q 'id="studio-line"[^>]*>[^<]*Ebon Tide Studios' "$dir/index.html" || { echo "FAIL $name: no studio line in the Menu" >&2; fail=1; }
done
[ "$fail" -eq 0 ] || exit 1

if [ "$TEST" -eq 1 ]; then
  node tools/test-portals.mjs
fi
echo "PORTALS: OK (upload out/monster-fusion-tycoon-crazygames-basic.zip for Basic Launch, out/monster-fusion-tycoon-crazygames.zip for Full Launch, and out/monster-fusion-tycoon-itch.zip)"
