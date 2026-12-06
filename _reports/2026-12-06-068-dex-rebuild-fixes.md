# 068: Dex rebuild fixes before release (brief 048, from review 067)
Branch: `feat/storybook-dex`   Check: CHECK: OK (111 checks green on the final files)   Pushed: no   Merged: no   Production deploys this run: 0   Save schema: still 10 (the v9 → v10 step changed; nothing is released yet)
Brief: `_briefs/048-dex-rebuild-fixes.md`. Marked done. Commits: `97c15e9` (fixes and tests), `3f4d800` (bundle rebuilt), and this report's commit.

## Verdict
- **F2 fixed:** a base species stays found while the save still holds a base creature of it. The review's v4 save (probe P2) now keeps `tide|wyrm|brute` found while its Aqua Drake is owned.
- **F1 pinned:** the approved rule can lower the species total (4 → 3 in the review's case). A test now asserts that result. Reports 065 and 066 have a one-line correction.
- **F3 fixed:** the replay limit is 50,000 seeds, and replays are compared as they come. The review's strange save rebuilds in under 1 ms in Node (2.6 s before) and proves nothing it can't.
- **F4 fixed:** a step reached but not claimed under the old numbers can be claimed once after the update. It never pays twice.
- **F5 guarded:** a test fails if the discovery steps change while the save schema stays 10.
- **Body switch check: no shipped `main` ever had a body switched off.** The sold-hybrid replay is safe on that count.
- **Mutation score: 48 of 48 caught.** Report 066's script as it is: 35 of 35 (4 not applied because this brief moved their code text). My copy: those 4 plus 9 new ones, 13 of 13 after one added test.

## What a keeper sees
- A keeper from before 24 Nov whose old fused creature landed in another slot no longer sees a "?" over a creature they own.
- A keeper who had reached a discovery milestone but not tapped Claim sees it ready to claim after the update. For example, at 20 species with "20" untapped, "Species discovered: 60 (reached before the Dex grew)" shows a Claim button. It pays one relic. When they really reach 60 it shows as claimed and pays nothing more.
- Nothing else changes for keepers.

## Done
1. **E2 / F2: a creature in the save is proof** (`js/dex.js`, the base-slot loop). If `baseKnown[key]` exists the slot is never moved: it stays a shared slot with `count` at least 1. When the recorded best was a hybrid, the best base creature in the save is shown, as before. Test: `brief 048 step 1`, from the review's probe P2 copied to `tests/fixtures/dex_v4_probe_p2.json` (fixed seeds 1 and 3, found with `remapElements`; never regenerate). ADR 0013 now says a base creature still in the save is proof whatever the counts say.
2. **E1 / F1: the falling total is pinned.** Test: `brief 048 step 2`, the review's P1 case (Avian × Beast bred back with an Avian): 4 species before, 3 after, both base slots moved, one `ember|hybrid:avian_beast|guardian` seen twice. Reports 065 (line 96) and 066 (line 14) each have a one-line correction pointing to report 067 F1. ADR 0013 and the README say the total can go down.
3. **E4 / F3: the replay limit.** `CONFIG.save.dexReplayBudget` is 50,000 (was 2,000,000). `replaySoldChildren()` no longer stores every candidate: it keeps the first answer and stops at the first replay that disagrees. Test: `brief 048 step 3`, the review's strange save (fusion counter 1,900,000, every fused child sold and none known as a parent): it rebuilds in under 200 ms in Node, all five sold hybrids end in `lost`, nothing is replayed, and the Dex is unchanged. The brief 046 test's pin moved from 2,000,000 to 50,000.
4. **E3 / F4: a reached, unclaimed relic stays claimable.** What I chose (the smallest change I found that pays exactly once):
   - In the v9 → v10 step, for each old step, if it was claimed, its new number is marked claimed (as before). If it was not claimed, the old Dex had reached it (`dexV9` species ≥ old step) and the new number isn't claimed, the new number is marked owed: `objectives.milestonesOwed = { discovery_60: true }`.
   - `milestoneList()` treats an owed step as done (with "(reached before the Dex grew)" in its label while it isn't really reached). `claimMilestone()` pays as usual, marks the new number claimed and removes the owed mark. A claimed step can't pay again, so it pays once now and nothing when the new number is really reached.
   - `milestonesOwed: {}` is a new default in `freshState()` (load fills it in for every save). It is written only by the 9 → 10 step, which is not released, so no extra schema bump is needed. The old count is read from `dexV9`, not the rebuilt Dex: a test covers a save with 20 species under v9 and 19 after the rebuild.
   - Tests: `brief 048 step 4`: 20 species with "20" not claimed → only `discovery_60` owed and claimable; claiming pays `milestoneRelics` once; a second claim and an unreached step are refused; after a reload, reaching 60 for real pays nothing. The fold save (20 → 19) still owes 60. The brief 046 "no step pays twice" test passes unchanged.
5. **F5: milestone step guard.** Test: `brief 048 step 5` stores today's list with schema 10 and fails if `CONFIG.objectives.discoveryMilestones` differs while `schemaVersion` is still 10.
6. **Body switch check.** `git log -S BODY_ENABLED --all` finds the switch first in brief 025 (4 Dec): `d947794` set `wyrm: false` (Pouncer off), `bf8c136`, `6243cd2` and `87fc417` came while it was off, and `3a82338` (brief 025 part D, same day) turned it back on. Checked every first-parent commit of `origin/main` (local `main` is stale at PR #3, so I fetched `origin/main`): only `80909e3` (PR #19) and `01685ec` (PR #20) have `BODY_ENABLED`, both with every body on. The four `wyrm: false` commits reach `main` only inside PR #19's merge, never as a shipped state. Before PR #19 there was no switch and all five bodies were in `TYPES`. **No commit on main shipped with a body set to `false`**, so the replay's frozen-dice assumption holds for every live save. The replay is unchanged.

**New tests fail on `803dfba`:** I put back `803dfba`'s `js/dex.js`, `save.js`, `objectives.js`, `state.js` and `config.js` and ran the brief 048 tests. Steps 1, 3 and 4 fail (1: `tide|wyrm|brute` missing; 3: budget 2,000,000; 4: nothing owed). Steps 2 and 5 pass there, and they can't do anything else: step 2 pins behaviour Eugene accepted, which `803dfba` already has, and step 5 guards against a change no commit has made yet. Both are shown to work by mutation instead: N9 (steps changed, schema not bumped) is caught by step 5. A change that stops the fold (M4, or N1 on the P1 shape) is caught by step 2.

## Mutation score
- **Report 066's `mutate_046b.mjs`, unchanged: 35 of 35 caught.** B19, M3, M4 and M14 printed "NOT APPLIED (text not found)" because this brief changed the lines they edit.
- **`mutate_048.mjs` (its copy, in this report's folder), with those four updated to the new text and N1 to N9 added: 13 of 13 caught**, after one fix:
  - First run: 12 of 13. **N4 (replays that disagree are ignored) survived**: nothing tested a sold hybrid whose possible counts give different answers (that was untested in brief 046 too). I added that case to the step 3 test: the frozen save with the two later children made unpinnable and one extra fusion count. The sold hybrid ends "can't prove", and with no spare count it is still replayed. N4 re-run alone: caught.
  - B19, M3, M4, M14: caught. N1, N2 (step 1), N3 (step 3 and the 046 pin), N5 to N8 (step 4), N9 (step 5 and the 046 pin): caught.
- Total: 48 of 48.

## Blocked
Nothing.

## Needs Eugene
- **E1 [small, your eye] The owed-step label.** An owed step reads "Species discovered: 60 (reached before the Dex grew)" with its bar at 20/60 and a Claim button. Say if you want other words, or the bar shown full.
- **E2 Still before a merge** (unchanged from report 066 E7, review 067): the phone tests (swipe; an old cached page meeting a v10 save), your own phone save on a preview build, and the release pre-flight. A merge to `main` is a release and makes every live save v10 (one production deploy). A fresh look at this brief's two save-step changes (F2, F4) by a reviewer is worth having, since the step runs once per save.

## Still open (not in this brief)
- F6: an old page left open overwrites the v10 save with its v9 game (review 067).
- F7: on a hand-edited save, a replay at the wrong count can be accepted.
- F8: `rebuildDex()` uses up creature ids while replaying (harmless).
- A save with a `null` creature entry throws at boot ("reading 'habitatId'"); the live page does the same.
- A save whose `version` is the string "9" is treated as v1 and every step runs again.
- `brief 039 B` stays a known flaky test (it passed in this run).
- `_briefs/047-creature-cards.md` (another session's): left alone, still untracked.

## Playbook
- A test that pins an accepted behaviour, or guards a list against a future change, passes on the old code by design. "Every new test fails before the change" should say so, and prove those tests by mutation instead.
- Python run from Git Bash on Windows writes CRLF unless the file is opened with `newline=''`. Rebuild the bundle after line-ending fixes, or the committed bundle drifts from the sources.
- Check "did this ever ship" questions against `git log --first-parent origin/main` (a fresh fetch), not a local `main`, which can be far behind.

## What I ran
- `NODE_PATH=$APPDATA/npm/node_modules bash tools/check.sh` on the final files: 111 green, `CHECK: OK`.
- `TEST_GREP="brief 048"` against `803dfba`'s game files (above).
- Report 066's `mutate_046b.mjs` as it is, and `_reports/2026-12-06-068-dex-rebuild-fixes/mutate_048.mjs` (its copy, with B19, M3, M4 and M14 updated to the moved code, plus N1 to N9).
