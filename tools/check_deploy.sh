#!/usr/bin/env bash
# check_deploy.sh <base-url>: brief 040 (report 053 F1), brief 044 (report 059 F2, F8). Checks the cache headers a
# real deploy sends.
#   bash tools/check_deploy.sh https://deploy-preview-<PR>--<new-site-name>.netlify.app   (a preview of the game's Netlify site)
#   bash tools/check_deploy.sh https://monsterfusion.ebontidestudios.com                    (the live game, brief 085)
# The old address (monster-fusion-0125bf.netlify.app) serves only dist-moved/ after the move: this check is not for it.
# Fetches the page (/), /sw.js, one creature picture, one vinyl file and two /assets/ addresses that don't exist.
# The picture URLs come from the deployed sw.js (its PRECACHE list and the creature manifest versions in
# ART_VERSIONS), so the check works against any deploy. Passes only when:
#   - the page, /sw.js and /assets/* send no-cache or max-age=0 (always checked for updates; brief 044 Option A:
#     /assets/* is not a year and immutable until brief 042 adds hashed names and the worker guard),
#   - a missing /assets/ file answers 404 without immutable or a max-age above 0 (the host puts the /assets/* rule
#     on its 404s too, and a browser keeps a cached "not found" as long as that rule says).
# It also prints the deployed build id next to the one in this folder's dist/sw.js and warns (does not fail) when
# they differ: the deploy may still be the previous push, or dist/ was rebuilt since.
# Read-only: it sends GET requests and changes nothing. Run it against a preview before any release.
set -uo pipefail
if [ $# -ne 1 ]; then echo "usage: bash tools/check_deploy.sh <base-url>" >&2; exit 2; fi
if ! command -v curl >/dev/null 2>&1; then echo "curl not found: install curl (Git Bash ships it)" >&2; exit 2; fi
BASE="${1%/}"
HERE="$(cd "$(dirname "$0")" && pwd)"
fail=0

# The Cache-Control a GET of $1 receives (headers only; body discarded). Empty if the request failed.
cache_control() {
  curl -sS -L -o /dev/null -D - --max-time 30 "$1" 2>/dev/null \
    | tr -d '\r' | grep -i '^cache-control:' | tail -1 | sed 's/^[^:]*:[[:space:]]*//'
}
status_of() { curl -sS -L -o /dev/null -w '%{http_code}' --max-time 30 "$1" 2>/dev/null; }
lower() { printf '%s' "$1" | tr 'A-Z' 'a-z' | tr -d ' '; }

# check <label> <path>: a file that exists and must be checked for updates every time.
check() {
  local label=$1 path=$2 url="$BASE$2" code cc lc ok=0
  code=$(status_of "$url")
  if [ "$code" != "200" ]; then
    echo "FAIL  $label  $path  (HTTP $code, expected 200)"; fail=1; return
  fi
  cc=$(cache_control "$url")
  lc=$(lower "$cc")
  case ",$lc," in *,no-cache,*|*,max-age=0,*) ok=1 ;; esac
  case ",$lc," in *,immutable,*) ok=0 ;; esac
  if [ $ok = 1 ]; then echo "ok    $label  $path  Cache-Control: $cc"
  else echo "FAIL  $label  $path  Cache-Control: ${cc:-<none>}  (wanted no-cache or max-age=0, never immutable)"; fail=1; fi
}

# missing <label> <path>: an address that doesn't exist. Must be 404, and the 404 must not be kept: no immutable,
# no max-age above 0.
missing() {
  local label=$1 path=$2 url="$BASE$2" code cc lc
  code=$(status_of "$url")
  if [ "$code" != "404" ]; then
    echo "FAIL  $label  $path  (HTTP $code, expected 404)"; fail=1; return
  fi
  cc=$(cache_control "$url")
  lc=$(lower "$cc")
  if printf '%s' ",$lc," | grep -q ',immutable,' || printf '%s' ",$lc," | grep -Eq ',(s-)?max-age=0*[1-9]'; then
    echo "FAIL  $label  $path  404 Cache-Control: ${cc:-<none>}  (a missing file must not be kept: no immutable, no max-age above 0)"; fail=1
  else
    echo "ok    $label  $path  404 Cache-Control: ${cc:-<none>}"
  fi
}

sw=$(curl -sS -L --max-time 30 "$BASE/sw.js" 2>/dev/null)
build_of() { printf '%s' "$1" | sed -n "s/^const BUILD = '\([^']*\)'.*/\1/p" | head -1; }
build=$(build_of "$sw")
vinyl=$(printf '%s' "$sw" | grep -o '"assets/game/[^"]*?v=[^"]*"' | head -1 | tr -d '"')
creature=$(printf '%s' "$sw" | sed -n 's/^const ART_VERSIONS = {"\([^"]*\)":"\([^"]*\)".*/assets\/creatures\/256\/\1.webp?v=\2/p' | head -1)
if [ -z "$vinyl" ] || [ -z "$creature" ]; then
  echo "FAIL  could not read the picture list from $BASE/sw.js (is this a normal build? a kill-switch build has no list)"
  exit 1
fi
echo "Deploy: $BASE"

# Report 059 F8: is the deploy the build in this folder?
local_sw="$HERE/../dist/sw.js"
local_build=""
[ -f "$local_sw" ] && local_build=$(build_of "$(cat "$local_sw")")
echo "Build:  deployed ${build:-unknown}, local dist/ ${local_build:-<no dist/sw.js>}"
if [ -z "$build" ] || [ -z "$local_build" ] || [ "$build" != "$local_build" ]; then
  echo "WARN  the deployed build is not the one in dist/: wait for the preview to finish, or push this build, then run again"
fi

check   page      /
check   page      /monster-fusion-tycoon.html
check   worker    /sw.js
check   creature  "/$creature"
check   vinyl     "/$vinyl"
missing missing   /assets/creatures/256/zz_nope.webp?v=00000000
missing missing   /assets/game/zz-nope.webp

if [ $fail = 0 ]; then
  echo "DEPLOY HEADERS: OK"
else
  echo "DEPLOY HEADERS: FAIL. The host is not sending the rules in dist/_headers (tools/build-single.mjs)." >&2
  echo "Look at the deploy log for the header rule count, and see briefs 040 and 044 before releasing." >&2
  exit 1
fi
