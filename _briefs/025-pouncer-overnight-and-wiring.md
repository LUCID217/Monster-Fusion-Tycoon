# 025: Remove Wyrm from the game, Pouncer overnight batch, wire new art into the game

**Status:** done (2026-12-04, see report `_reports/2026-12-04-039-pouncer-overnight-wiring.md`; 038 was taken by brief 024)

**Written:** 2026-12-04 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Eugene's decisions (2026-12-04 evening):**
- The only players are Eugene and his wife.
- Remove the Wyrms from the game, and keep their art archived for reference.
- Batch-generate the cats tonight and get the art into the game so testing can start tomorrow.
- The species swaps after the t01 test are accepted (chat's recommendation).

**Order:**
1. Do part A first (code).
2. Then start part B in the background on the GPU (a long run).
3. Do part C while B runs.
4. Finish with part D once B is done.

Commit on `claude/project-thread-nejp24` after each part, and don't push or deploy. Run tools/check.sh green before every commit. The game key stays `wyrm` (ADR 0010).

## A. Remove Wyrm from the game (code)
1. **No new Wyrm/Pouncer creatures:**
   - Remove the `wyrm` body from hatch pools, eggs, the shop, fusion results, objectives, and any tutorial or help step that produces or names it.
   - Do it with one switch (e.g. `BODY_ENABLED.wyrm = false` in js/config.js), so part D can turn it back on.
2. **Existing saves:**
   - No save migration, and leave the save version at 9.
   - Any `wyrm` creature already in a save loads fine and draws a neutral placeholder (a grey silhouette with a "?"), never snake art.
   - Note in the report that Eugene can simply reset the two test saves if he prefers.
3. **Archive the game's snake art (move, don't delete):**
   - Move `assets/bodies/body_wyrm.png`, `assets/designs/design_wyrm_*.png` and `assets/markings/marks_wyrm_*.png` into `_archive/wyrm/game_assets/` (keep the folder names).
   - Copy the snake-drawing code from `js/art.js` into `_archive/wyrm/game_assets/art_wyrm_fallback.js`, then replace it in the game with the placeholder.
   - Regenerate `js/art_assets.js`.
4. Update `_archive/wyrm/README.md`, and add one line to ADR 0010 about the switch.

## B. Pouncer overnight chain (GPU, background)
Prompt files are in `_prompts/pouncer/` and `_prompts/hybrid/hybrid_*pouncer*`. Use `review_ops.py` and the brief 015 auto-pick method (CLIP best of 4 seeds, then the style pass, then the 14px outline). Use these revisions and nothing else:
1. **Babies:**
   - `brute` r01, `tender` r01 and `trickster` r01 already have chat's pick in their `review.pick` (8888, 8888, 4444). Run only the style pass on those seeds from the brief 023 test runs.
   - `guardian` r02 and `seer` r02: design pass, auto-pick, then style.
2. **Kids** r01 ×5. The ref is each new baby raw.
3. **Teens** r01 ×25. The ref is each new kid raw (the weight and greyscale settings are in each file).
4. **Colour swaps** for the babies and kids to Stone, Frost, Tide and Grove, the same as brief 015.
5. **Hybrids** r01 ×20 (`hybrid_avian_pouncer_*`, `hybrid_pouncer_beast_*`, `hybrid_pouncer_crawler_*`, `hybrid_pouncer_construct_*`), once the 5 Pouncer Ember teens exist. Their colour swaps follow, the same as the other hybrids.
6. Everything goes to `_final_art/_provisional/creatures/pouncer/` (and `.../hybrid/` for hybrids) as `<code>.png` + `<code>_raw.png`. Add rows to the provisional INDEX.
7. **Sheets** (in `_REVIEW_SHEETS/`). Every sheet shows all 4 seeds with the pick outlined plus a 64px preview, so chat can re-pick in the morning:
   - `00_pouncer_overview.png`
   - `pouncer_babies.png`, `pouncer_kids.png`
   - `pouncer_<class>_teens.png` ×5
   - `pouncer_colour_swaps.png`
   - `hybrid_avian_pouncer.png`, `hybrid_pouncer_beast.png`, `hybrid_pouncer_crawler.png`, `hybrid_pouncer_construct.png`
8. **Brief 009 text:**
   - Update the species on items 83 (smilodon sabre-toothed cat), 86 (Scottish wildcat), 99 (Siamese cat), 102 (Sphynx cat) and 103 (panther).
   - Replace the "concept being rewritten" notes on the 20 Pouncer hybrids with each file's concept: winged cat / horned cat beast / shell-backed cat with antennae / clockwork cat.
   - Tick nothing.

## C. Wire the new art into the game (while B runs)
The game still draws one older design per body and class (`assets/designs/`, `assets/markings/`, `js/art_assets.js`). The new art is one image per creature: `_final_art/creatures/<body>/<code>.png` (approved) and `_final_art/_provisional/creatures/<body>/<code>.png` (not reviewed yet).
1. **Investigate first.** Write down in the report how the game picks and composes art today (body, design, markings, FX, gear, element tint) and how creature level maps to stage.
2. **Map each creature to its own image:**
   - **Stage:** baby for levels 1–5, kid for 5–10, teen for 10–15, per brief 009's section headers. If the game's level boundaries differ, use the game's and report the difference.
   - **Element:** teens have their own image per element. Babies, kids, Construct teens and hybrids use the colour-swap image for non-Ember elements (from `_final_art/_provisional/swaps/` or the final equivalent).
   - **Fused hybrids** use the matching hybrid image.
   - **`pouncer_*` art** maps onto the `wyrm` key (ADR 0010).
3. **Sources:**
   - Approved art (`_final_art/creatures/`) comes first.
   - Provisional art is the fallback **for this test build only**. Add a config flag `ART_ALLOW_PROVISIONAL = true` and a small "TEST ART" marker in the build so it's obvious.
   - If neither exists, use the old design.
4. **Keep existing behaviour:** element FX, gear and outlines on top must still work. If the new full-colour images conflict with the old element tinting or markings layers, turn those off for creatures that have new art, and say so.
5. **Bundle size:** `art_assets.js` is already 570 KB. If embedding about 400 new images makes it too big, load them as files (lazy, by path) instead of inlining. Choose whichever keeps the game working offline the way it does now, and explain the choice.
6. Add tests: every body/class/element/stage resolves to an image, or to the documented fallback.

## D. Finish (after B)
1. **Turn Pouncer back on** (`BODY_ENABLED.wyrm = true`) only if every Pouncer stage has a provisional image. Otherwise leave it off and list what's missing.
2. Rebuild, then run check.sh and the tests.
3. **Morning report** `_reports/…-038-pouncer-overnight-wiring.md`:
   - part A: the files touched
   - part B: counts, failures, sheet paths, and the 10 lowest CLIP picks
   - part C: how the art is wired, the bundle size, and how to run the test build locally
   - part D: whether Pouncer is enabled
   - anything that needs Eugene

**Don't deploy.** Eugene decides in the morning, after chat reviews the Pouncer sheets.
