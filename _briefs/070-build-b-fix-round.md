# 070: Build B fix round (tap cap 25, feeding note, test fixes)

**Status:** done (report 091, 2026-12-09)
**Written:** 2026-12-09 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Close review 090 and report 089 E1. Eugene's words: "cap 25, E1 b".
- The tap cap goes from 40 to 25, so a charge is an edge, not a near-sure win.
- Feeding keeps "any copy that isn't rarer". The design note and the tests say what really guards it.
- The tests stop depending on the old cap.

## Do
1. **Cap (089 E1, 090 E3):**
   - `CONFIG.battle.tap.energyCapPerAction` 40 → 25. This is the only `CONFIG` change.
   - In `tests/run.mjs`, keep the `CONFIG` pin (now 25) as the one literal.
   - Derive everything else from `CONFIG.battle.tap`: the per-tap sequences (about lines 5291-5294), the `> 40` check (about line 5298) and the UI test's `'+40⚡'` pop (about line 5587).
2. **Charge test (090 E2/F2):**
   - Give "the charge should change fights" a tap pattern where most fighter actions are basic turns with 1-3 taps, or count only fights that had a counted tap.
   - Set a threshold with room.
   - Run it in one loop at caps 40, 30 and 25 (in memory only), and put the counts in the report.
   - Say what it gives when the replay ignores the boost (it should be 0).
3. **Feeding (090 E1, option b):**
   - In `docs/design/ring-and-growth.md` 2a, replace the same-rarity sell check with the real guard: copies come from eggs (100 coins, +15% an egg, element pick only), so collecting copies of one species costs far more than the rarity step is worth. Add the numbers.
   - Fix the loop test's comment to match.
   - Add a test that, at the cheapest legal inputs (commons from eggs at the current price curve), the coins spent on eggs for a common → legendary climb are more than the legendary's sell value plus the commons it used up. Read the numbers from `CONFIG`.
4. **Feeding tests (090 F5):**
   - One hybrid fed into another of the same species works.
   - A base creature with the same element, body and class as a hybrid is refused.
5. **Words:**
   - README (the Ring paragraph and the `CONFIG.battle` row): 40 → 25.
   - GLOSSARY "Bar tap": at most 25.
   - Design section 4: "never past 50 an action" → 35. Section 9 table: 25.
6. **Re-measure:** re-run report 089's win-rate table at cap 25 with its script. The report should show no taps 46%, 4 taps 63% and 4 taps with a charge about 74%. If the numbers come out different, report them and don't tune anything.

## Done when
- The new and updated tests pass, `bash tools/check.sh` gives `CHECK: OK`, and `dist/` is rebuilt.
- The report has the win-rate table and the charge test loop counts.

## Out of scope
- Any other `CONFIG` value.
- Charge tier pricing (×3/×5/×10 differ only in taps saved; that's Build C).
- Report 089 E2 and 090 F4: keep the simple handling.
- The save format (schema 11 stays).
- `computeChild()`, `fusionOdds()`.
- Any push, PR, merge or deploy.

## Read first
- `CLAUDE.md`
- `_reports/2026-12-09-090-review-brief-067.md`
- `_reports/2026-12-09-089-brief-069.md` (E1 and the win-rate script)
- `docs/design/ring-and-growth.md` 2a, 4, 9
- `js/feeding.js`
- `tests/run.mjs` around 5280-5600

## Housekeeping
- Branch `feat/build-b`. Commit, don't push.
- Report in `_reports/` with the next free number on any branch (check `git log --all --name-only -- _reports`). Sections: Done, Blocked, Needs Eugene, Playbook, Production deploys: 0.
- Mark this brief done and update `NOTES.md`. One session on this folder at a time.
