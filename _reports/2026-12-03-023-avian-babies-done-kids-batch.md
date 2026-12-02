# 023: All 5 Avian babies final; batch 2 (Avian kids)

**Branch:** `claude/project-thread-nejp24`. Not pushed.

## Done
- `avian_seer_baby` (design r01 seed 8888, style r03 seed 1111 d0.70) and `avian_guardian_baby` (design r03 seed 2222, style r03 seed 1111 d0.70) copied to `_final_art/creatures/avian/` (outlined and raw), rows added to `INDEX.md`, `gallery.png` rebuilt, both ticked in brief 009 with Approved lines. All 5 Avian babies are done.
- Runner: an `img2img.init_image` that is a path followed by a note (e.g. `..._raw.png (composited on white)`) now resolves to that path. The five kid files' `single_pass` img2img blocks run through the existing img2img path via `--batch`.
- Contact sheet: several img2img runs on one sheet give one row per run: the outlined init, then every result in denoise then seed order, with a 64px row.
- Batch 2: `avian_brute_kid`, `avian_guardian_kid`, `avian_tender_kid`, `avian_seer_kid`, `avian_trickster_kid` r01, each from its baby's `_final_art` raw PNG on white, seeds 1111, 2222 and 3333 at 0.55 and 0.65, 14px outline, raw kept. Sheet: `output/monster-fusion/brief009/batch2_avian_kids.png`.

## Needs Eugene
- Pick (or reject) a result for each kid.

## Playbook
Nothing new.
