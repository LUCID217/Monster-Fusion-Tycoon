# 067: Fresh review of brief 046 Part B (hybrid Dex slots, save schema 10)
Scope: brief 046 Part B, commits `b2b98c5`, `17b4a45`, `803dfba`   Branch: `feat/storybook-dex` @ `803dfba` (not pushed)
Check: passed (`bash tools/check.sh`: 106 tests green, `CHECK: OK`, `brief 039 B` passed this run)   Production deploys this run: 0
Reviewer: a fresh session that built none of this. Report only: nothing fixed, nothing pushed.

## Verdict
- **No save is lost by this step.** I could not make a v9 or older save lose creatures, coins, relics or lineage, pay a reward twice, or land on the "start fresh" path. 29 broken save shapes, a full store, a reload, a newer save and the live page were all tried.
- **Worst thing found: the Dex itself can come out wrong in two cases** (E1, E2). A keeper's species total can go down after the update, which reports 065 and 066 said never happens. And a save from before 24 Nov can lose a base species whose creature it still owns. Both are Dex display only; the old Dex stays in the save as `dexV9`, so both can be put right later.
- **Safe to release for save safety. I'd fix E2 first** (small, and this step runs once per save). From you: E1 to E5 below, then the phone tests report 066 lists.

## Needs Eugene
E1 [MEDIUM · one-way, softened by `dexV9` · small · Confirmed] **The species total can go down after the update.** A keeper who bred a hybrid back with one of its parent bodies can have two base slots that only hybrids filled, and both hybrids are the same hybrid species. Two slots become one: my test save went from 4 species to 3.
   Fix: none needed in the rule (it does what you approved: "the Dex as if hybrids always had their own slots"). Decide whether that is acceptable, and correct the "never goes down" line in reports 065 and 066.   Check: a test that pins this case, so the behaviour is a decision and not an accident.   Detail: F1

E2 [MEDIUM · one-way, softened by `dexV9` · small · Confirmed] **A base species can go back to "?" while the keeper still owns that creature.** Only for saves made before the 5/5/5 change (24 Nov 2026). The rebuild trusts sighting counts, and for old fused creatures the count can sit in a different slot from the creature.
   Fix: never empty a base slot while the save still holds a base creature of that species (owned, in the den, or a non-hybrid parent in the ledger).   Check: a test with the probe's v4 save (in the shared notes folder).   Detail: F2
   You know better than the repo whether any save that old exists on the live address. If none does, nobody is affected.

E3 **Builder's E1, milestone carry-over: safe. I'd approve it.** No step pays twice (old and new step numbers never overlap; a claim attempt on a carried step is refused). A keeper will notice: milestones show as claimed that they have not reached yet ("24 species" ticked at 16 found), and the next relic is further away (150 species where it was 50). One small loss: a step reached but not yet tapped under the old numbers (say 20 species, "Claim" not pressed) is gone until 60. Say if you want the step to pay those out.   Detail: F4

E4 **Builder's E2, the replay limit: safe, but the number is very loose.** Real saves need a few dozen tries at most. At 2,000,000 the worst strange save froze the rebuild for 2.6 s on this PC and used about 125 MB (not measured on a phone; expect several times slower). It happens once, and only on a save whose fusion counter was edited. I'd lower `CONFIG.save.dexReplayBudget` to about 50,000.   Detail: F3

E5 **Builder's E3, the backup gives way to the save: safe. I'd approve it.** The old save stays under the live key until the new one is written, and the new one carries `dexV9`. The other choice (keep the backup, switch saving off) is worse for the keeper. A keeper notices nothing.

E6 **After this release, rolling production back is no longer a working remedy.** The live page (PR #20) meeting a v10 save shows a brand-new game with Cinder's tutorial and a red "newer version" message, with saving off. The save is untouched (proved byte for byte, below), but every keeper would see it. A bad v10 release has to be fixed forward. This is the brief 035 design working; it just becomes real with this merge.

E7 **Still to do before a merge (unchanged from report 066):** the phone tests, your own phone save on a preview build, the release pre-flight. One production deploy.

## Done
Nothing: report only. `NOTES.md` and the Current milestone line are not updated, because this run may change only this file.

## Blocked
Nothing.

## Still open (known before this review)
- No phone test of the swipe, and none of an old cached page meeting a v10 save on a real phone (report 066).
- No real player save tried (report 066).
- `brief 039 B` is a known flaky test (report 064). It passed here.
- Pages 2 and 3 show the loading shape the first time they slide in (report 065).

## The five questions
**1. Can a v9 or older save lose data, lose a base species it can prove, pay twice, or end on "start fresh"?**
- Lose data: no. The step changes only `discovered`, adds `dexV9`, and adds milestone marks. Creatures, lineage, counters and resources are untouched (the builder's test compares every other field; my probes agree).
- Lose a base species it can prove: **yes, in one case** (E2 / F2, pre-5/5/5 saves).
- Pay twice: no. No essence, relics or `counters.discoveries` change in the step (`js/save.js:142-153`). Milestones: see E3.
- "Start fresh": no. A rebuild that throws is caught (`js/dex.js:264-273`). 29 odd shapes all came out as v10 with saving on and every creature kept: `discovered` null, an array, a string, null entries, counts missing or strings; `lineage` null, an array, a string, half records; `pendingFusion` junk; `counters` missing; fusion counter a string, negative, 0, 1e400; `objectives` missing; seeds as strings; junk traits; a stray `dexV9`. 28 had no console error. The 29th (a `null` creature entry) migrates too but throws later in boot, exactly as the live page does (see Follow-ups).
- Pending fusion: handled (the frozen fixture has one; the v4 save too). Edited fusion counter: with any fused child still known, the answer was right or "can't prove" for every counter from 0 to 5,000 (F7 covers the one bad case). Full store: the builder's two cases pass and the code matches. Loaded twice: a reload changes nothing and writes no second backup. Newer save: never touched (the builder's test, and my probe with the live page).

**2. Does the code match report 065 (E2 to E5) and ADR 0013? Every difference:**
1. "The number of found species never goes down" (065 line 96, 066 line 14): false (F1).
2. "Nothing is taken away without proof" (ADR 0013): false for pre-5/5/5 saves (F2).
3. 065 said "leave claimed milestones alone". The step adds marks (066 E1, declared).
4. The replay limit is new (066 E2, declared).
5. The backup removed to make room is new (066 E3, declared).
6. `dexRebuild: 'retry'` is written but nothing reads it yet. That is as designed ("for a later version"). A later retry must read `dexV9` and keep hybrids found since, because `rebuildDex()` hands back any Dex that already has a hybrid key unchanged (`js/dex.js:157`).
7. `rebuildDex()` is described as pure. It reads only, but each replay uses up a creature id (F8).
Everything else matches: the key shape and the one place that builds it (`js/creature.js:84`; I found no other), `pair` on hybrid entries, discovery read from the ledger, the v4 to v5 step still making base keys only, backup before the step, migrate anyway if the backup fails, the migrated save written at once, no bounty, the frozen-dice note.

**3. The builder's three calls:** E3, E4, E5 above. All three safe.

**4. Hard rules.**
- Fusion deterministic and synchronous: yes. Against the live commit, `js/fusion.js` changes only comments, one import and `registerDiscovery()` (lines 306-330). `computeChild()`, `fusionOdds()` and `childSeedFor()` are untouched. No `async`, `await` or `fetch` in `dex.js`, `save.js`, `fusion.js`, `creature.js`.
- One odds source: yes. The replay calls `computeChild()`, which reads `fusionOdds()`.
- Numbers in `CONFIG`: yes (`dexReplayBudget`, the four swipe settings, the milestone steps). `DISCOVERY_STEPS_V9` in `save.js` is the old steps kept as history, which is right for a migration.
- State in `S`: yes. The Dex screen's page and element are tab-local and not saved, as before.
- Lineage ledger append-only: yes. Nothing in the step writes to it.
- No `Math.random()` in logic: none.

**5. An old cached page meeting a v10 save.**
- Code path on the live page (`01685ec`): `loadGame()` → `adoptSave()` sees version 10 > 9 → `startFreshSavingOff()` → `lockSaving(key, 'newer')`. From then on `saveGame()` returns false, `storeSet()` refuses the save key and its backups, `wipeSave()` and `discardLockedSave()` refuse. `main.js:187-191` shows "Saving off" and the message "Reload or update the game to get it back".
- Proved with the real live bundle (`git show 01685ec:dist/...`) on one address with the new code: after boot, 23 s (one autosave), Save, Start over, hide and reload, every `mft_save` key was byte-identical. The new page then loaded the save normally.
- How an old page can meet a v10 save: the service worker is network first with a 3 s wait (`tools/sw.template.js:42-66`), and it stores the fresh page whenever it arrives. So after one online visit the cached page is the new one. An old page can still appear if that cache write failed, or after a production rollback (E6). The keeper then sees a fresh game and the tutorial. Nothing is written.
- Two tabs (F6): an old page that is still open keeps its v9 game in memory and autosaves it over the v10 save. Confirmed. The next load migrates again and writes another backup. Nothing new is lost beyond what two tabs lose today.

## Merge danger
One-way (save schema; softened by `dexV9` inside the save and the backup before the step). Blast radius big (saves, the Dex, discovery, milestones). Eugene reviews before it is accepted.

## What I ran
- `NODE_PATH=$APPDATA/npm/node_modules bash tools/check.sh`: 106 green, `CHECK: OK`. The tree was clean afterwards (the rebuilt `dist/` matches the commit).
- Read: the kit files, ADR 0004 and 0013, brief 046, reports 065 and 066, the three commits' diffs, and in full `js/save.js`, `js/dex.js`, `js/fusion.js`, `js/legacy.js`, `js/lineage.js`, `js/ui_collection.js`, the milestone code, `tools/sw.template.js`, the changed tests.
- Probes (throwaway scripts outside the repo, kept in the shared notes folder under `review-067-probes/`; they drive the real game in Chromium):
  - crafted saves through a real boot: F1, F2, 29 odd shapes, milestones, reload;
  - the rebuild's time and memory on strange fusion counters (F3), and its answer for counters 0 to 5,000 (F7);
  - the v9 → v10 step in the **shipped bundle** over http with its service worker active: the frozen save came out with exactly its tally, one backup, and a reload changed nothing. (The check itself runs the migration tests on the source modules, not on `dist/`.)
  - the live bundle meeting a v10 save, and the two-tab case (question 5).
- Not run: the builder's mutation script (39 of 39 is their claim), anything on a phone, any real player save.
- Existing tests weakened: none. The only lines removed from `tests/run.mjs` are the "125" checks (now 375), the v4 test's merged-slot check (now made on `dexV9`, with more checks on the rebuilt Dex) and the v8 → v9 version check (now the schema version).

## Findings
### F1 [MEDIUM] The species total can go down in the 9 → 10 step  (Confirmed)
File: `js/dex.js:230` (a hybrid-only base slot is removed) and `js/dex.js:200-209` (two hybrids with one hybrid key share one entry).
Trigger: P, a hybrid (Avian × Beast) that took the Beast body, is the only creature ever filed under `ember|beast|guardian`. P is fused with a hatched Avian guardian; the child (Avian × Beast again) takes the Avian body and is the only creature ever under `ember|avian|guardian`. Before: 4 species. After the step: both base slots are "?" and there is one slot, `ember|hybrid:avian_beast|guardian`, seen twice: 3 species. The Dex header and the "Species discovered" milestone count both read the smaller number.
Fix: the rule is the approved one, so this is a decision, not a bug in the code. Correct the statement in reports 065 and 066. If a falling total is not acceptable, that needs a design change (for example, tell the keeper once what moved).
Retro: a "never" claim about a migration needs a test that tries to break it. Add the test either way.

### F2 [MEDIUM] A base slot is emptied while the save still holds a base creature of that species  (Confirmed)
File: `js/dex.js:230`; the base creatures the save still describes are worked out at `js/dex.js:213-219` but only used to pick the best specimen. Cause of the mismatch: `js/legacy.js:28-39` breaks an element tie from each object's own seed, so in the v4 → v5 step a fused creature and its discovery entry can land on different elements.
Trigger (probe P2, a v4 save): an old fused creature with elements fire + water is owned; its own seed remaps it to `tide|wyrm|brute`. Its old discovery entry holds a sibling's seed and remaps to `ember|wyrm|brute`. The keeper also owns a hatched Aqua Drake, the one real sighting under `tide|wyrm|brute`. The rebuild takes the hybrid off the tide slot (1 − 1 = 0) and removes it. Result: `tide|wyrm|brute` is "?" while its creature sits in the roster; the ember slot keeps a sighting that was the hybrid's.
Who: only saves from before the 5/5/5 change. On 5/5/5 saves I found no way for a slot's count to be lower than the hybrids filed there.
Fix: in the loop at `js/dex.js:222`, keep the slot (as a shared slot with at least one sighting) when `baseKnown[key]` exists.
Retro: a test with this save. Rule for the standards: a creature still in the save is stronger proof than a counter.

### F3 [LOW] The replay limit allows a multi-second freeze and about 125 MB  (Confirmed on PC)
File: `js/config.js:374`, `js/dex.js:126-135` (every candidate is replayed with `computeChild()` and kept in `answers`).
Trigger: a save with the fusion counter edited to 1,900,000, a sold hybrid and no fused child still known. `rebuildDex()` took 2,587 ms in Chromium on this PC, heap 125 MB, and answered "can't prove". With any known child the search is instant even at a counter of 1e9, because it starts from the expected count.
Fix: lower the budget to about 50,000 and compare candidates as they come rather than storing them.
Retro: size a bound from the largest real need, and measure its worst case in time and memory.

### F4 [LOW] Milestone carry-over: one unclaimed relic can be lost; carried steps show as claimed before they are reached  (Confirmed)
File: `js/save.js:144-150`, `js/objectives.js:84-86` and `:93-95` (claims are manual; "done" is found ≥ step).
Trigger: 20 species found, "20 species" reached but not tapped. After the step the third step is 60, not reached, so that relic waits until 60. Separately (probe P7): claimed 3 and 8 with 16 found gives "24 species: 16/24, claimed".
Fix: Eugene's call (E3). If wanted: in the step, pay or mark old steps that were reached but unclaimed.

### F5 [LOW] The 9 → 10 step reads today's milestone numbers from `CONFIG`  (Likely)
File: `js/save.js:147`.
Trigger: if `discoveryMilestones` changes again, a v9 save migrated after that change gets marks for the newer numbers, and saves already on v10 hold marks for the old ones: the double-claim problem again.
Fix: none now. Retro: a test that fails when any milestone step list changes without a schema bump (claims are stored by step number).

### F6 [LOW] An old page left open overwrites the v10 save with its v9 game  (Confirmed)
File: live `saveGame()` (`01685ec:js/save.js:177-187`) writes without looking at what is stored.
Trigger: tab A (old page) open, tab B loads the new page and migrates; 20 s later tab A autosaves v9 over it. The next new load migrates again and writes a second backup. Three rounds would push out older backups (`maxBackups` 3). Nothing else is lost that two tabs don't lose today.
Fix: not for this brief. A later brief could make `saveGame()` refuse when the stored save is a newer version.

### F7 [LOW] On a tampered save, a replay at the wrong count can be accepted  (Confirmed on a fabricated save)
File: `js/dex.js:126-135`: with no spare counts there is one candidate and nothing to disagree with it.
Trigger: ledger records deleted by hand, the counter set to match, no fused child still known. A sold hybrid came back as common where the real one was uncommon. Never on a save the game wrote.
Fix: none needed; noted so nobody relies on "a replay is always exact" for edited saves.

One more Low (F8): `rebuildDex()` is called pure, but each replay calls `computeChild()`, which takes a creature id (`js/fusion.js:223`, `js/creature.js:15`). Harmless: ids only need to be unique.

**Follow-ups, not from this brief (not fixed):**
- A save with a `null` creature entry throws at boot ("reading 'habitatId'"). The live page does the same (Confirmed on `01685ec`).
- A save whose `version` is the string "9" is treated as v1 and every step runs again (`js/save.js:328`), which resets the tutorial and battle records (Likely, by reading; older than this brief).
- `_briefs/047-creature-cards.md` appeared untracked while I worked (another session's). Left alone.

## Hunt list
- Economy loops: F4, F5. A re-found base slot pays its discovery bounty again, once, by design (no back-paid bounty for the hybrid slot); not farmable.
- Clock: clean (the migrated save keeps `lastSeen` as loaded, so offline time is counted once).
- Odds: clean (`fusionOdds()` untouched; the replay goes through `computeChild()`).
- Saves and shares: F1, F2, F6, F7; share strings untouched.
- Shipped build vs tested build: the migration tests load the source modules. I ran the step in `dist/` over http with the worker active: correct.
- Service worker and caching: unchanged by this brief (`dist/sw.js` differs only in its build id and page hash). Question 5 and E6.
- Asset delivery and re-render: the Dex skips a re-render when nothing it shows changed (`js/ui_collection.js:53-55`); not measured (not this review's job).
- Ads and billing: n/a.
- Platform: off-screen pages use `inert`, which older WebViews ignore (they would only become tabbable); 390px and zero console errors are covered by the storybook test.
- Kit hygiene: not checked (one-brief review).

## Playbook
- Reviewing a save step: test the **live** bundle (`git show <live commit>:dist/...`) against the new save, served beside the new code on one address so both share storage. It proves "an older page meets a newer save" with the real shipped file, and shows the two-tab case too.
- A migration that re-files data should keep anything a creature still in the save proves, whatever the counters say.
- A report's "never" about a migration (never goes down, never loses) needs its own test that tries to break it.
- Size a search limit from the largest real need and report its worst case in milliseconds and megabytes.
- A check's migration tests should also run once against the shipped bundle over http, not only the source modules.
