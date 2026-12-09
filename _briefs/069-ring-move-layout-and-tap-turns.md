# 069: Ring move layout (1-2-3-4) and taps on basic turns only

**Status:** done (report 089, 2026-12-09)
**Written:** 2026-12-09 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Eugene's direction for the Ring, in his words: real-time fights, and "We'll do A for now the player base will inform us if they are not happy with the direction". Option A, as offered to him: the basic move stays automatic, and the fight screen shows the four moves in a fixed order (1 basic, 2 and 3 the class's two moves, 4 the element special). The fix for report 087's E1 came in the same package (option C): energy from tapping the bar counts only on actions where the basic move fires. This brings win rates back toward the design's arithmetic, so charges are the edge.

## Run order
After brief 068's review report is back. Read that report first. Fixing its findings is not part of this brief: if it lists a Critical or High finding in `js/battle.js` or `js/ui_battle.js`, stop and report.

## Do
1. **Taps count only on basic turns** (`js/battle.js`, `stepBattle()`, about lines 276-285). Today tapping fills the bar first, so the taps can pay for this action's special. Change it like this:
   - Decide the move first, from the energy before this action's taps.
   - If the move is the fighter's builder (including a queued special that fizzles and falls back to the builder), apply `tapEnergy(barTaps, b.tapMult)` and record `b.taps.charge[f.actions]` as today.
   - If a special fires, ignore the bar taps for that action and record nothing for it in `taps.charge`.
   - Keep `battle.js` pure. Same seed + taps + boost = same fight (ADR 0009).
   - Update the header comment (lines 3-16) and the `stepBattle` doc comment.
2. **The UI matches the engine** (`js/ui_battle.js`):
   - While a special is queued for the next action, the bar shows taps won't count: dimmed, or the hint reads "Basic turns only".
   - The floating "+energy" numbers don't appear for taps that won't count.
3. **Four buttons in a fixed order** (`js/ui_battle.js`):
   - Order: **1** the element builder, labelled as the basic and lit as the default ("auto"); **2** `classMoves[cls][0]`; **3** `classMoves[cls][1]`; **4** the element special.
   - Today the order is element special, class 0, class 1, and the basic sits only in the moves list above.
   - Tapping the Basic button cancels a queued special. This is UI-only: nothing is recorded in the replay, because a special is recorded only when it fires.
   - The four buttons fit at 390 px wide with the cost shown. Take a screenshot at 390×844.
4. **Words** (English only):
   - The hint under the buttons: tap the bar on basic turns to fill it; tap a move to fire it next; tap Basic to cancel.
   - Cinder's Ring tour wording in `js/ui_tutorial.js`, so it matches.
5. **Tests** (`tests/run.mjs`):
   - Bar taps on an action where a special fires add no energy, and aren't recorded.
   - Bar taps on a builder action still count, with the per-action caps.
   - Replay: same seed, taps and boost give the same fight.
   - A queued special that fizzles still lets that action's taps count.
   - Button order for one creature of each class.
6. **Measure, don't tune.** Re-run report 087's 300 scripted rare fights (no taps; 2 taps; 4 taps; 4 taps + ×5 charge) and put the before/after win rates in the report. **No `CONFIG` value changes.** If the numbers still look off, list a proposal under Needs Eugene.
7. Add one line to section 4 of `docs/design/ring-and-growth.md`: taps count on basic turns only; button order 1-2-3-4 (Eugene, 9 Dec, option A).

## Done when
- The tests above pass, and `bash tools/check.sh` passes (all green).
- The 390×844 screenshot shows four buttons in order.
- The report gives the win-rate table.

## Out of scope
- New moves, new art or new effects.
- Making the basic move manual (option B, not chosen).
- Any `CONFIG` value, save format or schema change: it stays schema 11.
- `computeChild()` and `fusionOdds()`.
- Brief 068's findings.

## Read first
- `CLAUDE.md`
- `docs/adr/0009-*`
- `docs/design/ring-and-growth.md` section 4
- `_reports/2026-12-09-087-brief-067.md` (E1)
- brief 068's report
- `js/battle.js`, `js/ui_battle.js`, `js/ui_tutorial.js`

## Housekeeping
- Branch `feat/build-b`, on top of brief 067. Commit, and don't push. Build B has never shipped, so no fight in a player's save was recorded under the old tap rule.
- Report in `_reports/` with the next free number **on any branch** (check `git log --all --name-only -- _reports`; 087 is already used twice). Sections: Done, Blocked, Needs Eugene, Playbook, Production deploys: 0.
- Mark this brief done and update `NOTES.md`. One session on this folder at a time.
