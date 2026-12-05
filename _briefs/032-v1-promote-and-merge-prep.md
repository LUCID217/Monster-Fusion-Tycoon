# 032: v1: promote the whole catalogue, switch off test art, get the PR ready to merge

**Written:** 2026-12-05 by Claude (chat). **Pasting this with CONFIRMED is Eugene's approval of the whole catalogue as v1.** Fixes after that go through the markup tool (brief 030).
**Status:** done (2026-12-05, see report `_reports/2026-12-05-044-v1-promote-and-merge-prep.md`)
**Run after:** 029 (Pouncer names everywhere) and 031 (last fixes). Stop if either hasn't been done.

## 1. Promote everything to final (v1)
- For every catalogue creature still in `_final_art/_provisional/creatures/` (Pouncer, Crawler, Construct, hybrids), copy `<code>.png` + `<code>_raw.png` into `_final_art/creatures/<body>/`.
- Do the same for all colour swaps, from `_provisional/swaps/` into `_final_art/swaps/` (create it).
- Ignore anything archived, `*_pre0xx`, and the old Beast provisional duplicates (Beast is already final).
- **Tick all remaining brief 009 items** with `Approved (v1, 2026-12-05, Eugene): provisional set accepted; fixes via brief 030 markup`. Brief 009 should show **225 ticked**.
- Update `_final_art/creatures/INDEX.md` and rebuild `gallery.png`.

## 2. Known v1 issues list
Create `_fixes/V1_KNOWN_ISSUES.md`, a starting list for Eugene's markup pass (chat's notes):
- `hybrid_avian_beast_brute`: no wings (no seed had them)
- `hybrid_avian_beast_seer`, `hybrid_avian_pouncer_seer`: owl-like, but the partner feature is weak
- `hybrid_pouncer_beast_seer` (bear) and `hybrid_pouncer_beast_trickster` (kangaroo): plain cats
- `hybrid_pouncer_crawler_trickster`: no scorpion tail
- `crawler_tender_tide_teen` (cowrie): blobby, reads a bit like a whale
- Crawler tender line (ladybug): baby, kid and teen are almost identical, so the age step is weak
- Construct lines: the age steps are subtle (robots look alike from baby to teen)
- Plus anything flagged by 031's auto-pick.

## 3. Switch off test art
- Set `ART_ALLOW_PROVISIONAL = false`. The TEST ART badge must not show.
- Every creature must resolve to final art. If any resolves to a fallback or old design, list it and stop.
- Rebuild, then run check.sh and the tests. check.sh's main-branch guard must pass.

## 4. Get PR #19 ready
- Commit and push. Make sure preview #19 shows no TEST ART badge, and that a fresh save shows new art and Pouncer names.
- Update the PR description with a summary:
  - 225 creatures and 420 swaps, all v1
  - Wyrm replaced by Pouncer (archived)
  - the dev kit, if brief 027 has run: hidden without `?dev=1`
  - saves: no format change, and old Wyrm creatures show Pouncer names at render
  - after merge, existing live saves should use ⚙️ → Start over
- Mark the PR **Ready for review**. **Don't merge:** Eugene presses Merge on GitHub himself.

## 5. Report
Report the counts promoted, the tick count, any creature that didn't resolve, the preview check, and the PR link.
