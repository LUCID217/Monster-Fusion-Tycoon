#!/usr/bin/env bash
# check_deploy.sh <base-url>: brief 040 (report 053 F1). Checks the cache headers a real deploy sends.
#   bash tools/check_deploy.sh https://deploy-preview-20--monster-fusion-0125bf.netlify.app
# Fetches the page (/), /sw.js, one creature picture and one vinyl file. The picture URLs come from the
# deployed sw.js (its PRECACHE list and the creature manifest versions in ART_VERSIONS), so the check needs
# nothing from this folder and works against any deploy. Passes only when:
#   - the page and /sw.js send no-cache or max-age=0 (always checked for updates),
#   - /assets/* send max-age=31536000 and immutable (pictures carry a content hash, so they keep a year).
# Read-only: it sends GET requests and changes nothing. Run it against a preview before any release.
set -uo pipefail
if [ $# -ne 1 ]; then echo "usage: bash tools/check_deploy.sh <base-url>" >&2; exit 2; fi
if ! command -v curl >/dev/null 2>&1; then echo "curl not found: install curl (Git Bash ships it)" >&2; exit 2; fi
BASE="${1%/}"
fail=0

# The Cache-Control a GET of $1 receives (headers only; body discarded). Empty if the request failed.
cache_control() {
  curl -sS -L -o /dev/null -D - --max-time 30 "$1" 2>/dev/null \
    | tr -d '\r' | grep -i '^cache-control:' | tail -1 | sed 's/^[^:]*:[[:space:]]*//'
}
status_of() { curl -sS -L -o /dev/null -w '%{http_code}' --max-time 30 "$1" 2>/dev/null; }

# check <label> <path> <kind: fresh|immutable>
check() {
  local label=$1 path=$2 kind=$3 url="$BASE$2" code cc ok=0
  code=$(status_of "$url")
  if [ "$code" != "200" ]; then
    echo "FAIL  $label  $path  (HTTP $code, expected 200)"; fail=1; return
  fi
  cc=$(cache_control "$url")
  local lc=$(printf '%s' "$cc" | tr 'A-Z' 'a-z' | tr -d ' ')
  if [ "$kind" = fresh ]; then
    case ",$lc," in *,no-cache,*|*,max-age=0,*) ok=1 ;; esac
    want="no-cache or max-age=0"
  else
    case ",$lc," in *,max-age=31536000,*) case ",$lc," in *,immutable,*) ok=1 ;; esac ;; esac
    want="max-age=31536000 and immutable"
  fi
  if [ $ok = 1 ]; then echo "ok    $label  $path  Cache-Control: $cc"
  else echo "FAIL  $label  $path  Cache-Control: ${cc:-<none>}  (wanted $want)"; fail=1; fi
}

sw=$(curl -sS -L --max-time 30 "$BASE/sw.js" 2>/dev/null)
build=$(printf '%s' "$sw" | sed -n "s/^const BUILD = '\([^']*\)'.*/\1/p" | head -1)
vinyl=$(printf '%s' "$sw" | grep -o '"assets/game/[^"]*?v=[^"]*"' | head -1 | tr -d '"')
creature=$(printf '%s' "$sw" | sed -n 's/^const ART_VERSIONS = {"\([^"]*\)":"\([^"]*\)".*/assets\/creatures\/256\/\1.webp?v=\2/p' | head -1)
if [ -z "$vinyl" ] || [ -z "$creature" ]; then
  echo "FAIL  could not read the picture list from $BASE/sw.js (is this a normal build? a kill-switch build has no list)"
  exit 1
fi
echo "Deploy: $BASE  (build ${build:-unknown})"

check page      /                           fresh
check page      /monster-fusion-tycoon.html fresh
check worker    /sw.js                      fresh
check creature  "/$creature"                immutable
check vinyl     "/$vinyl"                   immutable

if [ $fail = 0 ]; then
  echo "DEPLOY HEADERS: OK"
else
  echo "DEPLOY HEADERS: FAIL. The host is not sending the rules in dist/_headers (tools/build-single.mjs)." >&2
  echo "Look at the deploy log for the header rule count, and see brief 040 step 4 before releasing." >&2
  exit 1
fi
