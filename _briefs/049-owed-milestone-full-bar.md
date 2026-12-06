# 049: Owed milestone shows a full bar

**Status:** done (report 069, 2026-12-06)
**Written:** 2026-12-06 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Report 068 E1: an owed discovery step (reached under the old numbers, brief 048) reads "Species discovered: 60 (reached before the Dex grew)" with its bar at 20/60 next to a Claim button. That looks broken. Chat recommended a full bar and shorter words; Eugene said "let's keep going". This is a display-only change.

## Do
1. In `js/objectives.js` `milestoneList()`, for a carried step (`carried` true):
   - `value` is the step (bar full, e.g. 60/60);
   - label: `Species discovered: 60 · earned before the Dex grew` (the step number formatted as today).
   Steps that aren't carried are unchanged. Once the step is claimed it shows like any claimed step; the label suffix may stay while the real count is below the step.
2. Update the brief 048 step 4 test's expectations for value and label to match (a named expectation change; nothing else in that test changes). Add one check: a carried step's `value === target`.
3. Rebuild the bundle (`dist/`) as the check expects.

## Done when
The updated brief 048 step 4 test passes, a carried step shows 60/60 with the new label in the milestone list on a 390px-wide screenshot (put it in the report folder), and `bash tools/check.sh` passes.

## Out of scope
- `save.js`, `dex.js`, the 9 → 10 step and `milestonesOwed` handling: no change.
- How claimed carried-over steps display (review 067 F4 "24 ticked at 16"): leave as is.
- Any other milestone, wording or CONFIG value. No push, no PR, no deploy.
- `_briefs/047-creature-cards.md`: leave alone.

## Read first
`CLAUDE.md`, `_reports/2026-12-06-068-dex-rebuild-fixes.md` (Needs Eugene E1, Done step 4), `js/objectives.js`, the brief 048 step 4 test in `tests/run.mjs`, and wherever the milestone list is drawn (`js/ui_objectives.js`).

## Housekeeping
Branch `feat/storybook-dex` (continue on it). Commit; don't push. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md`.
