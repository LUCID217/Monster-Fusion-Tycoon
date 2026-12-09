# 067: Build B: tap-to-fill energy and feeding duplicates

**Status:** done (report 087, 2026-12-09)
**Written:** 2026-12-09 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Build B from the Ring and growth design (`docs/design/ring-and-growth.md` sections 2a, 4, 8, 9 and 10; report 073). Eugene's calls, 2026-12-07: **E2 A** (duplicates of the same species, fed in and used up, move a creature one rarity step, 2/3/4/5 a step, as far as legendary; mythic stays fusion-only; refused at the sell floor) and **E6 A** (×3/×5/×10 tap multipliers are one-fight charges bought with essence 5/12/30; taps count up to 4 an action and 40 energy an action; the fighter's builders give 10 on their own, the rival keeps 25). Medium risk: the fight replay (ADR 0009) and the economy.

## Do
0. **Check the save first.** Brief 058 shipped schema 11 meant to carry every field for builds A to C (design section 3). Confirm `copies` on each creature, `S.items.tapX3/tapX5/tapX10` and `S.battle.active.boost` exist and migrate. If any is missing, **stop and report**: this brief must not bump the save schema.
1. **Tap-to-fill energy** (design section 4, numbers from section 9 into `CONFIG`, none hard-coded):
   - `battle.moves.<builder>.gain` 10 for the fighter; `battle.rivalBuilderGain` 25 for the rival (the rival never taps).
   - Tapping the energy bar during the fighter's action adds `battle.tap.energy` 4 × the sealed multiplier; only the first `battle.tap.perActionCap` 4 taps of an action count, and taps add at most `battle.tap.energyCapPerAction` 40 an action.
   - Tap counts are recorded per fighter action next to the specials (`b.taps`), e.g. `charge: { 3: 4, 4: 2 }`. `finishSpar()` re-simulates from seed + taps + charges; the multiplier comes only from `S.battle.active.boost`, never from the UI. `battle.js` stays pure.
   - A clear tap target on the energy bar (big enough for a thumb), a small "+N" pop per counted tap, and nothing when a tap doesn't count.
2. **Tap charges:** `shop.tapCharges` ×3 5 essence, ×5 12, ×10 30. Bought **in the Ring, before a fight** (the Meadow store arrives in Build C; move the buy button there then). One charge may be chosen per fight; it is sealed into `S.battle.active.boost` at `beginSpar()` and used up then, win or lose. Walking away from a fight doesn't refund it.
3. **Feeding duplicates** (design 2a): from a creature's window, "Feed a duplicate" lists owned creatures of the same species key (`speciesSignature()`), not rarer than the target and not in a fight or a pending fusion. Per step: `rarityUp.copiesPerStep` common 2, uncommon 3, rare 4, epic 5; the fed creature is removed, `copies` +1, and when `copies` reaches the step count: rarity +1, each stored stat +8, traits re-rolled from the same seed at the new rarity, `copies` back to 0, Dex best specimen updated (no discovery bounty), `counters.feeds` +1. 25% of the fed creature's `xpTotal` goes to the XP pool. Max `rarityUp.maxRarity` legendary.
   - **Refused at or below the sell floor** (`mercyMinCreatures`), exactly like selling.
   - The dialog shows the new rarity's upkeep before confirming ("a legendary bills 14/s outside a Meadow").
4. **Cinder's Ring tour** (`js/ui_tutorial.js`): change the energy wording to "tap the bar to fill it" in all 5 languages (ID and FIL marked as drafts for a native check).
5. **Tests:**
   - Replay (ADR 0009): the same seed + specials + taps + charge gives the same fight; UI-shown multiplier ignored; taps past the caps change nothing.
   - Auto-clicker: 20 taps in one action = 4 counted, never more than 40 energy.
   - Charges: bought only when essence covers it, used up at `beginSpar()`, never refunded by walking away.
   - Feeding: each step count, legendary cap, mythic never reached by feeding, sell-floor refusal, trait re-roll deterministic, no discovery bounty, refund 25% to the pool, a fed creature in a fight or pending fusion can't be chosen.
   - The loop checks in design section 8 (no coins from feeding; free-egg loop closed).
6. **Small leftover:** the comment on `sortBy` in `js/ui_den.js` should list `level`.
7. Rebuild `dist/`, screenshot the Ring (with a charge) and the feed dialog at 390×844, no console errors.

## Done when
All tests above pass, `bash tools/check.sh` passes, the save schema is still 11, and the report has the screenshots.

## Out of scope
Trainers, habitat stores, fixtures, XP pool spending (Build C). Any change to `computeChild()` or `fusionOdds()` (frozen, ADR 0013). Save schema bumps. The clip tool. No push, no PR, no deploy.

## Read first
`CLAUDE.md`, `docs/design/ring-and-growth.md` (2a, 4, 8, 9, 10), report 073, ADR 0009, ADR 0013, `js/battle.js`, `js/sparring.js`, `js/ui_battle.js`.

## Housekeeping
Branch `feat/build-b` from `chore/steady-tests-2`. One session on this folder at a time. Commit; don't push. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, Production deploys: 0). Mark this brief done; update `NOTES.md`. A different, fresh session reviews it next (`ets-code-review`).
