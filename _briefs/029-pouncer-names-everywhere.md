# 029: Pouncer names everywhere players can see (no "Wyrm" left), plus names that match the art

**Written:** 2026-12-05 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Status:** done (2026-12-05, see report `_reports/2026-12-05-042-pouncer-names-everywhere.md`)
**Problem (Eugene, on the preview):** Pouncers still show as Wyrms on the test page. Every fused or hybrid monster, and every name, must say Pouncer and match its art. **This must be fixed before the merge.**

## 1. Find every player-visible Wyrm or reptile term
Search the game (js/, html, data, generated bundles; not `_archive/`, `output/`, briefs or reports) for:
- `wyrm` and `Wyrm`
- the old species names: Scorchcoil, Bouldrake, Glaciwyrm, Brinecoil, Vinecoil
- reptile words used in names or text: drake, serpent, coil, scale, slither, fang if it's tied to wyrm, basilisk, naga, lizard, snake

For each hit, decide whether it's **internal** (the `wyrm` key, ADR 0010: leave it) or **player-visible** (labels, names, hybrid or fusion names, dex entries, descriptions, tutorial and help text, Ring rival names, objectives, shop text, share cards, toasts, alt text). List them all in the report.

## 2. Replace the player-visible ones
- **Body label** everywhere: Pouncer 🐈 (already in config; make sure every screen reads it from config and none hard-codes "Wyrm").
- **Species names:** Emberclaw, Pebblepaw, Frostwhisker, Tidepounce, Fernprowl (already in config; same check).
- **Hybrid and fusion names:** find how the game names a fused or hybrid creature (family name, prefix and suffix tables, or generated from both parents) and replace every Wyrm or reptile piece with cat pieces. Use these family names for the 4 Pouncer pairs, which match the art concepts in brief 009:

| pair | concept | family name |
|---|---|---|
| Avian + Pouncer | winged cat | **Griffkit** |
| Pouncer + Beast | cat with a Beast partner's feature (horns, hump, fringe…) | **Chimurr** |
| Pouncer + Crawler | shell-backed / bug-feature cat | **Carapurr** |
| Pouncer + Construct | clockwork cat | **Cogwhisker** |

  If the game builds names from parts instead of families, use cat parts (paw, claw, whisker, purr, pounce, prowl, tuft, mew) and make sure the generated names still read well. List 20 example generated names in the report.
- **Descriptions and lore:** rewrite Wyrm text to describe cats (one line each, the same tone as the other bodies).
- **Ring rivals, objectives and tutorial:** anything naming a Wyrm or reptile becomes a Pouncer.

## 3. Names must match the art
- Add a test: for every catalogue code (all bodies, stages, elements and hybrids), the displayed name and body label come from the same mapping the art resolver uses. A creature whose art is a Pouncer must never show a Wyrm or reptile name.
- Add a test: no player-visible string in the built bundle contains "wyrm" or "Wyrm" (case-insensitive), apart from an allowlist of internal identifiers that never render.
- **Existing saves:** names are stored on creatures when they're made (report 038). Fresh saves are fine. For old saves, show the current name from config at render time for `wyrm` creatures, instead of the stored name. This is display-only, with no save change, and ADR 0010 still holds.

## 4. Check on the preview
Rebuild, run check.sh, and push to the branch so preview #19 updates. Then use the dev kit (if brief 027 has been run) or a fresh save to spawn one Pouncer of each stage, and fuse one of each of the 4 Pouncer hybrid pairs. Screenshot each name in the report.

## Housekeeping
Commit on `claude/project-thread-nejp24` and push, but don't merge. Don't edit any prompt file.
