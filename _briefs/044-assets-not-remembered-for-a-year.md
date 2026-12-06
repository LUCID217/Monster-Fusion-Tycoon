# 044: A missing file is never remembered for a year

**Status:** done (report 062, 2026-12-06)
**Written:** 2026-12-06 by Claude (chat), from report 059 (fresh review of briefs 037–041). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
On the live preview, Netlify puts the `/assets/*` one-year `immutable` header on 404 answers too, and Chromium keeps that "not found" for a year, even after the file appears (report 059 F2). This is the one-way part of the release. This brief implements **Option A**, report 059's recommendation: ship this release without the one-year rule (the worker's own picture cache already makes repeat visits fast). Run it only if the CONFIRMED prompt says Eugene chose Option A; if it says Option B, stop and ask, since that needs a different brief. Also make `check_deploy.sh` say whether the preview is actually this build (F8).

## Do
1. **F2 Option A:** in `tools/build-single.mjs`, change the `/assets/*` rule in `dist/_headers` to `no-cache` (no `immutable`, no long max-age). `/sw.js` and the page stay `no-cache`. Update brief 040's test and `check_deploy.sh`'s expectations to match.
2. `check_deploy.sh` also asks for one `/assets/` address that doesn't exist, and fails if the 404 carries `immutable` or a long `max-age`.
3. **F8:** `check_deploy.sh` reads `BUILD` from local `dist/sw.js`, prints both build ids, and warns (doesn't fail) when they differ.
4. Add a line to ADR 0011 and NOTES: `immutable` stays off until brief 042 adds hashed file names **and** the worker guard (report 059 F2 Option B). Brief 042 must not turn it back on without that guard.
5. Rebuild `dist/`, commit, **push `perf/art-delivery` only** (previews cost no credits), wait for the preview, then run `bash tools/check_deploy.sh https://deploy-preview-20--monster-fusion-0125bf.netlify.app`. The build ids must match and it must pass.

## Done when
`check_deploy.sh` passes on the updated preview with matching build ids, the missing-file probe is clean, and `bash tools/check.sh` passes.

## Out of scope
Option B's worker guard (that's brief 042), hashed file names, any production deploy or merge.

## Read first
Report 059 F2 and F8, brief 040's report (058), `tools/build-single.mjs`, `tools/check_deploy.sh`, ADR 0011.

## Housekeeping
Branch `perf/art-delivery`. Commit; push the branch only (for the preview), never main. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the milestone line.
