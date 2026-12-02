# _prompts: the prompt master for MFT art

Every image prompt sent to ComfyUI lives here as a file. **Claude (chat) writes the prompts. Claude Code only runs them.** No prompt is built from templates at run time.

## Layout
- `_prompts/<body>/<code>/<code>_rNN.json`: one file per attempt. `rNN` counts up and never gets reused (r01, r02, r03…). Old revisions are never edited or deleted. They're the record of what we tried.
- `_prompts/LEARNINGS.md`: what works and what doesn't, across all monsters. Read it before writing a new prompt. Add a line after every review.

## Prompt file fields
- `status`: `ready` (Claude Code may run it) → `reviewed` (Eugene has seen the sheet and Claude has filled in `review`). Claude Code never edits a prompt file. It records runs in the output manifest.
- `positive` / `negative`: sent to ComfyUI **exactly as written**. Keep `positive` under about 75 tokens (one CLIP chunk), with the most important words first.
- `seeds`, `ipadapter`: what to run. Sampler, model, workflow and cut-out come from `configs/mft_style_v2.json` and don't change per prompt.
- `parent`, `changes`, `why`: what changed since the last revision and the reason for each change. Change only a few things per revision, so we can tell which one helped.
- `review`: filled in after Eugene looks at the contact sheet. It records the result for each seed, the verdict and the pick.

## Loop
1. Claude writes `<code>_rNN.json` with `status: ready`.
2. Claude Code runs it: `python tools/art/comfy_style_v2.py --prompt-file _prompts/.../<code>_rNN.json`. Output goes to `output/monster-fusion/brief009/<code>_rNN/`, with a labelled contact sheet.
3. Eugene brings the sheet to the chat. Claude reviews it, fills in `review`, sets `status: reviewed` and adds what it learned to LEARNINGS.md. Then either the pick is approved (tick it in brief 009) or Claude writes rNN+1.
