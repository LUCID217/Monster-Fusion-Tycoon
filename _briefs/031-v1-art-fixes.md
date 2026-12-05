# 031: Last art fixes before v1 (Crawler, plus one hybrid)

**Written:** 2026-12-05 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Status:** done (2026-12-05, see report `_reports/2026-12-05-043-v1-art-fixes.md`)
**Context:** chat did a fast geometry pass (2026-12-05) on Crawler (35), Construct (15 + swaps) and the 30 non-Pouncer hybrids. Construct is clean. These are the only fixes needed before v1. The verdicts are in each r01 `review` block.

## 1. Re-picks (style pass + outline from the saved r01 design seed; redo swaps where the creature has them)
| code | new seed | why |
|---|---|---|
| `crawler_trickster_frost_teen` | 4444 | the pick had a mammal-like face |
| `hybrid_avian_beast_tender` | 4444 | the pick was a plain cow with no wings |

## 2. Rewrites (r02: design → auto-pick → style → outline; Crawler teens have no swaps)
- `crawler_guardian_grove_teen` r02: tortoise beetle (r01 came out as turtles)
- `crawler_brute_stone_teen` r02: rhinoceros beetle (r01 had a rhino or bull mammal face)

**Auto-pick extra rule:** reject seeds that CLIP scores closer to "a turtle" (for guardian grove) or "a rhinoceros mammal" (for brute stone) than to "a beetle insect". If all 4 fail, pick the best and flag it.

## 3. Sheet
`_REVIEW_SHEETS/v1_fixes.png`: the re-picks (new and old), and the 2 rewrites (all seeds, pick outlined, 64px).

## 4. Housekeeping
Rebuild the art pack, run check.sh, commit, and push to `claude/project-thread-nejp24` (preview #19 updates). Don't merge, and don't edit prompt files.
