# 047: Creature cards: 2D art with a faux 3D card look

**Status:** done (brief 090, report 110, 2026-12-11)
**Written:** 2026-12-06 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Creatures show as flat images, and Eugene finds the screen a bit drab. Present them as collectible playing cards: the existing 2D art inside a frame with name, class, stats and a short blurb, and a faux 3D feel from tilt, parallax and light. No new art. Eugene's idea (chat, 6 Dec 2026): test it on one or two creatures first, and roll it out across the catalogue only if it's a big feel upgrade.

## Part A: prototype on two creatures (stop after the report)
1. A card component behind the dev flag only, used in the creature window for two creatures: the Griffkit Brute (hybrid) and one common base creature.
2. **Layout:** name and class at the top; the art in a window; power, charm and vitality as small bars; a one-line blurb at the bottom. The frame and background come from the element colours, and rarity shows on the edge (plain for common, foil shimmer for rare and above, using `CONFIG.rarity.colors`). It must be ETS's own design: no Pokémon or Yu-Gi-Oh layout, symbols or trade dress.
3. **Faux 3D, all 2D:**
   - the card tilts in perspective following finger drag or mouse position, and springs back on release;
   - the creature sits on its own layer and moves slightly against the frame (parallax);
   - a glare sweeps with the tilt, and rare cards get a foil sheen in their element colour;
   - a thin edge and a shadow move with the tilt.
   Use only `transform` and `opacity` for anything animated, with no blur, backdrop-filter or per-frame layout. The tilt and sheen are off under `prefers-reduced-motion`, and the card works with keyboard and touch.
4. **Blurbs from data**, with no hand-writing in this part: a template from element + body + class (hybrids: family + class), e.g. "A stone-shelled guardian that never leaves its post". The word lists go in CONFIG or a data file, not in the code.
5. Measure on the phone profile (390×844, CPU 4×): frame times while tilting, and that opening the window isn't slower than now.
6. Screenshots at 390×844 (both creatures, flat and tilted), plus a short screen recording or GIF of the tilt, for Eugene and Danni.
7. Report, then **stop**. Needs Eugene: does it feel like a real upgrade, what to change, and where it should go (creature window, hatch reveal, Dex window; the small habitat cards probably stay plain).

## Part B: rollout (only from a new prompt that says CONFIRMED Part B)
Roll out to the places Eugene picks, for every creature (base, hybrid and all growth stages), with the tweaks he asked for. Tests: a card renders for every species, the tick test still makes 0 art nodes, reduced motion turns the tilt off, and nothing else in the creature window changes. Hand-written blurbs for hybrid families or legendaries only if Eugene asks.

## Done when
Part A: screenshots, the recording, the measurements and the report, with the game unchanged for players. Part B: the tests above pass and `bash tools/check.sh` passes.

## Out of scope
New art, balance or stat changes, save changes, the island menu (brief 033), any push to main or production deploy.

## Read first
`js/ui.js` (`mountArt` and the creature window), `js/ui_collection.js`, `js/ui_hatch.js`, `css/style.css`, `js/config.js` (rarity colours, elements, classes, `HYBRID_FAMILY_NAMES`), GLOSSARY.md, report 049's notes on expensive card effects.

## Housekeeping
Start **after brief 046 (storybook Dex) is merged**, on a new branch `feat/creature-cards` from `main`, so it doesn't collide with the Dex work. Run **one session in this folder at a time**. Commit only; push the branch only when Eugene wants a preview, never main. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done after Part B; update `NOTES.md`.
