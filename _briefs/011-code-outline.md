# 011: Add the plum outline in code after the cut-out

**Status:** built 2026-12-03 (report 016); waiting on Eugene to pick 10, 14 or 18px. Written 2026-12-03 with Eugene. Do it after brief 010's `--prompt-file` works. Needs Eugene's OK on one test image before it becomes part of style v2.

**Why:** In r02 and r03 of `avian_brute_baby`, no seed got the thick dark-plum outline the style needs. SDXL base with style-transfer IP-Adapter renders glossy 3D with no linework, and prompt words didn't fix it. A code-drawn outline is the same on every monster, at every size.

## Tasks
1. Add a post-process step after the BiRefNet cut-out in `tools/art/comfy_style_v2.py`. It draws an outer stroke around the alpha mask:
   - Colour #2A2238.
   - Thickness set by `outline_px` in `configs/mft_style_v2.json`. Start at 14px on the 1024² image (about 1px at 64px).
   - Rounded joins: dilate the alpha with a disc kernel, then put the original figure on top.
   - Anti-aliased edge, and no change to the pixels inside the figure.
2. Keep both images per seed: `<name>_raw.png` (cut-out, no outline) and `<name>.png` (outlined). The contact sheet shows the outlined version.
3. Put the outline settings in the manifest.
4. Test by applying it to the existing r03 images (no re-run needed): seeds 2222 and 3333 at 10, 14 and 18px. Make one comparison sheet, plus a 64px row. Show Eugene, and use whichever thickness he picks.

## Rules
- Code only. Don't touch anything in `_prompts/`.
- No inner linework. This step only outlines the silhouette.
