# 041: First-visit smoothness (pre-decode, 60 ms delay, Dex, fade)

**Status:** done (2026-12-06, report 057; commits 32a7f8d, bf46527, 2e11c30, db13808, not pushed)
**Written:** 2026-12-05 by Claude (chat), from report 053 (fresh review of PR #20). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Repeat tab switches are clean, but first visits still show the loading shape for about 140 ms on PC and 120–260 ms on a phone, and every switch has a 180 ms fade (report 053 root cause A). Remove what's felt. Run this after brief 039, because it touches the same `ui.js` functions.

## Do
1. **5a:** find out why `js/art.js` has a deliberate 60 ms timer before resolving art (`git log -L` / blame, nearby comments). If it guards something real, keep it, explain why in the report, and skip this step. Otherwise resolve art whose picture is already known without the timer.
2. **5b:** add `warmArt(creatures)` in `mountArt`'s module. At idle after boot (and after a hatch or fusion), work out the art and decode the pictures of the keeper's own creatures at the size their cards use, and record that size so off-screen cards draw at once. Cap it with a new `CONFIG.artDelivery.warmMax` (24). `generateCreatureArt()` stays the single async boundary.
3. **Dex:** after 5b, warm the 128px thumbnails of the Dex element tab last opened (at most 25).
4. **Fade:** change `fadein` in `css/style.css` from .18 s with a 4px slide to about .09 s, opacity only.
5. Regression test in `tests/run.mjs`: with a seeded save, after idle, the first Den visit shows no loading shape in any on-screen card. Report 045's tick test stays green.
6. Measure with `_reports/2026-12-05-053-review-pr20/measure_feel.cjs`, before and after. Targets: PC profile first visits 0 grey frames; phone profile Den and Ring 0, Dex ≤ 3 frames. Say it's emulation.

## Done when
The targets are met (or the report shows how close it got and why), the regression and tick tests pass, and `bash tools/check.sh` passes.

## Out of scope
Whole-screen rebuild per tick (049 #6), card blur (049 #8), decode cache size, any push or deploy.

## Read first
Report 053 root cause A (the table and fix list), report 049 fix 5, brief 039's report, `js/art.js`, `js/ui.js`, `css/style.css`, `CONFIG.artDelivery`.

## Housekeeping
Branch `perf/art-delivery` (pre-release: ships in the same single deploy as PR #20). One commit per finding. Commit only; don't push, merge or deploy. Report in `_reports/` (Done with commit hashes, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the `CLAUDE.md` milestone line.
