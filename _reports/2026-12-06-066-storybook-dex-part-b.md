# 066: Storybook Dex, Part B (brief 046): hybrids have their own Dex slots, save schema 10
Branch: `feat/storybook-dex`   Check: CHECK: OK (106 tests green, 7 min, on the final files)   Pushed: no   Merged: no   Production deploys this run: 0   Save schema: 9 → 10 (approved: report 065 E2 to E5, prompt CONFIRMED Part B)
Brief: `_briefs/046-storybook-dex.md`, Part B. Marked done. The two report 064 commits on this branch are left as they are.

## Verdict
- **The storybook Dex is on for everyone.** 375 species, three pages an element. The old 125 Dex code is gone.
- **Hybrids have their own Dex slots.** A fresh Skyhoof Guardian fills the Skyhoof slot, never a base slot, and counts as a new species.
- **Old saves are rebuilt on their first load**, with the rule you approved. The frozen v9 test save comes out with exactly the 12 base and 4 hybrid species it made. The save is backed up first and the old Dex log stays inside the save.
- **Three things I had to decide that report 065 did not cover** are under Needs Eugene (E1 to E3). None changes the approved rule's answers on a normal save.
- **Not pushed, not merged.** A merge to `main` is a release, and it makes every live save v10. Before that: a fresh review of the migration, your sign-off, and two phone tests (below).

## What a keeper sees
- Dex header "x / 375 species", element tabs out of 75, pages Base, Hybrids I, Hybrids II. Swipe, drag, arrows, dots and arrow keys turn the page. Same look as the four screenshots you approved (E1).
- After the update, a keeper who had made hybrids finds them on the hybrid pages. A base slot that only a hybrid ever filled is a "?" again. The species count never goes down. *(Correction, brief 048: it can go down; see report 067 F1.)*
- Cinder says "There are 375 to discover!".
- Discovery milestones are now 9, 24, 60, 150, 360 species, one relic each as before (E5).
- Pictures after the update, from the release build with no dev kit, in `_reports/2026-12-06-066-storybook-dex-part-b/`: `dex-after-migration-page-1.png`, `dex-after-migration-page-2.png` (the frozen v9 test save after it loads: 16 / 375).

## Your decisions, as built
| | Decision | Built |
|---|---|---|
| E1 | Screenshots approved as shown | The prototype's screen, unchanged, now for everyone. Family order, family names on empty rows and the page staying put across elements are as shown. |
| E2 | Key `element\|hybrid:<pair>\|cls` and the rebuild rule | `speciesSignature()` in `creature.js` is the one place that builds a Dex key. `rebuildDex()` is the Part A rule, unchanged in its answers. |
| E3 | Keep the v9 log in the save | `dexV9`: its own copy, never changed after the step (a test hatches into a shared slot and checks it). About 150 bytes a species found. |
| E4 | Backup can't be written: migrate anyway | Done. Saving stays on, the save is stored as v10 with `dexV9` inside. |
| E5 | Milestones about 3×, same rewards; tutorial says 375 | `discoveryMilestones: [9, 24, 60, 150, 360]`. The tutorial reads the Dex total, so it can't go stale. |

## The save step, in order (v9 → v10)
1. The save text as stored is copied to `mft_save.backup.<stamp>` (brief 036 rules: old backups pruned first, it counts toward the 3 kept).
2. `dexV9` = the v9 discovery log, as its own copy.
3. `discovered` = the rebuilt Dex. Hybrids the save can prove get `element|hybrid:<pair>|cls` entries (with `pair`). Base slots only hybrids filled are removed. Shared slots keep the base sightings.
4. If the rebuild throws: the Dex stays as it was, the save is marked `dexRebuild: 'retry'`, and it still becomes v10. It never goes down the "unreadable save, start fresh" path.
5. Claimed discovery milestones are carried to the new steps (E1 below).
6. The version becomes 10 and the migrated save is written at once, so a reload doesn't migrate or back up again.
7. Untouched: creatures, the lineage ledger, the pending fusion, counters (`discoveries` too), coins, essence, relics. No bounty for a rebuilt hybrid.

Older saves (v1 to v8) run their own steps first and then this one. The v4 → v5 step still makes base keys only (pinned in code and in its test).

New discoveries from v10 on: `registerDiscovery()` reads the creature's pair from the lineage ledger. `tryResolveFusion()` already writes the ledger record first. Eggs, starters and imports are never hybrids.

## Done
- **Save and logic:** `js/creature.js` (`speciesSignature(c, pair)`, `HYBRID_KEY_PREFIX`), `js/fusion.js` (`registerDiscovery()`; a note that the dice are frozen for this step), `js/dex.js` (`applyDexRebuild()`, the replay budget), `js/save.js` (`MIGRATIONS[9]`, backup before the step, the migrated save written at once), `js/config.js` (schema 10, milestone steps, `save.dexReplayBudget`), `js/state.js` (comment).
- **Screen:** `js/ui_collection.js` is the storybook only (122 lines shorter: 351 → 229). `js/ui_tutorial.js` reads `DEX_TOTAL`. `js/devkit.js` "unlock the dex" fills all 375.
- **Docs:** ADR 0013 (the hybrid key, the save step, the frozen dice), GLOSSARY (species, base species, hybrid species, Dex page, Dex rebuild, v9 Dex log, save backup), README (game, Dex, file map, save schema, tests), CLAUDE.md, DEVKIT.md, DESIGN_THESIS.md, a line each in ADR 0002 and 0006.
- **Tests:** 7 new (106 in all). `tests/fixtures/dex_v9_save.json` is the seeded test save exactly as the v9 game wrote it, with the tally kept while it was played. It is frozen: never regenerate it with newer code.
- `dist/` rebuilt: page 571 KiB of 1024.

## Tests (brief Part B step 4)
| Brief asks | Test |
|---|---|
| The Part A test save gives exactly the expected discoveries | "brief 046 migration: a v9 save boots as v10 ...": through a real boot. Live and stored Dex equal the tally. One backup, byte for byte. `dexV9` equals the old log. Every other field unchanged. |
| A v9 save with no hybrids is unchanged except the version | "... a v9 save with no hybrids ...": Dex identical. The only new field is `dexV9`. Also the milestone carry-over. |
| Idempotent | Same first test: after a reload the Dex is the same and there is still one backup. Plus the rebuild run on its own answer changes nothing. |
| A newer-version save is never touched | "... a newer-version save with a v9-shaped Dex ...": a v11 save stays byte-identical, no backup, saving off. |
| A fresh Skyhoof Guardian fills the hybrid slot | "brief 046: a fresh fusion ...": the whole seeded script played on today's game gives exactly its tally. The newborn from the game's own tick is announced as a new species and pays the bounty once. |
| 3 pages, swipe/arrows/keys, x / 375 | "brief 046: the Dex is a storybook for everyone ...": on the release build, no dev kit. Also the dev kit unlock (375) and Cinder's line. |
| E4 | "brief 046 migration (report 065 E4) ...": no room for a backup, and room for the backup but not the migrated save on top. |
| The rule itself | "brief 046: the Dex rebuild ...": Part A's test on the frozen save, plus the budget and a rebuild that throws. |

**Each fails before its change.** `mutate_046b.mjs` in the report folder undoes or breaks each change in a scratch copy and runs the tests: **39 of 39 caught** (24 on the Dex key, the discovery and the screen; 15 on the save step). One mutation survived the first run: the newborn's reveal asking about the base slot instead of the hybrid slot. The fresh-fusion test was tightened (both base slots already seen twice before the tick) and it is now caught. The mutations ran one at a time; a first attempt that overlapped two runs in one folder was thrown away.

**Existing tests changed, none weakened:**
- "/ 125 species" is now "/ 375 species" in the smoke test and the shipped-bundle test. The playtest allows at most 375.
- Names: still 125 distinct base names, plus 50 hybrid names that are none of them.
- The v4 migration test. Its hand-built save has two old hybrids (the owned Cogwhisker Brute and its parent, an Ironhide Brute in the ledger). It used to expect the merged slot at 5 sightings. It now expects that in `dexV9`, and in the Dex: the base slot at 3, and one slot for each hybrid. More checks than before.
- The v8 → v9 test compared the version with 9. It now compares with the schema version.
- The brief 039 and 041 Dex picture tests pass unchanged on the storybook.
- The save, share and lineage tests are untouched and green. One of them (brief 035, an unmigratable save) caught a bug of mine while I worked: a v0 save was backed up twice. Fixed, and it is in the mutation list.

## Check
`bash tools/check.sh` once on the final files: bundle rebuilt, **106 tests green, `CHECK: OK`**, 7 min 4 s, exit 0. Page 571 KiB of 1024. The known flaky test (`brief 039 B`) passed in this run. Zero console errors in the tests that watch for them.

## Not done, not verified
- **No phone test.** Swipe is still only tried with emulated touch on this PC.
- **An old cached page meeting a v10 save** (report 065 flagged it): this is the first schema bump since the service worker went live. The code path is the tested brief 035 one (saving off, save untouched, a reload gets the new page), but it has not been tried on a phone with a real cached page.
- **No real player save.** Only the seeded test save, its variants and the hand-built v4 save. Before the release I'd copy your own phone save into a preview build and look at the Dex. That needs a push for a preview (your call).
- Pages 2 and 3 show the loading shape the first time they slide in (only the open page is warmed). Not changed.
- The `dev` branch is not rebased onto this.
- The ETS site's listing or any store text that says 125: not in this repo, not checked.

## Blocked
Nothing.

## Needs Eugene
- **E1 Claimed milestones (my call, please confirm).** Milestone marks are saved as "discovery_3", "discovery_8" and so on. With the new steps those marks would mean nothing, and a keeper who had claimed 3, 8 and 20 could claim 9 and 24 a second time (up to 5 relics for a veteran). So the step also marks the matching new step as claimed: old step 1 → new step 1, and so on. The old marks stay. Report 065 said "leave claimed milestones alone"; this adds marks and removes none. Two effects to know: a keeper who claimed "20 species" now shows "60 species" as claimed with fewer than 60 found, and their next relic is at 150 (was 50). A step reached but not yet claimed under the old numbers is no longer reached. Say if you'd rather let veterans claim again.
- **E2 A limit on the replay search (my call).** Finding a sold hybrid means trying fusion counts until one fits. On a normal save that is a handful of tries. On a save with an edited fusion counter and a hybrid no count fits, it could run for minutes at every boot. It now stops after 2,000,000 tries (`CONFIG.save.dexReplayBudget`) and treats the sold hybrid as "can't prove": no slot, base slot kept. That is the outcome you approved for unproven hybrids.
- **E3 The backup gives way to the save (my call, an extension of your E4).** If the store has room for the backup but then not for the migrated save, every later save would fail. In that case the backup just written is removed and the migrated save is written. Until that write succeeds the old save is still in place. Say if you'd rather keep the backup and switch saving off.
- **E4 Before a merge:** a fresh review of the migration (REVIEW.md), your sign-off, the two phone tests above, and the release pre-flight. A merge to `main` is one production deploy.
- **E5 For your information:** creatures fused before the 5/5/5 change count as hybrids too when their two recorded parents had different bodies. That matches how the game already draws and names them. One odd case shows in the v4 test save: an "Ironhide Brute" whose own stored body is Pouncer. It gets the Ironhide slot.

## Playbook
- A migration that moves data: back up the stored text first, keep the old form inside the save, write the migrated save at once, and make the failure path "leave it as it was and mark it", never "start fresh". Files: `js/save.js` (`BACKUP_BEFORE_STEPS`, `persistMigrated()`), `js/dex.js` (`applyDexRebuild()`), ADR 0013.
- Test a migration on a save file frozen from the old version, never on one the new code regenerates. Files: `tests/fixtures/dex_v9_save.json`.
- Changing a list of milestone or reward steps is a save change when claims are stored by step number. Check how claims are keyed before changing the numbers.
- Any loop over a number read from a save needs a bound. A save is input. Files: `CONFIG.save.dexReplayBudget`.
- Two background test runs in one scratch folder contaminate each other. One run at a time per folder.
