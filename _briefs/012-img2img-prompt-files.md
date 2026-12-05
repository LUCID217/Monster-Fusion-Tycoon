# 012: img2img support for prompt files

**Status:** done 2026-12-03 (report 018); r07 review is with Eugene. Written 2026-12-03 with Eugene.

**Why:** r06 got the game-art look but lost the approved design (r05 seed 1111). From now on, an approved design is locked by redrawing that image (img2img) in the target style instead of generating from scratch.

## Tasks
1. Prompt files may now have an optional `img2img` block: `init_image` (path, or a description of which run and seed to use) and `denoise` (a number or a list).
   - When it's present, load the init image. If it's transparent, composite it onto plain white (#FFFFFF), resize to 1024², VAE-encode it, and feed that latent to the KSampler instead of the empty latent, with the given denoise.
   - Everything else stays the same as `--prompt-file`: verbatim prompts, the IP-Adapter from the file, the BiRefNet cut-out, the 14px code outline, and `_raw.png` kept.
   - A denoise list runs every seed at every denoise value. File names include both: `<code>_ember_s<seed>_d<45>.png`.
2. Build the workflow change as a new workflow file (`workflows/mft_style_v2_img2img_api.json`) and record its sha256 in `configs/mft_style_v2.json`. Don't change the txt2img workflow.
3. The manifest records the init image path, its sha256 and the denoise for every image.
4. Contact sheet: the outlined init image first, then one row per denoise value, labelled. Add a 64px row.
5. Run `_prompts/avian/avian_brute_baby/avian_brute_baby_r07.json` and show Eugene the sheet.
6. Brief 009's prompt lines say "chibi vinyl-toy proportions". Change them to "chibi proportions" to match the 2D game-art decision. That's the only wording change.

## Rules
Don't edit `_prompts/`, don't reword prompts, and don't fill in reviews.
