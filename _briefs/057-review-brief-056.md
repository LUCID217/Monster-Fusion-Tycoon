# 057: Fresh review of brief 056 (newer-save guard and pre-release fixes)

**Status:** done (report 078, 2026-12-08)
**Written:** 2026-12-08 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
A fresh review, by a session that didn't build 056, before `chore/after-046` (briefs 051, 053, 054, 056) is released. Use the `ets-code-review` skill. **Report only.** One review round: unless this finds something Critical or High, the branch ships.

## Do
1. **The guard.** Can any path still write over a newer stored save: autosave, Save, Start over (its download/copy first), tab hide, `pagehide`, the backup writes, the Dex rebuild retry, a claim? Does a same-version or older save still save normally? Does a corrupt stored save behave as before? Does the boot-time "newer save" path still agree with it? Prove the main case in the **shipped bundle** (`dist/` over http, service worker in control) with a stored v11 save.
2. **`.at()` and the new check.** The grep covers `js/` only and doesn't refuse anything already used legitimately.
3. **Wording.** Every amount in Help and Cinder matches `fusionCost()` for a plain and a Fertile pair.
4. Hunt-list groups as in the skill, focused on saves.
5. `bash tools/check.sh` at the start and end.

## Done when
The report answers 1-5 with `file:line` evidence and Confirmed/Likely, and the tree is clean afterwards.

## Out of scope
Fixing anything; the items brief 056 lists as out of scope (one line each under Still open). No push, no PR, no deploy, no checkout of `main`.

## Read first
`CLAUDE.md`, `REVIEW.md`, `_briefs/056-pre-release-fixes-and-newer-save-guard.md`, its report, `_reports/2026-12-06-067-review-brief-046-part-b.md` (F6), then the diff of brief 056.

## Housekeeping
Branch `chore/after-046`. Commit the report only; don't push. Report in `_reports/` (next free number, `ets-code-review` format, production deploys: 0). Mark this brief done; update `NOTES.md`.
