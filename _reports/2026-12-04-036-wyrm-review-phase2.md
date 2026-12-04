# 036: Brief 022, Wyrm review phase 2

**Date:** 2026-12-04 · **Branch:** `claude/project-thread-nejp24` (not pushed) · **Runner:** `tools/art/brief_022.py` + `tools/art/review_ops.py`

## Done
1. **Approved:** `wyrm_brute_stone_teen` (3333) and `wyrm_guardian_frost_teen` (4444). Brief 009 items 82 and 88 are ticked, and the INDEX and gallery are updated. **Brief 009: 90 ticked.** `wyrm_brute_grove_teen` is not approved.
2. **Style passes on chat's picks** (r02 `style_pass` as written, provisional): `wyrm_tender_baby` 2222 (0.70), `wyrm_trickster_baby` 2222 (0.65), `wyrm_brute_ember_teen` (perentie) 3333 (0.65).
3. **Snake chain with leg check:** kids, then teens, each from the new raw of the stage before. Auto-picks: tender_kid 2222, trickster_kid 8888; tender teens ember 3333, stone 4444, grove 8888; trickster teens ember 8888, stone 4444, frost 3333, tide 8888, grove 3333.
   - **Leg check** (`review_ops.leg_probs` / `auto_creature(..., leg_check=True)`): CLIP ViT-B/32 softmax over "a legless snake" vs "a lizard with four legs". A seed passes at P(legless) ≥ 0.6, and the pick is the best normal score among passing, eligible seeds. Per-seed P values are in each style manifest (`leg_check`) and in `state.json`.
   - **`LEGS?` flags: none.** All 40 seeds passed (lowest 0.68, `wyrm_trickster_kid` 3333) and every pick is ≥ 0.93.
   - **Caveat:** in a test on the phase 1 trickster baby seeds, the check **missed stubby chibi legs**: 4444 and 8888 have legs but scored 0.85 and 0.99. It reliably catches real lizards (perentie seeds 0.01–0.04). Trickster kid 3333 (0.68) looks like it has small feet, but it wasn't picked. So check legs by eye as well.
4. **Design passes only:**
   - `wyrm_brute_grove_teen_r02` (lace monitor; brute kid raw at 0.15): 4 monitor lizards.
   - `wyrm_guardian_grove_teen_r03`: run with **no IP-Adapter**. The runner bypassed it in an in-memory copy of the workflow: the KSampler takes the checkpoint model directly and node 27 and its ref nodes are dropped. The workflow file is unchanged, no ref was faked, and the manifest records `ipadapter_bypassed`. The result is a recognisable frilled lizard (8888 shows a frill), but the look is **more glossy-toy and has a lot of orange** on a Grove creature.
5. **12 held hybrids rerun** with the new Wyrm Ember teens as parents and auto-picked. Old runs renamed `*_pre022` (24 folders), not deleted.
6. **Sheets** in `_final_art/_provisional/_REVIEW_SHEETS/`:
   - `wyrm_phase2.png`
   - `hybrid_avian_wyrm.png`, `hybrid_wyrm_beast.png`, `hybrid_wyrm_construct.png`, `hybrid_wyrm_crawler.png`
   - `00_wyrm_overview.png`, `00_hybrid_overview.png`

Nothing from steps 2–5 is approved.

## Failed
- Nothing.

## Checks
- `bash tools/check.sh`: all green, CHECK: OK.
