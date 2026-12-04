# 023: Archive Wyrm, add the Pouncer (cats) body, first test run

**Status:** done except step 3 (2026-12-04, see report `_reports/2026-12-04-037-wyrm-to-pouncer.md`). Step 3, the game rename, is held for Eugene because it touches saves.

**Written:** 2026-12-04 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Eugene's decisions (2026-12-04):**
- Wyrm is replaced by a new cat body type called **Pouncer**, because the model couldn't draw clean chibi snakes.
- Archive the Wyrm work. **Don't lose any of it**, since reptiles may come back later.
- Run a test batch first to see how the model handles the less-known cat species.

## 1. Archive Wyrm (move only; delete nothing)
Use `git mv` for tracked files and a plain move for untracked ones, into `_archive/wyrm/`:
- `_final_art/creatures/wyrm/` (the 20 approved) → `_archive/wyrm/final/`, together with its INDEX rows and a gallery image of just those 20.
- `_final_art/_provisional/creatures/wyrm/`, every provisional hybrid with `wyrm` in its code (including the `*_pre022` runs), and the Wyrm colour swaps → `_archive/wyrm/provisional/`.
- `_prompts/wyrm/` → `_archive/wyrm/prompts/` (moved as is, no edits).
- `_REVIEW_SHEETS/` Wyrm sheets (`wyrm_*`, `00_wyrm_overview.png`, and hybrid sheets with `wyrm` in the name) → `_archive/wyrm/sheets/`.
- Leave `assets/_reference/wyrm_master/`, the `mft_ref_v1(_1)_wyrm.png` refs and `output/monster-fusion/` where they are.
- Write `_archive/wyrm/README.md`: what's in it, why it was archived, the approved count (20), and that hybrids 181–185, 191–195 and 211–220 were the Wyrm pairings.

## 2. Brief 009
- Move the current **Part 3: Wyrm** section, with its ticks and Approved lines, word for word into `_archive/wyrm/009-part3-wyrm.md`.
- Replace it with the text of `_briefs/009-part3-pouncer.md`. Item numbers 71–105 stay the same, and all of them are unticked.
- In Part 6, rename the 20 Wyrm hybrid items (181–185, 191–195, 211–220) to `pouncer` codes and section titles, and add `- Notes: concept being rewritten for Pouncer (chat)`. Keep the old descriptions in the archive file. Chat will write the new hybrid concepts.
- Add a "Changes on 2026-12-04" line at the top of the changes list. The tick count should drop from 90 to 70.

## 3. Game data: rename `wyrm` to `pouncer`
- Find every `wyrm`/`Wyrm` in the game code, data, configs and UI strings (not in `_archive/`, `output/` or briefs/reports). Rename the body type to `pouncer`/`Pouncer` with the display name "Pouncer".
- Where the game expects art that doesn't exist yet, use the existing placeholder. Don't point it at archived Wyrm art.
- Run tools/check.sh until it's green. List every file touched in the report. **If the rename looks risky** (saves, IDs, migrations), stop and report instead of guessing.

## 4. Test run: design passes only (4 seeds each, no picks, no style)
- **5 babies:** `_prompts/pouncer/pouncer_<class>_baby/..._r01.json` (Beast body ref as style transfer at 0.3).
- **25 species tests:** `_prompts/pouncer/pouncer_<class>_<element>_teen/..._t01.json`. These have **no IP-Adapter** (`refs: []`), so bypass the node in memory as in brief 022. They're a check that the model knows each species, not final teens.

## 5. Sheets (in `_REVIEW_SHEETS/`)
- `pouncer_babies_test.png`: 5 rows × 4 seeds, with the species name and a 64px preview per row.
- `pouncer_species_test.png`: 25 rows (grouped by class) × 4 seeds, with the species name on each row.

## 6. Housekeeping
Commit on `claude/project-thread-nejp24` and don't push. Don't edit any prompt file. Report the archive paths, the tick count, the files touched in the rename, the sheet paths, and anything that failed.
