# 048: Dex rebuild fixes before release (brief 046 follow-up)

**Status:** done 2026-12-06 (report 068, `feat/storybook-dex`, not pushed).
**Written:** 2026-12-06 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Fresh review 067 found brief 046 Part B safe for saves, but with two Dex display faults and a loose search cap. Fix them on `feat/storybook-dex` so the branch can go to a preview and the phone tests. Every change here is to the v9 → v10 step, which runs once per save, so each fix needs a test.

## Eugene's calls (in chat, 2026-12-06)
- E1 (species total can go down): **"Accept, pin with a test."** The rule stays as approved.
- E3 (a milestone reached but not tapped under the old numbers): **"Leave it claimable."**

## Do
1. **E2 / F2: never empty a base slot the save can still prove** (`js/dex.js`, loop at about line 222-243). If `baseKnown[key]` exists, never `moved.push(key)` for that slot. Keep it as a shared slot with `count` at least 1, and use `baseKnown[key]` for the best specimen when the recorded best was a hybrid. Add a test built from the review's v4 probe save (shared notes folder, `review-067-probes/`, probe P2; copy it into `tests/fixtures/`): after migration, `tide|wyrm|brute` stays found while its creature is owned. Update the ADR 0013 line "nothing is taken away without proof" so it says a creature still in the save is proof whatever the counts say.
2. **E1 / F1: pin the falling total.** Add a test with the review's F1 case (a hybrid bred back with a parent body, two hybrid-only base slots folding into one hybrid slot: 4 species before, 3 after). The test asserts the approved result. Correct the "the number of found species never goes down" line in reports 065 and 066 with a one-line note pointing to report 067 F1. Do not rewrite anything else in those reports.
3. **E4 / F3: lower the replay cap.** Change `CONFIG.save.dexReplayBudget` from 2,000,000 to **50,000** (tuning number named here on purpose). In `replaySoldChildren()`, compare candidates as they come in instead of storing them all in `answers` (stop at the first one that disagrees). Add a test: the review's strange save (fusion counter edited to 1,900,000, a sold hybrid, no known fused child) migrates, ends "can't prove", and the rebuild finishes in under 200 ms in Node.
4. **E3 / F4: keep a reached-but-unclaimed relic claimable.** In the v9 → v10 step (`js/save.js`, milestone block at about line 144-150), for each old discovery step the keeper had **reached but not claimed** under the old numbers (old Dex species count ≥ old step), make one claim available. Pick the smallest change that pays that relic **exactly once** and never lets the same step pay twice under the new numbers. Describe what you chose in the report. Tests: (a) 20 species, "20" not claimed → one claim available after the step, and claiming it pays once; (b) the existing "no step pays twice" tests still pass.
5. **F5: milestone step guard.** Add a test that fails if `CONFIG.objectives.discoveryMilestones` changes without a save-schema bump (store today's list in the test).
6. **Body switch check (from chat review of the rule's assumptions).** The sold-hybrid replay assumes the fusion dice have not changed since each fusion. NOTES records `BODY_ENABLED` once had Pouncer switched off. Use `git log -S BODY_ENABLED` and `git log --first-parent main` to check whether any commit **on main** shipped with a body set to `false`. Report the answer. If one did, stop and put it under Needs Eugene: don't change the replay.

## Done when
The new tests (steps 1-5) fail on `803dfba` and pass after your change. Re-run the builder's mutation script (`_reports/2026-12-06-066-storybook-dex-part-b/mutate_046b.mjs`) and report its score. `bash tools/check.sh` passes.

## Out of scope
- No change to the rebuild rule beyond step 1 (E1 is accepted as is).
- F6 (an old open tab overwrites a v10 save), F7, F8, the `null` creature boot error and the string-"9" version bug: list them in the report as still open.
- `_briefs/047-creature-cards.md` (another session's): leave it alone.
- No push, no PR, no deploy.

## Read first
`CLAUDE.md`, `docs/adr/0013-hybrid-species-dex-key.md`, `_reports/2026-12-06-067-review-brief-046-part-b.md` (F1-F5), `js/dex.js`, the v9 → v10 step in `js/save.js`, the milestone code in `js/objectives.js`, the 046 tests in `tests/run.mjs`.

## Housekeeping
Branch `feat/storybook-dex` (continue on it). Commit; don't push. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the milestone line.
