# 065: Storybook Dex, Part A (brief 046): data check, save design, prototype, screenshots
Branch: `feat/storybook-dex` (from `main` at `01685ec`, after PR #20 merged)   Check: `bash tools/check.sh` CHECK: OK (101 tests, all green, 7 min) on the committed files; of three full runs two were green and one failed 1 of 101, the known flaky `brief 039 B` (see Check)   Pushed: no   Production deploys this run: 0   Save code changed: none (schema still 9; `js/save.js`, `js/fusion.js`, `js/state.js` untouched)
Brief: `_briefs/046-storybook-dex.md`, Part A only. Stopped here as the brief says. Part B needs a new prompt that says CONFIRMED Part B.

## Verdict
- **Hybrid discoveries can be rebuilt from today's saves, exactly, in every case I could build.** Still owned, fused away, waiting in the den, and sold: all recovered on the test save, and the answer matches a tally kept as each creature was made.
- **One case can't be proven:** a hybrid that was fused and then **sold**, in a save where its sealed fusion can't be replayed (listed under "What can be lost"). Then that hybrid gets no slot, and its base slot stays found. Nothing is ever taken away without proof.
- **The prototype works behind the dev kit only.** The release build is unchanged: 125 species, same Dex, same saves.
- **Needed from you:** approve the screenshots (E1) and the save design (E2 to E5). E6 is about this folder being shared with the release session.

## Screenshots (390×844, Ember, a mix of found and "?" cells)
In `_reports/2026-12-06-065-storybook-dex-part-a/`:
- `dex-page-1-base.png`: page 1, Base (body rows × class columns, as now).
- `dex-page-2-hybrids-1.png`: page 2, Hybrids I (Griffkit, Chimurr, Carapurr, Cogwhisker, Skyhoof).
- `dex-page-3-hybrids-2.png`: page 3, Hybrids II (Cogwing, Chitterwing, Ironhide, Manticor, Boltbug).
- `dex-hybrid-window.png`: the window for a found hybrid (Griffkit Brute: hybrid picture, family name, "Avian × Pouncer").

What they show: header "44 / 375 species"; element tabs count out of 75; a page bar with ‹ › arrows, the page title and its own count ("Hybrids I 11/25"); three page dots; the hint "Swipe or tap the arrows to turn the page." Hybrid rows are labelled with the two body icons and the family name. Found cells use the 128px hybrid thumbnails; undiscovered cells are the dashed "?".

How the pictures were made: a dev build on the dev save, loaded with the seeded test save plus 28 Ember creatures from the dev kit's own spawn tool (`screens.mjs`). The dev kit's floating buttons are hidden for the pictures. PC emulation only: **not tried on a phone** (see Not done).

Choices I made that you or Danni may want changed:
- **Family order** follows `HYBRID_FAMILY_NAMES` in `config.js` (the four cat families first). The brief listed Skyhoof first. Reordering that table reorders the pages.
- **The page stays the same when you change element**, so one family can be compared across elements.
- **Family names show on rows with nothing found yet**, with both body icons. That tells the keeper which two bodies make the family. Say if hybrids should be a surprise instead.
- "Creature window" in the brief: I read it as the Dex's species window (best found, times seen), as base cells open today.

## 1. Data check
### What a save holds
- **Owned creatures:** everything about them.
- **The lineage ledger:** one record per fusion, keyed by the child's id, holding a snapshot of each **parent** (id, element, body, class, rarity, tier, seed, traits). It does **not** hold the child.
- **The discovery log:** per base slot: the first finder's name, the best specimen (rarity, tier, seed), `firstAt`, and `count` (every creature ever filed there, base or hybrid).
- **The fusion counter** (`counters.fusions`) and the pending fusion's two parents in full.

### The three questions
**Can every past hybrid be identified with its element, pair and class?**
- **Pair: always.** The ledger record has both parents' bodies.
- **Class: always.** The class recipe has no dice, and the parents' classes are in the record.
- **Element (and which body it took after):**
  - Still owned: yes, from the creature.
  - Fused away: yes. It is a parent snapshot in its own child's record.
  - Parent of a fusion still pending: yes, the den holds it in full.
  - **Sold: not stored anywhere.** But a fusion is sealed: the child's seed is a hash of the two parents' seeds and the fusion counter at that moment. The parents' seeds are in the record, and the counter is pinned by the neighbours (each child the save still knows says which count it was sealed at; a sold one sits between them). Replaying the fusion with that seed gives the child back exactly. On the test save the sold Boltbug came back with the right element, body, class and rarity.

**Which base slots were filled only by hybrids? Can that be told apart from a slot that also had a real base creature?**
- Yes. `count` is every creature filed in the slot. Take off the hybrids found above. Nothing left: only hybrids filled it, so it goes back to undiscovered. Something left: a base creature was there too, so it stays, with the base sightings only.
- This is exact whenever every hybrid is identified. Worth knowing: a hybrid of two parents with the same element and class always lands in one parent's own slot, so most slots a hybrid sits in today are shared with a real base creature and stay found.

**Are fused-away creatures still visible in the ledger?**
- Yes, as parent snapshots, for good (the ledger is append-only). Sold creatures are not: only their parents are.

### The test save and the result
`tests/dex_seed.mjs` plays a fixed script through the real game functions (hatch, fuse, sell) and keeps its own tally of what the Dex should hold. `rebuildDex()` in `js/dex.js` gets the save alone. 15 creatures hatched, 7 fusions (one still pending), 1 sale.

| Case | What the save made | Rebuild |
|---|---|---|
| Base discovery | Reefcrab Seer hatched twice | base slot, seen 2 ✓ |
| Hybrid still owned | Skyhoof Guardian (Ember) | hybrid slot ✓ |
| Same hybrid made again | a second Skyhoof Guardian, uncommon | same slot, seen 2, best = the uncommon one ✓ |
| Base slot a base creature **and** a hybrid filled | Flarewing Guardian: 3 hatched + the 2 Skyhoofs (count 5) | stays found, seen 3, best shown is a base one again ✓ |
| Hybrid fused away | Griffkit Seer, then fused into an Emberclaw Trickster | hybrid slot ✓; its base slot (Emberclaw Seer) back to "?" ✓ |
| Same-body fusion | Emberclaw Trickster (Pouncer × Pouncer) | base slot, not a hybrid ✓ |
| Hybrid **sold** | Boltbug Brute (Frost) | hybrid slot ✓ by replay; its base slot (Icetick Brute) back to "?" ✓ |
| Hybrid waiting in the den | Ironhide Seer, parent of the pending fusion | hybrid slot ✓ |

Before: 14 base slots. After: 12 base + 4 hybrid = 16. Base and hybrid counts match the tally exactly. Raw output: `data_check_out.json`; the save itself: `dex_test_save_v9.json`.

Harder variants of the same save (also in the test):
- **Three fusions from before the ledger existed** (counted, never recorded): same answer.
- **Fusion rules changed since** (stand-in: an owned hybrid no longer matches its own replay): no replay is trusted. The sold Boltbug is listed as lost, gets no hybrid slot, and Icetick Brute stays found, flagged unsure.
- **Run twice:** running the rebuild on its own answer changes nothing.
- **A save with no hybrids:** comes back unchanged.
- The save object passed in is never changed.

### What can be lost
- **A sold hybrid whose fusion can't be replayed.** That happens only when: (a) the fusion is from before the 5/5/5 model (those records carry `legacyName`; they are never replayed, their dice were different); (b) a child the save still knows doesn't match its own replay, so no replay in that save is trusted; (c) fusions from before the ledger (schema v3 and older) sit before the first known child and the possible counts disagree. Then: no hybrid slot for it, and the base slot it sat in stays found. For live players I expect none of these: the dice (element, body, rarity) have not changed since the 5/5/5 commit (`8fc8b11`). I compared that commit's `computeChild()` and `CONFIG.fusion` with today's: the element and body dice and their numbers are the same, and the rarity die was rewritten in `d1b15e2` into the same regions. The body switch `d947794` was never off on `main`.
- **A save where every fused child was sold** has no known child to check replays against. They are still replayed (the counts fit exactly), on the strength of the dice not having changed.
- **The best specimen of a shared slot**, when the best one was a hybrid and every base creature of that slot was sold: the slot stays found but shows common, tier 1 (its real rarity is recorded nowhere).
- **`firstAt` of a shared slot** may be the hybrid's date. Nothing on screen uses it.
- Fusions from before the ledger have no record, are drawn as base creatures today, and stay base.

## 2. Save design proposal (not implemented)
**Hybrid discovery key:** `element|hybrid:<pair>|cls`, e.g. `ember|hybrid:avian_beast|guardian`. Still three parts split by `|`. The pair is the two body keys sorted, the same string the art uses (`wyrm` stays `wyrm`, ADR 0010). Base keys don't change.

**Entry:** the fields a base entry has, plus `pair`. `type` is the body the best specimen took after (for the fallback picture). `name` is "Skyhoof Guardian".

**New discoveries:** `speciesSignature(c)` returns the hybrid key when `hybridPairOf(c)` finds a pair, the base key otherwise. One function, so hatch, fusion, the "new species" flash and the bounty all follow. `tryResolveFusion()` already writes the ledger record before it registers the discovery, so the pair is known in time. Imports stay view-only and are never hybrids.

**Schema 9 → 10, migration step 9:**
1. Back up the raw save to `mft_save.backup.<stamp>` (brief 036 rules).
2. Keep the v9 log inside the save: `dexV9 = discovered` (at most 125 entries, about 20 KB). **This is my main recommendation.** The rebuild always reads `dexV9`, so it can't take hybrids off twice, and a later version can re-run a corrected rule. It turns a one-way door into a two-way one.
3. `discovered = rebuildDex(...)`: the rule in section 1.
4. Leave `counters.discoveries`, claimed milestones, essence, creatures and the ledger alone. No back-paid discovery bounty.
5. If the rebuild throws on a strange save: keep the v9 log as it is (hybrids start empty), still stamp v10, and mark it for a retry. A rebuild fault must never send a keeper down the "unreadable save, start fresh" path.

**Wrongly filled base slots:** removed from `discovered` (still in `dexV9`). Shared slots keep only the base sightings. Unproven ones are kept. The number of found species never goes down: every slot removed is replaced by at least one hybrid slot. *(Correction, brief 048: not always. Two removed slots can fold into one hybrid slot, so the total can go down; see report 067 F1.)*

**With the protections of briefs 035 and 036:**
- *Newer-version save:* unchanged. A v10 save met by an older cached page switches saving off and is left untouched; a reload gets the new page. This will be the first schema bump since the service worker went live, so it is worth one phone test of exactly that (old page cached, new save).
- *Rollback:* the floor stays PR #20. Code from PR #20 on never overwrites a v10 save.
- *Unreadable save:* unchanged (timestamped backup, then fresh).
- *The migration backup* counts toward `maxBackups` (3), so it can push out the oldest backup of an unreadable save. If it can't be written (store full), brief 035's rule would switch saving off and show a fresh game. With `dexV9` kept inside the save I would migrate anyway (E4).

**One rule to freeze:** the replay uses today's fusion dice. If the dice ever change, the 9 → 10 step must stop replaying or keep a frozen copy of them. That belongs in Part B's ADR.

**Unchanged:** share strings, the lineage ledger, `wyrm` keys.

## 3. The prototype (dev kit only, no save writes)
- `js/dex.js`: the 375-species list, the pages, the key, and `rebuildDex()` (pure: reads a save, returns a new map).
- `js/ui_collection.js`: with the dev kit on, the Dex tab draws the storybook. What is found is worked out on the spot by `rebuildDex(S)` and never stored. Without the dev kit the old code runs, untouched.
- Turning the page: swipe (touch), drag (mouse), ‹ › buttons, page dots, ← → keys. Vertical scrolling over the grid is left to the page (`touch-action: pan-y`; not tested on its own). Arrow keys do nothing while typing or under a window. Found cells can be reached by Tab and opened with Enter.
- `js/art.js`: a Dex cell for a hybrid has no id and no ledger record, so it names its pair itself (`dexPair`). Real creatures (anything with an id) still read the ledger only.
- `CONFIG.ui`: four swipe settings (`dexSwipeFraction`, `dexTapSlopPx`, `dexEdgeDrag`, `dexTurnMs`).
- To try it: a dev build (`DEV_KIT_BUILD = true`, as on the `dev` branch) opened with `?dev=1`. It plays the dev save.

## 4. Every place that assumes 125, and how it changes in Part B
| Where | Now | Part B |
|---|---|---|
| `js/ui_collection.js` header and progress bar | `/ 125 species` (`DEX_SIZE`) | `/ 375` (`DEX_TOTAL`); old render path removed |
| `js/ui_collection.js` element tabs | `n/25` (hard-coded) | `n/75` (`DEX_PER_ELEMENT`) |
| `js/ui_collection.js` comment, `ALL_SPECIES` | 125 slots | 375, from `dex.js` |
| `js/ui_tutorial.js:28` | `const SPECIES = 125` ("There are 125 to discover!") | read `DEX_TOTAL` (it is a hard-coded number today) |
| `js/config.js:257` | `discoveryMilestones: [3, 8, 20, 50, 120]` (120 was "nearly all") | **your call (E5)**: balance. The count it reads will include hybrids |
| `js/config.js:253` | daily "Discover n new species" targets `[1, 2, 3]` | no change needed; easier with 250 more to find |
| `js/objectives.js:73` | "Species discovered" = keys in `discovered` | same code, now counts hybrids too |
| `js/creature.js` `speciesSignature()` | `element\|type\|cls` | hybrid key for hybrids |
| `js/fusion.js:295`, `js/main.js:237`, `js/shop.js` | discovery by `speciesSignature()` | follow the new key; a first hybrid is a new species (bounty, flash) |
| `js/save.js:70` (v4 → v5 step) | re-keys by `speciesSignature()` | must keep building base keys (old entries have no ledger id; no change expected, add a test) |
| `js/state.js:23` comment | key shape | add the hybrid key |
| `js/devkit.js:163` `unlockDex()` | fills the 125 base slots | fill all 375 |
| Comments: `config.js:519`, `creature.js:21`, `fusion.js:10`, `art.js:140, 348` | "125 species" | "125 base species" |
| `tests/run.mjs:95, 2851` | `/ 125 species` (smoke, dist bundle) | `/ 375 species` |
| `tests/run.mjs:613, 617` | playtest: at most 125 species | at most 375 |
| `tests/run.mjs:154-158` | 125 distinct species names | stays (base names); add 50 family × class names |
| `tests/run.mjs:231` | every Dex key has 3 parts | stays true |
| `tests/run.mjs` brief 039 B, brief 041 Dex tests | `.dex-cell`, `#dex-grid`, 25 cells a page | re-point at the storybook's first page |
| The two brief 046 A tests | run on a dev build; expect schema 9 and the release Dex at 125 | become the Part B tests |
| `README.md:26, 95, 140, 379` | 125 species, 125-slot dex | 125 base + 250 hybrid = 375; three pages an element |
| `GLOSSARY.md` Species, Dex rows | 125 | base species, hybrid species, Dex page (rows added now, marked prototype) |
| `CLAUDE.md:8, 9, 75` | "There are 125 species" | 125 base species, 375 with hybrids |
| `docs/adr/0002` | 5 × 5 × 5 = 125 | new ADR for the hybrid key; 0002 stands for base species |
| `docs/adr/0006`, `DESIGN_THESIS.md` | 15 parts make 125 species | wording only |
| Share strings (`share.js`) | no species count, no Dex key | no change |
| Outside this repo | the ETS site's listing and any store text | not checked here |

## Done
- `b2b98c5`: `js/dex.js`, the dev-kit storybook in `js/ui_collection.js`, `dexPair` in `js/art.js`, swipe settings in `CONFIG.ui`, styles, `tests/dex_seed.mjs`, two tests (101 in all), `dist/` rebuilt (page 569 KiB of 1024; the live page is 532 KiB).
- This commit: this report and its folder, the brief, NOTES, the milestone line, README file map, GLOSSARY rows.
- The two new tests were checked by breaking the code 18 ways in a scratch copy (`mutate_046.mjs`): 17 fail a test. The one that doesn't (the click after a drag isn't swallowed) is covered twice in the code; with both covers off the test fails.

## Check
- Run 1 (before the last test step was added): 101 green, `CHECK: OK`.
- Run 2 (final files): 100 green, 1 failed: `brief 039 B` (a release-build Dex cell had already drawn its picture before the test blocked picture requests). NOTES and report 064 already list it as flaky on a busy PC; the release session was working in this folder at the time. Alone it passed 4 of 4.
- Run 3 (final files, same as committed): 101 green, `CHECK: OK`, 420 s.
- `brief 039 B` runs the release Dex, which this work does not change. I did not establish its cause.

## Not done, not verified
- **No phone test.** Swipe was driven by emulated touch at 390×844 in Chromium on this PC. Feel on a real phone needs a dev build on a preview, which needs a push (not done).
- Pages 2 and 3 show the loading shape the first time they slide in; only the open page is warmed at idle. Part B could warm the next page.
- The save design is a proposal. `rebuildDex()` exists and is tested, but nothing calls it on a real save.

## Blocked
Nothing.

## Needs Eugene
- **E1** Approve the look (four screenshots), or say what to change: family order, family names on empty rows, the page staying put across elements.
- **E2** Approve the key `element|hybrid:<pair>|cls` and the rebuild rule, including: a sold hybrid that can't be proven gets no slot and its base slot stays found.
- **E3** Keep the v9 log inside the save as `dexV9` (about 20 KB)? I recommend yes.
- **E4** If the before-migration backup can't be written (store full): migrate anyway (my pick, given E3), or switch saving off as brief 035 does?
- **E5** Balance, outside this brief: discovery milestones `[3, 8, 20, 50, 120]` and the tutorial's "125 to discover" once the Dex is 375. No back-paid bounty for rebuilt hybrids is what I assumed.
- **E6** This folder is shared with the release session. While I worked it committed two report 064 updates onto `feat/storybook-dex` (`6543d98`, `bde91c7`: `CLAUDE.md`, `NOTES.md`, report 064). They are docs only and I left them alone, but they are on this branch, not on `main`. Tell me if you want them moved.

## Playbook
- A migration that drops or moves data should keep the old form inside the save for a few versions, so the rule can be corrected later. Files: none yet (proposal for section 6).
- "Can old data be rebuilt?" checks are best done with a script that plays the real game and keeps its own tally beside it, then compares. `tests/dex_seed.mjs`.
- Two sessions in one checkout: the second one's `git checkout -b` moves the first one's commits onto the new branch. A session that will switch branches should use its own worktree.
- On this PC, Python from the Microsoft Store can't see `%APPDATA%\npm`, so Node started from Python doesn't find Playwright. Drive Node from Bash or Node.
