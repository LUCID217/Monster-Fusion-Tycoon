# 013: Old review cleanup (brief 007: fresh review N3, N4, N7, N8)

Branch `chore/review-cleanup`. Pure refactor plus docs and tests: nothing plays differently and the save schema is unchanged (still v8).

## Done
- **N3: balance numbers moved into CONFIG.** Same values, new homes:
  - Trait effect sizes → `CONFIG.traits.effects`. `traits.js` keeps names, icons and biome locks, and builds each trait's help text from the CONFIG numbers, so the text can't drift from the effect. This also settles the README vs CLAUDE.md question: there is no exception any more.
  - Base stat roll (20 + 0..30 + 8 per rarity) and variant odds (70/22/8) → new `CONFIG.creatures`.
  - Crowding starts at 50% full → `CONFIG.economy.happinessCrowdStartsAt`. Exotic = rare+ → `CONFIG.habitats.exoticMinRarity`. The advisor's "meadow" text now reads `sanctuaryBiomes`.
  - Tick clamp 5 s and offline minimum 5 s → `CONFIG.economy.maxTickGapSeconds` / `offlineMinSeconds`. Broke-toast throttle 60 s → `CONFIG.ui.brokeWarnEveryMs`.
  - Staff unlocks (15 collects, 8 discoveries, 10 fusions) → `CONFIG.shop.staffUnlocks` (labels built from the numbers).
  - Daily objective targets → `CONFIG.objectives.dailyTargets`.
  - Body-type full-tie 50/50 → `CONFIG.fusion.typeTieWeight`.
  - Cinder's farewell gift no longer adds coins from a UI module: `payFarewellGift()` in `state.js` does it (hard rule 4).
  - Already fixed earlier, nothing to do: adopt cost (imports are view-only) and the element-egg surcharge.
- **N4: README now matches the code.** Traits (uncommon and rare roll one boon, epic+ get boons and burdens), mutation (the 4% base chance applies to same-element pairs too), the full-tie coin flip, element eggs (+50%), Auto-place, den sort/filter, and the CONFIG table (new keys listed). Art outline: the shipped art already maps its darkest tone to plum #2A2238; only the procedural fallback uses each element's dark tone. README now says so. Glossary updated to match.
- **N8: test gaps filled** (4 new groups):
  - Static scan: no numeric literals in the 13 logic modules except 0/1/2/100/1000 and a short, commented allowlist of structural ones (base-36 ids, base64 padding, a fair coin flip). Also checks every trait reads its numbers from CONFIG and pins two help texts.
  - Radiant eggs locked at 14 fusions, unlocked and buyable at exactly 15.
  - Every rarity in a meadow: zero upkeep, rare+ earn exactly the sanctuary fraction, commons/uncommons aren't cut.
  - 390px: creature detail modal, a 4-generation lineage tree with every generation open, and the den preview with two parents picked.
  - The `NODE_PATH` note was already in CLAUDE.md.
- **Behaviour check:** a fingerprint of 18,000 base creatures (stats, type, class, traits, variant), 3,000 fusions (odds and child) and the full staff and trait tables is identical before and after.
- `tools/check.sh`: 37 groups green (33 before).

## Blocked
- Nothing.

## Needs Eugene (N7: please confirm or change each)
These are how the code reads rules the README left open. Nothing here changes until you answer. Any "change it" becomes a small balance task of its own.
1. **New creatures aren't sealed.** Eggs, radiant eggs and starters get a fresh random seed when bought, not a sealed one like fusion. The game saves straight after each purchase, so reloading to re-roll an egg doesn't work in practice.
2. **Same-element fusions can still mutate.** The 4% base mutation chance, plus 8% per Trickster parent, applies to every pairing, including two parents of the same element.
3. **A full tie picks body type 50/50.** When parents have the same rarity and tier but different body types, it's a coin flip.
4. **Seer egg luck only counts Seers on exhibit.** Seers in the reserve pen don't improve egg odds.
5. **Uncommon and rare creatures get one boon.** The old README said only epic+ had traits.
6. **Two-tone accent when the element mutates.** If a legendary/mythic child's element is neither parent's, parent A's (the den's first slot) element becomes the accent.

Already confirmed by you, listed for completeness: element eggs cost +50%; imports are view-only.
