# 013: `_final_art` folder, two-pass runner, Avian babies batch 1

**Status:** done 2026-12-03 (report 019) up to the batch 1 design sheet; style passes wait for Eugene's picks. Written 2026-12-03 with Eugene.

**Why:** `avian_brute_baby` is approved: r07 seed 1111 at denoise 0.65 with the 14px outline. That run proved the method: a **design pass** (txt2img, Eugene picks a seed), then a **style pass** (img2img from the pick at 0.65). Eugene also wants finished art in one obvious place, so he never has to dig through output folders.

## 1. The `_final_art/` folder
- Create `_final_art/` at the repo root. The underscore makes it sort to the top. Only approved, finished art ever goes in here. No tests, no seeds and no drafts.
- Layout: `_final_art/creatures/<body>/<code>.png` (outlined, ready for the game), with `<code>_raw.png` next to it (no outline).
- `_final_art/creatures/INDEX.md` has one table row per creature: code, title, date approved, prompt file and revision, design seed, style seed and denoise, and the path.
- `_final_art/creatures/gallery.png` shows every approved creature, grouped by body, with its code under it and a 64px row. Add `tools/art/build_final_gallery.py` to regenerate it, and run it every time something is added.
- Copy `avian_brute_baby` in now, from the r07 seed 1111 denoise 0.65 output.
- Brief 009: change every `assets/creatures/<code>.png` to `_final_art/creatures/<body>/<code>.png`. Wiring the art into the game (a later brief) copies from `_final_art`.

## 2. Brief 009 updates
- Tick `avian_brute_baby` with: `- Approved: 2026-12-03 · design r05 seed 1111 · style r07 seed 1111 denoise 0.65 · _final_art/creatures/avian/avian_brute_baby.png`. Replace its old Notes line.
- Rewrite the workflow steps to describe the two passes:
  - The design sheet is 6 seeds per monster, one row per monster, and Eugene picks a seed for each.
  - The style pass runs only on the picks, using each file's `style_pass` block. Show a style sheet with the design pick next to the style result. Eugene confirms each one.
  - On confirmation, copy the result to `_final_art`, update INDEX.md and the gallery, and tick the box.
- Prompts come only from `_prompts/` files, as before.

## 3. Runner
- `--prompt-file <file> --style-pass --pick <seed>`: run the file's `style_pass` block. Positive and negative go in verbatim. Init image = that file's design-pass cut-out for `<seed>` (without outline, composited on white). Use the denoise and seed from the block, the IP-Adapter from the file, then the 14px outline. Output to `output/monster-fusion/brief009/<code>_<rev>_style/`.
- `--batch <file> <file> ...`: run several design passes and make **one** contact sheet, with one labelled row per monster and a 64px row.
- In `configs/mft_style_v2.json`: v2 is approved by Eugene on 2026-12-03 as the two-pass method (design: txt2img with the avian ref at 0.3; style: img2img at denoise 0.65; 14px #2A2238 outline). Record that.

## 4. Run batch 1
Design pass for the four remaining Avian babies, as one batch sheet:
`_prompts/avian/avian_guardian_baby/avian_guardian_baby_r01.json`, `..._tender_baby_r01.json`, `..._seer_baby_r01.json`, `..._trickster_baby_r01.json`. Show Eugene the sheet. Don't run the style passes until he names a pick for each.

## 5. Playbook
Add to `_playbook`:
- The two-pass art method (design txt2img, then style img2img from the approved pick).
- The `_final_art/` convention (finished art only, an INDEX.md and a gallery).
- The rule that prompts are written in the chat and code agents only run them.

## Rules
Don't edit `_prompts/`, don't reword prompts, and don't fill in reviews. Commit on the current branch, but don't push.
