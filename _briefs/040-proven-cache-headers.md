# 040: Cache headers that are proven on the live preview

**Status:** done (report 058, 2026-12-06: headers pass on the PR #20 preview)
**Written:** 2026-12-05 by Claude (chat), from report 053 (fresh review of PR #20). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
`netlify.toml` asks for `immutable` on `/assets/*` and `no-cache` on `/sw.js`, but the preview sends Netlify's default `max-age=0, must-revalidate` for both (report 053 F1). Netlify's log for the current production deploy says "No header rules processed" while its redirect rule works. Nobody knows what production would send. Make the headers come from the build, and prove them against the real preview.

## Do
1. `tools/build-single.mjs` writes `dist/_headers` with the two rules (`/assets/*`: `public, max-age=31536000, immutable`; `/sw.js` and the page: `no-cache`). Remove the `[[headers]]` blocks from `netlify.toml` (keep the redirect). Add a test that `dist/_headers` exists and names both paths.
2. Add `tools/check_deploy.sh <base-url>`: fetch `/`, `/sw.js`, one creature picture and one vinyl file (URLs taken from the manifest). It fails unless the page and `sw.js` are `no-cache` or `max-age=0`, and `/assets/*` is `immutable` with `max-age=31536000`. Plain message on failure.
3. Rebuild `dist/`, commit, and **push `perf/art-delivery` only** (previews cost no credits). Wait for the deploy preview, then run `bash tools/check_deploy.sh https://deploy-preview-20--monster-fusion-0125bf.netlify.app`.
4. If it still fails: don't loop. Drop the `immutable` rule for this release (the worker already serves pictures cache-first), say so in NOTES, and list the exact header output under Needs Eugene.
5. Add `check_deploy.sh` to the release pre-flight note in `CLAUDE.md`, and add "and the host's headers, with a script run against the preview" to CODING_STANDARDS' "Test the build you ship".

## Done when
`check_deploy.sh` fails on today's preview and passes after the push, or `immutable` is dropped and recorded as in step 4. `bash tools/check.sh` passes.

## Out of scope
Changing picture URLs (F7, brief 042). Any production deploy or merge.

## Read first
Report 053 F1, `netlify.toml`, `tools/build-single.mjs`, `tools/check.sh`.

## Housekeeping
Branch `perf/art-delivery`. Commit; push the branch only (for the preview), never main. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the milestone line.
