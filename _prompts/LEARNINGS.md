# Prompt learnings (SDXL base 1.0 + IP-Adapter style transfer 0.5, MFT vinyl style)

Add one line per finding: date · monster/rev · finding. Newest at the bottom.

## Prompt structure
- 2026-12-03 · avian_brute_baby r02 · The template prompt was about 150 tokens (2 CLIP chunks). It repeated "chibi" 3 times and the body description twice. The style terms (outline, single character, background) landed in the weaker second chunk. Result: thin, fading outlines and one multi-figure sheet (seed 5555). (r02 measured 154 CLIP tokens.) → Keep the positive under about 75 tokens and put the subject and the outline first.
- 2026-12-03 · avian_brute_baby r02 · Phrasing like "hint of brute feature: bulky, heavy-set, strong brow or small horns" was ignored. No seed showed a brow or horns. → Name concrete visible parts ("heavy brow ridge, tiny horn tufts"), not abstract trait labels.
- 2026-12-03 · avian_brute_baby r02 · The negative listed "spikes, aggressive, angry, fangs", which fights against a Brute. → Don't negate what the class needs.

## Subject
- 2026-12-03 · avian_brute_baby r02 · "wedge-tailed eagle" alone drifted to penguin/puffin (3333), owl (4444) and songbird (6666). Only 2222 got a raptor's hooked beak. → Say "eagle chick, hooked beak" plainly. Rare species names carry little weight in SDXL.
- 2026-12-03 · avian_brute_baby r02 · "stubby wings" still gave spread wings in 2 of 6. → Say "wings folded at sides" and add "spread wings, flying" to the negative.

## Colour
- 2026-12-03 · avian_brute_baby r02 · "soft lilac second shading tone" became the main colour in 2 of 6 (3333, 4444). → Write "lilac only in shadows" and lead with the main colour.

## References
- 2026-12-03 · avian_brute_baby r03 · The avian IP-Adapter reference has big spread lilac wings and a white face. At 0.5 style transfer it pulls seeds toward spread wings and purple even when the prompt says "wings folded". → Check what's in the reference before blaming the prompt. A body reference should look the way we want every monster in that body to look (neutral pose, folded wings, no off-palette colour).

## Outline
- 2026-12-03 · avian_brute_baby r03 · "thick uniform dark plum outline" still gave no visible outline on any seed. SDXL base plus style-transfer IP-Adapter renders glossy 3D with no linework. → Don't rely on the prompt for the outline. Add the outer outline in code after the cut-out (brief 011).
- 2026-12-03 · avian_brute_baby r03 · Colour words attached to the outline ("plum") may be bleeding into the body. Being tested in r04.

## Seeds
- 2026-12-03 · avian_brute_baby r02+r03 · Seed 5555 gave a two-figure sheet in both runs. → Drop 5555 from the defaults (like 7777). Use 8888 instead.

## Progress
- 2026-12-03 · avian_brute_baby r03 · Naming concrete parts worked: "heavy brow ridge" gave a visible brute brow on 3 of 6 (0 of 6 in r02). "hooked orange beak" gave raptor beaks more often.

## Colour (update)
- 2026-12-03 · avian_brute_baby r04 vs r03 · Removing "plum" and "lilac" removed all purple at the same reference weight (0.5). → Colour words anywhere in the positive bleed into the body. Only name the colours the body should have.

## References (update)
- 2026-12-03 · avian_brute_baby r05 vs r04 · Weight 0.3 instead of 0.5 gave more orange as the main colour and stronger brows, but drifted toward realistic plastic (scale texture on one seed). Both weights still had some seeds that were mostly white, and seeds 6666 and 8888 drifted to parrot and duck at both weights.

## Rendering
- 2026-12-03 · avian_brute_baby r05 · "vinyl toy figure, glossy plastic" produces product-photo toys (studio light, specular shine). Eugene: "looks like a maccas toy", not a video game. → Keep the chibi/chunky proportions, but describe the render as 2D game art (cel shaded, flat colours). Being tested in r06.

## Decisions (Eugene, 2026-12-03)
- avian_brute_baby design = r05 seed 1111 (shape, features, colours). Final art waits for the game-style re-render.
- Outline: code-drawn #2A2238, 14px on the 1024 image (brief 011). Prompts no longer ask for an outline.
- Lilac second tone dropped. Palette is the element colour + white belly + real eye colour.
- Render: video game art, not toy photography.

## Rendering (update)
- 2026-12-03 · avian_brute_baby r06 · "2D game character art, cel shaded, flat colours, clean inner lines" plus negatives for 3d render, plastic toy, figurine, product photo, studio lighting and specular highlights gave a clear mobile-game look on every seed. → Keep this render block for all monsters.
- 2026-12-03 · avian_brute_baby r06 · Changing the render words changed the design on every seed, even the same seed (1111 went from chunky brute to spread-wing griffin chick). → Once a design is approved, lock it with img2img from the approved image rather than re-rolling txt2img. Being tested in r07.
- 2026-12-03 · avian_brute_baby r06 · Spread wings came back on 3 of 6, despite "wings folded" and "spread wings" in the negative. Likely cause: the output is now 2D like the spread-winged 2D avian reference, so the reference pulls harder. → A new avian reference with folded wings is needed before the other birds.

## The method (proven on avian_brute_baby, 2026-12-03)
- **Pass 1, design (txt2img):** vinyl-toy wording, 6 seeds, avian reference at 0.3. Gets clean, readable shapes. Eugene picks the design (shape, pose, features, colours).
- **Pass 2, style (img2img):** start from the picked image (no outline, on white), use the 2D game-art render block, denoise 0.65, seed 1111. It keeps the design and turns it into game art. Eugene confirms.
- Then the code adds the 14px #2A2238 outline and the result goes to `_final_art/`.
- 2026-12-03 · avian_brute_baby r07 · Denoise 0.45 and 0.55 stayed glossy toy. 0.65 gave game art with the design intact. Try 0.70 only if a monster still looks plastic.

## Class traits
- 2026-12-03 · batch 1 (Avian babies r01) · Big features came through (owl eyes, hen comb, crow beak, leafy sprout on 3 of 6 hens). Small accessories didn't: no forehead gem (seer), no armour (guardian), no sly grin or curly tail (trickster). → Put the trait in the subject and make it big ("armoured baby goose", "big shell plates"). Check whether the style pass adds the missing accessories.

## Subject
- 2026-12-03 · avian_guardian_baby r01 · "baby goose gosling" became a duckling or rubber duck on all 6 seeds. → Give the silhouette difference ("long curved neck") and put duckling/rubber duck in the negative.

## Style pass strength
- 2026-12-03 · batch 1 style passes · 0.65 worked for designs that already had texture (crow: clear game art). Smooth, glossy designs (hen, owl) stayed plastic at 0.65. → Use 0.70–0.75 for smooth designs. Being tested in hen and owl r02.
- 2026-12-03 · avian_trickster_baby · The style pass added a mischievous eye that the design pass didn't have. The style pass can add expression traits.

## Animal choice
- 2026-12-03 · avian_guardian_baby r01+r02 · Goose + armour failed twice: ducks, or robot panel lines that read as Construct. → Choose animals whose class trait is part of their real anatomy (hornbill casque = helmet) instead of adding accessories.

## Style pass strength (update)
- 2026-12-03 · hen, owl r02 · 0.70 finished both. 0.75 added nothing and started shifting colours (greyer, bluer belly). → Default style denoise 0.70 for smooth/glossy designs; 0.65 when the design already has texture.

## Accessories
- 2026-12-03 · avian_seer_baby r02 · "glowing blue gem on forehead" put a blue glass blob on the belly. → Don't ask for small placed accessories in the style pass. At baby stage the class reads from anatomy (huge eyes). Try the gem at kid/teen stage.
- 2026-12-03 · avian_guardian_baby r03 · "helmet casque" became worn helmets, goggles and visors on most seeds. That's the worn-gear look Eugene rejected. → Avoid the word "helmet". Put helmet, goggles, visor and hat in the negative for anatomy-based armour.

## Avian babies done (2026-12-03)
- All 5 approved: brute (eagle), guardian (hornbill), tender (hen), seer (owl), trickster (crow). The style pass needed 0.65 for textured designs and 0.70 for smooth ones.
- Kids test a single pass: img2img from the finished baby's raw image with the game-art prompt plus "taller with longer legs", at denoise 0.55 and 0.65, seeds 1111/2222/3333.

## Growth stages
- 2026-12-03 · Avian kids r01 · img2img from the finished baby at 0.55/0.65 with "taller with longer legs" kept the baby's silhouette on all 30 images. Eugene: "they just look like the babies". → img2img locks shape. Use it to restyle, never to change proportions. For a new growth stage, put the previous stage in as an IP-Adapter content reference and run a fresh design pass. The prompt sets explicit proportions ("head one third of body height") and silhouette-changing growth markers (horn tufts, comb, ear tufts, long tail).

- 2026-12-03 · Avian kids r02 · Baby raw as IP-Adapter ref (linear, 0.35) + fresh design pass + "lanky, half-grown, head one third of body height" + growth markers gave a clear age step that's still the same bird, on most seeds in all 5 rows. → This is the method for every growth stage. Still missing: the curly tail (trickster). Small tail/accessory features stay weak.

## Avian kids done (2026-12-03)
- All 5 confirmed at their style-pass denoise (brute/trickster 0.65, others 0.70).
- Teens: same growth method (kid raw as linear IP-Adapter ref at 0.3, fresh design pass, "head one quarter of body height"). For non-Ember teens the kid ref goes in as greyscale and orange goes in the negative, so the orange kid doesn't leak into the element colour. Being tested on the 5 Brute teens.

- 2026-12-03 · Avian Brute teens r01 · The greyscale kid ref left no orange on any non-Ember seed, and each element colour came through. White-bodied species (sea eagle, harpy) carry the element colour mainly on the wings. Acceptable, and it reads at 64px.
- 2026-12-03 · avian_brute_stone_teen r01 · "cassowary" came out as vultures on every seed (no casque). Shaggy vulture accepted as the Stone Brute (proposed rename: lappet-faced vulture).
- 2026-12-03 · Speed: seeds cut to 4 (2222, 3333, 4444, 8888; 1111 had the most two-figure sheets). The remaining 20 Avian teens are queued as files so Code can chain them.
- Seer forehead gem: left out of the teens too (fails as a prompt accessory). Proposal: draw the gem as a code overlay like the element FX.

- 2026-12-03 · Avian teens r01 (Guardian/Tender/Seer/Trickster) · When the teen is a different species from the kid, a kid ref at 0.3 linear can override the prompt and even the negative. Frogmouth, seagull and kookaburra all came out as owls, and the lyrebird got the crow's long beak. It worked when the species is close (owl→owl, crow→crow, hen→rooster). → Use ref 0.3 when the teen's species is close to the kid's, and 0.15 when it's a different body plan. Being tested in r02.
- 2026-12-03 · 16 of 20 Avian teens picked first try with 4 seeds. 4 seeds are enough.

- 2026-12-03 · Avian teen r02 re-rolls · Kid ref at 0.15 let the named species through on all 5 (frogmouth, seagull, kookaburra, lyrebird, emperor penguin), with the family palette and style intact. Confirms the rule: 0.3 for the same species, 0.15 for a different body plan.

- 2026-12-03 · Avian teen r02 style passes · At 0.70 the style pass can pull a design back toward the kid's species (frogmouth → owl) or invent worn gear (penguin's head colour became a hood). → For designs that only just escaped the kid's species, use a lighter style pass (0.60). Block hood/scarf/beanie/cap when a head colour differs from the body.

## Avian complete (2026-12-03)
- All 35 Avian creatures approved and in `_final_art`.
- Overnight run (brief 015): 170 prompt files for Beast, Wyrm, Crawler, Construct and hybrids, all written with the Avian rules: class trait as anatomy, 4 seeds, kid/baby ref 0.3 linear for the same species and 0.15 for a different body plan, greyscale ref for non-Ember teens, hood/scarf/clothing in the negative, style denoise 0.65 (brute/trickster) or 0.70 (others). The runner auto-picks (hard checks + CLIP score). Eugene reviews in the morning.

## Beast review (2026-12-04, overnight auto-picks)
- 2026-12-04 · Beast overall · 32 of 35 auto-picks approved first time. CLIP auto-pick is reliable when the named animal is common; the 3 misses were a species swap (kangaroo → deer), a muddled colour split (water buffalo) and a pose problem (wombat).
- 2026-12-04 · beast_tender_stone_teen r01 · "four-legged ... standing" still gave upright quokka/teddy shapes on all 4 seeds. "standing" reads as upright on hind legs, and "white belly" + round ears is the teddy template. → For quadrupeds say "on all fours, walking", not "standing", and put "standing upright, sitting, bipedal" in the negative. Testing in r02.
- 2026-12-04 · beast_trickster_ember_teen r01 · 3 of 4 seeds were proper kangaroos; CLIP still preferred the four-legged deer-like one (8888). → CLIP score doesn't check species. Low-ish scores aren't the only bad picks; scan every row by eye.
- 2026-12-04 · Beast babies/kids · Bear and elephant kids barely change from their babies (all bear seeds were seated teddies). The "lanky, half-grown" growth markers are weaker on round-bodied species. Accepted for Beast. For future round species, add a pose change at kid stage ("standing on all fours").
- 2026-12-04 · Beast babies · Brute (bull) and Tender (cow) babies came out as near-twins. Accepted because they split by the kid stage. When two classes use related animals, give the babies a contrasting marker (horn nubs vs none, stocky vs dainty).
- 2026-12-04 · beast_tender_stone_teen r02 · "on all fours, walking" + "standing upright, sitting, bipedal" in the negative put all 4 seeds on all fours (0 of 4 in r01). Confirms the quadruped rule. Two seeds still drifted to capybara heads; for wombats, "blunt square nose" helps but isn't enough on its own.
- 2026-12-04 · beast_brute_grove_teen re-pick 4444 · The style pass turned the mottled green into broad pale stripes. It's acceptable, but green-element animals with patchy coats can come out striped.
- 2026-12-04 · beast_tender_stone_teen r02 style pass · The style pass added whiskers. The far-side ones stuck out of the silhouette and the 14px code outline turned them into thick dark spikes; the near-side ones stayed thin. → Thin parts that stick out (whiskers, antennae, tufts) need the outline tool to trim them first (brief 019). Eugene wants whiskers drawn as matching, mirrored pairs; draw them in code after the outline instead of relying on the prompt.
- 2026-12-04 · outline trim (brief 019) · A 9px alpha opening removed the stray whiskers but also blunted real tapered tips on 20 of 69 approved creatures (horns, ear tufts, crests, trunk tips). → The trim is off by default and switched on per creature with `"outline": {"trim_px": N}` in the prompt file, only when a sheet shows thin bits sticking out. A smaller kernel isn't a fix, because horns taper too.
- 2026-12-04 · beast_tender_stone_teen · Approved with code-drawn mirrored whiskers (3 a side, 4px #2A2238, after the outline). Beast complete 35/35.

## Wyrm review (2026-12-04)
- 2026-12-04 · Wyrm snakes r01 · All 12 snake creatures (python and snake lines) came out with 4 lizard legs and an upright neck. Causes: the wyrm_master body ref is a legged Chinese-style dragon (0.3 style transfer), "standing" in every prompt, no leg negatives, and the kid prompts even said "longer legs". Knock-on: the tender and trickster babies/kids looked like the seer gecko line. → **Eugene: Wyrm snakes are legless.** Say "legless snake" + a pose ("resting on its coils", "S-shaped slithering body"), never "standing", and put legs/feet/lizard/gecko/standing in the negative. Body ref at 0.15 for snakes. Check the body ref's anatomy against every species in that body.
- 2026-12-04 · Wyrm babies · Give classes in the same body contrasting silhouettes: tender python = round coil pile, trickster snake = S-curve.
- 2026-12-04 · wyrm_brute_ember_teen r01 · Perentie at kid ref 0.3 was just a bigger kid gecko on all 4 seeds. Big build change from kid to teen (gecko → monitor) needs 0.15, same as a species change.
- 2026-12-04 · wyrm_guardian_grove_teen r01 · "huge open neck frill like a shield" was overridden by the spiky guardian kid ref at 0.3: crests, no frill. → Describe the size against the body ("frill wider than its body"), drop the ref to 0.15, and put the competing feature (spiky crest) in the negative.
- 2026-12-04 · Wyrm overall · 18 of 35 approved first time (Beast was 32 of 35). CLIP auto-pick doesn't catch anatomy errors (legs on snakes). Check anatomy by eye.
- 2026-12-04 · wyrm_brute_grove_teen re-pick · Chat approved re-pick 2222 without spotting that the tail curves up into the back of the head; Eugene caught it. The old 8888 had two faces. → When reviewing, trace the tail from body to tip and count heads/faces on every pick, at full size. For lizards, place the tail in the prompt ("tail trailing straight out behind on the ground") and put "tail over back, tail touching head, two faces" in the negative.

## Pouncer (2026-12-04)
- 2026-12-04 · Wyrm → Pouncer · After 3 snake rounds with bad geometry (knots, extra eyes, closed loops, no tails), Eugene replaced Wyrm with a cat body, Pouncer. Wyrm is archived in `_archive/wyrm/`. Lesson: test a body's hardest species with a cheap design-only batch before writing 35 prompt files. Pouncer starts with a no-ref species test (t01) for all 25 teens.
- 2026-12-04 · Pouncer prompts · Quadruped rules from Beast apply from the start: "on all fours", never "standing"; "two heads, two faces, extra eyes, extra tail" in every negative. Review by cropping every pick at full size and checking geometry (heads, eyes, tail, legs), not just species.
