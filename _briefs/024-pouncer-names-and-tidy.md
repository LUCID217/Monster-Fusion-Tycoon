# 024: Pouncer species names, plus tidy-up

**Status:** done (2026-12-04, see report `_reports/2026-12-04-038-pouncer-names-and-tidy.md`)

**Written:** 2026-12-04 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Eugene's decision (2026-12-04):** placeholder cat names, each with a different cat word, kept until the naming revamp.

## 1. Species names (js/config.js)
In the per-element species-name table, set the `wyrm` key (shown to players as Pouncer, see ADR 0010) to:
| element | old | new |
|---|---|---|
| ember | Scorchcoil | **Emberclaw** |
| stone | Bouldrake | **Pebblepaw** |
| frost | Glaciwyrm | **Frostwhisker** |
| tide | Brinecoil | **Tidepounce** |
| grove | Vinecoil | **Fernprowl** |
- Leave `LEGACY_ARCHETYPE_MAP` (Drake, Wyrm, Serpent → `wyrm`) alone. It maps old imports, and changing it could break them.
- Search the rest of the game (UI strings, tutorial, help, tests) for the 5 old names and update them. Tests that check the names should use the new ones.
- Rebuild the bundle and confirm the new names are in it.

## 2. Tidy-up
- Move the 20 old `*wyrm*` hybrid prompt files from `_prompts/hybrid/` to `_archive/wyrm/prompts/hybrid/`, as-is.
- `tools/art/overnight_015.py` and `tools/art/build_final_gallery.py`: change `wyrm` to `pouncer` in their `BODIES` lists, as art-tool names only. The game key stays `wyrm`, per ADR 0010.

## 3. Housekeeping
Run tools/check.sh until it's green. Commit on `claude/project-thread-nejp24` and don't push. Don't edit any other prompt file. Report the files touched.
