# 068: Fresh review of brief 067 (Build B)

**Status:** done (report 090, 2026-12-09)
**Written:** 2026-12-09 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
A fresh review of brief 067's work (tap-to-fill energy, tap charges, feeding duplicates) on `feat/build-b`, using the `ets-code-review` skill and this repo's `REVIEW.md`. The session that built 067 must not run this.

## Do
1. Scope: the diff from `17d728a` (the `chore/steady-tests-2` commit 067 branched from) to the tip of `feat/build-b`. That covers **both brief 067 and brief 069** (069 ran first, by Eugene's call). Read briefs 067 and 069, reports `_reports/2026-12-09-087-brief-067.md` and `_reports/2026-12-09-089-brief-069.md`, and `docs/design/ring-and-growth.md` sections 2a, 4, 8 and 9. Check the test threshold 069 lowered from 40 to 30 ("the charge should change fights") and say whether it still proves something. Report 089 E1 proposes lowering `CONFIG.battle.tap.energyCapPerAction` from 40 to 25 in the fix round after this review (Eugene's decision). Don't change it here, but say whether anything in the code or tests assumes 40.
2. Run `bash tools/check.sh` at the start and the end.
3. Hunt hardest where the money is: the fight replay (ADR 0009: same seed + specials + taps + sealed charge = same fight; the UI multiplier never read at settle), charges bought, sealed and used exactly once, feeding (sell floor, pending fusions, a creature in a fight, the free-egg loop, no coins/essence/bounty, the 25% XP refund can't be farmed), that `computeChild()` and `fusionOdds()` are untouched, and that the save is still schema 11 with nothing new written outside the v11 fields.
4. Eugene's balance calls on report 087 (E1, E2, E3) are his: list what you find about them, but change no `CONFIG` values or test expectations.

## Done when
A report in `_reports/` with the next free number **on any branch** (087 already exists twice: brief 065's on `art/brand-logo` and brief 067's here; check `git log --all --name-only -- _reports` before picking), `bash tools/check.sh` run at both ends.

## Out of scope
Fixes (report only). Balance and `CONFIG` changes. Any push, PR, merge or deploy.

## Housekeeping
Read on `feat/build-b`; one session on this folder at a time. Commit only the report (and this brief marked done) on `feat/build-b`. Production deploys: 0.
