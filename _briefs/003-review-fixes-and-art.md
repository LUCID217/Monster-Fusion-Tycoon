# 003: Review fixes N1, N2, N5, N6 + real art in the game

**Status:** done (2026-11-28, commits 302d187, d1b15e2, e0a3059, ab42874, 6932a2b, a52be5b, 1c9ef4f, 69143a9, 58ade3c; report `_reports/2026-11-28-003-fixes-and-art.md`). Backfilled after the fact: this job was briefed in chat. Reviewed by a fresh agent with `REVIEW.md`.

**Goal:**
- N1: close the free-egg → sell farm. Eugene chose +50% for element eggs, in CONFIG.
- N2: den rarity odds come from `fusionOdds()`; outcomes for a seed must not change.
- N5: imports are view-only (Eugene's choice).
- N6: no bad save can blank the screen; never destroy the old save.
- Wire the Grok art library (`assets/`) into creatures, habitats, eggs and currency icons; procedural SVG stays the fallback.

**Done when:** a test per fix, art test for all 125 species plus the fallback, `tools/check.sh` passes, fresh review done.

**Out of scope:** N3, N4, N7, N8 from review 001; save schema changes.
