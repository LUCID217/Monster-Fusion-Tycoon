# 026: Pouncer fixes, earlier teen art, hybrid colour swaps, preview deploy

**Status:** done (2026-12-05, see report `_reports/2026-12-05-040-pouncer-fixes-tiers-preview.md`; the preview needs Eugene to push and open a PR)

**Written:** 2026-12-04 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Context:** `_reports/2026-12-04-039-pouncer-overnight-wiring.md` and the Pouncer/hybrid sheets. The verdicts are in the `review` blocks of the r01 files. Nothing in this brief is approved; Eugene checks it in the game first.

## 1. Re-picks (style pass and outline from the saved r01 design seed; stays provisional)
| code | new seed | was |
|---|---|---|
| `pouncer_tender_frost_teen` | 3333 | 2222 (neckerchief) |
| `pouncer_brute_frost_teen` | 3333 | 4444 (fangs faint) |
| `hybrid_avian_pouncer_tender` | 2222 | 4444 (no wings) |
| `hybrid_avian_pouncer_trickster` | 2222 | 4444 (no wings) |
| `hybrid_pouncer_beast_brute` | 2222 | 8888 (no horns) |
| `hybrid_pouncer_crawler_seer` | 2222 | 4444 (separate bug beside it) |
Redo the colour swaps for these hybrids too.

## 2. Hybrid rewrites (r02: design, auto-pick, style, outline, colour swaps)
- `hybrid_avian_pouncer_seer`
- `hybrid_pouncer_beast_guardian`, `hybrid_pouncer_beast_tender`, `hybrid_pouncer_beast_seer`, `hybrid_pouncer_beast_trickster`
- `hybrid_pouncer_crawler_tender`, `hybrid_pouncer_crawler_trickster`

Use the same refs as r01, taken from each r02 file's ipadapter block. **Auto-pick extra rule:** skip any seed whose image has more than one separate opaque blob bigger than 2% of the image area (catches "a second bug beside it"). If all 4 fail, pick the best and flag it on the sheet.

## 3. Colour swaps for the other 30 hybrids
Make Stone, Frost, Tide and Grove colour swaps for every non-Pouncer hybrid that doesn't have them yet, the same method as the Pouncer hybrid swaps.

## 4. Earlier teen art (game)
Change the fusion-tier → stage mapping from 1–4 / 5–9 / 10–12 to **tiers 1–3 baby, 4–6 kid, 7+ teen**. Eugene's call is pending, so put it in one config constant (`STAGE_TIERS`) so it's easy to change. Update the tests.

## 5. Preview deploy for testing (no merge to main)
- Keep `ART_ALLOW_PROVISIONAL = true` on this branch.
- Make a **preview/branch deploy** of this branch (Netlify deploy preview or branch deploy, whichever the site uses) so Eugene and his wife can play on their phones. **Don't merge to main and don't touch production.**
- If a preview needs a setting changed in the Netlify UI or a push to the remote, stop and tell Eugene the exact steps instead of doing it.
- Before any future merge to main, `ART_ALLOW_PROVISIONAL` must be false. Add a check in tools/check.sh that fails when it's true on `main`.

## 6. Sheets and report
- `_REVIEW_SHEETS/pouncer_fixes.png`: the re-picks (new large, next to old) and the r02 rewrites (all seeds with the pick outlined, 64px preview).
- Add the 30 hybrid swaps to `hybrid_colour_swaps.png`.
- Report: what ran, failures, the preview URL (or the steps Eugene needs to take), and how to reset a save.

## 7. Housekeeping
Commit on `claude/project-thread-nejp24`, run check.sh green, and don't edit any prompt file. Run this after brief 027 if both are queued, or in either order: they don't touch the same files, except that both may add tests.
