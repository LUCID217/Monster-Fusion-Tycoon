# 026: All 10 Avian babies and kids final; Avian Brute teens design pass

**Branch:** `claude/project-thread-nejp24`. Not pushed.

## Done
- The 5 Avian kids (r02 style results) copied to `_final_art/creatures/avian/` (outlined and raw): brute 8888 d0.65, guardian 8888 d0.70, tender 2222 d0.70, seer 6666 d0.70, trickster 8888 d0.65 (design pick, style seed 1111). Rows added to `INDEX.md`, `gallery.png` rebuilt, all 5 ticked in brief 009 with Approved lines. All 10 Avian babies and kids are done.
- Runner: `ipadapter.greyscale: true` converts each ref to greyscale (luminance, alpha kept, composited on white) in the run folder as `<ref>_grey.png` and sends that to the IP-Adapter. The manifest records `ipadapter_greyscale` and, per ref, the source and prepared file with both sha256s. `false` sends the ref as-is.
- Teen batch 1: design pass for the five `avian_brute_*_teen_r01.json` files with `--batch` (6 seeds each; kid ref at linear 0.3; greyscale on Stone, Frost, Tide and Grove, not Ember). One sheet, each row starting with the brute kid final: `output/monster-fusion/brief009/teen1_avian_brute_teens.png`.
- Logged the flaky tutorial test as brief 014 (wait for game state instead of fixed timeouts), for after the art session. Not changed now.

## Needs Eugene
- Pick a seed for each Brute teen, or reject the row.

## Playbook
Nothing new.
