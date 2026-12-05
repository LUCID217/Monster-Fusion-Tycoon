#!/usr/bin/env bash
# Brief 026: main is the release branch (a merge to main deploys). Unreviewed (provisional) creature art
# must be off there, and so must the dev kit. Exit 1 on main while ART_ALLOW_PROVISIONAL or DEV_KIT_BUILD is true.
# The long-lived `dev` branch (2026-12-05) carries DEV_KIT_BUILD = true for testing; the guard only enforces main,
# so dev passes. dev is rebased onto main and never merged into it.
#   MFT_CHECK_BRANCH  overrides the detected branch;  MFT_CONFIG  overrides js/config.js (both for tests).
set -euo pipefail
cd "$(dirname "$0")/.."
branch=${MFT_CHECK_BRANCH:-$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)}
config=${MFT_CONFIG:-js/config.js}
if [ "$branch" = "main" ] && grep -Eq '^export const ART_ALLOW_PROVISIONAL *= *true' "$config"; then
  echo "FAIL: ART_ALLOW_PROVISIONAL is true on main. Set it to false in js/config.js before merging (brief 026)." >&2
  exit 1
fi
if [ "$branch" = "main" ] && grep -Eq '^export const DEV_KIT_BUILD *= *true' "$config"; then
  echo "FAIL: DEV_KIT_BUILD is true on main. Set it to false in js/config.js before merging (brief 027)." >&2
  exit 1
fi
