# NOTES: Monster Fusion Tycoon

The living state of the project. `README.md` is the design reference; this file is what the last run did and what's outstanding. Each run updates it.

## State (2026-11-27)
- 5/5/5 restructure done, save schema v5 with v4→v5 migration, lineage ledger, shop, objectives, share strings (MFT2, MFT1 legacy import).
- `node tests/run.mjs`: 7 groups green (smoke, fusion rules, migration, share strings, balance guards, 60-fusion playtest, dist over file://).
- Agent kit added: `GLOSSARY.md`, `CODING_STANDARDS.md`, `REVIEW.md`, `docs/adr/`, `_briefs/`, `_reports/`, `tools/check.sh`, `.claude/settings.json`.

## Open questions
- Moving the game out of the Solar Surfer repo into its own repo (Eugene raised it 27 Nov). `.claude/settings.json` only takes effect when Claude Code is opened with this folder as the project.

## Review
(The fresh review in brief 001 writes its findings to `_reports/`; summarise accepted changes here.)

## Interpretations
(Rules the README left unclear, and how the code reads them.)

## Known bugs

## Ideas
- Barcode-scan creature hatching paired with NFC sticker collectibles (brand/affiliate play). Not scheduled.
- Hidden secret recipes after the 125 base species (shown as ??? dex slots).
- A reusable creature-spec skill, made after speccing one creature together.
