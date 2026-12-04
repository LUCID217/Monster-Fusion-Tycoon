# 038: Brief 024, Pouncer species names and tidy-up

**Date:** 2026-12-04 · **Branch:** `claude/project-thread-nejp24` (not pushed)

## Done
1. **Species names** (`js/config.js` `BODY_NAMES`, `wyrm` key, shown as Pouncer per ADR 0010):

   | element | old | new |
   |---|---|---|
   | ember | Scorchcoil | Emberclaw |
   | stone | Bouldrake | Pebblepaw |
   | frost | Glaciwyrm | Frostwhisker |
   | tide | Brinecoil | Tidepounce |
   | grove | Vinecoil | Fernprowl |

   - `LEGACY_ARCHETYPE_MAP` is untouched.
   - None of the 5 old names appear anywhere else in the game: not in UI strings, the tutorial, help or tests. The only remaining mentions are in `_archive/`, `output/`, reports and briefs.
   - The bundle is rebuilt. I decoded its embedded modules: all 5 new names are present, and Scorchcoil and Glaciwyrm are gone.
2. **Tidy-up:**
   - The 20 `*wyrm*` hybrid prompt folders moved as-is with `git mv` from `_prompts/hybrid/` to `_archive/wyrm/prompts/hybrid/`.
   - `BODIES` now lists `pouncer` instead of `wyrm` in `tools/art/overnight_015.py` (and its docstring order line) and in `tools/art/build_final_gallery.py`. These are art-tool names only; the game key stays `wyrm`.

## Files touched
- `js/config.js`
- `dist/monster-fusion-tycoon.html`
- `tools/art/overnight_015.py`, `tools/art/build_final_gallery.py`
- `_prompts/hybrid/*wyrm*` → `_archive/wyrm/prompts/hybrid/` (20 folders, moved, unedited)
- `_briefs/024-pouncer-names-and-tidy.md` (status), `NOTES.md`, this report

## Checks
- `bash tools/check.sh`: all green, CHECK: OK. No test checked the old names.

## Needs Eugene (not done, out of scope)
- **Existing creatures keep their old names.** A creature's name is stored on it when it is made (`c.name`, set in `creature.js` / `fusion.js`). An Ember Pouncer already in someone's save still says "Scorchcoil Brute" in the Ring and on its card. The dex and new creatures use the new names. Renaming stored creatures needs a save migration (v9 → v10, sign-off). Lineage snapshots also hold old names, and they stay as written (append-only).
- `WYRM_MASTER` and `WYRM_FALLBACK` in `overnight_015.py` still point at the Wyrm reference images. They were left alone because the brief only covered `BODIES`.
