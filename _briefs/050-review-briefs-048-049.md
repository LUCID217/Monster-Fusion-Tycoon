# 050: Fresh review of briefs 048 and 049 (Dex rebuild fixes, owed milestone)

**Status:** done 2026-12-06 (report 070, report only, `feat/storybook-dex`, not pushed).
**Written:** 2026-12-06 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
A fresh review by a session that built none of brief 046, 048 or 049, before the storybook Dex goes to a preview and then a release. The v9 → v10 save step runs once on every live save, and after this release a production rollback is no longer a working remedy (review 067 E6), so the step has to be right first time. Use the `ets-code-review` skill. **Report only.**

## Scope
The diff on `feat/storybook-dex` from `7ddbb90` (report 067) to the branch head: brief 048 (`97c15e9`, `3f4d800`, report 068) and brief 049. Read brief 046, reports 065-067 and ADR 0013 for context, but don't re-review 046 Part B as a whole.

## Do
Answer these, each with `file:line` evidence and Confirmed/Likely:
1. **Base slots kept (048 step 1, `js/dex.js` base-slot loop).** Can a slot now be kept that should go, or still go while a base creature of it is in the save (owned, in the den's pending fusion, or a non-hybrid parent in the ledger)? Does `count` at least 1 interact badly with later `registerDiscovery()` counting or the species total? Did the change alter the E1 falling-total case (it must still fold 4 → 3)?
2. **The owed step (048 step 4, `js/save.js` 9 → 10 step, `js/objectives.js`).** Can any sequence pay a discovery relic twice, or pay one the keeper never reached under the old numbers: reload, claim then reload, a v10 save loaded again, a save migrated twice (the old-tab case, review 067 F6), `milestonesOwed` missing, junk or hand-edited, a rebuild that failed (`dexRebuild: 'retry'`), `objectives` or `milestonesClaimed` missing? Is `oldFound` from `dexV9` right in all of those?
3. **The replay limit (048 step 3, `replaySoldChildren()`).** Does stopping at the first disagreeing replay change any answer the old code would have proved, or prove anything it wouldn't? Is 50,000 still safe for a heavy real save?
4. **The full bar (049).** Display only? A carried step must still be claimable once and show as claimed afterwards; no other milestone changes.
5. **Tests.** Do the new tests go through public entry points, and does each actually fail without its fix (report 068 says steps 2 and 5 pass on the old code by design; check its mutation claims by re-running `_reports/2026-12-06-068-dex-rebuild-fixes/mutate_048.mjs`)? Was any existing test weakened?
6. **Shipped bundle.** Run the v9 → v10 step once in `dist/` over http with the service worker active (as review 067 did), using the frozen v9 fixture and the P2 probe save: the Dex and the owed step come out as in the source tests.
7. The usual hunt list groups (one line each), focused on saves, milestones and economy loops.

## Done when
The report answers 1-7, the check has run at the start and end (`bash tools/check.sh`), and the tree is clean afterwards.

## Out of scope
- Fixing anything: report only (no code, test or CONFIG change).
- Known open items (one line each under Still open): review 067 F6, F7, F8, the `null` creature boot error, the string-"9" version, flaky `brief 039 B`, and pages 2 and 3 showing the loading shape.
- No push, no PR, no deploy, no checkout of `main`. `_briefs/047-creature-cards.md`: leave alone.

## Read first
`CLAUDE.md`, `REVIEW.md`, `docs/adr/0004-saves-never-break.md`, `docs/adr/0013-hybrid-species-dex-key.md`, `_briefs/048-dex-rebuild-fixes.md`, `_briefs/049-owed-milestone-full-bar.md`, `_reports/2026-12-06-067-review-brief-046-part-b.md`, `_reports/2026-12-06-068-dex-rebuild-fixes.md`, brief 049's report, then the diff.

## Housekeeping
Branch `feat/storybook-dex`. Commit the report only; don't push. Report in `_reports/` with the next free number, in the `ets-code-review` format (Verdict, Needs Eugene, Done, Blocked, Still open, Findings, Hunt list, Playbook; production deploys: 0). Mark this brief done; update `NOTES.md`.
