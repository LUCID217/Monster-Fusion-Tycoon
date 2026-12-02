# 025: Avian kids r02 style passes

**Branch:** `claude/project-thread-nejp24`. Not pushed.

## Done
- Style passes (`--style-pass --pick`) on Eugene's r02 design picks: brute 8888 (0.65), guardian 8888 (0.70), tender 2222 (0.70), seer 6666 (0.70), trickster 8888 (0.65). Each used its file's style_pass block verbatim (seed 1111), the IP-Adapter from the file (the baby's final raw PNG, linear 0.35), the 14px outline, `_raw.png` kept. All manifests match the files exactly.
- Contact sheet: style rows now start with the `_final_art` reference (the baby) when there is one, then the design pick, then the result.
- One sheet, one row per kid (baby final, design pick, style result, 64px row): `output/monster-fusion/brief009/batch2_avian_kids_r02_style.png`.

## Not done (on purpose)
Nothing copied to `_final_art`, nothing ticked: waits for Eugene.

## Needs Eugene
- Confirm or reject each kid's style result.

## Note
`tools/check.sh` has an intermittent failure in "tutorial: a new keeper is walked through every core action by doing it" (2 of 7 runs on 2026-12-03, no game code changed on this branch). Left alone; not weakened.
