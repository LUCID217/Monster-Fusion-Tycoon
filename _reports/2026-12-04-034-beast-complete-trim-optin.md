# 034: Brief 020, Beast complete + outline trim opt-in

**Date:** 2026-12-04 · **Branch:** `claude/project-thread-nejp24` (not pushed)

## Done
1. **Wombat approved:** the brief 019 `beast_tender_stone_teen.png` and its cleaned `_raw.png` are in `_final_art/creatures/beast/`, with `beast_tender_stone_teen_whiskers.json` beside them (outline, trim and whisker settings from the brief 019 manifest, plus how to rebuild the final from the raw). Brief 009 item 57 is ticked with an "Approved:" line that mentions the code-drawn whiskers. There's a new INDEX row and `gallery.png` is rebuilt (`tools/art/brief_020.py`).
   - **Beast 35/35. Brief 009: 70 ticked.**
2. **Outline trim off by default:**
   - `configs/mft_style_v2.json` now has `outline.trim_px: 0`. `add_outline()` also defaults to `trim=0`, so colour swaps and sheets are untrimmed too.
   - **Per-creature switch:** `comfy_style_v2.generate()` reads an optional `"outline": {"trim_px": N}` block from the prompt file (via the manifest's `prompt_file_contents`), and it overrides the config. The manifest records `trim_px` and `trim_source` (`config` or `prompt file`). Code only reads the block. No prompt file was edited.
   - **Zero-diff check:** I re-outlined 3 approved creatures through the default settings and compared them to the approved PNGs: beast_brute_ember_teen (horns) 0 px, avian_guardian_stone_teen (crest) 0 px, beast_guardian_baby 0 px. Default outlines are pixel-identical to before brief 019.
   - **Override test:** `generate()` with no jobs resolves `{}` → trim 0 (config), and `{"outline": {"trim_px": 9}}` → trim 9 (prompt file).
   - `brief_019.py` now passes the trim explicitly, so its wombat result stays reproducible.
3. Approved art is untouched.

## Not done
- **Deleting `output/monster-fusion/brief019/retrim/`** was blocked by the Claude Code permission classifier. It holds 69 regenerable re-outlines plus `report.json` in the gitignored `output/` folder. Eugene can delete it by hand.

## Checks
- `bash tools/check.sh`: all green, CHECK: OK.
