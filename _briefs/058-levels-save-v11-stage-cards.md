# 058: Ring and growth, build A: levels, save v11 and the Dex stage cards

**Status:** done (2026-12-08, report `_reports/2026-12-08-080-brief-058.md`, branch `feat/levels-v11`)
**Written:** 2026-12-08 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED (the overnight queue prompt counts).

## Goal
Build A from the Ring and growth design (`docs/design/ring-and-growth.md`, section 10): creatures level 1-15 by sparring, the level sets the stage (baby, kid, teen), cards show "Lv · rarity", the Dex shows growth-stage cards, and save schema 11 carries **every** field the whole design needs, so builds B and C need no further save change.

## Eugene's calls (chat, 2026-12-08)
Chat recommended option A on all of report 073's decisions; Eugene: "I agree with the findings and have nothing to add right now." So, as the design's options A:
- **E1 (save v11, signed off):** existing creatures start at the level that keeps today's picture: tier 1-3 → level 1, tier 4-6 → level 6, tier 7+ → level 11, with no XP or relics paid for those levels.
- **E3:** a fused child starts at level 1; 25% of the parents' lifetime XP goes to the XP pool (the pool only fills from refunds until build C).
- **E4:** cards show "Lv 7 · rare"; tier stays as data (fusion cost, time, the tier-12 stop) and shows as "Fusion depth 3" in the creature window, the den and the lineage tree.
- **E5:** baby 1-5, kid 6-10, teen 11-15.
- **E7:** hybrids keep their one picture at every level; their Dex window shows it once with stage chips (baby ✓, kid 🔒, teen 🔒). Base species get the blacked-out kid and teen cards ("Level up by sparring to find out").

## Do
Follow the design (sections 2b, 2c, 3, 7, 9 and 10, "Brief A"). In particular:
1. **Guard first.** Check that brief 056's newer-save guard is on this branch. If it isn't, stop: this brief is blocked.
2. **Schema 11:** every field in design section 3, the 10 → 11 step, a backup before it, and the E1 starting levels. The 9 → 10 step and `computeChild()` / `fusionOdds()` stay frozen (ADR 0013): no level, boost or fixture is read inside them.
3. **Levels:** level, XP and `stageOf()` from level; the growth multiplier where stats are read (fusion still reads stored stats); fight XP with the daily count; the fused child at level 1 with the 25% refund to the pool.
4. **Display:** cards "Lv · rarity"; fusion depth in the creature window, den and lineage tree; Dex stage cards with `bestLevel` (E7 for hybrids); the teen milestone ladder from the design.
5. **Tuning numbers** come from design section 9 as `CONFIG` keys (named here on purpose); list each in the report.
6. **Tests:** the migration on the frozen v10 fixture, a save with a pending fusion, a creature in each tier band, a newer-version (v99) save left untouched, a reload changing nothing; the stage from level at 5/6 and 10/11; XP and the daily count; the fused child's level and refund; the Dex stage cards; the shipped-bundle save test (brief 051) extended to 10 → 11.
7. Screenshots at 390px: a card, the creature window, a base Dex card set, a hybrid Dex window, in the report folder.

## Done when
Every test above passes and fails with its part undone (mutation list in the report), the shipped-bundle test runs the 10 → 11 step, and `bash tools/check.sh` passes.

## Out of scope
- Build B (tap energy, duplicates) and build C (trainers, habitat stores, XP pool spending): no code for them beyond the v11 fields.
- New art or prompt files. Brief 047.
- No push, no PR, no deploy.

## Read first
`CLAUDE.md`, `GLOSSARY.md`, `docs/design/ring-and-growth.md` (all), `_reports/2026-12-07-073-ring-and-growth-design.md`, `docs/adr/0004-saves-never-break.md`, `docs/adr/0009-*`, `docs/adr/0013-hybrid-species-dex-key.md`, `js/save.js`, `js/state.js`, `js/creature.js`, `js/sparring.js`, `js/battle.js`, `js/fusion.js`, `js/dex.js`, `js/objectives.js`, `js/ui_dex.js`, `js/art_creatures.js` (stage lookup), the brief 046 and 051 tests in `tests/run.mjs`.

## Housekeeping
Branch `feat/levels-v11`, made from `chore/after-046` after brief 057. Commit; don't push. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the milestone line.
