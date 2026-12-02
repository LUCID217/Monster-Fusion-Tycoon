# 019: `_final_art`, two-pass runner, Avian babies batch 1 (brief 013)

**Branch:** `claude/project-thread-nejp24`. Not pushed.

## Done
- `_final_art/creatures/avian/avian_brute_baby.png` (outlined) and `_raw.png`, copied from r07 seed 1111 denoise 0.65. `_final_art/creatures/INDEX.md` has its row. `_final_art/creatures/gallery.png` built by the new `tools/art/build_final_gallery.py` (grouped by body, code under each, 64px row).
- Brief 009: `avian_brute_baby` ticked with the Approved line (old Notes line replaced); workflow steps 4 and 5 now describe the design pass, the style pass and the copy to `_final_art`; the Approved-line template and every `assets/creatures/<code>.png` now point at `_final_art/creatures/<body>/<code>.png`; a dated line under "Changes on 2026-12-03".
- Runner (`tools/art/comfy_style_v2.py`):
  - `--batch <file> ...` checks every file first, runs each design pass into its own folder, then makes one sheet (one row per monster, 64px row). `--out` sets the sheet path.
  - `--prompt-file <file> --style-pass --pick <seed>` runs the file's `style_pass` block: positive and negative verbatim, init = the design pass's cut-out for that seed without outline (on white, 1024), seed and denoise from the block, IP-Adapter from the file, 14px outline, `_raw.png` kept. Output `output/monster-fusion/brief009/<code>_<rev>_style/`, with a sheet showing the design pick next to the result. It accepts a file marked `ready` or `reviewed`, since the chat may have reviewed the design sheet by then. Not run yet (it waits for Eugene's picks); the sheet layout was checked offline.
  - Manifests now say `pass: design` or `pass: style`.
- `configs/mft_style_v2.json`: v2 approved by Eugene on 2026-12-03 as the two-pass method (design txt2img with the avian ref at 0.3; style img2img at 0.65; 14px #2A2238 outline).
- Batch 1 design pass: `avian_guardian_baby`, `avian_tender_baby`, `avian_seer_baby`, `avian_trickster_baby` r01, 6 seeds each (1111, 2222, 3333, 4444, 6666, 8888), 24 images, no failures. Each manifest matches its file exactly. Sheet: `output/monster-fusion/brief009/batch1_avian_babies_design.png`.
- `_playbook/PLAYBOOK.md` section 7: the two-pass method and the `_final_art/` convention, plus a changelog entry. The prompts-as-files rule was already there (brief 010).

## Needs Eugene
- Pick a seed (or reject the row) for each of the four monsters on the batch sheet. Then: `--prompt-file <file> --style-pass --pick <seed>` for each.

## Playbook
Two-pass art method and `_final_art/` (added, see above).
