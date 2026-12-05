# 046: Brief 030, markup-to-fix tool

**Date:** 2026-12-05 · **Branch:** `dev` (pushed) · art tooling only, no game change

## Done
- **`tools/art/fix_from_markup.py`** runs fix files (`_fixes/<code>_fNN.json`, written by chat; status `ready`).
  - **Mask:** red strokes are found with an anti-alias tolerance. A red pixel counts only if the clean picture isn't red there too, so red-orange creatures don't leak into the mask. The markup is lined up with the clean picture: the whole image resized, or a crop found by a multi-scale template match. Each closed loop is filled (an open stroke uses its convex hull), then grown by `grow_px` and feathered.
  - **Repaint:** the new `workflows/mft_style_v2_inpaint_api.json` is the v2 img2img style pass plus a latent noise mask: same checkpoint, sampler, and the creature's own IP-Adapter refs and weights. Its sha256 is pinned in the tool; `configs/mft_style_v2.json` is unchanged.
  - **Composite:** Python keeps every pixel outside the feathered mask exactly as it was, then the 14px outline goes on.
  - **Outputs:** `_final_art/_provisional/fixes/` (options, raws, a manifest with every hash, the mask preview) and the sheet `_REVIEW_SHEETS/fix_<code>_fNN.png`: original, markup, mask, 4 options large and at 64px.
  - **`--dry-run`:** the mask only.
  - **`--apply <code> fNN <seed>`:** replaces only that creature (final, or provisional if it has no final). It keeps `<code>_prev_<date>.png` backups, redoes and backs up its colour swaps, and logs to `_fixes/LOG.md`.
- **`_fixes/README.md`:** how to circle, where to save, what to send chat.
- The gallery builder skips `_prev_` backups. The tool's working files are git-ignored.

## Test (script-drawn circle, `tools/art/test_fix_markup.py`)
**Creature:** `hybrid_pouncer_crawler_trickster`, a known issue ("no scorpion tail"). The test fix `_fixes/hybrid_pouncer_crawler_trickster_f00.json` (status `test`) uses that creature's own r02 style prompt **copied verbatim**, so no new prompt wording.

**Mask checks:**

| markup | aligned | confidence | result |
|---|---|---|---|
| whole picture | exact | 1.00 | loop filled |
| cropped and resized to 70% | within ~4 px | 0.97 | same mask |
| three-quarter (open) arc | exact | 1.00 | convex hull |
| a different creature (beast brute baby) | — | 0.52 | **refused**; threshold raised to 0.8 so the gap is safe |

**Repaint:** 4 seeds at about 20 s each. **0 pixels changed outside the feathered mask** (checked on every option). Seed 3333 grew a curled tail; none has a stinger, as expected when the original prompt is reused.

**Apply (in a sandbox copy, real art untouched):** creature replaced, `_prev_` backups kept, 4 swaps redone with backups, LOG row written.

**Sheet:** `_reports/2026-12-05-046-fix-sheet.png`.

`bash tools/check.sh`: green.

## Needs Eugene
- Try it on a real fix. The weevil snout (`crawler_trickster_frost_teen`) is a good first one: circle it and send chat the picture plus a line.
- **Caveat:** where the circle cuts through a body part, the blend can leave a faint ghost of the old shape at the edge (seed 4444's hind leg). Circle whole parts generously.
- The test options are left in `_final_art/_provisional/fixes/` for reference. Nothing was applied to real art.
