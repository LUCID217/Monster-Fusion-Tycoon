# 069: Owed milestone shows a full bar (brief 049, from report 068 E1)
Branch: `feat/storybook-dex`   Check: CHECK: OK (111 checks green)   Pushed: no   Merged: no   Production deploys this run: 0   Save schema: still 10 (no save change)
Brief: `_briefs/049-owed-milestone-full-bar.md`. Marked done.

## What a keeper sees
A discovery step reached under the old numbers but not claimed (brief 048) now reads **"Species discovered: 60 · earned before the Dex grew"** with a **full bar, 60/60**, next to the Claim button. Before, it read "(reached before the Dex grew)" with the bar at 20/60, which looked broken. Display only: what it pays, and when, is unchanged.

Screenshot at 390px wide: `_reports/2026-12-06-069-owed-milestone-full-bar/owed-step-390.png` (made by `shot_049.mjs` in that folder, from the same save as the brief 048 step 4 test: 20 species, "20" not tapped). The row fits; no page overflow; no console errors.

## Done
1. `js/objectives.js` `milestoneList()`: for a carried step (`carried` true, as brief 048 defined it) `value` is the step itself and the label suffix is ` · earned before the Dex grew` (step number formatted as before). Steps that aren't carried are unchanged. After it is claimed the owed mark is gone, so `carried` is false and it shows like any claimed step (real count, e.g. 20/60 with a tick); I left that as it was, which the brief allows.
2. `tests/run.mjs`, brief 048 step 4 test: the test had no value or label expectations before, so the named expectation change is two added checks on the `discovery_60` row before claiming: `value === target` (60) and the exact new label. Nothing else in the test changed. Proof: with the old `objectives.js` the test fails on the first new check (value 20, target 60, old label).
3. `dist/` rebuilt by `tools/check.sh`.

## Blocked
Nothing.

## Needs Eugene
- **E1 [your eye]** Look at the screenshot. The label wraps to two lines at 390px ("…before the Dex / grew"); it fits and nothing overflows. Say if you want it shorter.
- **E2 Still before a merge** (unchanged from report 068 E2): phone tests, your own save on a preview, the release pre-flight. A merge to `main` is a release and makes live saves v10.
- Seen in the screenshot, out of scope (review 067 F4, left as is): "Species discovered: 24" shows ticked at 20/24 because the old "8" claim carried over as 24.

## Playbook
- Nothing new.

## What I ran
- `NODE_PATH=$APPDATA/npm/node_modules bash tools/check.sh`: CHECK: OK (111 checks green).
- `TEST_GREP="brief 048 step 4"` with the old two lines of `objectives.js` put back: fails on the new checks, as expected.
- `shot_049.mjs` for the screenshot.
