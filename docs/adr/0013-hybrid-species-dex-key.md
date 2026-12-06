# 0013: Hybrid species have their own Dex key

**Date:** 2026-12-06 · **Status:** Accepted (Eugene, report 065 E2 to E5; brief 046 Part B) · **Builds on:** ADR 0002, 0004, 0010

**Decision:** the Dex holds 375 species: the 125 base species of ADR 0002, plus 250 hybrid species (10 hybrid families × 5 classes × 5 elements) for creatures fused from two different bodies.

- **The key.** A base species is `element|type|cls`, as before. A hybrid species is `element|hybrid:<pair>|cls`, for example `ember|hybrid:avian_beast|guardian`. The pair is the two body keys sorted, the same string the art uses (`wyrm` stays `wyrm`, ADR 0010). `speciesSignature()` in `js/creature.js` is the one place that builds either key. A creature's pair comes from its record in the lineage ledger, so a fusion is recorded there before its discovery.
- **The entry.** A hybrid entry has the fields a base entry has, plus `pair`. Its `type` is the body its best specimen took after (only used if the hybrid picture is missing).
- **Save schema 10.** The 9 → 10 step runs the Dex rebuild once (`rebuildDex()` in `js/dex.js`): every hybrid the save can prove gets its hybrid slot, a base slot that only hybrids ever filled goes back to undiscovered, and a base slot that a base creature also filled keeps only the base sightings. A sold hybrid is found by replaying its sealed fusion. One that can't be proved gets no slot and its base slot stays found: nothing is taken away without proof.
- **The v9 log stays in the save** as `dexV9`, as its own copy that never changes. A later version can run a corrected rule from it. If the rebuild throws, the Dex stays as it was, the save is marked `dexRebuild: 'retry'` and still becomes v10.
- **Backed up first.** Before the step, the save as stored is copied to `mft_save.backup.<stamp>` (brief 036 rules; it counts toward `CONFIG.save.maxBackups`). If the copy can't be written, the save migrates anyway. The migrated save is written at once. If it only fits without the backup just made, that backup is removed to make room.
- **Nothing is paid.** Creatures, the lineage ledger, counters, essence and relics are untouched. No bounty for a rebuilt hybrid.
- **Discovery milestones** are scaled to the bigger Dex: 9, 24, 60, 150, 360 (were 3, 8, 20, 50, 120), same reward. In the 9 → 10 step a step the keeper had claimed counts as claimed at its new number, so no step pays twice. The old marks stay in the save.

**Frozen:** the rebuild replays old fusions with today's `computeChild()` and `CONFIG.fusion` / `CONFIG.rarity` numbers. If the element, body, class or rarity dice ever change, the 9 → 10 step must stop replaying sold hybrids or keep a copy of today's dice. The replay search is bounded by `CONFIG.save.dexReplayBudget`, so a strange save can't hold up boot. Out of budget counts as "can't prove".

**Why:** hybrids already had their own pictures and family names but were filed under one parent's base slot, so 250 species had nowhere to be collected. Rebuilding from the ledger gives keepers the hybrids they already made. Keeping `dexV9` turns a one-way save change into one that can be corrected.

**Unchanged:** share strings, the lineage ledger, `wyrm` keys, imports (view-only, never a discovery), `counters.discoveries`. Rollback floor is still PR #20 (ADR 0004): code from PR #20 on meets a v10 save by switching saving off and leaving it untouched.

**Tested:** `tests/run.mjs`, the "brief 046" tests. The frozen v9 save in `tests/fixtures/dex_v9_save.json` (made by the v9 game, never regenerate it) boots as v10 with exactly the tally kept while it was played. Also: no hybrids means no change, a reload changes nothing, a newer-version save is never touched, the two backup cases, a fresh Skyhoof Guardian fills the hybrid slot, and the storybook pages.

**Don't:** build a Dex key anywhere but `speciesSignature()`, change or delete `dexV9`, re-run the rebuild on a v10 Dex, or change the fusion dice without reading "Frozen" above.
