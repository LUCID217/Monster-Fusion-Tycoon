# 009: Creature redesign, one monster at a time

**Status:** open (written 2026-12-02 with Eugene). Design reference: the doc "MFT creature design flow chart" (https://claude.ai/artifact/47FZD3m4Up2Mpiwz7YZSEQ).

**Goal:** generate the new creature art in order, top to bottom: 225 monsters. Work through the checklist below one monster at a time and tick each one off when it's done. **Art only:** no game code, saves or `dist/` changes in this brief. Wiring the art into the game is a later brief.

## Decisions already made (don't reopen)
- Each creature is built from three rules. **Body** picks the animal family, **class** picks the animal, and **element** picks the local cousin and colour.
- **Colour:** multi-tone per element, in the "orange swap" style. The element palette is the main colour, with a white belly, a second shading tone (lilac for now) and real eye colour. It is not the old greyscale-plus-gradient-map.
- **Growth stages:** Baby (levels 1-5) and Kid (levels 5-10) are drawn per body × class. Teen (levels 10-15) is the element animal. Hybrids are a single stage.
- **Style:** vinyl toy. Thick dark-plum outline #2A2238, chunky rounded forms, glossy highlight, single figure, centred, transparent background, no ground line, no text. Original IP only (no Pokemon, Digimon or Palworld look-alikes, no BB-8).
- Element FX are a code overlay. Don't paint flames, ice or leaves around the creature.

## Before you start (needs Eugene)
- **Prompts come only from `_prompts/` files written in the chat (brief 010). Don't build or reword prompts.**
- **The style freeze.** `configs/mft_style_v1.json` only lets unattended runs change seeds, elements and types. Per-monster wording is a prompt change, so make a **v2 candidate** config: v1's references, workflow and settings, plus a per-monster `subject` field and the multi-tone colour wording. Show Eugene one test monster (`avian_brute_baby`) and get v2 approved before running the list.
- Consider the greyscale references (v1.1) for v2, since v1's Ember-only references leak orange into the other elements.
- **Numbering.** This is brief 009. Reports from here start at 015. The branch's local 005/007 brief numbers clash with main, so ask Eugene whether to renumber them.

## Per-monster workflow (the same for every line)
1. Generate **6 seeds** of the same monster, all in the **same neutral pose**: standing, front three-quarter view, calm and friendly. Default seeds: 1111, 2222, 3333, 4444, 5555, 6666. Skip 7777, which makes multi-figure sheets on v1.
2. **Don't ask for different poses or expressions in one batch.** That's what makes the model draw multi-figure sheets and drift. Expressions (smiling, serious, angry for the Ring) are a separate later pass, made from the chosen image.
3. Build a contact sheet of the 6. Eugene picks one, or picks none and you re-roll with new seeds. Don't move on to the next monster until he has approved this one.
4. Save the pick as `assets/creatures/<code>.png` (transparent PNG) and record its seed and settings in the manifest.
5. **Babies, kids and hybrids:** generate in Ember, then make the other 4 elements by colour-swapping the warm hues to each element palette (keeping white, lilac and eye colours), as in `art-compare/2026-12-02-avian-colour-compare.png`. **Teens** are their own drawing per element.
6. **Tick only on Eugene's say-so.** A box is ticked only when Eugene says he's happy with that design in the chat. Passing the checks below is not enough. When you tick it, add a line under the item: `- Approved: <date> · seed <n> · assets/creatures/<code>.png`. If he asks for changes, leave the box unticked and add a `- Notes:` line instead.
7. **Checks before you show him:** single figure, nothing clipped, face visible, outline plum and even, no orange left in non-Ember versions, reads clearly at 64px, and it is obviously the same family as its body's siblings.

## Element palettes (light / mid / dark)
Ember #FFB36B / #F2673A / #A8322A · Stone #D9C7A7 / #A88B62 / #6B5640 · Frost #E6F6FF / #9FD4F2 / #4E8FC7 · Tide #7FE0D8 / #2BA6B5 / #19607A · Grove #B8E07A / #6BB34A / #2F6E3A

## Checklist
Order: Avian, Beast, Wyrm, Construct, Crawler, then hybrids. Within each body: 5 babies, 5 kids, then 25 teens. Finish and get sign-off on a whole body before starting the next. Class features: Brute is bulky with a strong brow or small horns, Guardian has armour or a shell, Tender is soft and leafy, Seer has big watchful eyes and a forehead gem, Trickster is small and sly with a curly tail or antennae.

## Part 1: Avian (birds, round chick proportions (round body, big head, stubby wings, three-toed feet))

Body reference: `assets/_reference/style_v1/mft_ref_v1_avian.png`

### Avian babies (levels 1-5), Ember colours, then colour-swap to the other 4 elements

- [ ] **1. `avian_brute_baby`** Baby Avian Brute: baby wedge-tailed eagle
    - Prompt: tiny baby wedge-tailed eagle, birds, newborn proportions (huge head, tiny body), hint of brute feature: bulky, heavy-set, strong brow or small horns
    - Reference: body reference
- [ ] **2. `avian_guardian_baby`** Baby Avian Guardian: baby goose
    - Prompt: tiny baby goose, birds, newborn proportions (huge head, tiny body), hint of guardian feature: armour plates or a shell on the back, sturdy stance
    - Reference: body reference
- [ ] **3. `avian_tender_baby`** Baby Avian Tender: baby hen
    - Prompt: tiny baby hen, birds, newborn proportions (huge head, tiny body), hint of tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body reference
- [ ] **4. `avian_seer_baby`** Baby Avian Seer: baby owl
    - Prompt: tiny baby owl, birds, newborn proportions (huge head, tiny body), hint of seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body reference
- [ ] **5. `avian_trickster_baby`** Baby Avian Trickster: baby crow
    - Prompt: tiny baby crow, birds, newborn proportions (huge head, tiny body), hint of trickster feature: small and nimble, sly grin, curly tail or long antennae
    - Reference: body reference

### Avian kids (levels 5-10), Ember colours, then colour-swap

- [ ] **6. `avian_brute_kid`** Kid Avian Brute: young wedge-tailed eagle
    - Prompt: young wedge-tailed eagle, same face and markings as the chosen baby, longer limbs, brute feature clearer: bulky, heavy-set, strong brow or small horns
    - Reference: the chosen `avian_brute_baby` + body reference
- [ ] **7. `avian_guardian_kid`** Kid Avian Guardian: young goose
    - Prompt: young goose, same face and markings as the chosen baby, longer limbs, guardian feature clearer: armour plates or a shell on the back, sturdy stance
    - Reference: the chosen `avian_guardian_baby` + body reference
- [ ] **8. `avian_tender_kid`** Kid Avian Tender: young hen
    - Prompt: young hen, same face and markings as the chosen baby, longer limbs, tender feature clearer: soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: the chosen `avian_tender_baby` + body reference
- [ ] **9. `avian_seer_kid`** Kid Avian Seer: young owl
    - Prompt: young owl, same face and markings as the chosen baby, longer limbs, seer feature clearer: very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: the chosen `avian_seer_baby` + body reference
- [ ] **10. `avian_trickster_kid`** Kid Avian Trickster: young crow
    - Prompt: young crow, same face and markings as the chosen baby, longer limbs, trickster feature clearer: small and nimble, sly grin, curly tail or long antennae
    - Reference: the chosen `avian_trickster_baby` + body reference

### Avian teens (levels 10-15): the 25 element animals, each its own drawing

- [ ] **11. `avian_brute_ember_teen`** Teen Ember Avian Brute: wedge-tailed eagle
    - Prompt: wedge-tailed eagle, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_brute_kid` + body reference
- [ ] **12. `avian_brute_stone_teen`** Teen Stone Avian Brute: cassowary
    - Prompt: cassowary, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_brute_kid` + body reference
- [ ] **13. `avian_brute_frost_teen`** Teen Frost Avian Brute: giant petrel
    - Prompt: giant petrel, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_brute_kid` + body reference
- [ ] **14. `avian_brute_tide_teen`** Teen Tide Avian Brute: white-bellied sea eagle
    - Prompt: white-bellied sea eagle, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_brute_kid` + body reference
- [ ] **15. `avian_brute_grove_teen`** Teen Grove Avian Brute: harpy eagle
    - Prompt: harpy eagle, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_brute_kid` + body reference
- [ ] **16. `avian_guardian_ember_teen`** Teen Ember Avian Guardian: helmeted hornbill
    - Prompt: helmeted hornbill, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_guardian_kid` + body reference
- [ ] **17. `avian_guardian_stone_teen`** Teen Stone Avian Guardian: emu
    - Prompt: emu, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_guardian_kid` + body reference
- [ ] **18. `avian_guardian_frost_teen`** Teen Frost Avian Guardian: snow goose
    - Prompt: snow goose, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_guardian_kid` + body reference
- [ ] **19. `avian_guardian_tide_teen`** Teen Tide Avian Guardian: pelican
    - Prompt: pelican, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_guardian_kid` + body reference
- [ ] **20. `avian_guardian_grove_teen`** Teen Grove Avian Guardian: brush turkey
    - Prompt: brush turkey, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_guardian_kid` + body reference
- [ ] **21. `avian_tender_ember_teen`** Teen Ember Avian Tender: hen
    - Prompt: hen, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_tender_kid` + body reference
- [ ] **22. `avian_tender_stone_teen`** Teen Stone Avian Tender: rock pigeon
    - Prompt: rock pigeon, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_tender_kid` + body reference
- [ ] **23. `avian_tender_frost_teen`** Teen Frost Avian Tender: ptarmigan
    - Prompt: ptarmigan, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_tender_kid` + body reference
- [ ] **24. `avian_tender_tide_teen`** Teen Tide Avian Tender: duck
    - Prompt: duck, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_tender_kid` + body reference
- [ ] **25. `avian_tender_grove_teen`** Teen Grove Avian Tender: rainbow lorikeet
    - Prompt: rainbow lorikeet, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_tender_kid` + body reference
- [ ] **26. `avian_seer_ember_teen`** Teen Ember Avian Seer: owl
    - Prompt: owl, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_seer_kid` + body reference
- [ ] **27. `avian_seer_stone_teen`** Teen Stone Avian Seer: tawny frogmouth
    - Prompt: tawny frogmouth, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_seer_kid` + body reference
- [ ] **28. `avian_seer_frost_teen`** Teen Frost Avian Seer: penguin
    - Prompt: penguin, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_seer_kid` + body reference
- [ ] **29. `avian_seer_tide_teen`** Teen Tide Avian Seer: seagull
    - Prompt: seagull, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_seer_kid` + body reference
- [ ] **30. `avian_seer_grove_teen`** Teen Grove Avian Seer: kookaburra
    - Prompt: kookaburra, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_seer_kid` + body reference
- [ ] **31. `avian_trickster_ember_teen`** Teen Ember Avian Trickster: firehawk kite
    - Prompt: firehawk kite, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_trickster_kid` + body reference
- [ ] **32. `avian_trickster_stone_teen`** Teen Stone Avian Trickster: crow
    - Prompt: crow, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_trickster_kid` + body reference
- [ ] **33. `avian_trickster_frost_teen`** Teen Frost Avian Trickster: raven
    - Prompt: raven, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_trickster_kid` + body reference
- [ ] **34. `avian_trickster_tide_teen`** Teen Tide Avian Trickster: frigatebird
    - Prompt: frigatebird, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_trickster_kid` + body reference
- [ ] **35. `avian_trickster_grove_teen`** Teen Grove Avian Trickster: lyrebird
    - Prompt: lyrebird, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `avian_trickster_kid` + body reference

## Part 2: Beast (big four-legged mammals, chubby baby-hippo proportions (oversized round head, short legs))

Body reference: `assets/_reference/style_v1/mft_ref_v1_beast.png`

### Beast babies (levels 1-5), Ember colours, then colour-swap to the other 4 elements

- [ ] **36. `beast_brute_baby`** Baby Beast Brute: baby bull
    - Prompt: tiny baby bull, big four-legged mammals, newborn proportions (huge head, tiny body), hint of brute feature: bulky, heavy-set, strong brow or small horns
    - Reference: body reference
- [ ] **37. `beast_guardian_baby`** Baby Beast Guardian: baby elephant
    - Prompt: tiny baby elephant, big four-legged mammals, newborn proportions (huge head, tiny body), hint of guardian feature: armour plates or a shell on the back, sturdy stance
    - Reference: body reference
- [ ] **38. `beast_tender_baby`** Baby Beast Tender: baby cow
    - Prompt: tiny baby cow, big four-legged mammals, newborn proportions (huge head, tiny body), hint of tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body reference
- [ ] **39. `beast_seer_baby`** Baby Beast Seer: baby bear
    - Prompt: tiny baby bear, big four-legged mammals, newborn proportions (huge head, tiny body), hint of seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body reference
- [ ] **40. `beast_trickster_baby`** Baby Beast Trickster: baby horse
    - Prompt: tiny baby horse, big four-legged mammals, newborn proportions (huge head, tiny body), hint of trickster feature: small and nimble, sly grin, curly tail or long antennae
    - Reference: body reference

### Beast kids (levels 5-10), Ember colours, then colour-swap

- [ ] **41. `beast_brute_kid`** Kid Beast Brute: young bull
    - Prompt: young bull, same face and markings as the chosen baby, longer limbs, brute feature clearer: bulky, heavy-set, strong brow or small horns
    - Reference: the chosen `beast_brute_baby` + body reference
- [ ] **42. `beast_guardian_kid`** Kid Beast Guardian: young elephant
    - Prompt: young elephant, same face and markings as the chosen baby, longer limbs, guardian feature clearer: armour plates or a shell on the back, sturdy stance
    - Reference: the chosen `beast_guardian_baby` + body reference
- [ ] **43. `beast_tender_kid`** Kid Beast Tender: young cow
    - Prompt: young cow, same face and markings as the chosen baby, longer limbs, tender feature clearer: soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: the chosen `beast_tender_baby` + body reference
- [ ] **44. `beast_seer_kid`** Kid Beast Seer: young bear
    - Prompt: young bear, same face and markings as the chosen baby, longer limbs, seer feature clearer: very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: the chosen `beast_seer_baby` + body reference
- [ ] **45. `beast_trickster_kid`** Kid Beast Trickster: young horse
    - Prompt: young horse, same face and markings as the chosen baby, longer limbs, trickster feature clearer: small and nimble, sly grin, curly tail or long antennae
    - Reference: the chosen `beast_trickster_baby` + body reference

### Beast teens (levels 10-15): the 25 element animals, each its own drawing

- [ ] **46. `beast_brute_ember_teen`** Teen Ember Beast Brute: bull
    - Prompt: bull, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_brute_kid` + body reference
- [ ] **47. `beast_brute_stone_teen`** Teen Stone Beast Brute: rhino
    - Prompt: rhino, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_brute_kid` + body reference
- [ ] **48. `beast_brute_frost_teen`** Teen Frost Beast Brute: musk ox
    - Prompt: musk ox, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_brute_kid` + body reference
- [ ] **49. `beast_brute_tide_teen`** Teen Tide Beast Brute: hippo
    - Prompt: hippo, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_brute_kid` + body reference
- [ ] **50. `beast_brute_grove_teen`** Teen Grove Beast Brute: water buffalo
    - Prompt: water buffalo, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_brute_kid` + body reference
- [ ] **51. `beast_guardian_ember_teen`** Teen Ember Beast Guardian: Cape buffalo
    - Prompt: Cape buffalo, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_guardian_kid` + body reference
- [ ] **52. `beast_guardian_stone_teen`** Teen Stone Beast Guardian: elephant
    - Prompt: elephant, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_guardian_kid` + body reference
- [ ] **53. `beast_guardian_frost_teen`** Teen Frost Beast Guardian: woolly mammoth
    - Prompt: woolly mammoth, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_guardian_kid` + body reference
- [ ] **54. `beast_guardian_tide_teen`** Teen Tide Beast Guardian: walrus
    - Prompt: walrus, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_guardian_kid` + body reference
- [ ] **55. `beast_guardian_grove_teen`** Teen Grove Beast Guardian: forest elephant
    - Prompt: forest elephant, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_guardian_kid` + body reference
- [ ] **56. `beast_tender_ember_teen`** Teen Ember Beast Tender: Highland cow
    - Prompt: Highland cow, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_tender_kid` + body reference
- [ ] **57. `beast_tender_stone_teen`** Teen Stone Beast Tender: cow
    - Prompt: cow, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_tender_kid` + body reference
- [ ] **58. `beast_tender_frost_teen`** Teen Frost Beast Tender: yak
    - Prompt: yak, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_tender_kid` + body reference
- [ ] **59. `beast_tender_tide_teen`** Teen Tide Beast Tender: manatee
    - Prompt: manatee, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_tender_kid` + body reference
- [ ] **60. `beast_tender_grove_teen`** Teen Grove Beast Tender: tapir
    - Prompt: tapir, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_tender_kid` + body reference
- [ ] **61. `beast_seer_ember_teen`** Teen Ember Beast Seer: sun bear
    - Prompt: sun bear, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_seer_kid` + body reference
- [ ] **62. `beast_seer_stone_teen`** Teen Stone Beast Seer: grizzly bear
    - Prompt: grizzly bear, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_seer_kid` + body reference
- [ ] **63. `beast_seer_frost_teen`** Teen Frost Beast Seer: polar bear
    - Prompt: polar bear, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_seer_kid` + body reference
- [ ] **64. `beast_seer_tide_teen`** Teen Tide Beast Seer: Kodiak bear
    - Prompt: Kodiak bear, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_seer_kid` + body reference
- [ ] **65. `beast_seer_grove_teen`** Teen Grove Beast Seer: giant panda
    - Prompt: giant panda, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_seer_kid` + body reference
- [ ] **66. `beast_trickster_ember_teen`** Teen Ember Beast Trickster: brumby
    - Prompt: brumby, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_trickster_kid` + body reference
- [ ] **67. `beast_trickster_stone_teen`** Teen Stone Beast Trickster: donkey
    - Prompt: donkey, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_trickster_kid` + body reference
- [ ] **68. `beast_trickster_frost_teen`** Teen Frost Beast Trickster: reindeer
    - Prompt: reindeer, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_trickster_kid` + body reference
- [ ] **69. `beast_trickster_tide_teen`** Teen Tide Beast Trickster: zebra
    - Prompt: zebra, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_trickster_kid` + body reference
- [ ] **70. `beast_trickster_grove_teen`** Teen Grove Beast Trickster: red kangaroo
    - Prompt: red kangaroo, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `beast_trickster_kid` + body reference

## Part 3: Wyrm (Australian snakes and lizards, long low scaly body, chibi head)

Body reference: `assets/_reference/style_v1/mft_ref_v1_wyrm.png` (Wyrm: use the Grok master `assets/_reference/wyrm_master/wyrm_master_v1_clean.png` for shape)

### Wyrm babies (levels 1-5), Ember colours, then colour-swap to the other 4 elements

- [ ] **71. `wyrm_brute_baby`** Baby Wyrm Brute: baby monitor lizard
    - Prompt: tiny baby monitor lizard, Australian snakes and lizards, newborn proportions (huge head, tiny body), hint of brute feature: bulky, heavy-set, strong brow or small horns
    - Reference: body reference
- [ ] **72. `wyrm_guardian_baby`** Baby Wyrm Guardian: baby armoured lizard
    - Prompt: tiny baby armoured lizard, Australian snakes and lizards, newborn proportions (huge head, tiny body), hint of guardian feature: armour plates or a shell on the back, sturdy stance
    - Reference: body reference
- [ ] **73. `wyrm_tender_baby`** Baby Wyrm Tender: baby python
    - Prompt: tiny baby python, Australian snakes and lizards, newborn proportions (huge head, tiny body), hint of tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body reference
- [ ] **74. `wyrm_seer_baby`** Baby Wyrm Seer: baby gecko
    - Prompt: tiny baby gecko, Australian snakes and lizards, newborn proportions (huge head, tiny body), hint of seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body reference
- [ ] **75. `wyrm_trickster_baby`** Baby Wyrm Trickster: baby snake
    - Prompt: tiny baby snake, Australian snakes and lizards, newborn proportions (huge head, tiny body), hint of trickster feature: small and nimble, sly grin, curly tail or long antennae
    - Reference: body reference

### Wyrm kids (levels 5-10), Ember colours, then colour-swap

- [ ] **76. `wyrm_brute_kid`** Kid Wyrm Brute: young monitor lizard
    - Prompt: young monitor lizard, same face and markings as the chosen baby, longer limbs, brute feature clearer: bulky, heavy-set, strong brow or small horns
    - Reference: the chosen `wyrm_brute_baby` + body reference
- [ ] **77. `wyrm_guardian_kid`** Kid Wyrm Guardian: young armoured lizard
    - Prompt: young armoured lizard, same face and markings as the chosen baby, longer limbs, guardian feature clearer: armour plates or a shell on the back, sturdy stance
    - Reference: the chosen `wyrm_guardian_baby` + body reference
- [ ] **78. `wyrm_tender_kid`** Kid Wyrm Tender: young python
    - Prompt: young python, same face and markings as the chosen baby, longer limbs, tender feature clearer: soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: the chosen `wyrm_tender_baby` + body reference
- [ ] **79. `wyrm_seer_kid`** Kid Wyrm Seer: young gecko
    - Prompt: young gecko, same face and markings as the chosen baby, longer limbs, seer feature clearer: very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: the chosen `wyrm_seer_baby` + body reference
- [ ] **80. `wyrm_trickster_kid`** Kid Wyrm Trickster: young snake
    - Prompt: young snake, same face and markings as the chosen baby, longer limbs, trickster feature clearer: small and nimble, sly grin, curly tail or long antennae
    - Reference: the chosen `wyrm_trickster_baby` + body reference

### Wyrm teens (levels 10-15): the 25 element animals, each its own drawing

- [ ] **81. `wyrm_brute_ember_teen`** Teen Ember Wyrm Brute: perentie
    - Prompt: perentie, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_brute_kid` + body reference
- [ ] **82. `wyrm_brute_stone_teen`** Teen Stone Wyrm Brute: Komodo dragon
    - Prompt: Komodo dragon, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_brute_kid` + body reference
- [ ] **83. `wyrm_brute_frost_teen`** Teen Frost Wyrm Brute: white python
    - Prompt: white python, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_brute_kid` + body reference
- [ ] **84. `wyrm_brute_tide_teen`** Teen Tide Wyrm Brute: saltwater crocodile
    - Prompt: saltwater crocodile, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_brute_kid` + body reference
- [ ] **85. `wyrm_brute_grove_teen`** Teen Grove Wyrm Brute: lace monitor
    - Prompt: lace monitor, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_brute_kid` + body reference
- [ ] **86. `wyrm_guardian_ember_teen`** Teen Ember Wyrm Guardian: thorny devil
    - Prompt: thorny devil, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_guardian_kid` + body reference
- [ ] **87. `wyrm_guardian_stone_teen`** Teen Stone Wyrm Guardian: shingleback skink
    - Prompt: shingleback skink, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_guardian_kid` + body reference
- [ ] **88. `wyrm_guardian_frost_teen`** Teen Frost Wyrm Guardian: armadillo lizard
    - Prompt: armadillo lizard, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_guardian_kid` + body reference
- [ ] **89. `wyrm_guardian_tide_teen`** Teen Tide Wyrm Guardian: sea turtle
    - Prompt: sea turtle, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_guardian_kid` + body reference
- [ ] **90. `wyrm_guardian_grove_teen`** Teen Grove Wyrm Guardian: frill-necked lizard
    - Prompt: frill-necked lizard, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_guardian_kid` + body reference
- [ ] **91. `wyrm_tender_ember_teen`** Teen Ember Wyrm Tender: woma python
    - Prompt: woma python, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_tender_kid` + body reference
- [ ] **92. `wyrm_tender_stone_teen`** Teen Stone Wyrm Tender: carpet python
    - Prompt: carpet python, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_tender_kid` + body reference
- [ ] **93. `wyrm_tender_frost_teen`** Teen Frost Wyrm Tender: albino python
    - Prompt: albino python, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_tender_kid` + body reference
- [ ] **94. `wyrm_tender_tide_teen`** Teen Tide Wyrm Tender: olive sea snake
    - Prompt: olive sea snake, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_tender_kid` + body reference
- [ ] **95. `wyrm_tender_grove_teen`** Teen Grove Wyrm Tender: green tree python
    - Prompt: green tree python, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_tender_kid` + body reference
- [ ] **96. `wyrm_seer_ember_teen`** Teen Ember Wyrm Seer: knob-tailed gecko
    - Prompt: knob-tailed gecko, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_seer_kid` + body reference
- [ ] **97. `wyrm_seer_stone_teen`** Teen Stone Wyrm Seer: leaf-tailed gecko
    - Prompt: leaf-tailed gecko, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_seer_kid` + body reference
- [ ] **98. `wyrm_seer_frost_teen`** Teen Frost Wyrm Seer: pale cave gecko
    - Prompt: pale cave gecko, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_seer_kid` + body reference
- [ ] **99. `wyrm_seer_tide_teen`** Teen Tide Wyrm Seer: marine iguana
    - Prompt: marine iguana, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_seer_kid` + body reference
- [ ] **100. `wyrm_seer_grove_teen`** Teen Grove Wyrm Seer: chameleon
    - Prompt: chameleon, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_seer_kid` + body reference
- [ ] **101. `wyrm_trickster_ember_teen`** Teen Ember Wyrm Trickster: death adder
    - Prompt: death adder, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_trickster_kid` + body reference
- [ ] **102. `wyrm_trickster_stone_teen`** Teen Stone Wyrm Trickster: eastern brown snake
    - Prompt: eastern brown snake, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_trickster_kid` + body reference
- [ ] **103. `wyrm_trickster_frost_teen`** Teen Frost Wyrm Trickster: white-lipped snake
    - Prompt: white-lipped snake, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_trickster_kid` + body reference
- [ ] **104. `wyrm_trickster_tide_teen`** Teen Tide Wyrm Trickster: sea krait
    - Prompt: sea krait, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_trickster_kid` + body reference
- [ ] **105. `wyrm_trickster_grove_teen`** Teen Grove Wyrm Trickster: vine snake
    - Prompt: vine snake, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `wyrm_trickster_kid` + body reference

## Part 4: Construct (robot toys, chunky rounded panels and rivets; element = material (Ember forged iron, Stone clay, Frost glass, Tide brass diving gear, Grove wicker))

Body reference: `assets/_reference/style_v1/mft_ref_v1_construct.png`

### Construct babies (levels 1-5), Ember colours, then colour-swap to the other 4 elements

- [ ] **106. `construct_brute_baby`** Baby Construct Brute: baby golem
    - Prompt: tiny baby golem, robot toys, newborn proportions (huge head, tiny body), hint of brute feature: bulky, heavy-set, strong brow or small horns
    - Reference: body reference
- [ ] **107. `construct_guardian_baby`** Baby Construct Guardian: baby tank turret bot
    - Prompt: tiny baby tank turret bot, robot toys, newborn proportions (huge head, tiny body), hint of guardian feature: armour plates or a shell on the back, sturdy stance
    - Reference: body reference
- [ ] **108. `construct_tender_baby`** Baby Construct Tender: baby watering-can medic bot
    - Prompt: tiny baby watering-can medic bot, robot toys, newborn proportions (huge head, tiny body), hint of tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body reference
- [ ] **109. `construct_seer_baby`** Baby Construct Seer: baby lantern telescope bot
    - Prompt: tiny baby lantern telescope bot, robot toys, newborn proportions (huge head, tiny body), hint of seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body reference
- [ ] **110. `construct_trickster_baby`** Baby Construct Trickster: baby wind-up jack-in-the-box bot
    - Prompt: tiny baby wind-up jack-in-the-box bot, robot toys, newborn proportions (huge head, tiny body), hint of trickster feature: small and nimble, sly grin, curly tail or long antennae
    - Reference: body reference

### Construct kids (levels 5-10), Ember colours, then colour-swap

- [ ] **111. `construct_brute_kid`** Kid Construct Brute: young golem
    - Prompt: young golem, same face and markings as the chosen baby, longer limbs, brute feature clearer: bulky, heavy-set, strong brow or small horns
    - Reference: the chosen `construct_brute_baby` + body reference
- [ ] **112. `construct_guardian_kid`** Kid Construct Guardian: young tank turret bot
    - Prompt: young tank turret bot, same face and markings as the chosen baby, longer limbs, guardian feature clearer: armour plates or a shell on the back, sturdy stance
    - Reference: the chosen `construct_guardian_baby` + body reference
- [ ] **113. `construct_tender_kid`** Kid Construct Tender: young watering-can medic bot
    - Prompt: young watering-can medic bot, same face and markings as the chosen baby, longer limbs, tender feature clearer: soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: the chosen `construct_tender_baby` + body reference
- [ ] **114. `construct_seer_kid`** Kid Construct Seer: young lantern telescope bot
    - Prompt: young lantern telescope bot, same face and markings as the chosen baby, longer limbs, seer feature clearer: very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: the chosen `construct_seer_baby` + body reference
- [ ] **115. `construct_trickster_kid`** Kid Construct Trickster: young wind-up jack-in-the-box bot
    - Prompt: young wind-up jack-in-the-box bot, same face and markings as the chosen baby, longer limbs, trickster feature clearer: small and nimble, sly grin, curly tail or long antennae
    - Reference: the chosen `construct_trickster_baby` + body reference

### Construct teens (levels 10-15): the 25 element animals, each its own drawing

- [ ] **116. `construct_brute_ember_teen`** Teen Ember Construct Brute: forged-iron golem
    - Prompt: forged-iron golem, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_brute_kid` + body reference
- [ ] **117. `construct_brute_stone_teen`** Teen Stone Construct Brute: clay golem
    - Prompt: clay golem, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_brute_kid` + body reference
- [ ] **118. `construct_brute_frost_teen`** Teen Frost Construct Brute: glass golem
    - Prompt: glass golem, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_brute_kid` + body reference
- [ ] **119. `construct_brute_tide_teen`** Teen Tide Construct Brute: brass diving-suit golem
    - Prompt: brass diving-suit golem, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_brute_kid` + body reference
- [ ] **120. `construct_brute_grove_teen`** Teen Grove Construct Brute: wicker golem
    - Prompt: wicker golem, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_brute_kid` + body reference
- [ ] **121. `construct_guardian_ember_teen`** Teen Ember Construct Guardian: forged-iron tank bot
    - Prompt: forged-iron tank bot, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_guardian_kid` + body reference
- [ ] **122. `construct_guardian_stone_teen`** Teen Stone Construct Guardian: clay tank bot
    - Prompt: clay tank bot, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_guardian_kid` + body reference
- [ ] **123. `construct_guardian_frost_teen`** Teen Frost Construct Guardian: glass tank bot
    - Prompt: glass tank bot, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_guardian_kid` + body reference
- [ ] **124. `construct_guardian_tide_teen`** Teen Tide Construct Guardian: brass tank bot
    - Prompt: brass tank bot, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_guardian_kid` + body reference
- [ ] **125. `construct_guardian_grove_teen`** Teen Grove Construct Guardian: wicker tank bot
    - Prompt: wicker tank bot, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_guardian_kid` + body reference
- [ ] **126. `construct_tender_ember_teen`** Teen Ember Construct Tender: forged-iron medic bot
    - Prompt: forged-iron medic bot, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_tender_kid` + body reference
- [ ] **127. `construct_tender_stone_teen`** Teen Stone Construct Tender: clay medic bot
    - Prompt: clay medic bot, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_tender_kid` + body reference
- [ ] **128. `construct_tender_frost_teen`** Teen Frost Construct Tender: glass medic bot
    - Prompt: glass medic bot, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_tender_kid` + body reference
- [ ] **129. `construct_tender_tide_teen`** Teen Tide Construct Tender: brass medic bot
    - Prompt: brass medic bot, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_tender_kid` + body reference
- [ ] **130. `construct_tender_grove_teen`** Teen Grove Construct Tender: wicker medic bot
    - Prompt: wicker medic bot, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_tender_kid` + body reference
- [ ] **131. `construct_seer_ember_teen`** Teen Ember Construct Seer: forged-iron lantern bot
    - Prompt: forged-iron lantern bot, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_seer_kid` + body reference
- [ ] **132. `construct_seer_stone_teen`** Teen Stone Construct Seer: clay lantern bot
    - Prompt: clay lantern bot, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_seer_kid` + body reference
- [ ] **133. `construct_seer_frost_teen`** Teen Frost Construct Seer: glass lantern bot
    - Prompt: glass lantern bot, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_seer_kid` + body reference
- [ ] **134. `construct_seer_tide_teen`** Teen Tide Construct Seer: brass telescope bot
    - Prompt: brass telescope bot, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_seer_kid` + body reference
- [ ] **135. `construct_seer_grove_teen`** Teen Grove Construct Seer: wicker lantern bot
    - Prompt: wicker lantern bot, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_seer_kid` + body reference
- [ ] **136. `construct_trickster_ember_teen`** Teen Ember Construct Trickster: forged-iron jack-in-the-box
    - Prompt: forged-iron jack-in-the-box, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_trickster_kid` + body reference
- [ ] **137. `construct_trickster_stone_teen`** Teen Stone Construct Trickster: clay jack-in-the-box
    - Prompt: clay jack-in-the-box, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_trickster_kid` + body reference
- [ ] **138. `construct_trickster_frost_teen`** Teen Frost Construct Trickster: glass jack-in-the-box
    - Prompt: glass jack-in-the-box, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_trickster_kid` + body reference
- [ ] **139. `construct_trickster_tide_teen`** Teen Tide Construct Trickster: brass jack-in-the-box
    - Prompt: brass jack-in-the-box, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_trickster_kid` + body reference
- [ ] **140. `construct_trickster_grove_teen`** Teen Grove Construct Trickster: wicker jack-in-the-box
    - Prompt: wicker jack-in-the-box, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `construct_trickster_kid` + body reference

## Part 5: Crawler (chunky shelled bugs and crabs ONLY: rounded shell, few short thick legs, no spiders, no long thin legs)

Body reference: `assets/_reference/style_v1/mft_ref_v1_crawler.png`

### Crawler babies (levels 1-5), Ember colours, then colour-swap to the other 4 elements

- [ ] **141. `crawler_brute_baby`** Baby Crawler Brute: baby rhino beetle
    - Prompt: tiny baby rhino beetle, chunky shelled bugs and crabs ONLY: rounded shell, newborn proportions (huge head, tiny body), hint of brute feature: bulky, heavy-set, strong brow or small horns
    - Reference: body reference
- [ ] **142. `crawler_guardian_baby`** Baby Crawler Guardian: baby pillbug
    - Prompt: tiny baby pillbug, chunky shelled bugs and crabs ONLY: rounded shell, newborn proportions (huge head, tiny body), hint of guardian feature: armour plates or a shell on the back, sturdy stance
    - Reference: body reference
- [ ] **143. `crawler_tender_baby`** Baby Crawler Tender: baby ladybug
    - Prompt: tiny baby ladybug, chunky shelled bugs and crabs ONLY: rounded shell, newborn proportions (huge head, tiny body), hint of tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body reference
- [ ] **144. `crawler_seer_baby`** Baby Crawler Seer: baby moth
    - Prompt: tiny baby moth, chunky shelled bugs and crabs ONLY: rounded shell, newborn proportions (huge head, tiny body), hint of seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body reference
- [ ] **145. `crawler_trickster_baby`** Baby Crawler Trickster: baby scorpion
    - Prompt: tiny baby scorpion, chunky shelled bugs and crabs ONLY: rounded shell, newborn proportions (huge head, tiny body), hint of trickster feature: small and nimble, sly grin, curly tail or long antennae
    - Reference: body reference

### Crawler kids (levels 5-10), Ember colours, then colour-swap

- [ ] **146. `crawler_brute_kid`** Kid Crawler Brute: young rhino beetle
    - Prompt: young rhino beetle, same face and markings as the chosen baby, longer limbs, brute feature clearer: bulky, heavy-set, strong brow or small horns
    - Reference: the chosen `crawler_brute_baby` + body reference
- [ ] **147. `crawler_guardian_kid`** Kid Crawler Guardian: young pillbug
    - Prompt: young pillbug, same face and markings as the chosen baby, longer limbs, guardian feature clearer: armour plates or a shell on the back, sturdy stance
    - Reference: the chosen `crawler_guardian_baby` + body reference
- [ ] **148. `crawler_tender_kid`** Kid Crawler Tender: young ladybug
    - Prompt: young ladybug, same face and markings as the chosen baby, longer limbs, tender feature clearer: soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: the chosen `crawler_tender_baby` + body reference
- [ ] **149. `crawler_seer_kid`** Kid Crawler Seer: young moth
    - Prompt: young moth, same face and markings as the chosen baby, longer limbs, seer feature clearer: very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: the chosen `crawler_seer_baby` + body reference
- [ ] **150. `crawler_trickster_kid`** Kid Crawler Trickster: young scorpion
    - Prompt: young scorpion, same face and markings as the chosen baby, longer limbs, trickster feature clearer: small and nimble, sly grin, curly tail or long antennae
    - Reference: the chosen `crawler_trickster_baby` + body reference

### Crawler teens (levels 10-15): the 25 element animals, each its own drawing

- [ ] **151. `crawler_brute_ember_teen`** Teen Ember Crawler Brute: bombardier beetle
    - Prompt: bombardier beetle, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_brute_kid` + body reference
- [ ] **152. `crawler_brute_stone_teen`** Teen Stone Crawler Brute: rhino beetle
    - Prompt: rhino beetle, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_brute_kid` + body reference
- [ ] **153. `crawler_brute_frost_teen`** Teen Frost Crawler Brute: king crab
    - Prompt: king crab, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_brute_kid` + body reference
- [ ] **154. `crawler_brute_tide_teen`** Teen Tide Crawler Brute: coconut crab
    - Prompt: coconut crab, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_brute_kid` + body reference
- [ ] **155. `crawler_brute_grove_teen`** Teen Grove Crawler Brute: stag beetle
    - Prompt: stag beetle, chibi vinyl-toy proportions, brute feature: bulky, heavy-set, strong brow or small horns; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_brute_kid` + body reference
- [ ] **156. `crawler_guardian_ember_teen`** Teen Ember Crawler Guardian: lava snail
    - Prompt: lava snail, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_guardian_kid` + body reference
- [ ] **157. `crawler_guardian_stone_teen`** Teen Stone Crawler Guardian: pillbug
    - Prompt: pillbug, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_guardian_kid` + body reference
- [ ] **158. `crawler_guardian_frost_teen`** Teen Frost Crawler Guardian: hermit crab
    - Prompt: hermit crab, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_guardian_kid` + body reference
- [ ] **159. `crawler_guardian_tide_teen`** Teen Tide Crawler Guardian: horseshoe crab
    - Prompt: horseshoe crab, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_guardian_kid` + body reference
- [ ] **160. `crawler_guardian_grove_teen`** Teen Grove Crawler Guardian: tortoise beetle
    - Prompt: tortoise beetle, chibi vinyl-toy proportions, guardian feature: armour plates or a shell on the back, sturdy stance; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_guardian_kid` + body reference
- [ ] **161. `crawler_tender_ember_teen`** Teen Ember Crawler Tender: firefly
    - Prompt: firefly, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_tender_kid` + body reference
- [ ] **162. `crawler_tender_stone_teen`** Teen Stone Crawler Tender: dung beetle
    - Prompt: dung beetle, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_tender_kid` + body reference
- [ ] **163. `crawler_tender_frost_teen`** Teen Frost Crawler Tender: snow snail
    - Prompt: snow snail, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_tender_kid` + body reference
- [ ] **164. `crawler_tender_tide_teen`** Teen Tide Crawler Tender: nudibranch
    - Prompt: nudibranch, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_tender_kid` + body reference
- [ ] **165. `crawler_tender_grove_teen`** Teen Grove Crawler Tender: honeybee
    - Prompt: honeybee, chibi vinyl-toy proportions, tender feature: soft round shape, gentle eyes, leafy sprout or soft ruff; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_tender_kid` + body reference
- [ ] **166. `crawler_seer_ember_teen`** Teen Ember Crawler Seer: bogong moth
    - Prompt: bogong moth, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_seer_kid` + body reference
- [ ] **167. `crawler_seer_stone_teen`** Teen Stone Crawler Seer: glow-worm
    - Prompt: glow-worm, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_seer_kid` + body reference
- [ ] **168. `crawler_seer_frost_teen`** Teen Frost Crawler Seer: luna moth
    - Prompt: luna moth, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_seer_kid` + body reference
- [ ] **169. `crawler_seer_tide_teen`** Teen Tide Crawler Seer: mantis shrimp
    - Prompt: mantis shrimp, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_seer_kid` + body reference
- [ ] **170. `crawler_seer_grove_teen`** Teen Grove Crawler Seer: emperor gum moth
    - Prompt: emperor gum moth, chibi vinyl-toy proportions, seer feature: very large watchful eyes, calm expression, a small gem mark on the forehead; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_seer_kid` + body reference
- [ ] **171. `crawler_trickster_ember_teen`** Teen Ember Crawler Trickster: scorpion
    - Prompt: scorpion, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Ember colours #FFB36B / #F2673A / #A8322A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_trickster_kid` + body reference
- [ ] **172. `crawler_trickster_stone_teen`** Teen Stone Crawler Trickster: trapdoor beetle
    - Prompt: trapdoor beetle, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Stone colours #D9C7A7 / #A88B62 / #6B5640 as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_trickster_kid` + body reference
- [ ] **173. `crawler_trickster_frost_teen`** Teen Frost Crawler Trickster: snow scorpionfly
    - Prompt: snow scorpionfly, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Frost colours #E6F6FF / #9FD4F2 / #4E8FC7 as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_trickster_kid` + body reference
- [ ] **174. `crawler_trickster_tide_teen`** Teen Tide Crawler Trickster: decorator crab
    - Prompt: decorator crab, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Tide colours #7FE0D8 / #2BA6B5 / #19607A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_trickster_kid` + body reference
- [ ] **175. `crawler_trickster_grove_teen`** Teen Grove Crawler Trickster: praying mantis
    - Prompt: praying mantis, chibi vinyl-toy proportions, trickster feature: small and nimble, sly grin, curly tail or long antennae; Grove colours #B8E07A / #6BB34A / #2F6E3A as main colour, white belly, lilac second tone
    - Reference: the chosen `crawler_trickster_kid` + body reference

## Part 6: Hybrids (single stage, Ember colours, then colour-swap)


### Avian + Beast: winged hoofed beast (griffin/pegasus family)

- [ ] **176. `hybrid_avian_beast_brute`** Avian + Beast Brute: winged bull
    - Prompt: winged bull; bulky, heavy-set, strong brow or small horns
    - Reference: body references for avian and beast + the chosen avian and beast brute teens
- [ ] **177. `hybrid_avian_beast_guardian`** Avian + Beast Guardian: armoured griffin
    - Prompt: armoured griffin; armour plates or a shell on the back, sturdy stance
    - Reference: body references for avian and beast + the chosen avian and beast guardian teens
- [ ] **178. `hybrid_avian_beast_tender`** Avian + Beast Tender: winged cow
    - Prompt: winged cow; soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body references for avian and beast + the chosen avian and beast tender teens
- [ ] **179. `hybrid_avian_beast_seer`** Avian + Beast Seer: owl-faced griffin
    - Prompt: owl-faced griffin; very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body references for avian and beast + the chosen avian and beast seer teens
- [ ] **180. `hybrid_avian_beast_trickster`** Avian + Beast Trickster: pegasus (winged horse)
    - Prompt: pegasus (winged horse); small and nimble, sly grin, curly tail or long antennae
    - Reference: body references for avian and beast + the chosen avian and beast trickster teens

### Wyrm + Beast: scaly beast (basilisk/hydra family)

- [ ] **181. `hybrid_wyrm_beast_brute`** Wyrm + Beast Brute: scaly beast with monitor lizard / bull brute features
    - Prompt: scaly beast with monitor lizard / bull brute features; bulky, heavy-set, strong brow or small horns
    - Reference: body references for wyrm and beast + the chosen wyrm and beast brute teens
- [ ] **182. `hybrid_wyrm_beast_guardian`** Wyrm + Beast Guardian: scaly beast with armoured lizard / elephant guardian features
    - Prompt: scaly beast with armoured lizard / elephant guardian features; armour plates or a shell on the back, sturdy stance
    - Reference: body references for wyrm and beast + the chosen wyrm and beast guardian teens
- [ ] **183. `hybrid_wyrm_beast_tender`** Wyrm + Beast Tender: scaly beast with python / cow tender features
    - Prompt: scaly beast with python / cow tender features; soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body references for wyrm and beast + the chosen wyrm and beast tender teens
- [ ] **184. `hybrid_wyrm_beast_seer`** Wyrm + Beast Seer: scaly beast with gecko / bear seer features
    - Prompt: scaly beast with gecko / bear seer features; very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body references for wyrm and beast + the chosen wyrm and beast seer teens
- [ ] **185. `hybrid_wyrm_beast_trickster`** Wyrm + Beast Trickster: scaly beast with snake / horse trickster features
    - Prompt: scaly beast with snake / horse trickster features; small and nimble, sly grin, curly tail or long antennae
    - Reference: body references for wyrm and beast + the chosen wyrm and beast trickster teens

### Crawler + Construct: rolling ball droid with bug legs or antennae (original design, not BB-8)

- [ ] **186. `hybrid_crawler_construct_brute`** Crawler + Construct Brute: rolling ball droid with bug legs or antennae with rhino beetle / golem brute features
    - Prompt: rolling ball droid with bug legs or antennae with rhino beetle / golem brute features; bulky, heavy-set, strong brow or small horns
    - Reference: body references for crawler and construct + the chosen crawler and construct brute teens
- [ ] **187. `hybrid_crawler_construct_guardian`** Crawler + Construct Guardian: rolling ball droid with bug legs or antennae with pillbug / tank turret bot guardian features
    - Prompt: rolling ball droid with bug legs or antennae with pillbug / tank turret bot guardian features; armour plates or a shell on the back, sturdy stance
    - Reference: body references for crawler and construct + the chosen crawler and construct guardian teens
- [ ] **188. `hybrid_crawler_construct_tender`** Crawler + Construct Tender: rolling ball droid with bug legs or antennae with ladybug / watering-can medic bot tender features
    - Prompt: rolling ball droid with bug legs or antennae with ladybug / watering-can medic bot tender features; soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body references for crawler and construct + the chosen crawler and construct tender teens
- [ ] **189. `hybrid_crawler_construct_seer`** Crawler + Construct Seer: rolling ball droid with bug legs or antennae with moth / lantern telescope bot seer features
    - Prompt: rolling ball droid with bug legs or antennae with moth / lantern telescope bot seer features; very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body references for crawler and construct + the chosen crawler and construct seer teens
- [ ] **190. `hybrid_crawler_construct_trickster`** Crawler + Construct Trickster: rolling ball droid with bug legs or antennae with scorpion / wind-up jack-in-the-box bot trickster features
    - Prompt: rolling ball droid with bug legs or antennae with scorpion / wind-up jack-in-the-box bot trickster features; small and nimble, sly grin, curly tail or long antennae
    - Reference: body references for crawler and construct + the chosen crawler and construct trickster teens

### Avian + Wyrm: feathered serpent with wings and a crest

- [ ] **191. `hybrid_avian_wyrm_brute`** Avian + Wyrm Brute: feathered serpent with wings and a crest with wedge-tailed eagle / monitor lizard brute features
    - Prompt: feathered serpent with wings and a crest with wedge-tailed eagle / monitor lizard brute features; bulky, heavy-set, strong brow or small horns
    - Reference: body references for avian and wyrm + the chosen avian and wyrm brute teens
- [ ] **192. `hybrid_avian_wyrm_guardian`** Avian + Wyrm Guardian: feathered serpent with wings and a crest with goose / armoured lizard guardian features
    - Prompt: feathered serpent with wings and a crest with goose / armoured lizard guardian features; armour plates or a shell on the back, sturdy stance
    - Reference: body references for avian and wyrm + the chosen avian and wyrm guardian teens
- [ ] **193. `hybrid_avian_wyrm_tender`** Avian + Wyrm Tender: feathered serpent with wings and a crest with hen / python tender features
    - Prompt: feathered serpent with wings and a crest with hen / python tender features; soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body references for avian and wyrm + the chosen avian and wyrm tender teens
- [ ] **194. `hybrid_avian_wyrm_seer`** Avian + Wyrm Seer: feathered serpent with wings and a crest with owl / gecko seer features
    - Prompt: feathered serpent with wings and a crest with owl / gecko seer features; very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body references for avian and wyrm + the chosen avian and wyrm seer teens
- [ ] **195. `hybrid_avian_wyrm_trickster`** Avian + Wyrm Trickster: feathered serpent with wings and a crest with crow / snake trickster features
    - Prompt: feathered serpent with wings and a crest with crow / snake trickster features; small and nimble, sly grin, curly tail or long antennae
    - Reference: body references for avian and wyrm + the chosen avian and wyrm trickster teens

### Beast + Crawler: manticore: beast with a scorpion tail

- [ ] **196. `hybrid_beast_crawler_brute`** Beast + Crawler Brute: manticore with bull / rhino beetle brute features
    - Prompt: manticore with bull / rhino beetle brute features; bulky, heavy-set, strong brow or small horns
    - Reference: body references for beast and crawler + the chosen beast and crawler brute teens
- [ ] **197. `hybrid_beast_crawler_guardian`** Beast + Crawler Guardian: manticore with elephant / pillbug guardian features
    - Prompt: manticore with elephant / pillbug guardian features; armour plates or a shell on the back, sturdy stance
    - Reference: body references for beast and crawler + the chosen beast and crawler guardian teens
- [ ] **198. `hybrid_beast_crawler_tender`** Beast + Crawler Tender: manticore with cow / ladybug tender features
    - Prompt: manticore with cow / ladybug tender features; soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body references for beast and crawler + the chosen beast and crawler tender teens
- [ ] **199. `hybrid_beast_crawler_seer`** Beast + Crawler Seer: manticore with bear / moth seer features
    - Prompt: manticore with bear / moth seer features; very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body references for beast and crawler + the chosen beast and crawler seer teens
- [ ] **200. `hybrid_beast_crawler_trickster`** Beast + Crawler Trickster: manticore with horse / scorpion trickster features
    - Prompt: manticore with horse / scorpion trickster features; small and nimble, sly grin, curly tail or long antennae
    - Reference: body references for beast and crawler + the chosen beast and crawler trickster teens

### Avian + Construct: clockwork bird with propeller wings

- [ ] **201. `hybrid_avian_construct_brute`** Avian + Construct Brute: clockwork bird with propeller wings with wedge-tailed eagle / golem brute features
    - Prompt: clockwork bird with propeller wings with wedge-tailed eagle / golem brute features; bulky, heavy-set, strong brow or small horns
    - Reference: body references for avian and construct + the chosen avian and construct brute teens
- [ ] **202. `hybrid_avian_construct_guardian`** Avian + Construct Guardian: clockwork bird with propeller wings with goose / tank turret bot guardian features
    - Prompt: clockwork bird with propeller wings with goose / tank turret bot guardian features; armour plates or a shell on the back, sturdy stance
    - Reference: body references for avian and construct + the chosen avian and construct guardian teens
- [ ] **203. `hybrid_avian_construct_tender`** Avian + Construct Tender: clockwork bird with propeller wings with hen / watering-can medic bot tender features
    - Prompt: clockwork bird with propeller wings with hen / watering-can medic bot tender features; soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body references for avian and construct + the chosen avian and construct tender teens
- [ ] **204. `hybrid_avian_construct_seer`** Avian + Construct Seer: clockwork bird with propeller wings with owl / lantern telescope bot seer features
    - Prompt: clockwork bird with propeller wings with owl / lantern telescope bot seer features; very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body references for avian and construct + the chosen avian and construct seer teens
- [ ] **205. `hybrid_avian_construct_trickster`** Avian + Construct Trickster: clockwork bird with propeller wings with crow / wind-up jack-in-the-box bot trickster features
    - Prompt: clockwork bird with propeller wings with crow / wind-up jack-in-the-box bot trickster features; small and nimble, sly grin, curly tail or long antennae
    - Reference: body references for avian and construct + the chosen avian and construct trickster teens

### Beast + Construct: mech beast in armour plates and rivets

- [ ] **206. `hybrid_beast_construct_brute`** Beast + Construct Brute: mech beast in armour plates and rivets with bull / golem brute features
    - Prompt: mech beast in armour plates and rivets with bull / golem brute features; bulky, heavy-set, strong brow or small horns
    - Reference: body references for beast and construct + the chosen beast and construct brute teens
- [ ] **207. `hybrid_beast_construct_guardian`** Beast + Construct Guardian: mech beast in armour plates and rivets with elephant / tank turret bot guardian features
    - Prompt: mech beast in armour plates and rivets with elephant / tank turret bot guardian features; armour plates or a shell on the back, sturdy stance
    - Reference: body references for beast and construct + the chosen beast and construct guardian teens
- [ ] **208. `hybrid_beast_construct_tender`** Beast + Construct Tender: mech beast in armour plates and rivets with cow / watering-can medic bot tender features
    - Prompt: mech beast in armour plates and rivets with cow / watering-can medic bot tender features; soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body references for beast and construct + the chosen beast and construct tender teens
- [ ] **209. `hybrid_beast_construct_seer`** Beast + Construct Seer: mech beast in armour plates and rivets with bear / lantern telescope bot seer features
    - Prompt: mech beast in armour plates and rivets with bear / lantern telescope bot seer features; very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body references for beast and construct + the chosen beast and construct seer teens
- [ ] **210. `hybrid_beast_construct_trickster`** Beast + Construct Trickster: mech beast in armour plates and rivets with horse / wind-up jack-in-the-box bot trickster features
    - Prompt: mech beast in armour plates and rivets with horse / wind-up jack-in-the-box bot trickster features; small and nimble, sly grin, curly tail or long antennae
    - Reference: body references for beast and construct + the chosen beast and construct trickster teens

### Wyrm + Crawler: sandworm: segmented serpent with pincers

- [ ] **211. `hybrid_wyrm_crawler_brute`** Wyrm + Crawler Brute: sandworm with monitor lizard / rhino beetle brute features
    - Prompt: sandworm with monitor lizard / rhino beetle brute features; bulky, heavy-set, strong brow or small horns
    - Reference: body references for wyrm and crawler + the chosen wyrm and crawler brute teens
- [ ] **212. `hybrid_wyrm_crawler_guardian`** Wyrm + Crawler Guardian: sandworm with armoured lizard / pillbug guardian features
    - Prompt: sandworm with armoured lizard / pillbug guardian features; armour plates or a shell on the back, sturdy stance
    - Reference: body references for wyrm and crawler + the chosen wyrm and crawler guardian teens
- [ ] **213. `hybrid_wyrm_crawler_tender`** Wyrm + Crawler Tender: sandworm with python / ladybug tender features
    - Prompt: sandworm with python / ladybug tender features; soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body references for wyrm and crawler + the chosen wyrm and crawler tender teens
- [ ] **214. `hybrid_wyrm_crawler_seer`** Wyrm + Crawler Seer: sandworm with gecko / moth seer features
    - Prompt: sandworm with gecko / moth seer features; very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body references for wyrm and crawler + the chosen wyrm and crawler seer teens
- [ ] **215. `hybrid_wyrm_crawler_trickster`** Wyrm + Crawler Trickster: sandworm with snake / scorpion trickster features
    - Prompt: sandworm with snake / scorpion trickster features; small and nimble, sly grin, curly tail or long antennae
    - Reference: body references for wyrm and crawler + the chosen wyrm and crawler trickster teens

### Wyrm + Construct: steam-train serpent made of carriages

- [ ] **216. `hybrid_wyrm_construct_brute`** Wyrm + Construct Brute: steam-train serpent made of carriages with monitor lizard / golem brute features
    - Prompt: steam-train serpent made of carriages with monitor lizard / golem brute features; bulky, heavy-set, strong brow or small horns
    - Reference: body references for wyrm and construct + the chosen wyrm and construct brute teens
- [ ] **217. `hybrid_wyrm_construct_guardian`** Wyrm + Construct Guardian: steam-train serpent made of carriages with armoured lizard / tank turret bot guardian features
    - Prompt: steam-train serpent made of carriages with armoured lizard / tank turret bot guardian features; armour plates or a shell on the back, sturdy stance
    - Reference: body references for wyrm and construct + the chosen wyrm and construct guardian teens
- [ ] **218. `hybrid_wyrm_construct_tender`** Wyrm + Construct Tender: steam-train serpent made of carriages with python / watering-can medic bot tender features
    - Prompt: steam-train serpent made of carriages with python / watering-can medic bot tender features; soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body references for wyrm and construct + the chosen wyrm and construct tender teens
- [ ] **219. `hybrid_wyrm_construct_seer`** Wyrm + Construct Seer: steam-train serpent made of carriages with gecko / lantern telescope bot seer features
    - Prompt: steam-train serpent made of carriages with gecko / lantern telescope bot seer features; very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body references for wyrm and construct + the chosen wyrm and construct seer teens
- [ ] **220. `hybrid_wyrm_construct_trickster`** Wyrm + Construct Trickster: steam-train serpent made of carriages with snake / wind-up jack-in-the-box bot trickster features
    - Prompt: steam-train serpent made of carriages with snake / wind-up jack-in-the-box bot trickster features; small and nimble, sly grin, curly tail or long antennae
    - Reference: body references for wyrm and construct + the chosen wyrm and construct trickster teens

### Avian + Crawler: moth-bird: bird with moth wings and antennae

- [ ] **221. `hybrid_avian_crawler_brute`** Avian + Crawler Brute: moth-bird with wedge-tailed eagle / rhino beetle brute features
    - Prompt: moth-bird with wedge-tailed eagle / rhino beetle brute features; bulky, heavy-set, strong brow or small horns
    - Reference: body references for avian and crawler + the chosen avian and crawler brute teens
- [ ] **222. `hybrid_avian_crawler_guardian`** Avian + Crawler Guardian: moth-bird with goose / pillbug guardian features
    - Prompt: moth-bird with goose / pillbug guardian features; armour plates or a shell on the back, sturdy stance
    - Reference: body references for avian and crawler + the chosen avian and crawler guardian teens
- [ ] **223. `hybrid_avian_crawler_tender`** Avian + Crawler Tender: moth-bird with hen / ladybug tender features
    - Prompt: moth-bird with hen / ladybug tender features; soft round shape, gentle eyes, leafy sprout or soft ruff
    - Reference: body references for avian and crawler + the chosen avian and crawler tender teens
- [ ] **224. `hybrid_avian_crawler_seer`** Avian + Crawler Seer: moth-bird with owl / moth seer features
    - Prompt: moth-bird with owl / moth seer features; very large watchful eyes, calm expression, a small gem mark on the forehead
    - Reference: body references for avian and crawler + the chosen avian and crawler seer teens
- [ ] **225. `hybrid_avian_crawler_trickster`** Avian + Crawler Trickster: moth-bird with crow / scorpion trickster features
    - Prompt: moth-bird with crow / scorpion trickster features; small and nimble, sly grin, curly tail or long antennae
    - Reference: body references for avian and crawler + the chosen avian and crawler trickster teens
