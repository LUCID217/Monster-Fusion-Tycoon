# 073: The Ring feels live (Option A)

**Status:** done (report 095, 2026-12-10)
**Written:** 2026-12-10 by Claude (chat), from audit report 093 Part 3. Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Eugene's answer to report 093 E1-E8 (10 Dec):** "Yes". E8 was the balance change in step 5. Option A stays: the basic move is automatic (Eugene, 9 Dec: "We'll do A for now the player base will inform us if they are not happy with the direction").

## Goal
Today a fight is an auto battle with a charge meter:
- doing nothing wins 41%
- pressing only button 4 wins 85%
- the four class buttons do worse than not playing
- the on-screen tip teaches a losing line

Make every press show at once and make the class buttons real decisions, with no save change and the sealed result and replay intact.

## Do
1. **The bar fills the instant you tap** (`js/ui_battle.js`). The counted energy and the "+N" show on the tap, not at the next step. What counts is unchanged (basic turns only, cap `CONFIG.battle.tap.energyCapPerAction`).
2. **A queued special fires at once on your next turn.** Shorten the wait in the UI step timer so the special lands within a beat of your turn starting. The order of actions, the sealed result and the replay don't change. A test proves the replay of a recorded fight is identical before and after.
3. **Hit feedback**, from events the engine already emits:
   - a shake on the creature that's hit
   - a flash on a critical
   - a floating damage or heal number
   - a short "miss" or "blocked" when nothing lands

   CSS and `ui_battle.js` only, at 390 px, and still smooth on the tick.
4. **Fix the tip** (`js/ui_battle.js:288`) so it teaches the best line after step 5. Cinder's Ring tour wording should match it.
5. **Counter-moves (E8, balance).** The rival signals its big move one step ahead with a clear marker on its card ("Winding up: <move>"). The class moves become answers to it:
   - Guardian **Bulwark**: blocks most of the signalled hit.
   - Brute heavy slam: breaks the wind-up if it lands first.
   - Seer foresight: reveals the next two rival moves and dodges the signalled one.
   - Tender cleanse: removes the effect the signalled move would leave.
   - Trickster drain: steals the energy the wind-up needs, so it fizzles.
   - The element special stays strong, but is no longer the only right answer.

   All numbers go in `CONFIG.battle`, with none in code. A rival only signals when it has the energy to use the move.

   **Win-rate targets** (4,000 simulated fights per line, commons at level 1, using report 093's simulation script, extended):
   - Doing nothing: 38-46% (today 41%).
   - Pressing only button 4: no more than 65%.
   - Answering signals with the right class move plus taps: at least 75%, and at least 10 points above "only button 4".
   - Each class: its button used on signals beats doing nothing by at least 10 points.
   - Taps alone stay roughly neutral (within ±5 of doing nothing).

   If the targets can't all be met after two rounds of tuning, report the closest set and stop. Don't keep tuning.
6. **Tests:**
   - The signal appears only when the rival can afford the move.
   - Each class answer does what step 5 says.
   - The win-rate table above becomes a test with bands, reading `CONFIG`.
   - Update the Ring tour steps and Ring tests that depend on the old tip or timing.

## Done when
- The table from step 5 is in the report, with each line's result against its target.
- The replay-identical test and the new tests pass.
- `bash tools/check.sh` gives `CHECK: OK`.
- `dist/` is rebuilt.
- There are screenshots at 390 px of a signal, a counter landing and the damage numbers.

## Out of scope
- Option B (manual basic move).
- Charge tiers ×3/×5/×10 (economy brief).
- Rewards, essence or any non-battle `CONFIG` value.
- The save format (schema 11 stays).
- `computeChild()`, `fusionOdds()`, sparring rewards.
- Any push, merge, PR or deploy.

## Read first
- `CLAUDE.md`
- Report 093 Part 3 (`git show origin/audit/2026-12-10:_reports/2026-12-10-093-high-level-audit.md`)
- `docs/design/ring-and-growth.md` (Ring sections)
- `js/battle.js`, `js/ui_battle.js`, `js/sparring.js`, `js/config.js` (`battle`)
- `_reports/2026-12-09-089-brief-069/winrates_069.mjs`
- `tests/run.mjs` (the Ring tests)

## Housekeeping
- Branch `feat/taps-and-ring`, on top of 072. Commit; don't push.
- Report with the next free number. Sections: Done, Blocked, Needs Eugene (yes/no with a recommendation), Playbook, Production deploys: 0.
- Mark this brief done; update `NOTES.md` and the CLAUDE.md milestone line.
