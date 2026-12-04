# 039: Brief 025, Pouncer overnight batch and new art wired into the game

**Date:** 2026-12-04 · **Branch:** `claude/project-thread-nejp24` (not pushed, not deployed) · Numbered 039 because 038 is brief 024's report.

**Commits:**
- `17ddfd1` prompt files (chat's, as written)
- `d947794` part A
- `bf8c136` B runner
- `87fc417` part C
- `6243cd2` B art
- `3a82338` part D

`tools/check.sh` was green before every commit.

## Summary for the morning
- **Every Pouncer creature has art now.** That's all 35 creatures plus the 20 Pouncer hybrids, with 0 failures. Pouncer is switched **back on**, so you can hatch and fuse cats.
- **The game now draws one picture per creature**, using the new art. A "TEST ART" badge in the top-left corner shows when unreviewed (provisional) art can appear.
- **Nothing is approved and nothing in brief 009 is ticked** (still 70). Chat reviews the sheets.

## Part A: Wyrm out of the game
- **One switch:** `BODY_ENABLED` in `js/config.js`, read through `activeTypeKeys()`.
  - While a body is off, eggs, the shop, starters and Ring rivals pick only the enabled bodies.
  - Fusion odds drop the disabled body inside `fusionOdds()`, so the den preview and the roll still use one source. Wyrm + Beast always gives Beast; two wyrm parents give an even spread.
  - Objectives, the tutorial and help never named a body, so nothing changed there.
  - The dex keeps its 125 slots.
- **Saves:** no migration, still v9. A saved `wyrm` creature loads and plays normally. If it has no Pouncer art, it draws a grey "?" placeholder (`placeholderSVG()`), never a snake.
  - You and your wife can simply reset the two test saves if you'd rather start clean. Old cats would also still show their old stored names from brief 024 (e.g. "Scorchcoil").
- **Archived, moved and not deleted:**
  - `assets/bodies/body_wyrm.png`, `assets/designs/design_wyrm_*` (5) and `assets/markings/marks_wyrm_*` (5) went to `_archive/wyrm/game_assets/`, keeping their folder names.
  - The procedural snake body went to `_archive/wyrm/game_assets/art_wyrm_fallback.js`.
  - `js/art_assets.js` was regenerated and now has no Wyrm art. The 7 eggs and 3 icons in it also changed by a few pixels: the ComfyUI venv's Pillow resamples slightly differently. They look identical.
- **Docs:** `_archive/wyrm/README.md`, one line in ADR 0010, and `assets/README.md`.
- **Files touched:**
  - `js/config.js`, `creature.js`, `battle.js`, `fusion.js`, `art.js`, `art_assets.js`
  - `tools/art/build_game_art.py`, `tests/run.mjs`, `dist/`
  - the archive and docs above

## Part B: Pouncer overnight chain
Runner: `tools/art/brief_025.py` (start or resume with `tools/art/run_025.cmd`). Log: `output/monster-fusion/brief025/console.log`. **Run time: 88 minutes, 0 failed, 0 flags.**

- **Counts:**
  - Babies: 5. Brute 8888, tender 8888 and trickster 4444 are chat's picks, style pass only on the brief 023 seeds. Guardian and seer r02 were auto-picked.
  - Kids r01: 5. Teens r01: 25. Pouncer hybrids r01: 20.
  - Colour swaps: 10 (babies and kids) + 20 (hybrids), × 4 elements, with no orange left over.
  - The provisional INDEX has 55 new rows.
- **Refs:** every pass used only the refs in its prompt file's `ipadapter` block.
  - A check in the runner stops any creature whose refs differ from its file or include Wyrm art.
  - Afterwards, all 55 creatures' design and style manifests were audited: refs, weight, weight type and greyscale match the files exactly, with 0 mismatches.
  - `WYRM_MASTER` and `WYRM_FALLBACK` stay in `overnight_015.py` as archive-only constants. The Wyrm-master fallback was removed from `resolve_refs()`, so no code reads them now.
- **Sheets** (`_final_art/_provisional/_REVIEW_SHEETS/`). Each row shows the pick large, the 4 seeds with the pick outlined, and a 64px version:
  - `00_pouncer_overview.png`, `pouncer_babies.png`, `pouncer_kids.png`
  - `pouncer_{brute,guardian,tender,seer,trickster}_teens.png`, `pouncer_colour_swaps.png`
  - `hybrid_avian_pouncer.png`, `hybrid_pouncer_beast.png`, `hybrid_pouncer_crawler.png`, `hybrid_pouncer_construct.png`
  - Extra: `hybrid_pouncer_colour_swaps.png`
- **10 lowest CLIP picks** (the likeliest bad picks):

| code | pick | CLIP |
|---|---|---|
| `pouncer_brute_ember_teen` | 8888 | 33.91 |
| `hybrid_pouncer_crawler_trickster` | 2222 | 35.29 |
| `pouncer_seer_stone_teen` | 4444 | 35.32 |
| `pouncer_guardian_ember_teen` | 8888 | 35.32 |
| `hybrid_pouncer_crawler_tender` | 8888 | 35.84 |
| `hybrid_pouncer_beast_brute` | 8888 | 36.28 |
| `pouncer_guardian_kid` | 8888 | 36.34 |
| `pouncer_brute_kid` | 8888 | 36.38 |
| `pouncer_trickster_frost_teen` | 3333 | 36.45 |
| `hybrid_pouncer_crawler_guardian` | 3333 | 36.46 |

- **First read, for chat:**
  - The babies, kids and teens read as clean single cats.
  - `pouncer_tender_frost_teen` (ragdoll) wears a small neckerchief, even though scarf and clothing are in its negative prompt.
  - The smilodon (`pouncer_brute_frost_teen`) has only faint sabre teeth.
  - **Hybrids are the weak spot:**
    - The winged cats for seer, tender and trickster show no wings.
    - Most horned cat beasts have no horns.
    - The shell-backed cats' shells are faint, and `hybrid_pouncer_crawler_seer` has a separate small bug next to the cat.
    - The clockwork cats read well.
- **Brief 009 text:**
  - Items 83, 86, 99, 102 and 103 are now a smilodon sabre-toothed cat, Scottish wildcat, Siamese cat, Sphynx cat and panther.
  - The 20 hybrid "concept being rewritten" notes now hold each file's concept.
  - There's a line under "Changes on 2026-12-04". Nothing is ticked.

## Part C: how the art is wired
**Before (investigated):**
- `generateCreatureArt()` drew one hand-designed greyscale body × class image (`ART.design`, brief 005).
- It was recoloured per element by an SVG gradient-map filter.
- An accent "markings" layer in a second element was added for two-tone legendary/mythic creatures.
- The element FX image sat behind, with a rarity aura, legendary+ sparkles and tier notches on top.
- The class gear layer has been gone since brief 005; the class is drawn into the design.
- Fallbacks: class-less Cinder uses the plain body; anything missing falls back to procedural SVG.
- The game has **no creature level**. The only growth number is `tier`, 1-12: an egg is tier 1, and a fused child is its higher parent's tier + 1.

**Now:**
- **Build:** `tools/art/build_creature_art.py` packs `_final_art/` into `js/art_creatures.js`, generated and never hand-edited.
  - Approved art comes first, then provisional art.
  - `pouncer_*` art becomes the `wyrm` key.
  - Images are 160px WebP.
- **Stage:** comes from the tier, via `CONFIG.art`: tiers 1-4 baby, 5-9 kid, 10-12 teen.
  - **This differs from brief 009,** whose 1-5 / 5-10 / 10-15 are levels the game doesn't have. I read them as tiers, gave the shared ends to the lower stage, and capped teens at 12.
  - A cat reaches teen art only after 9 generations of fusion. Lowering `kidMaxTier` shows teens sooner.
- **Element:** teens have their own image per element. Babies, kids, Construct teens and hybrids use the colour swaps for Stone, Frost, Tide and Grove.
- **Hybrids:** a child fused from two different bodies draws its pair's hybrid image in its own class and element.
  - The parents' bodies are read from the append-only lineage ledger, so saves don't change.
  - Same-body fusions, eggs and imports draw their stage image.
  - **One addition to the brief:** if a hybrid image is missing, the child draws its own body's stage image rather than an old design. This matters because the other 30 (non-Pouncer) hybrids have no colour swaps yet.
- **Sources:**
  - Approved art is used first. Provisional art is used only while `ART_ALLOW_PROVISIONAL = true` (in `js/config.js`), which also shows the TEST ART badge.
  - Otherwise the old design is drawn; for Pouncer, the placeholder.
  - Coverage today, with provisional art on: **every** body × class × element × stage (375 keys) and 130 hybrid images. 70 approved, 435 provisional.
- **Kept and dropped layers:** element FX, aura, sparkles and tier notches stay. The **element tint filter and the two-tone accent markings are off** for creatures that have a new image, because the images are already full colour. Two-tone legendaries still store their accent; it just isn't drawn on new art.
- **Bundle size:**
  - `js/art_creatures.js` is 4.1 MB, and `dist/monster-fusion-tycoon.html` is 6.6 MB (was 1.05 MB).
  - I kept the images **inline**. That's the only way the game stays one file that works offline and over `file://` the way it does now (ADR 0001/0006). Loose image files would break both, and Netlify only deploys `dist/`.
  - If 6.6 MB feels slow on the phones, `--size 128` cuts the images by about 25%.
  - About a third of the size is the bundler base64-encoding modules that are already base64. Fixing that is a separate small change.
- **Tests added:**
  - Every body/class/element/stage and every hybrid pair resolves to its own image or the documented fallback, both with provisional art on and off.
  - The provisional switch is honoured, and keys never say `pouncer`.
  - The old designs and two-tone accents are tested with creature images switched off.
- **Run the test build locally:**
  - Open `dist/monster-fusion-tycoon.html` directly (double-click), or
  - run `python -m http.server 8000` in the repo and go to `http://localhost:8000`.

## Part D
- Every Pouncer stage has a provisional image (75 of 75), so **Pouncer is enabled again** (`BODY_ENABLED.wyrm = true`).
- Rebuilt, and `check.sh` is green.
- I also fixed a flaky test. The tutorial test's free-egg check failed 2 times in 4 runs: an uncommon or better tutorial egg pays reserve upkeep on the next economy tick, and the test read the coins 300 ms later. It now reads them in the same step as the purchase, and asserts both that no coins were spent and that the free egg was used. The rarity roll comes before the body roll, so this flake was already there.

## Needs Eugene
- **Deploy?** Not done. A merge to `main` is a release, and this build has `ART_ALLOW_PROVISIONAL = true` and the TEST ART badge. Set the flag to `false` before any real release.
- **Chat:** review the Pouncer sheets, especially the hybrids (wings, horns, shells).
- **Stage boundaries by tier** (1-4 / 5-9 / 10-12): OK, or should teens come sooner?
- **The other 30 hybrids have no colour swaps.** It's a quick CPU job if you want them; until then their non-Ember children draw their body's stage image.
- **Old saved cats keep their old names**, and an old two-tone legendary loses its accent on new art. Resetting the two test saves avoids both.
