# 021: Wyrm review, phase 1: approve 18, 3 re-picks, r02 design passes

**Status:** done (2026-12-04, see report `_reports/2026-12-04-035-wyrm-review-phase1.md`)

**Written:** 2026-12-04 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Context:** Wyrm review sheets. The verdicts are in every `_prompts/wyrm/*/..._r01.json` `review` block. **Eugene's decision: Wyrm snakes are legless.**

## 1. Approve 18 Wyrm creatures
Copy `<code>.png` and `<code>_raw.png` from `_final_art/_provisional/creatures/wyrm/` into `_final_art/creatures/wyrm/` for:
- `wyrm_brute_baby`, `wyrm_guardian_baby`, `wyrm_seer_baby`
- `wyrm_brute_kid`, `wyrm_guardian_kid`, `wyrm_seer_kid`
- `wyrm_brute_frost_teen`, `wyrm_brute_tide_teen`
- `wyrm_guardian_ember_teen`, `wyrm_guardian_stone_teen`, `wyrm_guardian_tide_teen`
- `wyrm_seer_ember_teen`, `wyrm_seer_stone_teen`, `wyrm_seer_frost_teen`, `wyrm_seer_tide_teen`, `wyrm_seer_grove_teen`
- `wyrm_tender_frost_teen`, `wyrm_tender_tide_teen`

Tick brief 009 items **71, 72, 74, 76, 77, 79, 83, 84, 86, 87, 89, 93, 94, 96, 97, 98, 99, 100** with "Approved:" lines. Update `INDEX.md` and `gallery.png`. The count should then be 88 (70 + 18).

## 2. Re-picks (style pass and outline only, from the saved r01 design seed; stay provisional)
| code | new seed | was |
|---|---|---|
| `wyrm_brute_stone_teen` | 3333 | 8888 |
| `wyrm_brute_grove_teen` | 2222 | 8888 |
| `wyrm_guardian_frost_teen` | 4444 | 2222 |
Use each r01 `style_pass` exactly as written. These aren't Ember teens, so no hybrids depend on them.

## 3. r02 design passes only (4 seeds each, no auto-pick, no style pass)
- `wyrm_tender_baby_r02` and `wyrm_trickster_baby_r02`: the legless snake babies. The wyrm_master ref is now at 0.15.
- `wyrm_brute_ember_teen_r02` (perentie) and `wyrm_guardian_grove_teen_r02` (frill-necked lizard). Both use their **current** kid raw as ref at 0.15.

**Don't run the other 10 r02 snake files yet** (the 2 snake kids and 8 snake teens). They need the new babies as refs, so chat picks the babies first and writes phase 2.

## 4. Sheet
Make one sheet, `_REVIEW_SHEETS/wyrm_fixes.png`. Show the 3 re-picks (new, large) next to their old picks, then the 4 seeds for each of the 4 r02 design passes, with a 64px preview per row.

## 5. Hold
**Don't review or approve any hybrid that uses the Wyrm brute, tender or trickster Ember teen.** These 12 are rerun in phase 2, once those teens are final:
`hybrid_avian_wyrm_{brute,tender,trickster}`, `hybrid_wyrm_beast_{…}`, `hybrid_wyrm_construct_{…}`, `hybrid_wyrm_crawler_{…}`.

## 6. Housekeeping
Commit on `claude/project-thread-nejp24` and don't push. Don't edit any prompt file. Report the sheet path, the tick count, and anything that failed.
