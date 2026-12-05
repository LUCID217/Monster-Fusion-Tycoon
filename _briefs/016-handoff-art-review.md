# 016: Handoff, MFT creature art review (for a fresh Claude chat)

**Written:** 2026-12-04 by Claude (chat), at the end of the long brief 009 art thread.
**Read this first, then:** `_prompts/README.md`, `_prompts/LEARNINGS.md` (everything we learned, and why), and `_briefs/009-creature-redesign.md` (the checklist of all 225 monsters).

## Who does what
- **Claude (chat)** writes every image prompt, as versioned files in `_prompts/<body>/<code>/<code>_rNN.json`, and reviews every contact sheet. Chat can read and write the repo directly through the device bridge (Documents\Claude\Monster Fusion Tycoon), so it opens sheets itself and doesn't need screenshots.
- **Claude Code** only runs prompts, builds tools, copies art and ticks brief 009. It never writes or rewords prompts.
- **Eugene** approves. Only his approval moves art into `_final_art/creatures/` and ticks brief 009. Pasting a chat-written Code prompt that says CONFIRMED counts as his approval.
- Workflow: chat writes the prompt files plus a ready-to-paste Code prompt → Eugene pastes it into Claude Code → Code runs it and shows the sheet → back to chat.

## Where things are (repo: `Documents\Claude\Monster Fusion Tycoon`, branch `claude/project-thread-nejp24`, never pushed)
- `_final_art/creatures/<body>/`: **approved** art only. `<code>.png` has the 14px outline, `<code>_raw.png` has none. Also `INDEX.md` and `gallery.png`.
- `_final_art/_provisional/creatures/<body>/`: the 170 overnight **auto-picked, unreviewed** creatures (Beast, Wyrm, Crawler, Construct, hybrids).
- `_final_art/_provisional/_REVIEW_SHEETS/`: 48 review sheets. The `00_<body>_overview.png` sheets show each body's full set. Per-stage sheets (`<body>_babies`, `_kids`, `_<class>_teens`, `hybrid_<pair>`) show the auto-pick large and the 4 design seeds small. The `<body>_colour_swaps.png` sheets cover the babies and kids, and the Construct teens.
- `_final_art/_provisional/swaps/`: colour-swapped Stone/Frost/Tide/Grove versions.
- `_reports/015-overnight.md`: the overnight report, with flags and the 10 lowest CLIP scores (the likeliest bad picks).
- `output/monster-fusion/brief015/`: run.log, state.json, and every design seed under `runs/<code>_r01/`.

## Status (2026-12-04 morning)
- **Avian: done.** All 35 approved and in `_final_art/creatures/avian/` (Eugene called it the best art direction yet).
- **Overnight run (brief 015): finished 02:25.** It covered 170 creatures with no failures after the 21:16 restart. Beast, Wyrm, Crawler, Construct (babies, kids, 5 Ember teens) and all 50 hybrids are auto-picked, styled and outlined. All colour swaps are done.
- **Not yet reviewed:** all 170 provisional creatures, plus the colour-swap sheets (including Avian's).

## Next steps
1. Read `_reports/015-overnight.md` first, focusing on the flags and the lowest scores.
2. Review **one body at a time**: Beast, Wyrm, Crawler, Construct, then hybrids. Open `00_<body>_overview.png`, then the per-stage sheets where a pick looks wrong.
3. For each creature the outcome is one of:
   - **Approve:** Code copies it into `_final_art/creatures/` and ticks brief 009.
   - **Re-pick:** choose another of the 4 saved design seeds. Code re-runs only the style pass and the stages after it (the kid and teens that used it as a reference).
   - **Rewrite:** all 4 seeds are wrong, so chat writes `rNN+1` and Code reruns that branch.
   Batch the decisions into one Code prompt per body.
4. Review the colour-swap sheets (yes/no per creature). Construct teens are colour swaps (brief 009 items 117–140).
5. A re-pick of a baby or kid invalidates the stages built from it. Rerun those branches in a batch (overnight if large).
6. Ask Code to put the review sheets straight into `_final_art/_provisional/_REVIEW_SHEETS/` from now on. Eugene wants everything in one easy-to-find place.

## Loose ends
- **check.sh failed to launch at the end of the run** ([WinError 2], bash not found from the Python runner). The run doesn't depend on it, and no game code changed. Fix how the runner calls it, or run it from Git Bash.
- **Brief 014:** the flaky tutorial test (timing). It's a small separate task.
- **Stray files committed by an old Code session:** `tools/art/v2_sync_monsters.py` (retired prompt-template tool) and an edit to `configs/mft_style_v2_monsters.json` that chat didn't make. Decide whether to revert both.
- **Seer forehead gem:** it failed as a prompt detail every time. The proposal is to draw it as a code overlay like the element FX. Not yet decided by Eugene.
- **Auto-pick CLIP scores were tight (about 36–40),** so expect a fair number of re-picks.

## The method (short version; details in LEARNINGS)
- **Design pass:** txt2img, vinyl-toy wording, 4 seeds (2222, 3333, 4444, 8888). Positive prompt under 75 CLIP tokens, subject first. Class trait as **anatomy**, never worn gear (hood, hat, helmet, goggles and scarf go in the negative).
- **Style pass:** img2img from the pick with "2D game character art, cel shaded, flat colours" at denoise 0.65 (textured, brute/trickster) or 0.70 (smooth). Use 0.60 if the design only just escaped the reference's species.
- **Growth stages:** the previous stage's raw image is an IP-Adapter **linear** ref, with explicit proportions ("head one third/quarter of body height") and growth markers. The ref is 0.3 for the same species and 0.15 for a different body plan. Non-Ember teens get a **greyscale** ref plus "orange" in the negative.
- **Outline:** code-drawn, 14px #2A2238. No lilac anywhere.
- **Hybrids:** both parents' Ember teens as refs at 0.2 each, single stage, Ember.
