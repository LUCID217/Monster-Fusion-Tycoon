# 006: Sparring Ring (battle mode, first slice)

**Status:** open, **not started**. Idea from Eugene in chat, 28 Nov 2026: "it's great but a little flat". Parked for another day. Eugene answered 4 of the 5 open questions the same day (see Decisions). **Plan first:** before building, the agent writes the plan (CLAUDE.md workflow step 2) and gets Eugene's OK on rewards.

## Decisions (Eugene, 28 Nov 2026)
1. **Auto-battle with special taps.** Not full manual turns.
2. **1v1.** One creature against one opponent.
3. **Rewards: undecided.** Proposed default (to confirm in the plan): coins and essence per win, a daily cap on rewarded wins, and losing costs nothing.
4. **A creature stops earning in its habitat while it's in a battle.**
5. **Moves and energy show on creature cards outside the ring** (e.g. a moves panel in the creature detail view).

## Goal
Give keepers something to *do* with what they breed. Add a light battle mode where your creatures fight AI opponents, so stats, element, class, rarity and traits matter beyond coins per second. Each creature gets **4 moves** and an **energy bar**. It must feel like its own game, not a Pokémon clone.

## Design (proposed; confirm with Eugene)
- **Format:** a Sparring Ring tab or screen. Pick one of your creatures and fight one AI opponent (1v1, decided). **Auto-battle with player taps:** basic moves fire automatically and the player taps to fire a special when energy allows. It plays one-handed and fits the idle game. Full manual turns can come later.
- **Energy bar:** each creature has energy (0 to max). Cheap moves build energy, big moves spend it, so every special is a decision.
- **4 moves per creature, from what it already is:**
  - 2 **class** moves = its role:
    - Brute: heavy hit, armour break
    - Guardian: shield, taunt
    - Tender: heal, cleanse
    - Seer: weaken, foresight (dodge the next big hit)
    - Trickster: energy drain, swap
  - 2 **element** moves: a basic builder and a special spender in its element.
  - That's 5 × 2 class moves + 5 × 2 element moves = **20 moves in total**: small, learnable, and balanceable.
- **Element matchups** reuse the existing cycle in `config.js`. An element *overcomes* the one two steps ahead and deals bonus damage to it: ember beats frost, stone beats tide, frost beats grove, tide beats ember, grove beats stone. *Feeds* pairs: no ally effect in 1v1 (kept for a later team mode).
- **Stats:** power = damage, vitality = HP, charm = energy gain and crit (exact mapping open). Tier and rarity scale through the existing stats. **Traits** become passives where it makes sense: boons help, burdens hurt. That gives legendaries a real trade-off on the field.
- **Opponents:** AI creatures generated from a seed, scaled to the player's chosen creature. No network.
- **Rewards:** coins and essence per win. Numbers go in `CONFIG.battle`. Rewards must not out-earn habitats or undercut the economy guards (see open questions).
- **Determinism:** a battle is simulated from a seed. The player's taps are inputs, so a replay with the same taps gives the same result. Use seeded `rng.js` only: no `Math.random()`, no async in the simulation (same spirit as hard rule 1).

## Files to read first
README.md (5/5/5, element cycle, stats, traits, economy), `js/config.js`, `js/creature.js`, `js/traits.js`, `js/fusion.js` (for seeded-roll style), `js/ui.js` (dialogs, tabs), `CODING_STANDARDS.md`, `docs/adr/`.

## Likely shape (agent to confirm in the plan)
- `js/battle.js`: pure simulation (two creatures in, seed, tap inputs → event log + result). No DOM.
- `js/ui_battle.js`: the ring screen. It renders the event log with the existing creature art (`generateCreatureArt()`), HP and energy bars, and a special button per creature.
- `CONFIG.battle`: moves, energy costs and gains, damage multipliers, matchup bonus, rewards, cooldowns.
- **Save:** probably a schema v8 for battle stats (wins, streak, daily limit) with a migration and test. Needs Eugene's sign-off (CLAUDE.md).
- New ADR: "battles are seeded and offline".

## Done when
- A keeper can open the Sparring Ring, pick a creature, fight an AI opponent, and win or lose with rewards paid once.
- A creature in battle earns nothing from its habitat for that time (and the UI says so). Its 4 moves and energy show on its card outside the ring.
- Moves come from element + class. Element advantage, energy and traits visibly affect the outcome.
- Tests:
  - the same seed and taps give the same result
  - element advantage applies
  - energy can't go negative or above max
  - rewards are paid once per battle and can't be farmed beyond `CONFIG.battle` limits
  - the existing balance guards still pass
  - 390px with no overflow and zero console errors
- `tools/check.sh` green; report in `_reports/`; README (battle section, CONFIG table, save schema) and NOTES updated.

## Open question for Eugene (answer before building)
- Rewards (decision 3): confirm the proposed default or set the numbers.

## Out of scope
- PvP or any network play. Team battles (2v2, 3v3) come later.
- Battle-only progression (move learning, gear, levels): stats come from breeding as now.
- The **barcode scanner** idea (scan a barcode → deterministic monster from that seed, works offline, needs camera permission with a type-in fallback). Eugene still wants it, but it gets its own brief.
- Hybrid classes and secret recipes (still parked).
