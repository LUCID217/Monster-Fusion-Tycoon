# 046: Storybook Dex: base and hybrid pages per element

**Status:** done 2026-12-06. Part A: report 065. Part B: report 066 (Eugene's decisions on report 065 E1 to E5, prompt CONFIRMED Part B). On `feat/storybook-dex`, not pushed. Still to come before a merge: a fresh review of the migration and Eugene's sign-off.
**Written:** 2026-12-06 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Hybrids (the 10 families: Skyhoof, Griffkit, Chimurr, Carapurr, Cogwhisker, Cogwing, Chitterwing, Ironhide, Manticor, Boltbug) have no Dex entries. `speciesSignature` is `element|type|cls`, so a fused hybrid is filed under one parent's pure slot and shown with that species' art and name. The art catalogue already has every hybrid: 10 pairs × 5 classes × 5 elements = 250 (`hybrid_<pair>_<cls>_<element>`), so each element has 25 base + 50 hybrids = 75 species, exactly three 5×5 pages. The Dex becomes 375 species.

Eugene's decisions (chat, 6 Dec 2026):
- Build this after PR #20 is released and before the portal launch (itch.io, CrazyGames).
- Layout: keep the element tabs; each element is a storybook of pages you swipe through. Page 1 is base (body rows × class columns, as now), and pages 2 and 3 are hybrids (5 families × 5 classes each).
- Hybrids already discovered are **rebuilt** from creatures and fusion history, and base slots that only a hybrid filled go back to undiscovered, if the history holds enough to do it. Part A checks that first.

This is a save change (one-way door). It runs in two parts with a stop between them.

## Part A: design and data check (no save changes; stop after the report)
1. **Data check.** Work out whether hybrid discoveries can be rebuilt from what a save holds today: owned creatures (hybrid pair via the lineage ledger, `art.js hybridPairOf`), the lineage ledger itself, and `S.discovered` entries (`name`, `count`, `firstAt`). Answer:
   - Can every past hybrid be identified with its element, pair and class?
   - Which base slots were filled only by hybrids? Can that be told apart from a slot that also had a real base creature? If not certain, say what's lost.
   - Are fused-away creatures (no longer owned) still visible in the ledger?
   Build a seeded test save with: a base discovery, a hybrid that's still owned, a hybrid that was fused away, and a base slot that both a base creature and a hybrid filled. Run your proposed rebuild on it.
2. **Save design proposal** (don't implement it): the hybrid discovery key (e.g. `element|hybrid:<pair>|cls`), the schema bump v9 → v10, the migration steps, the rebuild rule from step 1, what happens to the wrongly filled base slots, and how this interacts with the newer-version and unreadable-save protections (briefs 035/036). Share strings, the lineage ledger and `wyrm` internal keys stay unchanged.
3. **UI prototype** on the branch, behind the dev flag only, with no save writes: per element, a page strip with swipe (touch and mouse drag), arrow buttons and keyboard arrows, page dots, and a page title (Base / Hybrids I / Hybrids II). Hybrid pages: rows = families, columns = classes, using the 128px hybrid thumbnails, the loading shape while loading, "?" for undiscovered. Header count "x / 375". Tapping a found hybrid opens its creature window with the hybrid art and name.
4. **Screenshots for Eugene and Danni** at 390×844: page 1, 2 and 3 of one element with a mix of found and undiscovered cells, plus one creature window for a hybrid.
5. List every place that assumes 125 (header, objectives, tutorial text, share, tests, docs) and how each changes.
6. Report, then **stop**. Needs Eugene: approve the screenshots and the save design.

## Part B: build (only from a new prompt that says CONFIRMED Part B)
1. Implement the save design exactly as Eugene approved it: schema v10, migration, a hybrid discovery recorded at hatch and fusion time, and the rebuild for existing saves. Back up the save (timestamped backup, brief 036 rules) before migrating.
2. Turn the storybook Dex on for everyone; remove the dev flag gate.
3. Update every "125" from Part A step 5, the GLOSSARY (base species, hybrid species, Dex page), the README design section, and an ADR for the hybrid discovery key.
4. Tests (each must fail before its change):
   - Migration: the Part A test save gives exactly the expected base and hybrid discoveries; a v9 save with no hybrids is unchanged except the version; the migration is idempotent; a newer-version save is still never touched.
   - A fresh fusion that makes a Skyhoof Guardian fills the hybrid slot, not a base slot.
   - The Dex shows 3 pages per element, swipe/arrows/keys change the page, and the count reads x / 375.
   - The existing save, share and lineage tests stay green, with none weakened.
5. Rebuild `dist/`.

## Done when
Part A: report with the data answer, the save design, the screenshots and the "125" list, with no save code changed. Part B: all tests above pass and `bash tools/check.sh` passes.

## Out of scope
New art, renaming families, balance, the island menu (brief 033), any push to main or production deploy.

## Read first
`js/ui_collection.js`, `js/creature.js` (`speciesSignature`, `speciesName`, `pairOfTypes`, hybrid names), `js/fusion.js` (discovery recording around line 295), `js/lineage.js`, `js/art.js` (`hybridPairOf`), `js/art_creatures.js` (hybrid keys), `js/save.js` and its migrations, `js/state.js`, `js/config.js` (`HYBRID_FAMILY_NAMES`), GLOSSARY.md, ADR 0004 and ADR 0010.

## Housekeeping
New branch `feat/storybook-dex` from `main` **after PR #20 is merged**. Commit only; push the branch only when Eugene wants a preview, never main. Save changes are one-way: Eugene signs off Part B's migration before merge, after a fresh review. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done after Part B; update `NOTES.md`.
