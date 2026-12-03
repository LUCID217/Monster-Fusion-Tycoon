# 015: Overnight auto-pick run

**Run:** started 2026-12-03T20:04:39, finished 2026-12-04T02:25:02. Total runtime (all sessions): 5.2 h.

## Counts
- Creatures: 170 done, 0 failed, 0 flagged, of 170 prompt files.
- Colour swaps: 55 creatures swapped (x4 elements), 0 failed.
- Everything is provisional: `_final_art/_provisional/` (INDEX.md lists each pick). Nothing moved to `_final_art/creatures/` and nothing ticked in brief 009.
- Review sheets: `output/monster-fusion/brief015/sheets/`.

## Flags
- None.

## Lowest 10 scores (the likeliest bad picks)

| code | pick | score | CLIP |
|---|---|---|---|
| `beast_tender_stone_teen` | 4444 | 31.50 | 33.13 |
| `beast_guardian_stone_teen` | 2222 | 32.61 | 34.45 |
| `crawler_tender_grove_teen` | 4444 | 32.98 | 32.98 |
| `beast_brute_stone_teen` | 4444 | 33.23 | 36.25 |
| `construct_tender_ember_teen` | 2222 | 33.28 | 33.28 |
| `wyrm_guardian_grove_teen` | 8888 | 33.48 | 33.48 |
| `wyrm_trickster_grove_teen` | 8888 | 33.67 | 33.68 |
| `wyrm_tender_grove_teen` | 4444 | 33.69 | 33.69 |
| `hybrid_wyrm_construct_trickster` | 4444 | 33.78 | 33.78 |
| `hybrid_crawler_construct_trickster` | 3333 | 33.83 | 33.83 |

## check.sh
- Attempt 1: FAILED
  ```
  [WinError 2] The system cannot find the file specified
  ```
- Attempt 2: FAILED
  ```
  [WinError 2] The system cannot find the file specified
  ```

## Notes
- Scoring: CLIP ViT-B-32 (openai/clip-vit-base-patch32 via transformers, on the CPU) between the image on white and the file's `positive`; non-Ember files lose 40 points x the orange fraction. Hard checks: single figure 85%, no alpha within 8px of an edge, area 12-75%.
- The Wyrm babies use `assets/_reference/wyrm_master/wyrm_master_v1_clean.png` as their prompt files ask. It is not in the v2 config, so the runner hashes it and records it in each manifest.
- Every seed is kept in `output/monster-fusion/brief015/runs/`. A re-pick needs only a style pass and the stages after it.

## Needs Eugene
- Review the sheets. Each reject reruns only its own branch.
