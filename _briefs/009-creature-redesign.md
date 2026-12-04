# 009: Creature redesign, one monster at a time

**Status:** open (written 2026-12-02 with Eugene, revised 2026-12-03). Design reference: the doc "MFT creature design flow chart" (https://claude.ai/artifact/47FZD3m4Up2Mpiwz7YZSEQ). Where the doc and this brief disagree, this brief wins.

**Goal:** generate the new creature art in order, top to bottom: 225 monsters. Work through the checklist below in batches of 5 and tick each monster off when it's approved. **Art only:** no game code, saves or `dist/` changes in this brief. Wiring the art into the game is a later brief.

## Decisions already made (don't reopen)
- Each creature is built from three rules. **Body** picks the animal family, **class** picks the animal, and **element** picks the local cousin and colour.
- **Every teen animal must match its element** (Ember = hot, red or desert; Stone = rock, earth, plains, mountains; Frost = snow, ice, alpine, polar; Tide = sea, river, coast; Grove = forest, jungle, leafy green). Don't swap in an animal that doesn't fit its element.
- **Colour:** multi-tone per element, in the "orange swap" style. The element palette is the main colour, a white belly and real eye colour. No second shading tone (the lilac tone was dropped on 2026-12-03). It is not the old greyscale-plus-gradient-map.
- **Growth stages:** Baby (levels 1-5) and Kid (levels 5-10) are drawn per body × class. Teen (levels 10-15) is the element animal. Hybrids are a single stage.
- **Wyrm** is snakes and lizards (turtles allowed) from anywhere in the world, not only Australian ones.
- **Crawler** is chunky shelled bugs and crabs only: rounded shell, a few short thick legs. No spiders, no moths, no mantises, nothing with long thin legs.
- **Construct** shows its element with the element palette, not with materials (no forged iron, clay, glass, brass or wicker). Construct teens are drawn once per class in Ember and colour-swapped like babies and kids. Element differences come from the palette and the code FX overlay (e.g. a flame effect for Ember).
- **Class traits adapt to the animal.** Put each trait where it reads best on that animal. Guardian armour plates can go on the shoulders, chest, legs, jaw or back, wherever the silhouette is most distinct. The Trickster's curl or crest also takes the animal's own form.
- **Style:** 2D game art: cel shaded, flat colours, not vinyl toy or glossy plastic product photos (changed 2026-12-03). Keep the chibi, chunky rounded proportions. The dark-plum outline #2A2238 is drawn by code after the cut-out (14px on the 1024 image, brief 011), not asked for in the prompt. Single figure, centred, transparent background, no ground line, no text. Original IP only (no Pokemon, Digimon or Palworld look-alikes, no BB-8).
- Element FX are a code overlay. Don't paint flames, ice or leaves around the creature.

## Before you start (needs Eugene)
- **Prompts come only from `_prompts/` files written in the chat (brief 010). Don't build or reword prompts.**
- **The style freeze.** `configs/mft_style_v1.json` only lets unattended runs change seeds, elements and types. Per-monster wording is a prompt change, so make a **v2 candidate** config: v1's references, workflow and settings, plus a per-monster `subject` field and the multi-tone colour wording. Show Eugene one test monster (`avian_brute_baby`) and get v2 approved before running the list.
- Consider the greyscale references (v1.1) for v2, since v1's Ember-only references leak orange into the other elements.
- **Numbering.** This is brief 009. Reports from here start at 015. The branch's local 005/007 brief numbers clash with main, so ask Eugene whether to renumber them.

## Workflow (the same for every batch)
1. **Batches of 5.** A batch is 5 consecutive checklist lines: the 5 babies, the 5 kids, one class's 5 element teens, or one hybrid pair's 5 classes. A kid waits until its baby is approved, a teen until its kid is approved, and a hybrid until both parents' Ember teens are approved.
2. Generate **6 seeds** of each monster in the batch, all in the **same neutral pose**: standing, front three-quarter view, calm and friendly. Default seeds: 1111, 2222, 3333, 4444, 6666, 8888. Skip 7777 (multi-figure sheets on v1) and 5555 (two figures in avian_brute_baby r02 and r03).
3. **Don't ask for different poses or expressions in one batch.** That's what makes the model draw multi-figure sheets and drift. Expressions (smiling, serious, angry for the Ring) are a separate later pass, made from the chosen image.
4. **Two passes per monster** (brief 013, the approved v2 method). Prompts come only from `_prompts/` files, as before.
   - **Design pass (txt2img):** one design sheet per batch, run with `tools/art/comfy_style_v2.py --batch <files>`: one row per monster × 6 seeds, each row labelled with its code. Eugene picks a seed for each monster, or rejects the row. Re-roll only the rejected rows (a new revision written in the chat), then show those again.
   - **Style pass (img2img):** only on the picks, with each file's `style_pass` block: `--prompt-file <file> --style-pass --pick <seed>` (from the picked cut-out without outline, on white, denoise 0.65). Show a style sheet with the design pick next to the style result. Eugene confirms each one.
   - Don't start the next batch until every monster in this one is confirmed.
5. **On confirmation:** copy the outlined style result to `_final_art/creatures/<body>/<code>.png` and its `_raw.png` beside it, add a row to `_final_art/creatures/INDEX.md`, rebuild `_final_art/creatures/gallery.png` (`tools/art/build_final_gallery.py`), then tick the box (step 7). Wiring the art into the game (a later brief) copies from `_final_art`.
6. **Babies, kids, Construct teens and hybrids:** generate in Ember, then make the other 4 elements by colour-swapping the warm hues to each element palette (keeping white and eye colours), as in `art-compare/2026-12-02-avian-colour-compare.png`. **All other teens** are their own drawing per element. Colour-swap lines need no seeds: show the 5-element strip for approval.
7. **Tick only on Eugene's say-so.** A box is ticked only when Eugene says he's happy with that design in the chat. Passing the checks below is not enough. When you tick it, add a line under the item: `- Approved: <date> · design <rev> seed <n> · style <rev> seed <n> denoise <d> · _final_art/creatures/<body>/<code>.png`. If he asks for changes, leave the box unticked and add a `- Notes:` line instead.
8. **Checks before you show him:** single figure, nothing clipped, face visible, the code outline is on (14px plum, even), no orange left in non-Ember versions, reads clearly at 64px, it is obviously the same family as its body's siblings, and it is clearly different from the other teens in its row.

## Element palettes (light / mid / dark)
Ember #FFB36B / #F2673A / #A8322A · Stone #D9C7A7 / #A88B62 / #6B5640 · Frost #E6F6FF / #9FD4F2 / #4E8FC7 · Tide #7FE0D8 / #2BA6B5 / #19607A · Grove #B8E07A / #6BB34A / #2F6E3A

## Changes on 2026-12-03 (with Eugene)
- All 35 Avian creatures approved and in `_final_art` (Avian close-out).
- Frost Avian Guardian teen (item 18) is now an emperor penguin, not a snow goose (r02 pick).
- All 5 Avian Brute teens approved (r01 design with the brute kid as IP-Adapter ref, greyscale for non-Ember; style at 0.65) and in `_final_art`.
- Stone Avian Brute teen (item 12) is now a lappet-faced vulture, not a cassowary (the picked r01 design is a vulture).
- All 5 Avian kids approved (r02: design pass with the baby final as IP-Adapter ref, then style pass) and in `_final_art`. All 10 Avian babies and kids are done.
- All 5 Avian babies approved and in `_final_art`. Avian kids (batch 2) are single-pass img2img from each baby's final raw PNG.
- Hybrids 192, 202 and 222 now use hornbill (not goose) guardian features, to match the baby Guardian. The Frost Guardian teen stays a snow goose for now. `avian_tender_baby` approved and ticked.
- Avian Guardian baby and kid change from goose to hornbill (the casque is the armour; matches the Ember Guardian teen). `avian_trickster_baby` approved and ticked.
- Two-pass method (design txt2img, then style img2img from the pick at 0.65) approved as v2 (brief 013). Finished art lives in `_final_art/creatures/<body>/<code>.png` with INDEX.md and gallery.png. `avian_brute_baby` approved and ticked.
- Lilac second tone dropped: the palette is the element colour, white belly and real eye colour (removed from the decisions, checks, colour-swap step and every Prompt line).
- The outline is drawn by code (14px, #2A2238, brief 011), not asked for in the prompt.
- Render style is 2D game art (cel shaded, flat colours), not vinyl toy or glossy plastic; chibi/chunky proportions stay.
- `avian_brute_baby` design = r05 seed 1111; final art waits for the game-style re-render (r06).
- Default seeds: 5555 dropped, 8888 instead (7777 stays skipped).
- Wyrm widened from Australian-only to snakes and lizards in general.
- Crawler animals that broke the shelled-bug rule were swapped: moth → ghost crab (baby/kid seer), bogong moth → red fiddler crab, luna moth → porcelain crab, emperor gum moth → tiger beetle, glow-worm → ghost crab, firefly → ladybug, nudibranch → cowrie sea snail, honeybee → Christmas beetle, praying mantis → green shield bug, snow scorpionfly → alpine weevil, trapdoor beetle → click beetle, lava snail → strawberry hermit crab, hermit crab (Frost) → giant isopod, snow snail → alpine snail. The Avian + Crawler hybrid is now a beetle-bird instead of a moth-bird.
- Teens re-checked against their elements. Avian: helmeted → rhinoceros hornbill, hen → red junglefowl, owl → rufous owl, penguin → snowy owl, raven → Canada jay (also too close to the crow). Beast: rhino → bighorn sheep, Cape buffalo → camel, forest elephant → Indian rhinoceros (too close to the Stone elephant), cow → wombat, Kodiak bear → sea otter, brumby → red kangaroo (Ember), zebra → Chincoteague pony, red kangaroo (Grove) → tree kangaroo. Wyrm: white python → tuatara, armadillo lizard → painted turtle, albino python → blotched blue-tongue skink, leaf-tailed gecko → marbled gecko, death adder → sidewinder.
- Construct: materials dropped. Construct teens are now 5 Ember drawings plus colour swaps.
- Guardian and Trickster traits now adapt to each animal.
- Template fixed. Every prompt now carries the body description, the vinyl-toy proportions and the colour line. The cut-off Crawler baby prompts are complete. Hybrids reference the parents' Ember teens by code.
- Approvals now use one contact sheet per batch of 5 instead of one sheet per monster.

## Checklist
Order: Avian, Beast, Wyrm, Construct, Crawler, then hybrids. Within each body: 5 babies, 5 kids, then 25 teens. Finish and get sign-off on a whole body before starting the next.

## Part 1: Avian (birds: round chick proportions (round body, big head, stubby wings, three-toed feet))

Body reference: `assets/_reference/style_v1/mft_ref_v1_avian.png`

### Avian babies (levels 1-5), Ember colours, then colour-swap to the other 4 elements

- [x] **1. `avian_brute_baby`** Baby Avian Brute: baby wedge-tailed eagle
    - Approved: 2026-12-03 · design r05 seed 1111 · style r07 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_brute_baby.png
    - Prompt: tiny baby wedge-tailed eagle, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, newborn proportions (huge head, tiny body), hint of brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [x] **2. `avian_guardian_baby`** Baby Avian Guardian: baby hornbill
    - Approved: 2026-12-03 · design r03 seed 2222 · style r03 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_guardian_baby.png
    - Notes: 2026-12-03, goose rejected (r01, r02). Now a hornbill chick: its casque is the armour, and it matches the Ember Guardian teen (rhinoceros hornbill).
    - Prompt: tiny baby hornbill, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, newborn proportions (huge head, tiny body), hint of guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [x] **3. `avian_tender_baby`** Baby Avian Tender: baby hen
    - Approved: 2026-12-03 · design r01 seed 6666 · style r02 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_tender_baby.png
    - Prompt: tiny baby hen, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, newborn proportions (huge head, tiny body), hint of tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [x] **4. `avian_seer_baby`** Baby Avian Seer: baby owl
    - Approved: 2026-12-03 · design r01 seed 8888 · style r03 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_seer_baby.png
    - Prompt: tiny baby owl, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, newborn proportions (huge head, tiny body), hint of seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [x] **5. `avian_trickster_baby`** Baby Avian Trickster: baby crow
    - Approved: 2026-12-03 · design r01 seed 2222 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_trickster_baby.png
    - Prompt: tiny baby crow, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, newborn proportions (huge head, tiny body), hint of trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference

### Avian kids (levels 5-10), Ember colours, then colour-swap

- [x] **6. `avian_brute_kid`** Kid Avian Brute: young wedge-tailed eagle
    - Approved: 2026-12-03 · design r02 seed 8888 · style r02 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_brute_kid.png
    - Prompt: young wedge-tailed eagle, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, same face and markings as the chosen baby, longer limbs, brute feature clearer: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `avian_brute_baby` + body reference
- [x] **7. `avian_guardian_kid`** Kid Avian Guardian: young hornbill
    - Approved: 2026-12-03 · design r02 seed 8888 · style r02 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_guardian_kid.png
    - Prompt: young hornbill, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, same face and markings as the chosen baby, longer limbs, guardian feature clearer: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `avian_guardian_baby` + body reference
- [x] **8. `avian_tender_kid`** Kid Avian Tender: young hen
    - Approved: 2026-12-03 · design r02 seed 2222 · style r02 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_tender_kid.png
    - Prompt: young hen, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, same face and markings as the chosen baby, longer limbs, tender feature clearer: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `avian_tender_baby` + body reference
- [x] **9. `avian_seer_kid`** Kid Avian Seer: young owl
    - Approved: 2026-12-03 · design r02 seed 6666 · style r02 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_seer_kid.png
    - Prompt: young owl, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, same face and markings as the chosen baby, longer limbs, seer feature clearer: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `avian_seer_baby` + body reference
- [x] **10. `avian_trickster_kid`** Kid Avian Trickster: young crow
    - Approved: 2026-12-03 · design r02 seed 8888 · style r02 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_trickster_kid.png
    - Prompt: young crow, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, same face and markings as the chosen baby, longer limbs, trickster feature clearer: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `avian_trickster_baby` + body reference

### Avian teens (levels 10-15): the 25 element animals, each its own drawing

- [x] **11. `avian_brute_ember_teen`** Teen Ember Avian Brute: wedge-tailed eagle
    - Approved: 2026-12-03 · design r01 seed 3333 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_brute_ember_teen.png
    - Prompt: wedge-tailed eagle, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `avian_brute_kid` + body reference
- [x] **12. `avian_brute_stone_teen`** Teen Stone Avian Brute: lappet-faced vulture
    - Approved: 2026-12-03 · design r01 seed 3333 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_brute_stone_teen.png
    - Prompt: lappet-faced vulture, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `avian_brute_kid` + body reference
- [x] **13. `avian_brute_frost_teen`** Teen Frost Avian Brute: giant petrel
    - Approved: 2026-12-03 · design r01 seed 2222 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_brute_frost_teen.png
    - Prompt: giant petrel, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `avian_brute_kid` + body reference
- [x] **14. `avian_brute_tide_teen`** Teen Tide Avian Brute: white-bellied sea eagle
    - Approved: 2026-12-03 · design r01 seed 2222 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_brute_tide_teen.png
    - Prompt: white-bellied sea eagle, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `avian_brute_kid` + body reference
- [x] **15. `avian_brute_grove_teen`** Teen Grove Avian Brute: harpy eagle
    - Approved: 2026-12-03 · design r01 seed 4444 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_brute_grove_teen.png
    - Prompt: harpy eagle, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `avian_brute_kid` + body reference
- [x] **16. `avian_guardian_ember_teen`** Teen Ember Avian Guardian: rhinoceros hornbill
    - Approved: 2026-12-03 · design r01 seed 4444 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_guardian_ember_teen.png
    - Prompt: rhinoceros hornbill, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `avian_guardian_kid` + body reference
- [x] **17. `avian_guardian_stone_teen`** Teen Stone Avian Guardian: emu
    - Approved: 2026-12-03 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_guardian_stone_teen.png
    - Prompt: emu, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `avian_guardian_kid` + body reference
- [x] **18. `avian_guardian_frost_teen`** Teen Frost Avian Guardian: emperor penguin
    - Approved: 2026-12-03 · design r02 seed 3333 · style r03 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_guardian_frost_teen.png
    - Prompt: emperor penguin, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `avian_guardian_kid` + body reference
- [x] **19. `avian_guardian_tide_teen`** Teen Tide Avian Guardian: pelican
    - Approved: 2026-12-03 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_guardian_tide_teen.png
    - Prompt: pelican, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `avian_guardian_kid` + body reference
- [x] **20. `avian_guardian_grove_teen`** Teen Grove Avian Guardian: brush turkey
    - Approved: 2026-12-03 · design r01 seed 4444 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_guardian_grove_teen.png
    - Prompt: brush turkey, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `avian_guardian_kid` + body reference
- [x] **21. `avian_tender_ember_teen`** Teen Ember Avian Tender: red junglefowl
    - Approved: 2026-12-03 · design r01 seed 3333 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_tender_ember_teen.png
    - Prompt: red junglefowl, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `avian_tender_kid` + body reference
- [x] **22. `avian_tender_stone_teen`** Teen Stone Avian Tender: rock pigeon
    - Approved: 2026-12-03 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_tender_stone_teen.png
    - Prompt: rock pigeon, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `avian_tender_kid` + body reference
- [x] **23. `avian_tender_frost_teen`** Teen Frost Avian Tender: ptarmigan
    - Approved: 2026-12-03 · design r01 seed 2222 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_tender_frost_teen.png
    - Prompt: ptarmigan, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `avian_tender_kid` + body reference
- [x] **24. `avian_tender_tide_teen`** Teen Tide Avian Tender: duck
    - Approved: 2026-12-03 · design r01 seed 3333 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_tender_tide_teen.png
    - Prompt: duck, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `avian_tender_kid` + body reference
- [x] **25. `avian_tender_grove_teen`** Teen Grove Avian Tender: rainbow lorikeet
    - Approved: 2026-12-03 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_tender_grove_teen.png
    - Prompt: rainbow lorikeet, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `avian_tender_kid` + body reference
- [x] **26. `avian_seer_ember_teen`** Teen Ember Avian Seer: rufous owl
    - Approved: 2026-12-03 · design r01 seed 3333 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_seer_ember_teen.png
    - Prompt: rufous owl, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `avian_seer_kid` + body reference
- [x] **27. `avian_seer_stone_teen`** Teen Stone Avian Seer: tawny frogmouth
    - Approved: 2026-12-03 · design r02 seed 8888 · style r03 seed 1111 denoise 0.60 · _final_art/creatures/avian/avian_seer_stone_teen.png
    - Prompt: tawny frogmouth, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `avian_seer_kid` + body reference
- [x] **28. `avian_seer_frost_teen`** Teen Frost Avian Seer: snowy owl
    - Approved: 2026-12-03 · design r01 seed 2222 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_seer_frost_teen.png
    - Prompt: snowy owl, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `avian_seer_kid` + body reference
- [x] **29. `avian_seer_tide_teen`** Teen Tide Avian Seer: seagull
    - Approved: 2026-12-03 · design r02 seed 2222 · style r02 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_seer_tide_teen.png
    - Prompt: seagull, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `avian_seer_kid` + body reference
- [x] **30. `avian_seer_grove_teen`** Teen Grove Avian Seer: kookaburra
    - Approved: 2026-12-03 · design r02 seed 3333 · style r02 seed 1111 denoise 0.70 · _final_art/creatures/avian/avian_seer_grove_teen.png
    - Prompt: kookaburra, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `avian_seer_kid` + body reference
- [x] **31. `avian_trickster_ember_teen`** Teen Ember Avian Trickster: firehawk kite
    - Approved: 2026-12-03 · design r01 seed 2222 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_trickster_ember_teen.png
    - Prompt: firehawk kite, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `avian_trickster_kid` + body reference
- [x] **32. `avian_trickster_stone_teen`** Teen Stone Avian Trickster: crow
    - Approved: 2026-12-03 · design r01 seed 4444 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_trickster_stone_teen.png
    - Prompt: crow, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `avian_trickster_kid` + body reference
- [x] **33. `avian_trickster_frost_teen`** Teen Frost Avian Trickster: Canada jay
    - Approved: 2026-12-03 · design r01 seed 4444 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_trickster_frost_teen.png
    - Prompt: Canada jay, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `avian_trickster_kid` + body reference
- [x] **34. `avian_trickster_tide_teen`** Teen Tide Avian Trickster: frigatebird
    - Approved: 2026-12-03 · design r01 seed 8888 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_trickster_tide_teen.png
    - Prompt: frigatebird, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `avian_trickster_kid` + body reference
- [x] **35. `avian_trickster_grove_teen`** Teen Grove Avian Trickster: lyrebird
    - Approved: 2026-12-03 · design r02 seed 3333 · style r02 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_trickster_grove_teen.png
    - Prompt: lyrebird, bird with a round chick body, big head, stubby wings and three-toed feet, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `avian_trickster_kid` + body reference

## Part 2: Beast (big four-legged mammals, chubby baby-hippo proportions (oversized round head, short legs))

Body reference: `assets/_reference/style_v1/mft_ref_v1_beast.png`

### Beast babies (levels 1-5), Ember colours, then colour-swap to the other 4 elements

- [x] **36. `beast_brute_baby`** Baby Beast Brute: baby bull
    - Approved: 2026-12-04 · design r01 seed 3333 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_brute_baby.png
    - Prompt: tiny baby bull, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, newborn proportions (huge head, tiny body), hint of brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [x] **37. `beast_guardian_baby`** Baby Beast Guardian: baby elephant
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_guardian_baby.png
    - Prompt: tiny baby elephant, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, newborn proportions (huge head, tiny body), hint of guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [x] **38. `beast_tender_baby`** Baby Beast Tender: baby cow
    - Approved: 2026-12-04 · design r01 seed 3333 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_tender_baby.png
    - Prompt: tiny baby cow, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, newborn proportions (huge head, tiny body), hint of tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [x] **39. `beast_seer_baby`** Baby Beast Seer: baby bear
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_seer_baby.png
    - Prompt: tiny baby bear, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, newborn proportions (huge head, tiny body), hint of seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [x] **40. `beast_trickster_baby`** Baby Beast Trickster: baby horse
    - Approved: 2026-12-04 · design r01 seed 2222 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_trickster_baby.png
    - Prompt: tiny baby horse, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, newborn proportions (huge head, tiny body), hint of trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference

### Beast kids (levels 5-10), Ember colours, then colour-swap

- [x] **41. `beast_brute_kid`** Kid Beast Brute: young bull
    - Approved: 2026-12-04 · design r01 seed 4444 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_brute_kid.png
    - Prompt: young bull, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, same face and markings as the chosen baby, longer limbs, brute feature clearer: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `beast_brute_baby` + body reference
- [x] **42. `beast_guardian_kid`** Kid Beast Guardian: young elephant
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_guardian_kid.png
    - Prompt: young elephant, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, same face and markings as the chosen baby, longer limbs, guardian feature clearer: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `beast_guardian_baby` + body reference
- [x] **43. `beast_tender_kid`** Kid Beast Tender: young cow
    - Approved: 2026-12-04 · design r01 seed 2222 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_tender_kid.png
    - Prompt: young cow, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, same face and markings as the chosen baby, longer limbs, tender feature clearer: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `beast_tender_baby` + body reference
- [x] **44. `beast_seer_kid`** Kid Beast Seer: young bear
    - Approved: 2026-12-04 · design r01 seed 3333 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_seer_kid.png
    - Prompt: young bear, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, same face and markings as the chosen baby, longer limbs, seer feature clearer: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `beast_seer_baby` + body reference
- [x] **45. `beast_trickster_kid`** Kid Beast Trickster: young horse
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_trickster_kid.png
    - Prompt: young horse, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, same face and markings as the chosen baby, longer limbs, trickster feature clearer: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `beast_trickster_baby` + body reference

### Beast teens (levels 10-15): the 25 element animals, each its own drawing

- [x] **46. `beast_brute_ember_teen`** Teen Ember Beast Brute: bull
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_brute_ember_teen.png
    - Prompt: bull, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `beast_brute_kid` + body reference
- [x] **47. `beast_brute_stone_teen`** Teen Stone Beast Brute: bighorn sheep
    - Approved: 2026-12-04 · design r01 seed 4444 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_brute_stone_teen.png
    - Prompt: bighorn sheep, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `beast_brute_kid` + body reference
- [x] **48. `beast_brute_frost_teen`** Teen Frost Beast Brute: musk ox
    - Approved: 2026-12-04 · design r01 seed 3333 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_brute_frost_teen.png
    - Prompt: musk ox, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `beast_brute_kid` + body reference
- [x] **49. `beast_brute_tide_teen`** Teen Tide Beast Brute: hippo
    - Approved: 2026-12-04 · design r01 seed 3333 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_brute_tide_teen.png
    - Prompt: hippo, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `beast_brute_kid` + body reference
- [x] **50. `beast_brute_grove_teen`** Teen Grove Beast Brute: water buffalo
    - Approved: 2026-12-04 · design r01 seed 4444 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_brute_grove_teen.png
    - Prompt: water buffalo, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `beast_brute_kid` + body reference
- [x] **51. `beast_guardian_ember_teen`** Teen Ember Beast Guardian: camel
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_guardian_ember_teen.png
    - Prompt: camel, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `beast_guardian_kid` + body reference
- [x] **52. `beast_guardian_stone_teen`** Teen Stone Beast Guardian: elephant
    - Approved: 2026-12-04 · design r01 seed 2222 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_guardian_stone_teen.png
    - Prompt: elephant, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `beast_guardian_kid` + body reference
- [x] **53. `beast_guardian_frost_teen`** Teen Frost Beast Guardian: woolly mammoth
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_guardian_frost_teen.png
    - Prompt: woolly mammoth, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `beast_guardian_kid` + body reference
- [x] **54. `beast_guardian_tide_teen`** Teen Tide Beast Guardian: walrus
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_guardian_tide_teen.png
    - Prompt: walrus, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `beast_guardian_kid` + body reference
- [x] **55. `beast_guardian_grove_teen`** Teen Grove Beast Guardian: Indian rhinoceros
    - Approved: 2026-12-04 · design r01 seed 4444 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_guardian_grove_teen.png
    - Prompt: Indian rhinoceros, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `beast_guardian_kid` + body reference
- [x] **56. `beast_tender_ember_teen`** Teen Ember Beast Tender: Highland cow
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_tender_ember_teen.png
    - Prompt: Highland cow, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `beast_tender_kid` + body reference
- [x] **57. `beast_tender_stone_teen`** Teen Stone Beast Tender: wombat
    - Approved: 2026-12-04 · design r02 seed 3333 · style r02 seed 1111 denoise 0.70 · whiskers code-drawn after the outline (brief 019, settings in beast_tender_stone_teen_whiskers.json) · _final_art/creatures/beast/beast_tender_stone_teen.png
    - Prompt: wombat, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `beast_tender_kid` + body reference
- [x] **58. `beast_tender_frost_teen`** Teen Frost Beast Tender: yak
    - Approved: 2026-12-04 · design r01 seed 2222 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_tender_frost_teen.png
    - Prompt: yak, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `beast_tender_kid` + body reference
- [x] **59. `beast_tender_tide_teen`** Teen Tide Beast Tender: manatee
    - Approved: 2026-12-04 · design r01 seed 2222 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_tender_tide_teen.png
    - Prompt: manatee, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `beast_tender_kid` + body reference
- [x] **60. `beast_tender_grove_teen`** Teen Grove Beast Tender: tapir
    - Approved: 2026-12-04 · design r01 seed 2222 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_tender_grove_teen.png
    - Prompt: tapir, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `beast_tender_kid` + body reference
- [x] **61. `beast_seer_ember_teen`** Teen Ember Beast Seer: sun bear
    - Approved: 2026-12-04 · design r01 seed 3333 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_seer_ember_teen.png
    - Prompt: sun bear, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `beast_seer_kid` + body reference
- [x] **62. `beast_seer_stone_teen`** Teen Stone Beast Seer: grizzly bear
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_seer_stone_teen.png
    - Prompt: grizzly bear, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `beast_seer_kid` + body reference
- [x] **63. `beast_seer_frost_teen`** Teen Frost Beast Seer: polar bear
    - Approved: 2026-12-04 · design r01 seed 3333 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_seer_frost_teen.png
    - Prompt: polar bear, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `beast_seer_kid` + body reference
- [x] **64. `beast_seer_tide_teen`** Teen Tide Beast Seer: sea otter
    - Approved: 2026-12-04 · design r01 seed 4444 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_seer_tide_teen.png
    - Prompt: sea otter, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `beast_seer_kid` + body reference
- [x] **65. `beast_seer_grove_teen`** Teen Grove Beast Seer: giant panda
    - Approved: 2026-12-04 · design r01 seed 2222 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/beast/beast_seer_grove_teen.png
    - Prompt: giant panda, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `beast_seer_kid` + body reference
- [x] **66. `beast_trickster_ember_teen`** Teen Ember Beast Trickster: red kangaroo
    - Approved: 2026-12-04 · design r01 seed 3333 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_trickster_ember_teen.png
    - Prompt: red kangaroo, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `beast_trickster_kid` + body reference
- [x] **67. `beast_trickster_stone_teen`** Teen Stone Beast Trickster: donkey
    - Approved: 2026-12-04 · design r01 seed 4444 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_trickster_stone_teen.png
    - Prompt: donkey, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `beast_trickster_kid` + body reference
- [x] **68. `beast_trickster_frost_teen`** Teen Frost Beast Trickster: reindeer
    - Approved: 2026-12-04 · design r01 seed 2222 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_trickster_frost_teen.png
    - Prompt: reindeer, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `beast_trickster_kid` + body reference
- [x] **69. `beast_trickster_tide_teen`** Teen Tide Beast Trickster: Chincoteague pony
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_trickster_tide_teen.png
    - Prompt: Chincoteague pony, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `beast_trickster_kid` + body reference
- [x] **70. `beast_trickster_grove_teen`** Teen Grove Beast Trickster: tree kangaroo
    - Approved: 2026-12-04 · design r01 seed 3333 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/beast/beast_trickster_grove_teen.png
    - Prompt: tree kangaroo, chubby four-legged mammal with an oversized round head and short sturdy legs, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `beast_trickster_kid` + body reference

## Part 3: Wyrm (snakes and lizards from anywhere in the world, long low scaly body, chibi head)

Body reference: `assets/_reference/style_v1/mft_ref_v1_wyrm.png` (Wyrm: use the Grok master `assets/_reference/wyrm_master/wyrm_master_v1_clean.png` for shape)

### Wyrm babies (levels 1-5), Ember colours, then colour-swap to the other 4 elements

- [x] **71. `wyrm_brute_baby`** Baby Wyrm Brute: baby monitor lizard
    - Approved: 2026-12-04 · design r01 seed 2222 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/wyrm/wyrm_brute_baby.png
    - Prompt: tiny baby monitor lizard, snake or lizard with a long low scaly body and a chibi head, chibi proportions, newborn proportions (huge head, tiny body), hint of brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [x] **72. `wyrm_guardian_baby`** Baby Wyrm Guardian: baby armoured lizard
    - Approved: 2026-12-04 · design r01 seed 2222 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_guardian_baby.png
    - Prompt: tiny baby armoured lizard, snake or lizard with a long low scaly body and a chibi head, chibi proportions, newborn proportions (huge head, tiny body), hint of guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [ ] **73. `wyrm_tender_baby`** Baby Wyrm Tender: baby python
    - Prompt: tiny baby python, snake or lizard with a long low scaly body and a chibi head, chibi proportions, newborn proportions (huge head, tiny body), hint of tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [x] **74. `wyrm_seer_baby`** Baby Wyrm Seer: baby gecko
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_seer_baby.png
    - Prompt: tiny baby gecko, snake or lizard with a long low scaly body and a chibi head, chibi proportions, newborn proportions (huge head, tiny body), hint of seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [ ] **75. `wyrm_trickster_baby`** Baby Wyrm Trickster: baby snake
    - Prompt: tiny baby snake, snake or lizard with a long low scaly body and a chibi head, chibi proportions, newborn proportions (huge head, tiny body), hint of trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference

### Wyrm kids (levels 5-10), Ember colours, then colour-swap

- [x] **76. `wyrm_brute_kid`** Kid Wyrm Brute: young monitor lizard
    - Approved: 2026-12-04 · design r01 seed 2222 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/wyrm/wyrm_brute_kid.png
    - Prompt: young monitor lizard, snake or lizard with a long low scaly body and a chibi head, chibi proportions, same face and markings as the chosen baby, longer limbs, brute feature clearer: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `wyrm_brute_baby` + body reference
- [x] **77. `wyrm_guardian_kid`** Kid Wyrm Guardian: young armoured lizard
    - Approved: 2026-12-04 · design r01 seed 3333 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_guardian_kid.png
    - Prompt: young armoured lizard, snake or lizard with a long low scaly body and a chibi head, chibi proportions, same face and markings as the chosen baby, longer limbs, guardian feature clearer: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `wyrm_guardian_baby` + body reference
- [ ] **78. `wyrm_tender_kid`** Kid Wyrm Tender: young python
    - Prompt: young python, snake or lizard with a long low scaly body and a chibi head, chibi proportions, same face and markings as the chosen baby, longer limbs, tender feature clearer: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `wyrm_tender_baby` + body reference
- [x] **79. `wyrm_seer_kid`** Kid Wyrm Seer: young gecko
    - Approved: 2026-12-04 · design r01 seed 3333 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_seer_kid.png
    - Prompt: young gecko, snake or lizard with a long low scaly body and a chibi head, chibi proportions, same face and markings as the chosen baby, longer limbs, seer feature clearer: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `wyrm_seer_baby` + body reference
- [ ] **80. `wyrm_trickster_kid`** Kid Wyrm Trickster: young snake
    - Prompt: young snake, snake or lizard with a long low scaly body and a chibi head, chibi proportions, same face and markings as the chosen baby, longer limbs, trickster feature clearer: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `wyrm_trickster_baby` + body reference

### Wyrm teens (levels 10-15): the 25 element animals, each its own drawing

- [ ] **81. `wyrm_brute_ember_teen`** Teen Ember Wyrm Brute: perentie
    - Prompt: perentie, snake or lizard with a long low scaly body and a chibi head, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `wyrm_brute_kid` + body reference
- [x] **82. `wyrm_brute_stone_teen`** Teen Stone Wyrm Brute: Komodo dragon
    - Approved: 2026-12-04 · design r01 seed 3333 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/wyrm/wyrm_brute_stone_teen.png
    - Prompt: Komodo dragon, snake or lizard with a long low scaly body and a chibi head, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `wyrm_brute_kid` + body reference
- [x] **83. `wyrm_brute_frost_teen`** Teen Frost Wyrm Brute: tuatara
    - Approved: 2026-12-04 · design r01 seed 3333 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/wyrm/wyrm_brute_frost_teen.png
    - Prompt: tuatara, snake or lizard with a long low scaly body and a chibi head, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `wyrm_brute_kid` + body reference
- [x] **84. `wyrm_brute_tide_teen`** Teen Tide Wyrm Brute: saltwater crocodile
    - Approved: 2026-12-04 · design r01 seed 2222 · style r01 seed 1111 denoise 0.65 · _final_art/creatures/wyrm/wyrm_brute_tide_teen.png
    - Prompt: saltwater crocodile, snake or lizard with a long low scaly body and a chibi head, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `wyrm_brute_kid` + body reference
- [ ] **85. `wyrm_brute_grove_teen`** Teen Grove Wyrm Brute: lace monitor
    - Prompt: lace monitor, snake or lizard with a long low scaly body and a chibi head, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `wyrm_brute_kid` + body reference
- [x] **86. `wyrm_guardian_ember_teen`** Teen Ember Wyrm Guardian: thorny devil
    - Approved: 2026-12-04 · design r01 seed 4444 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_guardian_ember_teen.png
    - Prompt: thorny devil, snake or lizard with a long low scaly body and a chibi head, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `wyrm_guardian_kid` + body reference
- [x] **87. `wyrm_guardian_stone_teen`** Teen Stone Wyrm Guardian: shingleback skink
    - Approved: 2026-12-04 · design r01 seed 4444 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_guardian_stone_teen.png
    - Prompt: shingleback skink, snake or lizard with a long low scaly body and a chibi head, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `wyrm_guardian_kid` + body reference
- [x] **88. `wyrm_guardian_frost_teen`** Teen Frost Wyrm Guardian: painted turtle
    - Approved: 2026-12-04 · design r01 seed 4444 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_guardian_frost_teen.png
    - Prompt: painted turtle, snake or lizard with a long low scaly body and a chibi head, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `wyrm_guardian_kid` + body reference
- [x] **89. `wyrm_guardian_tide_teen`** Teen Tide Wyrm Guardian: sea turtle
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_guardian_tide_teen.png
    - Prompt: sea turtle, snake or lizard with a long low scaly body and a chibi head, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `wyrm_guardian_kid` + body reference
- [ ] **90. `wyrm_guardian_grove_teen`** Teen Grove Wyrm Guardian: frill-necked lizard
    - Prompt: frill-necked lizard, snake or lizard with a long low scaly body and a chibi head, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `wyrm_guardian_kid` + body reference
- [ ] **91. `wyrm_tender_ember_teen`** Teen Ember Wyrm Tender: woma python
    - Prompt: woma python, snake or lizard with a long low scaly body and a chibi head, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `wyrm_tender_kid` + body reference
- [ ] **92. `wyrm_tender_stone_teen`** Teen Stone Wyrm Tender: carpet python
    - Prompt: carpet python, snake or lizard with a long low scaly body and a chibi head, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `wyrm_tender_kid` + body reference
- [x] **93. `wyrm_tender_frost_teen`** Teen Frost Wyrm Tender: blotched blue-tongue skink
    - Approved: 2026-12-04 · design r01 seed 4444 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_tender_frost_teen.png
    - Prompt: blotched blue-tongue skink, snake or lizard with a long low scaly body and a chibi head, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `wyrm_tender_kid` + body reference
- [x] **94. `wyrm_tender_tide_teen`** Teen Tide Wyrm Tender: olive sea snake
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_tender_tide_teen.png
    - Prompt: olive sea snake, snake or lizard with a long low scaly body and a chibi head, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `wyrm_tender_kid` + body reference
- [ ] **95. `wyrm_tender_grove_teen`** Teen Grove Wyrm Tender: green tree python
    - Prompt: green tree python, snake or lizard with a long low scaly body and a chibi head, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `wyrm_tender_kid` + body reference
- [x] **96. `wyrm_seer_ember_teen`** Teen Ember Wyrm Seer: knob-tailed gecko
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_seer_ember_teen.png
    - Prompt: knob-tailed gecko, snake or lizard with a long low scaly body and a chibi head, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `wyrm_seer_kid` + body reference
- [x] **97. `wyrm_seer_stone_teen`** Teen Stone Wyrm Seer: marbled gecko
    - Approved: 2026-12-04 · design r01 seed 4444 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_seer_stone_teen.png
    - Prompt: marbled gecko, snake or lizard with a long low scaly body and a chibi head, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `wyrm_seer_kid` + body reference
- [x] **98. `wyrm_seer_frost_teen`** Teen Frost Wyrm Seer: pale cave gecko
    - Approved: 2026-12-04 · design r01 seed 2222 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_seer_frost_teen.png
    - Prompt: pale cave gecko, snake or lizard with a long low scaly body and a chibi head, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `wyrm_seer_kid` + body reference
- [x] **99. `wyrm_seer_tide_teen`** Teen Tide Wyrm Seer: marine iguana
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_seer_tide_teen.png
    - Prompt: marine iguana, snake or lizard with a long low scaly body and a chibi head, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `wyrm_seer_kid` + body reference
- [x] **100. `wyrm_seer_grove_teen`** Teen Grove Wyrm Seer: chameleon
    - Approved: 2026-12-04 · design r01 seed 8888 · style r01 seed 1111 denoise 0.70 · _final_art/creatures/wyrm/wyrm_seer_grove_teen.png
    - Prompt: chameleon, snake or lizard with a long low scaly body and a chibi head, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `wyrm_seer_kid` + body reference
- [ ] **101. `wyrm_trickster_ember_teen`** Teen Ember Wyrm Trickster: sidewinder
    - Prompt: sidewinder, snake or lizard with a long low scaly body and a chibi head, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `wyrm_trickster_kid` + body reference
- [ ] **102. `wyrm_trickster_stone_teen`** Teen Stone Wyrm Trickster: eastern brown snake
    - Prompt: eastern brown snake, snake or lizard with a long low scaly body and a chibi head, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `wyrm_trickster_kid` + body reference
- [ ] **103. `wyrm_trickster_frost_teen`** Teen Frost Wyrm Trickster: white-lipped snake
    - Prompt: white-lipped snake, snake or lizard with a long low scaly body and a chibi head, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `wyrm_trickster_kid` + body reference
- [ ] **104. `wyrm_trickster_tide_teen`** Teen Tide Wyrm Trickster: sea krait
    - Prompt: sea krait, snake or lizard with a long low scaly body and a chibi head, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `wyrm_trickster_kid` + body reference
- [ ] **105. `wyrm_trickster_grove_teen`** Teen Grove Wyrm Trickster: vine snake
    - Prompt: vine snake, snake or lizard with a long low scaly body and a chibi head, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `wyrm_trickster_kid` + body reference

## Part 4: Construct (robot toys, chunky rounded panels and rivets; element shown by the element palette, not by material)

Body reference: `assets/_reference/style_v1/mft_ref_v1_construct.png`

### Construct babies (levels 1-5), Ember colours, then colour-swap to the other 4 elements

- [ ] **106. `construct_brute_baby`** Baby Construct Brute: baby golem
    - Prompt: tiny baby golem, robot toy with chunky rounded panels and rivets, chibi proportions, newborn proportions (huge head, tiny body), hint of brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: body reference
- [ ] **107. `construct_guardian_baby`** Baby Construct Guardian: baby tank turret bot
    - Prompt: tiny baby tank turret bot, robot toy with chunky rounded panels and rivets, chibi proportions, newborn proportions (huge head, tiny body), hint of guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: body reference
- [ ] **108. `construct_tender_baby`** Baby Construct Tender: baby watering-can medic bot
    - Prompt: tiny baby watering-can medic bot, robot toy with chunky rounded panels and rivets, chibi proportions, newborn proportions (huge head, tiny body), hint of tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: body reference
- [ ] **109. `construct_seer_baby`** Baby Construct Seer: baby lantern telescope bot
    - Prompt: tiny baby lantern telescope bot, robot toy with chunky rounded panels and rivets, chibi proportions, newborn proportions (huge head, tiny body), hint of seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: body reference
- [ ] **110. `construct_trickster_baby`** Baby Construct Trickster: baby wind-up jack-in-the-box bot
    - Prompt: tiny baby wind-up jack-in-the-box bot, robot toy with chunky rounded panels and rivets, chibi proportions, newborn proportions (huge head, tiny body), hint of trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: body reference

### Construct kids (levels 5-10), Ember colours, then colour-swap

- [ ] **111. `construct_brute_kid`** Kid Construct Brute: young golem
    - Prompt: young golem, robot toy with chunky rounded panels and rivets, chibi proportions, same face and markings as the chosen baby, longer limbs, brute feature clearer: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: the chosen `construct_brute_baby` + body reference
- [ ] **112. `construct_guardian_kid`** Kid Construct Guardian: young tank turret bot
    - Prompt: young tank turret bot, robot toy with chunky rounded panels and rivets, chibi proportions, same face and markings as the chosen baby, longer limbs, guardian feature clearer: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: the chosen `construct_guardian_baby` + body reference
- [ ] **113. `construct_tender_kid`** Kid Construct Tender: young watering-can medic bot
    - Prompt: young watering-can medic bot, robot toy with chunky rounded panels and rivets, chibi proportions, same face and markings as the chosen baby, longer limbs, tender feature clearer: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: the chosen `construct_tender_baby` + body reference
- [ ] **114. `construct_seer_kid`** Kid Construct Seer: young lantern telescope bot
    - Prompt: young lantern telescope bot, robot toy with chunky rounded panels and rivets, chibi proportions, same face and markings as the chosen baby, longer limbs, seer feature clearer: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: the chosen `construct_seer_baby` + body reference
- [ ] **115. `construct_trickster_kid`** Kid Construct Trickster: young wind-up jack-in-the-box bot
    - Prompt: young wind-up jack-in-the-box bot, robot toy with chunky rounded panels and rivets, chibi proportions, same face and markings as the chosen baby, longer limbs, trickster feature clearer: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: the chosen `construct_trickster_baby` + body reference

### Construct teens (levels 10-15): 5 drawings in Ember, then colour-swapped to the other 4 elements

- [ ] **116. `construct_brute_ember_teen`** Teen Ember Construct Brute: grown golem
    - Prompt: grown golem, robot toy with chunky rounded panels and rivets, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: the chosen `construct_brute_kid` + body reference
- [ ] **117. `construct_brute_stone_teen`** Teen Stone Construct Brute: colour swap of #116
    - Prompt: no new drawing; colour-swap the approved `construct_brute_ember_teen` to Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white faceplate
    - Reference: the approved `construct_brute_ember_teen`
- [ ] **118. `construct_brute_frost_teen`** Teen Frost Construct Brute: colour swap of #116
    - Prompt: no new drawing; colour-swap the approved `construct_brute_ember_teen` to Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white faceplate
    - Reference: the approved `construct_brute_ember_teen`
- [ ] **119. `construct_brute_tide_teen`** Teen Tide Construct Brute: colour swap of #116
    - Prompt: no new drawing; colour-swap the approved `construct_brute_ember_teen` to Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white faceplate
    - Reference: the approved `construct_brute_ember_teen`
- [ ] **120. `construct_brute_grove_teen`** Teen Grove Construct Brute: colour swap of #116
    - Prompt: no new drawing; colour-swap the approved `construct_brute_ember_teen` to Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white faceplate
    - Reference: the approved `construct_brute_ember_teen`
- [ ] **121. `construct_guardian_ember_teen`** Teen Ember Construct Guardian: grown tank turret bot
    - Prompt: grown tank turret bot, robot toy with chunky rounded panels and rivets, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: the chosen `construct_guardian_kid` + body reference
- [ ] **122. `construct_guardian_stone_teen`** Teen Stone Construct Guardian: colour swap of #121
    - Prompt: no new drawing; colour-swap the approved `construct_guardian_ember_teen` to Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white faceplate
    - Reference: the approved `construct_guardian_ember_teen`
- [ ] **123. `construct_guardian_frost_teen`** Teen Frost Construct Guardian: colour swap of #121
    - Prompt: no new drawing; colour-swap the approved `construct_guardian_ember_teen` to Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white faceplate
    - Reference: the approved `construct_guardian_ember_teen`
- [ ] **124. `construct_guardian_tide_teen`** Teen Tide Construct Guardian: colour swap of #121
    - Prompt: no new drawing; colour-swap the approved `construct_guardian_ember_teen` to Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white faceplate
    - Reference: the approved `construct_guardian_ember_teen`
- [ ] **125. `construct_guardian_grove_teen`** Teen Grove Construct Guardian: colour swap of #121
    - Prompt: no new drawing; colour-swap the approved `construct_guardian_ember_teen` to Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white faceplate
    - Reference: the approved `construct_guardian_ember_teen`
- [ ] **126. `construct_tender_ember_teen`** Teen Ember Construct Tender: grown watering-can medic bot
    - Prompt: grown watering-can medic bot, robot toy with chunky rounded panels and rivets, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: the chosen `construct_tender_kid` + body reference
- [ ] **127. `construct_tender_stone_teen`** Teen Stone Construct Tender: colour swap of #126
    - Prompt: no new drawing; colour-swap the approved `construct_tender_ember_teen` to Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white faceplate
    - Reference: the approved `construct_tender_ember_teen`
- [ ] **128. `construct_tender_frost_teen`** Teen Frost Construct Tender: colour swap of #126
    - Prompt: no new drawing; colour-swap the approved `construct_tender_ember_teen` to Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white faceplate
    - Reference: the approved `construct_tender_ember_teen`
- [ ] **129. `construct_tender_tide_teen`** Teen Tide Construct Tender: colour swap of #126
    - Prompt: no new drawing; colour-swap the approved `construct_tender_ember_teen` to Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white faceplate
    - Reference: the approved `construct_tender_ember_teen`
- [ ] **130. `construct_tender_grove_teen`** Teen Grove Construct Tender: colour swap of #126
    - Prompt: no new drawing; colour-swap the approved `construct_tender_ember_teen` to Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white faceplate
    - Reference: the approved `construct_tender_ember_teen`
- [ ] **131. `construct_seer_ember_teen`** Teen Ember Construct Seer: grown lantern telescope bot
    - Prompt: grown lantern telescope bot, robot toy with chunky rounded panels and rivets, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: the chosen `construct_seer_kid` + body reference
- [ ] **132. `construct_seer_stone_teen`** Teen Stone Construct Seer: colour swap of #131
    - Prompt: no new drawing; colour-swap the approved `construct_seer_ember_teen` to Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white faceplate
    - Reference: the approved `construct_seer_ember_teen`
- [ ] **133. `construct_seer_frost_teen`** Teen Frost Construct Seer: colour swap of #131
    - Prompt: no new drawing; colour-swap the approved `construct_seer_ember_teen` to Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white faceplate
    - Reference: the approved `construct_seer_ember_teen`
- [ ] **134. `construct_seer_tide_teen`** Teen Tide Construct Seer: colour swap of #131
    - Prompt: no new drawing; colour-swap the approved `construct_seer_ember_teen` to Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white faceplate
    - Reference: the approved `construct_seer_ember_teen`
- [ ] **135. `construct_seer_grove_teen`** Teen Grove Construct Seer: colour swap of #131
    - Prompt: no new drawing; colour-swap the approved `construct_seer_ember_teen` to Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white faceplate
    - Reference: the approved `construct_seer_ember_teen`
- [ ] **136. `construct_trickster_ember_teen`** Teen Ember Construct Trickster: grown wind-up jack-in-the-box bot
    - Prompt: grown wind-up jack-in-the-box bot, robot toy with chunky rounded panels and rivets, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white faceplate
    - Reference: the chosen `construct_trickster_kid` + body reference
- [ ] **137. `construct_trickster_stone_teen`** Teen Stone Construct Trickster: colour swap of #136
    - Prompt: no new drawing; colour-swap the approved `construct_trickster_ember_teen` to Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white faceplate
    - Reference: the approved `construct_trickster_ember_teen`
- [ ] **138. `construct_trickster_frost_teen`** Teen Frost Construct Trickster: colour swap of #136
    - Prompt: no new drawing; colour-swap the approved `construct_trickster_ember_teen` to Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white faceplate
    - Reference: the approved `construct_trickster_ember_teen`
- [ ] **139. `construct_trickster_tide_teen`** Teen Tide Construct Trickster: colour swap of #136
    - Prompt: no new drawing; colour-swap the approved `construct_trickster_ember_teen` to Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white faceplate
    - Reference: the approved `construct_trickster_ember_teen`
- [ ] **140. `construct_trickster_grove_teen`** Teen Grove Construct Trickster: colour swap of #136
    - Prompt: no new drawing; colour-swap the approved `construct_trickster_ember_teen` to Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white faceplate
    - Reference: the approved `construct_trickster_ember_teen`

## Part 5: Crawler (chunky shelled bugs and crabs ONLY: rounded shell, few short thick legs, no spiders, no moths, no long thin legs)

Body reference: `assets/_reference/style_v1/mft_ref_v1_crawler.png`

### Crawler babies (levels 1-5), Ember colours, then colour-swap to the other 4 elements

- [ ] **141. `crawler_brute_baby`** Baby Crawler Brute: baby rhino beetle
    - Prompt: tiny baby rhino beetle, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, newborn proportions (huge head, tiny body), hint of brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [ ] **142. `crawler_guardian_baby`** Baby Crawler Guardian: baby pillbug
    - Prompt: tiny baby pillbug, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, newborn proportions (huge head, tiny body), hint of guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [ ] **143. `crawler_tender_baby`** Baby Crawler Tender: baby ladybug
    - Prompt: tiny baby ladybug, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, newborn proportions (huge head, tiny body), hint of tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [ ] **144. `crawler_seer_baby`** Baby Crawler Seer: baby ghost crab
    - Prompt: tiny baby ghost crab, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, newborn proportions (huge head, tiny body), hint of seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference
- [ ] **145. `crawler_trickster_baby`** Baby Crawler Trickster: baby scorpion
    - Prompt: tiny baby scorpion, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, newborn proportions (huge head, tiny body), hint of trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body reference

### Crawler kids (levels 5-10), Ember colours, then colour-swap

- [ ] **146. `crawler_brute_kid`** Kid Crawler Brute: young rhino beetle
    - Prompt: young rhino beetle, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, same face and markings as the chosen baby, longer limbs, brute feature clearer: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `crawler_brute_baby` + body reference
- [ ] **147. `crawler_guardian_kid`** Kid Crawler Guardian: young pillbug
    - Prompt: young pillbug, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, same face and markings as the chosen baby, longer limbs, guardian feature clearer: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `crawler_guardian_baby` + body reference
- [ ] **148. `crawler_tender_kid`** Kid Crawler Tender: young ladybug
    - Prompt: young ladybug, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, same face and markings as the chosen baby, longer limbs, tender feature clearer: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `crawler_tender_baby` + body reference
- [ ] **149. `crawler_seer_kid`** Kid Crawler Seer: young ghost crab
    - Prompt: young ghost crab, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, same face and markings as the chosen baby, longer limbs, seer feature clearer: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `crawler_seer_baby` + body reference
- [ ] **150. `crawler_trickster_kid`** Kid Crawler Trickster: young scorpion
    - Prompt: young scorpion, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, same face and markings as the chosen baby, longer limbs, trickster feature clearer: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `crawler_trickster_baby` + body reference

### Crawler teens (levels 10-15): the 25 element animals, each its own drawing

- [ ] **151. `crawler_brute_ember_teen`** Teen Ember Crawler Brute: bombardier beetle
    - Prompt: bombardier beetle, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `crawler_brute_kid` + body reference
- [ ] **152. `crawler_brute_stone_teen`** Teen Stone Crawler Brute: rhino beetle
    - Prompt: rhino beetle, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `crawler_brute_kid` + body reference
- [ ] **153. `crawler_brute_frost_teen`** Teen Frost Crawler Brute: king crab
    - Prompt: king crab, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `crawler_brute_kid` + body reference
- [ ] **154. `crawler_brute_tide_teen`** Teen Tide Crawler Brute: coconut crab
    - Prompt: coconut crab, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `crawler_brute_kid` + body reference
- [ ] **155. `crawler_brute_grove_teen`** Teen Grove Crawler Brute: stag beetle
    - Prompt: stag beetle, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `crawler_brute_kid` + body reference
- [ ] **156. `crawler_guardian_ember_teen`** Teen Ember Crawler Guardian: strawberry hermit crab
    - Prompt: strawberry hermit crab, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `crawler_guardian_kid` + body reference
- [ ] **157. `crawler_guardian_stone_teen`** Teen Stone Crawler Guardian: pillbug
    - Prompt: pillbug, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `crawler_guardian_kid` + body reference
- [ ] **158. `crawler_guardian_frost_teen`** Teen Frost Crawler Guardian: giant isopod
    - Prompt: giant isopod, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `crawler_guardian_kid` + body reference
- [ ] **159. `crawler_guardian_tide_teen`** Teen Tide Crawler Guardian: horseshoe crab
    - Prompt: horseshoe crab, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `crawler_guardian_kid` + body reference
- [ ] **160. `crawler_guardian_grove_teen`** Teen Grove Crawler Guardian: tortoise beetle
    - Prompt: tortoise beetle, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `crawler_guardian_kid` + body reference
- [ ] **161. `crawler_tender_ember_teen`** Teen Ember Crawler Tender: ladybug
    - Prompt: ladybug, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `crawler_tender_kid` + body reference
- [ ] **162. `crawler_tender_stone_teen`** Teen Stone Crawler Tender: dung beetle
    - Prompt: dung beetle, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `crawler_tender_kid` + body reference
- [ ] **163. `crawler_tender_frost_teen`** Teen Frost Crawler Tender: alpine snail
    - Prompt: alpine snail, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `crawler_tender_kid` + body reference
- [ ] **164. `crawler_tender_tide_teen`** Teen Tide Crawler Tender: cowrie sea snail
    - Prompt: cowrie sea snail, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `crawler_tender_kid` + body reference
- [ ] **165. `crawler_tender_grove_teen`** Teen Grove Crawler Tender: Christmas beetle
    - Prompt: Christmas beetle, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `crawler_tender_kid` + body reference
- [ ] **166. `crawler_seer_ember_teen`** Teen Ember Crawler Seer: red fiddler crab
    - Prompt: red fiddler crab, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `crawler_seer_kid` + body reference
- [ ] **167. `crawler_seer_stone_teen`** Teen Stone Crawler Seer: ghost crab
    - Prompt: ghost crab, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `crawler_seer_kid` + body reference
- [ ] **168. `crawler_seer_frost_teen`** Teen Frost Crawler Seer: porcelain crab
    - Prompt: porcelain crab, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `crawler_seer_kid` + body reference
- [ ] **169. `crawler_seer_tide_teen`** Teen Tide Crawler Seer: mantis shrimp
    - Prompt: mantis shrimp, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `crawler_seer_kid` + body reference
- [ ] **170. `crawler_seer_grove_teen`** Teen Grove Crawler Seer: tiger beetle
    - Prompt: tiger beetle, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `crawler_seer_kid` + body reference
- [ ] **171. `crawler_trickster_ember_teen`** Teen Ember Crawler Trickster: scorpion
    - Prompt: scorpion, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: the chosen `crawler_trickster_kid` + body reference
- [ ] **172. `crawler_trickster_stone_teen`** Teen Stone Crawler Trickster: click beetle
    - Prompt: click beetle, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly
    - Reference: the chosen `crawler_trickster_kid` + body reference
- [ ] **173. `crawler_trickster_frost_teen`** Teen Frost Crawler Trickster: alpine weevil
    - Prompt: alpine weevil, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly
    - Reference: the chosen `crawler_trickster_kid` + body reference
- [ ] **174. `crawler_trickster_tide_teen`** Teen Tide Crawler Trickster: decorator crab
    - Prompt: decorator crab, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly
    - Reference: the chosen `crawler_trickster_kid` + body reference
- [ ] **175. `crawler_trickster_grove_teen`** Teen Grove Crawler Trickster: green shield bug
    - Prompt: green shield bug, chunky shelled bug or crab with a rounded shell and a few short thick legs (no long thin legs), chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly
    - Reference: the chosen `crawler_trickster_kid` + body reference

## Part 6: Hybrids (single stage, Ember colours, then colour-swap)


### Avian + Beast: winged hoofed beast (griffin/pegasus family)

- [ ] **176. `hybrid_avian_beast_brute`** Avian + Beast Brute: winged bull
    - Prompt: winged bull, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and beast + the chosen `avian_brute_ember_teen` and `beast_brute_ember_teen`
- [ ] **177. `hybrid_avian_beast_guardian`** Avian + Beast Guardian: armoured griffin
    - Prompt: armoured griffin, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and beast + the chosen `avian_guardian_ember_teen` and `beast_guardian_ember_teen`
- [ ] **178. `hybrid_avian_beast_tender`** Avian + Beast Tender: winged cow
    - Prompt: winged cow, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and beast + the chosen `avian_tender_ember_teen` and `beast_tender_ember_teen`
- [ ] **179. `hybrid_avian_beast_seer`** Avian + Beast Seer: owl-faced griffin
    - Prompt: owl-faced griffin, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and beast + the chosen `avian_seer_ember_teen` and `beast_seer_ember_teen`
- [ ] **180. `hybrid_avian_beast_trickster`** Avian + Beast Trickster: pegasus (winged horse)
    - Prompt: pegasus (winged horse), chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and beast + the chosen `avian_trickster_ember_teen` and `beast_trickster_ember_teen`

### Wyrm + Beast: scaly beast (basilisk/hydra family)

- [ ] **181. `hybrid_wyrm_beast_brute`** Wyrm + Beast Brute: scaly beast with monitor lizard / bull brute features
    - Prompt: scaly beast with monitor lizard / bull brute features, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and beast + the chosen `wyrm_brute_ember_teen` and `beast_brute_ember_teen`
- [ ] **182. `hybrid_wyrm_beast_guardian`** Wyrm + Beast Guardian: scaly beast with armoured lizard / elephant guardian features
    - Prompt: scaly beast with armoured lizard / elephant guardian features, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and beast + the chosen `wyrm_guardian_ember_teen` and `beast_guardian_ember_teen`
- [ ] **183. `hybrid_wyrm_beast_tender`** Wyrm + Beast Tender: scaly beast with python / cow tender features
    - Prompt: scaly beast with python / cow tender features, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and beast + the chosen `wyrm_tender_ember_teen` and `beast_tender_ember_teen`
- [ ] **184. `hybrid_wyrm_beast_seer`** Wyrm + Beast Seer: scaly beast with gecko / bear seer features
    - Prompt: scaly beast with gecko / bear seer features, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and beast + the chosen `wyrm_seer_ember_teen` and `beast_seer_ember_teen`
- [ ] **185. `hybrid_wyrm_beast_trickster`** Wyrm + Beast Trickster: scaly beast with snake / horse trickster features
    - Prompt: scaly beast with snake / horse trickster features, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and beast + the chosen `wyrm_trickster_ember_teen` and `beast_trickster_ember_teen`

### Crawler + Construct: rolling ball droid with bug legs or antennae (original design, not BB-8)

- [ ] **186. `hybrid_crawler_construct_brute`** Crawler + Construct Brute: rolling ball droid with short bug legs or antennae (original design, not BB-8) with rhino beetle / golem brute features
    - Prompt: rolling ball droid with short bug legs or antennae (original design, not BB-8) with rhino beetle / golem brute features, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for crawler and construct + the chosen `crawler_brute_ember_teen` and `construct_brute_ember_teen`
- [ ] **187. `hybrid_crawler_construct_guardian`** Crawler + Construct Guardian: rolling ball droid with short bug legs or antennae (original design, not BB-8) with pillbug / tank turret bot guardian features
    - Prompt: rolling ball droid with short bug legs or antennae (original design, not BB-8) with pillbug / tank turret bot guardian features, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for crawler and construct + the chosen `crawler_guardian_ember_teen` and `construct_guardian_ember_teen`
- [ ] **188. `hybrid_crawler_construct_tender`** Crawler + Construct Tender: rolling ball droid with short bug legs or antennae (original design, not BB-8) with ladybug / watering-can medic bot tender features
    - Prompt: rolling ball droid with short bug legs or antennae (original design, not BB-8) with ladybug / watering-can medic bot tender features, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for crawler and construct + the chosen `crawler_tender_ember_teen` and `construct_tender_ember_teen`
- [ ] **189. `hybrid_crawler_construct_seer`** Crawler + Construct Seer: rolling ball droid with short bug legs or antennae (original design, not BB-8) with ghost crab / lantern telescope bot seer features
    - Prompt: rolling ball droid with short bug legs or antennae (original design, not BB-8) with ghost crab / lantern telescope bot seer features, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for crawler and construct + the chosen `crawler_seer_ember_teen` and `construct_seer_ember_teen`
- [ ] **190. `hybrid_crawler_construct_trickster`** Crawler + Construct Trickster: rolling ball droid with short bug legs or antennae (original design, not BB-8) with scorpion / wind-up jack-in-the-box bot trickster features
    - Prompt: rolling ball droid with short bug legs or antennae (original design, not BB-8) with scorpion / wind-up jack-in-the-box bot trickster features, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for crawler and construct + the chosen `crawler_trickster_ember_teen` and `construct_trickster_ember_teen`

### Avian + Wyrm: feathered serpent with wings and a crest

- [ ] **191. `hybrid_avian_wyrm_brute`** Avian + Wyrm Brute: feathered serpent with wings and a crest with wedge-tailed eagle / monitor lizard brute features
    - Prompt: feathered serpent with wings and a crest with wedge-tailed eagle / monitor lizard brute features, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and wyrm + the chosen `avian_brute_ember_teen` and `wyrm_brute_ember_teen`
- [ ] **192. `hybrid_avian_wyrm_guardian`** Avian + Wyrm Guardian: feathered serpent with wings and a crest with hornbill / armoured lizard guardian features
    - Prompt: feathered serpent with wings and a crest with hornbill / armoured lizard guardian features, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and wyrm + the chosen `avian_guardian_ember_teen` and `wyrm_guardian_ember_teen`
- [ ] **193. `hybrid_avian_wyrm_tender`** Avian + Wyrm Tender: feathered serpent with wings and a crest with hen / python tender features
    - Prompt: feathered serpent with wings and a crest with hen / python tender features, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and wyrm + the chosen `avian_tender_ember_teen` and `wyrm_tender_ember_teen`
- [ ] **194. `hybrid_avian_wyrm_seer`** Avian + Wyrm Seer: feathered serpent with wings and a crest with owl / gecko seer features
    - Prompt: feathered serpent with wings and a crest with owl / gecko seer features, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and wyrm + the chosen `avian_seer_ember_teen` and `wyrm_seer_ember_teen`
- [ ] **195. `hybrid_avian_wyrm_trickster`** Avian + Wyrm Trickster: feathered serpent with wings and a crest with crow / snake trickster features
    - Prompt: feathered serpent with wings and a crest with crow / snake trickster features, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and wyrm + the chosen `avian_trickster_ember_teen` and `wyrm_trickster_ember_teen`

### Beast + Crawler: manticore: beast with a scorpion tail

- [ ] **196. `hybrid_beast_crawler_brute`** Beast + Crawler Brute: manticore (beast with a scorpion tail) with bull / rhino beetle brute features
    - Prompt: manticore (beast with a scorpion tail) with bull / rhino beetle brute features, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for beast and crawler + the chosen `beast_brute_ember_teen` and `crawler_brute_ember_teen`
- [ ] **197. `hybrid_beast_crawler_guardian`** Beast + Crawler Guardian: manticore (beast with a scorpion tail) with elephant / pillbug guardian features
    - Prompt: manticore (beast with a scorpion tail) with elephant / pillbug guardian features, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for beast and crawler + the chosen `beast_guardian_ember_teen` and `crawler_guardian_ember_teen`
- [ ] **198. `hybrid_beast_crawler_tender`** Beast + Crawler Tender: manticore (beast with a scorpion tail) with cow / ladybug tender features
    - Prompt: manticore (beast with a scorpion tail) with cow / ladybug tender features, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for beast and crawler + the chosen `beast_tender_ember_teen` and `crawler_tender_ember_teen`
- [ ] **199. `hybrid_beast_crawler_seer`** Beast + Crawler Seer: manticore (beast with a scorpion tail) with bear / ghost crab seer features
    - Prompt: manticore (beast with a scorpion tail) with bear / ghost crab seer features, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for beast and crawler + the chosen `beast_seer_ember_teen` and `crawler_seer_ember_teen`
- [ ] **200. `hybrid_beast_crawler_trickster`** Beast + Crawler Trickster: manticore (beast with a scorpion tail) with horse / scorpion trickster features
    - Prompt: manticore (beast with a scorpion tail) with horse / scorpion trickster features, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for beast and crawler + the chosen `beast_trickster_ember_teen` and `crawler_trickster_ember_teen`

### Avian + Construct: clockwork bird with propeller wings

- [ ] **201. `hybrid_avian_construct_brute`** Avian + Construct Brute: clockwork bird with propeller wings with wedge-tailed eagle / golem brute features
    - Prompt: clockwork bird with propeller wings with wedge-tailed eagle / golem brute features, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and construct + the chosen `avian_brute_ember_teen` and `construct_brute_ember_teen`
- [ ] **202. `hybrid_avian_construct_guardian`** Avian + Construct Guardian: clockwork bird with propeller wings with hornbill / tank turret bot guardian features
    - Prompt: clockwork bird with propeller wings with hornbill / tank turret bot guardian features, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and construct + the chosen `avian_guardian_ember_teen` and `construct_guardian_ember_teen`
- [ ] **203. `hybrid_avian_construct_tender`** Avian + Construct Tender: clockwork bird with propeller wings with hen / watering-can medic bot tender features
    - Prompt: clockwork bird with propeller wings with hen / watering-can medic bot tender features, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and construct + the chosen `avian_tender_ember_teen` and `construct_tender_ember_teen`
- [ ] **204. `hybrid_avian_construct_seer`** Avian + Construct Seer: clockwork bird with propeller wings with owl / lantern telescope bot seer features
    - Prompt: clockwork bird with propeller wings with owl / lantern telescope bot seer features, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and construct + the chosen `avian_seer_ember_teen` and `construct_seer_ember_teen`
- [ ] **205. `hybrid_avian_construct_trickster`** Avian + Construct Trickster: clockwork bird with propeller wings with crow / wind-up jack-in-the-box bot trickster features
    - Prompt: clockwork bird with propeller wings with crow / wind-up jack-in-the-box bot trickster features, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and construct + the chosen `avian_trickster_ember_teen` and `construct_trickster_ember_teen`

### Beast + Construct: mech beast in armour plates and rivets

- [ ] **206. `hybrid_beast_construct_brute`** Beast + Construct Brute: mech beast in armour plates and rivets with bull / golem brute features
    - Prompt: mech beast in armour plates and rivets with bull / golem brute features, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for beast and construct + the chosen `beast_brute_ember_teen` and `construct_brute_ember_teen`
- [ ] **207. `hybrid_beast_construct_guardian`** Beast + Construct Guardian: mech beast in armour plates and rivets with elephant / tank turret bot guardian features
    - Prompt: mech beast in armour plates and rivets with elephant / tank turret bot guardian features, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for beast and construct + the chosen `beast_guardian_ember_teen` and `construct_guardian_ember_teen`
- [ ] **208. `hybrid_beast_construct_tender`** Beast + Construct Tender: mech beast in armour plates and rivets with cow / watering-can medic bot tender features
    - Prompt: mech beast in armour plates and rivets with cow / watering-can medic bot tender features, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for beast and construct + the chosen `beast_tender_ember_teen` and `construct_tender_ember_teen`
- [ ] **209. `hybrid_beast_construct_seer`** Beast + Construct Seer: mech beast in armour plates and rivets with bear / lantern telescope bot seer features
    - Prompt: mech beast in armour plates and rivets with bear / lantern telescope bot seer features, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for beast and construct + the chosen `beast_seer_ember_teen` and `construct_seer_ember_teen`
- [ ] **210. `hybrid_beast_construct_trickster`** Beast + Construct Trickster: mech beast in armour plates and rivets with horse / wind-up jack-in-the-box bot trickster features
    - Prompt: mech beast in armour plates and rivets with horse / wind-up jack-in-the-box bot trickster features, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for beast and construct + the chosen `beast_trickster_ember_teen` and `construct_trickster_ember_teen`

### Wyrm + Crawler: sandworm: segmented serpent with pincers

- [ ] **211. `hybrid_wyrm_crawler_brute`** Wyrm + Crawler Brute: sandworm (segmented serpent with pincers) with monitor lizard / rhino beetle brute features
    - Prompt: sandworm (segmented serpent with pincers) with monitor lizard / rhino beetle brute features, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and crawler + the chosen `wyrm_brute_ember_teen` and `crawler_brute_ember_teen`
- [ ] **212. `hybrid_wyrm_crawler_guardian`** Wyrm + Crawler Guardian: sandworm (segmented serpent with pincers) with armoured lizard / pillbug guardian features
    - Prompt: sandworm (segmented serpent with pincers) with armoured lizard / pillbug guardian features, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and crawler + the chosen `wyrm_guardian_ember_teen` and `crawler_guardian_ember_teen`
- [ ] **213. `hybrid_wyrm_crawler_tender`** Wyrm + Crawler Tender: sandworm (segmented serpent with pincers) with python / ladybug tender features
    - Prompt: sandworm (segmented serpent with pincers) with python / ladybug tender features, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and crawler + the chosen `wyrm_tender_ember_teen` and `crawler_tender_ember_teen`
- [ ] **214. `hybrid_wyrm_crawler_seer`** Wyrm + Crawler Seer: sandworm (segmented serpent with pincers) with gecko / ghost crab seer features
    - Prompt: sandworm (segmented serpent with pincers) with gecko / ghost crab seer features, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and crawler + the chosen `wyrm_seer_ember_teen` and `crawler_seer_ember_teen`
- [ ] **215. `hybrid_wyrm_crawler_trickster`** Wyrm + Crawler Trickster: sandworm (segmented serpent with pincers) with snake / scorpion trickster features
    - Prompt: sandworm (segmented serpent with pincers) with snake / scorpion trickster features, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and crawler + the chosen `wyrm_trickster_ember_teen` and `crawler_trickster_ember_teen`

### Wyrm + Construct: steam-train serpent made of carriages

- [ ] **216. `hybrid_wyrm_construct_brute`** Wyrm + Construct Brute: steam-train serpent made of carriages with monitor lizard / golem brute features
    - Prompt: steam-train serpent made of carriages with monitor lizard / golem brute features, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and construct + the chosen `wyrm_brute_ember_teen` and `construct_brute_ember_teen`
- [ ] **217. `hybrid_wyrm_construct_guardian`** Wyrm + Construct Guardian: steam-train serpent made of carriages with armoured lizard / tank turret bot guardian features
    - Prompt: steam-train serpent made of carriages with armoured lizard / tank turret bot guardian features, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and construct + the chosen `wyrm_guardian_ember_teen` and `construct_guardian_ember_teen`
- [ ] **218. `hybrid_wyrm_construct_tender`** Wyrm + Construct Tender: steam-train serpent made of carriages with python / watering-can medic bot tender features
    - Prompt: steam-train serpent made of carriages with python / watering-can medic bot tender features, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and construct + the chosen `wyrm_tender_ember_teen` and `construct_tender_ember_teen`
- [ ] **219. `hybrid_wyrm_construct_seer`** Wyrm + Construct Seer: steam-train serpent made of carriages with gecko / lantern telescope bot seer features
    - Prompt: steam-train serpent made of carriages with gecko / lantern telescope bot seer features, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and construct + the chosen `wyrm_seer_ember_teen` and `construct_seer_ember_teen`
- [ ] **220. `hybrid_wyrm_construct_trickster`** Wyrm + Construct Trickster: steam-train serpent made of carriages with snake / wind-up jack-in-the-box bot trickster features
    - Prompt: steam-train serpent made of carriages with snake / wind-up jack-in-the-box bot trickster features, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for wyrm and construct + the chosen `wyrm_trickster_ember_teen` and `construct_trickster_ember_teen`

### Avian + Crawler: beetle-bird: bird with a shiny beetle shell over its wings and short antennae

- [ ] **221. `hybrid_avian_crawler_brute`** Avian + Crawler Brute: beetle-bird (bird with a shiny beetle shell over its wings and short antennae) with wedge-tailed eagle / rhino beetle brute features
    - Prompt: beetle-bird (bird with a shiny beetle shell over its wings and short antennae) with wedge-tailed eagle / rhino beetle brute features, chibi proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and crawler + the chosen `avian_brute_ember_teen` and `crawler_brute_ember_teen`
- [ ] **222. `hybrid_avian_crawler_guardian`** Avian + Crawler Guardian: beetle-bird (bird with a shiny beetle shell over its wings and short antennae) with hornbill / pillbug guardian features
    - Prompt: beetle-bird (bird with a shiny beetle shell over its wings and short antennae) with hornbill / pillbug guardian features, chibi proportions, guardian feature: armour plates placed wherever they read best on this animal (shoulders, chest, legs, jaw or back), sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and crawler + the chosen `avian_guardian_ember_teen` and `crawler_guardian_ember_teen`
- [ ] **223. `hybrid_avian_crawler_tender`** Avian + Crawler Tender: beetle-bird (bird with a shiny beetle shell over its wings and short antennae) with hen / ladybug tender features
    - Prompt: beetle-bird (bird with a shiny beetle shell over its wings and short antennae) with hen / ladybug tender features, chibi proportions, tender feature: soft round shape, gentle eyes, a leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and crawler + the chosen `avian_tender_ember_teen` and `crawler_tender_ember_teen`
- [ ] **224. `hybrid_avian_crawler_seer`** Avian + Crawler Seer: beetle-bird (bird with a shiny beetle shell over its wings and short antennae) with owl / ghost crab seer features
    - Prompt: beetle-bird (bird with a shiny beetle shell over its wings and short antennae) with owl / ghost crab seer features, chibi proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and crawler + the chosen `avian_seer_ember_teen` and `crawler_seer_ember_teen`
- [ ] **225. `hybrid_avian_crawler_trickster`** Avian + Crawler Trickster: beetle-bird (bird with a shiny beetle shell over its wings and short antennae) with crow / scorpion trickster features
    - Prompt: beetle-bird (bird with a shiny beetle shell over its wings and short antennae) with crow / scorpion trickster features, chibi proportions, trickster feature: small and nimble, sly grin, a curly tail or antenna-like crest in this animal's own style; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly
    - Reference: body references for avian and crawler + the chosen `avian_trickster_ember_teen` and `crawler_trickster_ember_teen`
