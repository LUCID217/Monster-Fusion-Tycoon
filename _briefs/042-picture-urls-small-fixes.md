# 042: Picture URLs and small fixes (after the release)

**Status:** open
**Written:** 2026-12-05 by Claude (chat), from report 053 (fresh review of PR #20). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Three low findings from report 053 that don't block release. The content hash sits in the query string, so a version mix can pin wrong bytes to a right-looking URL (F7). The creature window on PCs at 100–150% scaling reuses the card's 128px picture (F8). The first visit downloads the page twice for the precache (F10).

## Do
1. **F7:** put the hash in the file name (`<key>.<hash>.webp`, `<group>-<key>.<hash>.png`). `build-single.mjs` copies files under hashed names, `creatureArtUrl` builds them, and the worker's cleanup compares file names with `ART_VERSIONS`. Amend ADR 0011 ("hash in the file name"). http test: serve build B's files while a cached build A page asks for a changed picture → 404 and the loading shape, never the wrong picture.
2. **F8:** in `mountArt`, when the box is larger than `reuse.size`, skip reuse and draw at the box's size. Test at pixel ratio 1.5: the creature window opened from a card uses `/256/`.
3. **F10:** precache only the page file, and answer `/` from that entry. http test: the first visit makes at most one extra request for the page.
4. **Before `immutable` goes back on** (report 059 F2 Option B): in the worker's picture branch, when an answer isn't OK, ask once more with `fetch(req, { cache: 'no-store' })` before giving up, and precache with `cache: 'no-cache'`. http test: one picture served as a 404 carrying the immutable header, then the real file → the picture is on the card within the retry schedule, and the server saw the second request. Also settle report 063 E4 first: the guard doesn't cover a page the worker doesn't control (e.g. a first visit before the worker installs). Propose how to cover it, or record it as an accepted risk, under Needs Eugene, and wait for his answer. Only then switch `/assets/*` back to `public, max-age=31536000, immutable` in `dist/_headers`, and update `check_deploy.sh`.
5. Rebuild `dist/`. Run `check_deploy.sh` against this branch's preview.

## Done when
The three tests pass, the check passes, and `check_deploy.sh` passes on the preview.

## Out of scope
Saves, anything else in the worker, any production deploy.

## Read first
Report 053 F7, F8 and F10, ADR 0011, `js/art.js`, `js/ui.js` (`mountArt`), `tools/build-single.mjs`, `tools/sw.template.js`.

## Housekeeping
New branch `perf/picture-urls` from main **after PR #20 is merged**. Commit; push the branch only when a preview is needed, never main. Report in `_reports/`; mark this brief done; update `NOTES.md`.
