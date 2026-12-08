# 056: Fixes before the next release, and an old page never overwrites a newer save

**Status:** done (report 077, 2026-12-08)
**Written:** 2026-12-08 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Ship briefs 051, 053 and 054 today in one release, with three fixes from reviews 067 and 076. The save guard matters most: brief A (levels, save v11) can only ship safely once **today's** page refuses to overwrite a newer save, and that guard must be live for a while before v11 goes out (design `docs/design/ring-and-growth.md` section 10, report 073 E1).

## Eugene's calls (chat, 2026-12-08)
Chat recommended option A on all of report 073's E1-E7, a yes on review 076 E1 (`.at()`), the wording fix in 076 E2, and keeping report 074 E2 as built (old saves see the essence and relic hints once). Eugene: "I agree with the findings and have nothing to add right now."

## Do
1. **Newer-save guard (review 067 F6).** `saveGame()` (`js/save.js`) reads the stored `mft_save`'s schema version before writing. If the stored save is a **newer** schema than this page knows, it does not write: saving switches off for this page (the existing "saving off" state and message, as on boot with a newer save), and nothing in storage changes. Same for the backup writes. A stored save that can't be parsed is handled as today. Tests: a page at v10 with a v11 (or v99) save stored → autosave, Save, Start over, tab hide and reload leave every `mft_save*` key byte-identical, and the keeper sees saving off; a same-version and an older stored save are written as today.
2. **`.at()` (review 076 E1).** `js/ui.js:183`: `retryMs.at(-1)` → `retryMs[retryMs.length - 1]`. Add a check that refuses `.at(`, `structuredClone`, `replaceAll`, `findLast`, `??=` and `||=` in `js/` (not `tools/` or `tests/`), and an oldest-browser line in `CODING_STANDARDS.md` (Chrome/Android WebView 80, Safari/iOS 13.4: no feature newer than these).
3. **Fusion cost wording (review 076 E2).** Help and Cinder's text: "50 🪙 and 5 💠 for two babies, less with 🌱 Fertile parents" (numbers from `CONFIG`/`fusionCost()`), and the egg line mentions the free mercy eggs. The brief 053 Help test checks the stated amounts against `fusionCost()` for a plain pair and a Fertile pair.
4. Rebuild `dist/`.

## Done when
The new tests pass (and fail with each fix undone; list them), the check refuses a planted `.at(` once (shown in the report), and `bash tools/check.sh` passes.

## Out of scope
- Two tabs at the **same** version overwriting each other's progress (still open), the `null` creature and string-"9" save quirks, the flaky `shipped build over http (043 F1a)` test (report 075 E3).
- Any save schema change, `CONFIG` value change, or Ring work.
- No push, no PR, no deploy.

## Read first
`CLAUDE.md`, `docs/adr/0004-saves-never-break.md`, `_reports/2026-12-06-067-review-brief-046-part-b.md` (F6), `_reports/2026-12-07-076-review-053-054.md` (E1, E2), `_reports/2026-12-07-074-economy-tutorial.md`, `js/save.js` (`saveGame`, boot with a newer save), `js/ui.js:183`, `js/ui_help.js`, `js/ui_tutorial.js`, `CODING_STANDARDS.md`, `tools/check.sh`.

## Housekeeping
Branch `chore/after-046` (continue on it). Commit; don't push. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the milestone line.
