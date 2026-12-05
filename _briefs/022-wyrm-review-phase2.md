# 022: Wyrm phase 2: 2 approvals, snake chain with leg check, hybrids, 2 design passes

**Status:** done (2026-12-04, see report `_reports/2026-12-04-036-wyrm-review-phase2.md`)

**Written:** 2026-12-04 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Context:** `_REVIEW_SHEETS/wyrm_fixes.png`, `_reports/2026-12-04-035-wyrm-review-phase1.md`. Picks are in the `review` blocks of the r02 files. Use `tools/art/review_ops.py`.

## 1. Approve 2 re-picks
`wyrm_brute_stone_teen` (3333) and `wyrm_guardian_frost_teen` (4444). Tick brief 009 items **82** and **88**. Update INDEX and gallery; the count should then be 90.
**`wyrm_brute_grove_teen` is NOT approved.** Eugene rejected re-pick 2222 (its tail joins the back of its head). It's now r02 (step 4).

## 2. Style passes on chat's picks (provisional)
| file | seed |
|---|---|
| `wyrm_tender_baby_r02` | 2222 |
| `wyrm_trickster_baby_r02` | 2222 |
| `wyrm_brute_ember_teen_r02` (perentie) | 3333 |
Run each style_pass exactly as written, then outline. These replace the provisional PNGs.

## 3. Snake chain (auto-pick with a leg check)
Order: babies (step 2) → **kids** `wyrm_tender_kid_r02`, `wyrm_trickster_kid_r02` (ref = new baby raw) → **teens** (ref = new kid raw):
`wyrm_tender_{ember,stone,grove}_teen_r02`, `wyrm_trickster_{ember,stone,frost,tide,grove}_teen_r02`.

**Leg check (new; put it in `review_ops.py` as an option):** for each design seed, compute CLIP softmax over two texts: "a legless snake" vs "a lizard with four legs". A seed passes if P(legless) ≥ 0.6. Auto-pick the highest normal CLIP score **among passing seeds**. If no seed passes, pick the best anyway, mark it `LEGS?` on the sheet and in the manifest, and carry on. Show P(legless) under every seed on the sheet.

## 4. Design passes only (4 seeds, no pick, no style)
- `wyrm_brute_grove_teen_r02` (lace monitor): ref = current `wyrm_brute_kid_raw.png` at 0.15.
- `wyrm_guardian_grove_teen_r03` (frilled lizard): **no IP-Adapter at all** (`refs: []`). If the runner can't run without a ref, bypass the IP-Adapter node for this one; don't fake a ref.

## 5. Hybrids (rerun after step 3)
Once the brute, tender and trickster Wyrm Ember teens are provisional (perentie, woma, sidewinder), rerun the 12 held hybrids with them as parents:
`hybrid_avian_wyrm_*`, `hybrid_wyrm_beast_*`, `hybrid_wyrm_construct_*` and `hybrid_wyrm_crawler_*`, for `brute`, `tender` and `trickster`. Auto-pick as before. Rename the old runs `*_pre022`; don't delete them.

## 6. Sheets (all in `_REVIEW_SHEETS/`)
- `wyrm_phase2.png`:
  - the 3 styled picks from step 2
  - kids and teens: every seed with P(legless), the pick large, and a 64px preview
  - the 2 design passes from step 4
- Refresh `hybrid_avian_wyrm.png`, `hybrid_wyrm_beast.png`, `hybrid_wyrm_construct.png`, `hybrid_wyrm_crawler.png` and `00_wyrm_overview.png`.

## 7. Housekeeping
Commit on `claude/project-thread-nejp24` and don't push. Don't edit any prompt file. Nothing from steps 2–5 is approved until chat and Eugene review it. Report the sheet paths, any `LEGS?` flags, the tick count, and anything that failed.
