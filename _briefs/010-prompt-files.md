# 010: Run prompts from `_prompts/` files (Claude chat writes prompts, Claude Code runs them)

**Status:** done 2026-12-03 (report 015). r03 review is with Eugene. Written 2026-12-03 with Eugene. Blocks the rest of brief 009.

**Why:** The template-built prompt for `avian_brute_baby` r02 came to 154 CLIP tokens, with repeated words and the style terms in the weak second chunk. It ignored the Brute trait and gave thin outlines. From now on, every prompt is a file written in the chat and sent to ComfyUI exactly as written, so each result can be traced back to the exact words that produced it.

## Rules
- **Claude Code never writes or edits prompt wording.** It doesn't edit files under `_prompts/` at all. If a prompt looks wrong, report it. Don't fix it.
- `configs/mft_style_v2_monsters.json` and `tools/art/v2_sync_monsters.py` stop being a source of prompts. Leave them in place, unused.
- Read `_prompts/README.md` for the folder layout and the file fields.

## Tasks
1. Add `--prompt-file <path>` to `tools/art/comfy_style_v2.py`:
   - Load the JSON. Refuse to run unless `status` is `ready`.
   - Send `positive` and `negative` to nodes 6 and 7 **verbatim**. No templates, no added text.
   - Seeds come from the file's `seeds`. IP-Adapter refs and weight come from the file's `ipadapter`. The sampler, model, workflow and BiRefNet cut-out stay from `configs/mft_style_v2.json` (keep the sha256 checks on the workflow and the reference images).
   - If the IP-Adapter weight or weight type differs from the config, set it on the IP-Adapter node and record it in the manifest.
   - Output to `output/monster-fusion/brief009/<code>_<revision>/`.
   - The manifest records the prompt file path, its sha256, a copy of the file's contents, every seed and every image hash.
   - Keep `--monster` working for now, but print a warning that it's deprecated.
2. Build the contact sheet for that run with `tools/art/v2_contact_sheet.py`. Label it `<code> <revision>` with each seed under its image, plus a 64px row. For a batch of 5, the sheet has one row per monster.
3. Run `_prompts/avian/avian_brute_baby/avian_brute_baby_r03.json` (all 6 seeds). Show Eugene the sheet. Don't fill in the review yourself.
4. Add one line to brief 009's "Before you start": *"Prompts come only from `_prompts/` files written in the chat (brief 010). Don't build or reword prompts."*
5. Add the same rule to `_playbook` so the other games use it too: art prompts live as versioned files written in the chat, and code agents only run them.

## Done when
- r03 has run from the file, and the manifest shows the file's exact positive and negative.
- Eugene has the r03 contact sheet.
- No prompt text is assembled anywhere in the code path for `--prompt-file`.
