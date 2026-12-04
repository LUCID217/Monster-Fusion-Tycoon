# 0010: Pouncer keeps the `wyrm` key

**Date:** 2026-12-04 · **Status:** Accepted (Eugene, option A in report 037)

**Decision:** The Pouncer body type (cats), which replaced Wyrm on 2026-12-04 (brief 023), keeps the internal key `wyrm` in `TYPES`, saves, dex keys (`ember|wyrm|brute`), the lineage ledger and share strings. Only what players see changes: `TYPES.wyrm` is labelled "Pouncer" with the 🐈 icon. Art files keep their `wyrm` names until the Pouncer art is wired in.

**Why:** the key is saved data. Renaming it would mean a schema bump and a migration, and the append-only lineage ledger and other players' old share strings can't be rewritten (ADR 0004). A label change touches no saved data.

**Don't:** rename the `wyrm` key, or add a `pouncer` key next to it, without a new ADR that covers the migration, the ledger and old share strings. In the art pipeline (`_prompts/pouncer/`, `_final_art/creatures/pouncer/`), new art uses `pouncer` codes; when it's wired into the game, it maps onto the `wyrm` key.

**Switch (brief 025, 2026-12-04):** `BODY_ENABLED.wyrm` in `js/config.js` turns the body off without touching the key. While it is off, no new `wyrm` creature is hatched, bought, fused or met as a Ring rival. Saved ones still load and draw a neutral placeholder until Pouncer art exists.
