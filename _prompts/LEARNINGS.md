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
