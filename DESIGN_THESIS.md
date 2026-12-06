# Monster Fusion Tycoon: design thesis

The same playbook as Stop the Spuds. The full method is in `..\_playbook\PLAYBOOK.md`; this file is how it applies to MFT.

**The thesis:** agents do the building, files do the remembering, `tools/check.sh` decides when work is done, a fresh agent reviews it, and Eugene makes only the calls that are hard to undo.

## The game
Fusion/breeding creature tycoon. Own IP, no Cinderwrought tie-in. Vanilla JS modules in `js/`, bundled into one HTML file (`dist/monster-fusion-tycoon.html`). Code moves to GitHub `LUCID217/Monster-Fusion-Tycoon` (out of the Solar Surfer repo, history kept).

## Where it fits
Teaches running a big network of art assets that have to combine coherently, and the first Grok art pipeline.

## How the playbook applies
- **Locked design (ADR):** 5 elements (Ember → Stone → Frost → Tide → Grove, each feeds the next, overcomes the one two ahead) × 5 body types (Beast, Pouncer, Avian, Crawler, Construct; Pouncer replaced Wyrm on 2026-12-04) × 5 classes (Brute, Guardian, Tender, Seer, Trickster) = 125 base species, plus 250 hybrid species for creatures fused from two different bodies (375 in the Dex, ADR 0013). Feels limitless without being limitless. Secret recipes come later, on top.
- **Data, not hard-coding:** every tuning number in `CONFIG`; element, type and class lists from `ELEMENT_CYCLE`, `TYPE_KEYS`, `CLASS_KEYS`.
- **Fair and deterministic:** fusion is sealed when Fuse is pressed (seeded `rng.js`, `childSeed`). The den preview and the roll both use `fusionOdds()`. No `Math.random()` in game logic.
- **Saves never break:** any save change bumps the schema version and adds a migration plus a test. The lineage ledger is append-only. One-way door: Eugene signs off.
- **The check:** rebuild the bundle (fail if stale), then run the Playwright suite (smoke, fusion rules, migration, share strings, balance guards, playtest, dist over file://).
- **Art pipeline:** vinyl-toy style, 2D layered parts (bodies × element palettes × class gear), thick outlines, flat/2-tone shading. Grok (testing ChatGPT too) → `_art/inbox/` → drafts + `review.md` → Eugene approves → live art. The 5 vinyl bases exist (`Anchor Art/`); the class gear pieces are next. The game must stay playable if art never loads.
- **Money, odds and saves hide the worst bugs.**

## Status (28 Nov 2026)
Moved to its own repo (`LUCID217/Monster-Fusion-Tycoon`, `main`, history kept) with the kit and brief 001 (fresh review) done; copied into this folder. The review found the free-egg coin farm, wrong den odds, forgeable share strings and a blank screen on a corrupt save. Waiting on Eugene: which fixes to brief (suggested: coin farm, den odds, corrupt save), and a design call on share-string forging.
