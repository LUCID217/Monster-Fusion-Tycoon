# 037: Brief 023, archive Wyrm, add Pouncer, first test run

**Date:** 2026-12-04 · **Branch:** `claude/project-thread-nejp24` (not pushed) · **Runner:** `tools/art/brief_023.py` + `tools/art/review_ops.py`

## Done
1. **Wyrm archived. Files were moved, nothing was deleted** (`git mv` for tracked files, plain moves for untracked ones). Everything is in `_archive/wyrm/`, and `_archive/wyrm/README.md` describes it.
   - `final/`: the 20 approved creatures (40 files), their 20 INDEX rows word for word (`final/INDEX.md`), and `final/gallery.png` showing just the 20.
   - `provisional/creatures/` (70 files), `provisional/hybrid/` (the 20 Wyrm hybrids, 40 files), `provisional/swaps/` (80 files), and `provisional/INDEX.md` (the 55 rows from the provisional index, word for word).
   - `prompts/`: `_prompts/wyrm/` moved as is (51 files).
   - `sheets/`: 15 Wyrm and Wyrm-hybrid review sheets (21 MB). They stay untracked like all review sheets: `.gitignore` now lists `_archive/wyrm/sheets/`.
   - `_final_art/creatures/INDEX.md` and `_final_art/_provisional/INDEX.md` no longer have Wyrm rows, and `_final_art/creatures/gallery.png` is rebuilt (70 creatures).
   - Left in place, as the brief says: `assets/_reference/wyrm_master/`, the `mft_ref_v1(_1)_wyrm.png` refs, and `output/monster-fusion/`. **The `*_pre022` runs are ComfyUI run folders in `output/monster-fusion/brief015/runs/` (24 folders), so they stayed there with the other runs.**
2. **Brief 009:**
   - Part 3 (Wyrm), with its ticks and Approved lines, is moved word for word into `_archive/wyrm/009-part3-wyrm.md`, along with the old Part 6 Wyrm hybrid concepts and the old "Wyrm is snakes and lizards" decision line.
   - Part 3 is now the text of `_briefs/009-part3-pouncer.md`: items 71–105, all unticked.
   - Part 6: items 181–185, 191–195 and 211–220 now have `pouncer` codes and titles (`hybrid_pouncer_beast_*`, `hybrid_avian_pouncer_*`, `hybrid_pouncer_crawler_*`, `hybrid_pouncer_construct_*`), each with `- Notes: concept being rewritten for Pouncer (chat)`.
   - Added "Changes on 2026-12-04". I also updated the decision line and the checklist order line to say Pouncer.
   - **Tick count: 90 → 70.**
4. **Test run (design passes only, 4 seeds, no picks, no style):** 30 of 30 done, **0 failed**, about 37 minutes.
   - 5 babies r01 (Beast ref, style transfer 0.3).
   - 25 species tests t01. These have `status: "test"` and `refs: []`, so the IP-Adapter was bypassed in memory as in brief 022, and every manifest records `ipadapter_bypassed`. `review_ops.design_only` gained a `statuses` argument so it accepts `test` files. The prompt files are unedited.
5. **Sheets** in `_final_art/_provisional/_REVIEW_SHEETS/`:
   - `pouncer_babies_test.png`: 5 rows × 4 seeds, species name, 64px previews.
   - `pouncer_species_test.png`: 25 rows grouped by class × 4 seeds, species name on each row.

## Held: step 3, the game rename `wyrm` → `pouncer` (needs Eugene)
The brief says to stop if the rename looks risky (saves, IDs, migrations). It does:
- The body key `wyrm` is **saved data**. It appears in each creature's `type`, in the dex keys (`S.discovered['ember|wyrm|brute']`), and in the **lineage ledger** parent snapshots. Hard rule 5 says the ledger is append-only and must never be rewritten.
- **Share strings** carry `type: 'wyrm'`. `share.js` rejects an unknown type, so old links would stop importing.
- The rename would need a schema bump (v9 → v10), a migration step and a migration test, which all need Eugene's sign-off.
- It also needs **names from chat**. The 5 species names (`Scorchcoil, Bouldrake, Glaciwyrm, Brinecoil, Vinecoil`) and the legacy archetypes (`Drake`, `Wyrm`, `Serpent` map to `wyrm`) are reptile-themed.

Files that hold `wyrm` today:
- `js/config.js` (9 references: TYPES, species names, LEGACY_ARCHETYPE_MAP)
- `js/art.js` (procedural fallback body)
- `js/art_assets.js` (12, generated from `assets/bodies/body_wyrm.png` and `assets/designs/design_wyrm_*`)
- `tools/art/build_game_art.py`
- `tests/run.mjs` (6, including the v4 migration test)
- `assets/README.md`, `README.md` (3), `GLOSSARY.md`, `DESIGN_THESIS.md`

**Options:**
- **A (safest):** keep the internal key `wyrm` and change only the display label to "Pouncer" plus the species names. No save change, and old shares and the ledger stay valid. The art files would keep `wyrm` names until Pouncer art is wired in.
- **B:** a full rename with a v10 migration that rewrites creatures and dex keys, leaves the ledger as written, and maps `wyrm` → `pouncer` when reading ledger snapshots and imports.

No game code was touched, so the bundle is unchanged.

## Test run: first read (for chat)
- **Babies:** all 4 seeds of all 5 are clean single cats with no geometry problems.
  - Seed 4444 is a crouching/lying pose in every row, and seeds 2222 and 3333 tend to sit upright rather than stand on all fours.
  - Some seeds have collars (3333).
  - The lynx kitten has no clear ear tufts, and the wildcat "fluffball" isn't noticeably fluffier than the tabby.
  - Lion cub and cheetah cub read clearly.
- **Species:** the model knows most of them without a ref.
  - Clear: lion, cougar, Bengal tiger, snow leopard, Pallas's cat, ragdoll, Turkish Van, Norwegian forest cat, caracal, serval, cheetah, jaguarundi (correctly long and low), British shorthair, Canada lynx, margay.
  - Weak: **sabre-toothed cat has no sabre teeth** (just fangs); **flat-headed cat** comes out as a generic cat; the fishing cat, Asian golden cat and sand cat are generic but acceptable.
  - The element colour carries the jaguar and clouded leopard more than their markings do.
  - The species tests come out in the glossy-toy look, which is expected from the design pass.
  - Check geometry at full size before picking. I didn't crop every seed.

## Other things left
- `_prompts/hybrid/` still holds the 20 old `*wyrm*` hybrid prompt files, because the brief's move list didn't include them. Chat can say whether they go to `_archive/wyrm/prompts/`.
- `tools/art/overnight_015.py` `BODIES` and `build_final_gallery.py` `BODIES` still list `wyrm`. They're harmless, and no tool change was asked for.

## Checks
- `bash tools/check.sh`: all green, CHECK: OK.

## Needs Eugene
- Choose option A or B for the game rename (and chat to write the Pouncer species names).
- Chat reviews the two test sheets and writes the Pouncer hybrid concepts.
