# NOTES: Monster Fusion Tycoon

The living state of the project. `README.md` is the design reference; this file is what the last run did and what's outstanding. Each run updates it.

## State (2026-11-28, branch game-update)
- UI revamp, real vinyl-toy art (assets/ → js/art_assets.js), review fixes N1 (mercy farm + element-egg surcharge in CONFIG), N2 (rarity odds from fusionOdds), N5 (imports view-only), N6 (bad saves start fresh with a backup). 20 test groups green.

## State (2026-11-27)
- 5/5/5 restructure done, save schema v5 with v4→v5 migration, lineage ledger, shop, objectives, share strings (MFT2, MFT1 legacy import).
- `node tests/run.mjs`: 9 groups green (smoke, fusion rules, migration, share strings, balance guards, static hard-rule scan, sealed fusion across reload, 60-fusion playtest, dist over file://).
- Agent kit added: `GLOSSARY.md`, `CODING_STANDARDS.md`, `REVIEW.md`, `docs/adr/`, `_briefs/`, `_reports/`, `tools/check.sh`, `.claude/settings.json`.

## Open questions
- Moved out of the Solar Surfer repo into `LUCID217/Monster-Fusion-Tycoon` on 28 Nov 2026, history kept. Open this repo's folder in Claude Code so `.claude/settings.json` applies.

## Review
- 2026-11-28, report 002 (`_reports/2026-11-28-002-ui-revamp.md`): mobile UI revamp on branch `ui-revamp` (bottom nav, welcome, creatures-first habitats, A+B den, per-element 5×5 dex). UI only. Open: element-egg +50% text vs code (now says same price), README UI text refresh.
- 2026-11-28, brief 001 (`_reports/2026-11-28-001-fresh-review.md`). Fixed: glossary identifiers (`cls`, Exotic = rare+, `generationOf()`), double save on the Save button, share.js/ui_den.js/ui_help.js now read CONFIG, stale comments. Added tests for legendary+ burdens, a static hard-rule scan and a sealed fusion across a reload. check.sh now fails on a stale committed bundle.
- Fixed 2026-11-28 (report 003): N1, N2, N5, N6. Still waiting on Eugene: N3 tuning numbers outside CONFIG, N4 README vs code (trait counts, mutation on same-element pairs), N7 interpretations below, N8 remaining test gaps.

## Interpretations
(Rules the README left unclear, and how the code reads them. Recorded by review 001; Eugene to confirm.)
- New creatures (eggs, radiant eggs, starters) are seeded by `freshSeed()` (Date.now ^ Math.random), so only fusion is sealed. The UI saves straight after each purchase.
- `baseMutationChance` (and the Trickster bonus) applies to every pairing, including same-element pairs. README only mentions mutation for overcomes pairs.
- Body type with rarity and tier fully tied: 50/50 coin flip.
- Seer egg luck counts only Seers placed in a habitat (not the reserve pen).
- Uncommon and rare creatures roll one boon (`CONFIG.traits.countsByRarity`); README says traits are epic+.
- Element-guaranteed eggs cost +50% (`CONFIG.shop.elementEggSurcharge`), confirmed by Eugene 28 Nov.
- Imports are view-only (no adopt), decided by Eugene 28 Nov.

## Known bugs

## Ideas
- Barcode-scan creature hatching paired with NFC sticker collectibles (brand/affiliate play). Not scheduled.
- Hidden secret recipes after the 125 base species (shown as ??? dex slots).
- A reusable creature-spec skill: draft art-pipeline skill proposed 28 Nov; refine after speccing one creature together.
