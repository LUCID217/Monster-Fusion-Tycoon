# 021: Batch 1 decisions: trickster final, tender/seer restyle, guardian hornbill

**Branch:** `claude/project-thread-nejp24`. Not pushed.

## Done
- `avian_trickster_baby` confirmed: copied to `_final_art/creatures/avian/` (outlined and raw) from `avian_trickster_baby_r01_style` (design r01 seed 2222, style seed 1111 denoise 0.65). Row added to `INDEX.md`; `gallery.png` rebuilt; ticked in brief 009 with the Approved line.
- Brief 009: Avian Guardian baby (item 2) and kid (item 7) changed from goose to hornbill, titles and Prompt lines, with a Notes line on item 2 and a dated line under "Changes on 2026-12-03". The Frost teen (snow goose) and the hybrids that mention goose were not changed (not asked).
- Runner: `style_only` prompt files. `--prompt-file` on one runs its style pass directly (no design pass); the init comes from `style_pass.init_from` (revision and seed of the earlier design pass, its un-outlined cut-out); `style_pass.denoise` may be a list, one result per value. `--pick`, if given, must agree with `init_from`. Output `<code>_<rev>_style/`. `--batch` refuses style_only files. The style sheet now shows the pick then every denoise result.
- Ran `avian_tender_baby_r02` (from r01 seed 6666) and `avian_seer_baby_r02` (from r01 seed 8888) at 0.70 and 0.75. One sheet: `output/monster-fusion/brief009/batch1_avian_babies_style_r02.png`.
- Ran the design pass for `avian_guardian_baby_r03` (6 seeds): `output/monster-fusion/brief009/avian_guardian_baby_r03/avian_guardian_baby_r03_sheet.png`.
- All manifests match their files' text exactly. No failures.

## Needs Eugene
- Confirm or reject tender and seer at 0.70 or 0.75.
- Pick a seed for guardian r03, or reject the row.
- Whether the Frost Guardian teen (snow goose) and the goose mentions in hybrids 192, 202 and 222 should change too.

## Playbook
Nothing new.
