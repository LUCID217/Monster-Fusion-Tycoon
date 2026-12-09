# 064: Record the PR #23 release and move the rollback floor

**Status:** done (report 086, 2026-12-09): PR #23 recorded, rollback floor moved to PR #23, docs tidied
**Written:** 2026-12-09 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Brief 063's step 0 (record PR #23) was skipped: report 085 covers only the clips, and `CLAUDE.md` on both branches still says "never roll production back past PR #21". PR #23 shipped save schema 11, so a pre-#23 build restored over a v11 save is the danger now. Record the release and fix the floor. Docs only.

## Do
1. **Release report** `_reports/2026-12-09-086-release-pr23.md` (use the next free number if 086 is taken on any branch; say which) with **Production deploys: 1**:
   - PR #23 merged to `main` by Eugene on 2026-12-09, merge commit `20381f5`: levels 1-15 from sparring (stage: baby 1-5, kid 6-10, teen 11-15), save schema 11, cards "Lv · rarity", tier shown as "Fusion depth", Dex stage cards, README v11 (briefs 058, 062; review 059).
   - Live check by Claude (chat), 2026-12-09 about 10:45 AEDT: build `fbb11d4357` served; a v10 test save in Claude's browser migrated to v11 with a backup key; cards show "Lv · rarity"; one sparring win gave +30 XP; no console errors.
   - Eugene's own phone save on live, 2026-12-09 10:48-10:49: coins 7.62M, creatures show levels (Carapurr Seer Lv 6 with Kid unlocked), Dex stage chips show, nothing red.
   - Run `bash tools/check_deploy.sh https://monster-fusion-0125bf.netlify.app` and paste its last lines.
2. **`CLAUDE.md` sign-off list:** change the rollback line to **"Never roll production back past PR #23"** (merged 2026-12-09, `20381f5`, save schema 11): a build from before PR #23 meeting a v11 save must never be restored. Keep the PR #21 and PR #20 lines below it as history.
3. **`CLAUDE.md` "Current milestone" line:** add PR #22 (report 079) and PR #23 (this report) as live, and the clips work (briefs 060 and 063, reports 080/084 and 085, on `tools/clip-pipeline`, not pushed).
4. **`NOTES.md`:** a PR #23 entry under the PR #22 one. Add: all base species have baby, kid and teen art; hybrids show stage chips over their baby picture until hybrid art catches up (Eugene, 2026-12-09: weeks of art work).
5. **README.md:** the den sort list doesn't mention level; add it.
6. **Brief files:** commit `_briefs/063-shorter-clips-title-hook-sound.md` as it stands (marked done, report 085 lives on `tools/clip-pipeline`). Delete `_briefs/060-flaky-shipped-tests-and-browser-floor.md` (the 201-byte stub renumbered to 061; Eugene's tidy-up list, 2026-12-09).
7. **Report numbers:** report 080 exists twice (`080-brief-058` here, `080-brief-060` on `tools/clip-pipeline`). Don't rename anything; add one line to `_reports/README.md` saying so, so nobody is confused when the branches meet.

## Done when
The report exists with Production deploys: 1, `CLAUDE.md` names PR #23 as the rollback floor, and `bash tools/check.sh` passes.

## Out of scope
Any game code, `dist/`, tests, the clip tool, `output/`. No push, no PR, no deploy.

## Read first
`CLAUDE.md`, `_reports/2026-12-08-079-release-pr22.md` (copy its shape), the top of `NOTES.md`.

## Housekeeping
Branch `chore/steady-tests-2` (the folder is already on it; no other session open on this folder). Commit; don't push. Report as above (Done, Blocked, Needs Eugene, Playbook, Production deploys: 1 for the release being recorded, 0 for this run). Mark this brief done.
