# 093: High-level audit (readiness, cuts, the Ring, process cost, player risks)

Scope: whole game, high level (not line by line)   Branch: `origin/main` @ `bccf598` (PR #24, Build B live), read in a separate worktree
Check: **failed** at the start, 141 of 142, 12 min 34 s (one flaky test, F1); the tests run again at the end: 142 of 142, 12 min 57 s   Production deploys this run: 0
Report only: no code, test, config or kit file was changed. Numbered 093 because 092 is the store-and-ads report.

**Verdict.** The game code is lean and the save and service-worker work is solid; the next stage is blocked by the economy, not by the code. Worst things found: tapping Collect gives 1,200 free essence an hour (F2), about 1 press in 8 on any tab button is silently dropped by the once-a-second screen rebuild (F1), and moving the phone clock resets every daily cap (F3). Fix those three before any price is set; the Ring is an auto battle with a charge meter, and a full check now takes 12.5 minutes against a 15-minute hook limit.

**Could not read:** `docs/design/store-and-ads.md` and report 092 are not on any branch on GitHub, and `NOTES.md` has no economy notes (only `NOTES.md:47`, "Ads idea discussed"). Part 1 is answered from the plan as your prompt states it. If the design doc says something different, part 1 needs a second look.

## The plan: 8 briefs, in this order

| # | Brief | Why here | Cost | Door |
|---|---|---|---|---|
| 1 | **Taps always land.** Skip the once-a-second tab rebuild while a finger is down; reload a tab that another tab has saved over; print each test's time as it runs; fix the hook limit | Players feel it today; it also removes the new flaky test | 1.5× | two-way |
| 2 | **Cuts.** Old art drawing code, 21 one-off art scripts, dead config and CSS, 44 pictures out of the first download, docs diet (F9-F11) | No feature lost; makes every later brief smaller to read | 1.5× | two-way |
| 3 | **The Ring feels live (Option A).** Bar fills the moment you tap, a special fires on your next turn at once, hits shake and show numbers, fix the tip, fix the trap buttons | Player-visible; no save change | 1.5× feel, 3× with the button re-balance | two-way |
| 4 | **Economy floor.** Cap the Collect essence, build the clock guard, 100 coins = 1 essence, relic = 120 essence, daily exchange limits, re-price charges, one function for every currency change, save schema 12 carrying the fields the store will need | Nothing can be sold while essence is free and the day can be reset | 3× | **one-way** (schema) |
| 5 | **Save transfer, then the new address.** Export and import a whole save; the old address keeps serving a "move my save" page | Do it before login, Stripe and ads are registered against an address | 3× | **one-way** |
| 6 | **Network decision record, login, cloud saves.** One allowed network module; Supabase login; save revision and "which save do you keep" | Stripe needs an account to attach a purchase to | 5× | **one-way** |
| 7 | **Stripe and the shop.** Netlify Functions, webhook as the only purchase writer, product catalogue, rotating shop on server time | Needs 4 and 6 | 5× to 10× | **one-way** (money) |
| 8 | **Ads.** Rewarded ads, capped per day | The ad account is approved per address (after 5); rewards are worth nothing until 4 | 3× | one-way (account, consent) |

One fresh review before the release that carries brief 4, and one before 7. Briefs 1 to 3 can ship together under a single review.

## Needs Eugene (reply "yes E1, E3 …")

E1 [HIGH · two-way · big · Confirmed] **Dropped taps.** A press that is still down when the one-second tick rebuilds the tab does nothing: 13% of 100 ms presses, 25% of 200 ms presses.
   Fix first, as brief 1? **Recommend yes.** Check: a test that holds a press across a tick and expects it to land. Detail: F1

E2 [HIGH for the store · one-way · big · Confirmed] **Free essence and a resettable day.** Collect gives 1 essence every press (1,200 an hour, 10 relics an hour); clock forward or back resets paid wins, XP fights and dailies.
   Cap Collect essence per day and build the clock guard in brief 4, before any price is set? **Recommend yes.** Check: a test for the daily cap and one that moves the clock both ways. Detail: F2, F3

E3 [HIGH · one-way · big] **Who holds bought currency.** The save is a plain file on the phone, so anything in it can be edited.
   Accept that balances stay on the phone, with the server keeping only the list of purchases (so a new phone can restore them)? **Recommend yes:** a server-held wallet is about 10×, ends offline play, and a single-player cheat only hurts the cheater. Detail: Part 1 (b)

E4 [HIGH · one-way · big] **The new address.** A plain redirect shows every player a fresh game; their save stays behind on the old address and Safari may delete it after a week unvisited (Likely, not tested here).
   Move the address before login and Stripe, with the old address kept as a "move my save" page for at least six months, never a blind redirect? **Recommend yes.** Detail: Part 1 (c)

E5 [MEDIUM · one-way · big] **The no-network rule.** Hard rule 7, ADR 0001 and a test (`tests/run.mjs:366-389`) forbid any network call or outside address in the game code. Login, Stripe and ads all break it.
   Write a new decision record that allows exactly one network module, with the game still fully playable offline? **Recommend yes**, as the first step of brief 6. Detail: Part 1 (b)

E6 [LOW · two-way · small] **Cuts.** About 2,200 lines and 22 files can go with no feature lost (F9, F10). It includes the old creature-drawing code, so Cinder needs a picture of his own first, and two-tone accent colours stop being drawn for good (they already are not drawn on any real creature; the data stays in saves).
   Approve brief 2, and move the art masters (`_final_art`, 1.7 GB) and `_archive` (173 MB) out of the game repo later? **Recommend yes to both.** Detail: Part 2

E7 [MEDIUM · two-way · big] **Check time.** A full check is 12.5 minutes; 5 min 20 s of that (41%) is five tests that just wait. The Stop hook kills the check at 15 minutes.
   Run the long-wait picture tests only before a release, not on every commit? **Recommend yes** (cost: a slow-leak bug in picture loading would be caught at release instead of at commit; that code rarely changes). Detail: Part 4

## Done
Nothing: report only.

## Blocked
- `docs/design/store-and-ads.md` and report 092 were not available (see top).

## Still open (known before this audit, one line each)
- Flaky tests `brief 039 B`, `043 F1a`, `043 F3, F4` (CLAUDE.md milestone line; brief 061 blocked, report 082).
- iOS below 16.4 and Chrome below 89 get a blank page (report 078 E1, 082).
- A `null` creature entry throws at boot; a string `"9"` version reruns every migration step; F7, F8 (reviews 067, 070).
- Open briefs 009, 014, 015, 033, 034, 042, 047, 061.

---

## Findings

### F1 [HIGH] The once-a-second rebuild drops taps (Confirmed)
File: `js/main.js:262` calls `renderActiveTab()` every tick; `js/ui.js:46-67` rebuilds the whole active tab through its render function.
Trigger: press a button in any tab and release it after a tick has replaced that button. The press and the release land on two different elements, so no click fires. Measured on the Shop "buy essence" button, 40 presses per row, 390 px, Chromium, mouse:

| Press held | Registered | Lost |
|---|---|---|
| 40 ms | 39 of 40 | 3% |
| 100 ms | 35 of 40 | 13% |
| 200 ms | 30 of 40 | 25% |
| 400 ms | 22 of 40 | 45% |

A finger tap is usually 50 to 150 ms. The fight screen is a modal and is not rebuilt, so the Ring's buttons are not affected. The same cause produced this run's check failure: `tutorial: a new keeper is walked through every core action by doing it` failed with "Element is not attached to the DOM" (2 failures in 8 runs; not on the known-flaky list).
Fix: in `renderActiveTab()`, skip the rebuild while a pointer is down inside the panel (it already skips while a text box has focus, `js/ui.js:51`), and run it on release. 1.5×, two-way, big blast (tick and re-render loop).
Retro: a test that holds a press across a tick. Longer term, update numbers in place instead of rebuilding.

### F2 [HIGH for the store, MEDIUM today] Collect is an unlimited essence tap (Confirmed)
File: `js/economy.js:320-326` (`S.resources.essence += E.essenceTricklePerCollect`), `js/config.js:87` (value 1), button enabled at 1 coin in the pool, `js/ui_menagerie.js:41`.
Trigger: fresh save, income 0.34 coins a second. Pressing Collect whenever it is enabled for 10 minutes: 200 collects, essence 20 → 220. That is 1,200 essence an hour, which forges 10 relics an hour (`js/shop.js:97`), or sells for 18,000 coins an hour against 1,216 coins an hour of real income. With income above 1 coin a second it is up to 3,600 an hour. The Ring design budgeted about 70 to 110 essence a day. No earlier report flags it.
Fix: a daily cap on Collect essence in `CONFIG` (needs a saved counter, so it rides brief 4's schema bump), or remove the trickle. Part of brief 4.
Retro: a test that collects 500 times in a day and checks the essence gained is at most the cap.

### F3 [MEDIUM today, HIGH once limits or ad rewards exist] The phone clock resets every daily cap (Confirmed)
File: `js/objectives.js:25-41` (`todayStr()` is the device date; dailies re-roll on any change), `js/sparring.js:21` (paid wins and XP fights reset when the date differs, forward or back). `S.clock.maxSeen` is written at `js/state.js:80` and `js/save.js:202` and read nowhere.
Trigger: use all 5 paid wins, move the clock one day on: 5 more. Move it back: 5 more again. Dailies re-roll each time. Offline income pays up to 2 hours per jump (`js/config.js:81`).
The guard was designed (`docs/design/ring-and-growth.md:157`) and its save field shipped in schema 11, but the guard itself was not built.
Fix: build it as designed (a clock more than 10 minutes behind `maxSeen` starts no new day and pays no offline time). A forward jump cannot be caught offline; once login exists, the server date settles it. Part of brief 4.
Retro: one test moving the clock each way.

### F4 [MEDIUM] Two tabs: the last one to save wins (Confirmed)
File: `js/save.js:281-292`. `saveGame()` only refuses when the stored save is a newer *version*; there is no revision number and no `storage` listener.
Trigger: tab A open; tab B buys 2 eggs (stored: 5 creatures, 1,085 coins); tab A saves again: stored save is back to 3 creatures, 1,300 coins.
Rare on one phone today. With cloud saves on two devices it becomes the normal case, so it must be solved in brief 6 anyway.
Fix now (brief 1): on a `storage` event for the save key, the older tab reloads. Fix later (brief 4/6): a `rev` counter in the save.
Retro: the two-tab test from this audit.

### F5 [MEDIUM] Tap charges ×3, ×5 and ×10 give the same result (Confirmed)
File: `js/config.js:228-230` (5, 12, 30 essence), `js/config.js:313` (25 energy per action whatever the multiplier).
Trigger: 4,000 simulated fights each: ×3 wins 67.3%, ×10 wins 67.3%. The dearer charge only means fewer taps for the same energy. Harmless while essence is free; once essence is sold for cash it is paying six times more for nothing.
Fix: in brief 4, either one charge, or let the cap rise with the multiplier (a balance change; your call).

### F6 [MEDIUM] The Ring's own tip loses fights, and four buttons are traps (Confirmed)
See Part 3. `js/ui_battle.js:288`.

### F7 [MEDIUM] The check is 12.5 minutes and the hook limits contradict (Confirmed)
See Part 4. `.claude/settings.json:4`, `tools/check.sh:12-21`, `tools/hook_check.sh:13`.

### F8 [LOW] PR #24 (Build B) is live but recorded nowhere
`CLAUDE.md`, `NOTES.md` and `README.md` have no mention of PR #24 or `bccf598`; the milestone line still says Build B is "not pushed". The schema is still 11, so the rollback floor (PR #23) is still right.

---

## Part 1. Readiness for what's next

**What is already in good shape.** Every price and rate is in `CONFIG` and the Help "How money works" cards are drawn from it, so new anchors change one file. The service worker ignores other sites and non-GET requests (`tools/sw.template.js:43-45`), so login and payment calls pass straight through it; there is no content-security header to change (`dist/_headers`). No site address is written in the game code (only in `README.md:20`, `CLAUDE.md:28`, `tools/check_deploy.sh:4`, `DEVKIT.md:6`). Loading a save from anywhere already goes through one function (`adoptSave()`, `js/save.js`), which migrates and repairs it.

### (e) Economy anchors: must come first
| Blocker | Where | Why |
|---|---|---|
| Free essence from Collect | F2 | At 100 coins an essence the tap is worth 120,000 coins an hour |
| Daily limits rest on the device date | F3 | A limit a clock change resets is not a limit |
| No saved counter for daily exchanges | `js/shop.js:77-101`; `buyEssence(n)` is unlimited | New saved fields: schema 12, a migration and a test (hard rule 5) |
| Everything is priced for essence at 15 to 25 coins | `js/config.js:218-221` (sell 15, buy 25, break relic 40, forge 120); charges 5/12/30; daily reward 10 essence + 200 coins; Ring win 3 essence | At 100:1 each of these is worth four to six times more in coins; all need one pass together |
| Currency changes are written in 6 modules | `economy.js:178,324,326`, `fusion.js:334`, `objectives.js:63-64,104`, `shop.js:79-99`, `sparring.js:105-106`, `state.js:114-140` | A limit, a purchase grant and a "where did my relics go" answer all want one `grant()`/`spend()` pair with a reason |
| Exchange amounts are not checked | `js/shop.js:77,84`: `buyEssence(-1000)` works from code | Not reachable from the screen today; it will be once a catalogue passes amounts in |

Good news: relic = 120 essence is already the forge price, and round trips already lose value (buy 25, sell 15; relic forges at 120 and breaks to 40). Keep both sides lossy.

### (a) Cash sales and a rotating shop
- **No product list.** `js/shop.js` is one function per product (`buyEgg`, `buyRadiantEgg`, `sellEssence`, `forgeRelic`, …) and `js/ui_shop.js` writes each button by hand. A rotating shop and cash packs need a catalogue in `CONFIG` (id, price, what it grants, limits) and one `buy(id)`. 3×, two-way if it keeps today's products as catalogue rows.
- **Rotation needs a trusted date** (F3): rotate on the server date once login exists; before that, on the guarded device date.
- **Milestones give only 27 relics in a lifetime** (`CONFIG.objectives.milestoneRelics`), and `README.md:104-105` and `GLOSSARY.md:49` still say relics are never bought, while `forgeRelic()` exists. Decide the relic story once, in the design doc.
- F5 (charges) is a fairness problem the day essence costs money.

### (b) Supabase login, cloud saves, Netlify Functions and Stripe
- **The rules forbid it today.** `tests/run.mjs:366-389` fails any game file that contains `fetch(`, an outside `https://` address, or text that looks like a key; hard rule 7 says no external fetches; ADR 0001 says no library the bundle needs at run time. First step: a decision record that replaces those parts and allows one module (say `js/net.js`), listed in that test. Supabase's public key is meant to be in the page; the secret keys live only in Netlify Functions (hard rule 6 holds).
- **Size.** The page is 650 KiB of a 1,024 KiB budget and every module is inlined as base64. The Supabase library would take most of what is left. Use plain `fetch` calls to Supabase's login and data endpoints, or load the library as a separate file.
- **Saves have no identity.** No account id, device id or revision (`js/state.js freshState()`), and F4 shows last-writer-wins even between two tabs. Cloud saves need: `rev` and device id in the save (schema 12, in brief 4 so there is one bump), a "this phone or the cloud?" choice when both changed, and the cloud copy passed through `adoptSave()` like any other save. A newer-version cloud save must lock saving exactly as a newer local one does now.
- **Login return address.** `js/main.js:220` starts the tutorial when there is no `#` in the address, and share links use `#c=`. Use the login flow that returns `?code=` and not `#access_token=`.
- **Functions.** `netlify.toml` has `command = ""` and no functions folder. Adding one changes the build and what a deploy preview runs; check what it costs in credits before the first push.
- **Stripe.** The webhook writes a purchase row; the game reads unclaimed rows after login and grants them through `grant()`, marking them claimed on the server. Buying requires login. Decide E3 first. Refunds cannot take currency back from a phone; accept that or hold balances on the server.
- **Offline.** The game must keep working with no network (hard rule 6 spirit, ADR 0009): login, cloud and shop fail soft.

### (c) Moving to a new address
- Saves are in `localStorage`, which belongs to the address. On the new address every player starts from the tutorial. ADR 0012's "move by redirect" covers the service worker only (it does follow redirects, `tools/sw.template.js:64-65`); it says nothing about saves.
- **What a transfer needs:**
  1. A whole-save export and import that any player can use (file and copy-paste code), through `adoptSave()`. Today the only download is for a locked save (`main.js wipeWhileSavingOff`). This is also the missing safety net for a lost phone until cloud saves exist.
  2. The old address keeps serving the game with a "We've moved" screen and one button that opens the new address and hands the save across (window message between the two pages, with the export code as the fallback). The old save is kept, never deleted.
  3. The new address refuses to overwrite a non-empty save without asking.
  4. Only after months, and only for players with no save, a redirect.
- A silent background transfer is not possible: browsers now wall off storage between sites.
- One-way: once the old address redirects, players cannot reach their old save. Safari also clears a site's storage after about a week without a visit (Likely: from WebKit's published policy, not tested here).
- The old Netlify site must stay up (no deploys needed after the mover build, so no ongoing credits).
- Do it before Supabase return addresses, Stripe and the ad account are tied to an address, and while few players exist.

### (d) Ads
- Same rule block as (b): an ad script is an outside address and a run-time dependency.
- Ad accounts are approved per address and usually need an `ads.txt` at the site root (the build must write it into `dist/`) and a consent prompt in Europe. Check the network's current rules before the brief; I did not verify them here.
- Reward caps per day need F3's guard; a reward of essence or eggs is worth nothing until F2 is closed.
- The game is playable offline: an ad button must hide, not hang, with no network.
- A rewarded ad must never touch the sealed fusion result (hard rule 1).

### Order
**4 → 5 → 6 → 7 → 8** in the plan table (economy floor, address, login and cloud, Stripe and shop, ads). What must come first: F2 and F3 before any price; export/import before the address move; the decision record before any network code; login before Stripe; the new address before ads approval.

---

## Part 2. Delete, combine, keep

**Honest totals.** Hand-written code: 35 files and 9,060 lines in `js/`, 662 in `css/`, 772 in `tools/` (10 files), 4,928 in `tools/art/` (38 files). What can go with no feature lost: **about 2,200 lines and 22 files** (330 lines of `js/`, 20 of CSS, 1,813 lines and 21 files of `tools/art/`, 1 root doc). No whole `js/` file can be deleted. The game code is not where the weight is: 3.6% of it is dead. The weight is in old art scripts, docs, and 1.9 GB of art masters in the game repo.

### js/
| File | Lines | Verdict | Evidence |
|---|---|---|---|
| `art.js` | 475 | **DELETE about 287 lines** (test first) | Three renderers. `drawCreatureImageSVG` (414-437) draws every real creature: `CREATURE_ART` has 625 keys, all approved, 0 missing (375 base species × stages + 250 hybrids). `drawVinylSVG` (439-473) and the procedural `drawCreatureSVG` (153-358, with BODIES, GEAR, `paletteFor`, `variantRoll`, `elementFilter`) are reached only by Cinder (`ui_tutorial.js:443`, class `none`) and by an unknown type or element. A failed download shows `placeholderSVG`, not the procedural creature, so hard rule 6 still holds. Keep `placeholderSVG` (144-150) and `ELEMENT_PALETTES` (397). First: give Cinder a picture and add a test that a missing picture shows the placeholder |
| `art_assets.js` (generated) | 83 | **Drop 3 groups in the generator** | `design` 20, `marks` 20, `body` 4: 44 of 65 files, about 223 KiB, downloaded by every phone at install and drawn only for Cinder |
| `art_creatures.js` (generated) | 632 | KEEP | The 625-picture table |
| `battle.js` | 381 | KEEP | Ring engine; `sparring.js`, `ui_battle.js`, tests |
| `config.js` | 640 | **DELETE about 6 lines** | `devkit.addCoins/addEssence/addRelics/gallerySize` (474-477): no reader. `creatures.variantThresholds` (105): only read by the dead `variantOf`. KEEP `BODY_ENABLED` (546) and `fusion.otherPairWeights` (42): dead switches, but inside the sealed fusion path |
| `creature.js` | 191 | **DELETE about 15 lines** | `VARIANT_LABELS` and `variantOf`: no importer, one comment mentions them |
| `devflags.js` | 44 | KEEP | `save.js`, `devkit.js` |
| `devkit.js` | 527 | KEEP; **COMBINE** `copyText` (226) with `ui.js:601` | Dev tools; tests use `creatureProblems`. It ships in the release page (32 KB, about 43 KiB inlined) though it is off; the build could leave it out. Optional: it touches the build script |
| `dex.js` | 282 | KEEP | Dex, objectives, save migration |
| `economy.js` | 343 | KEEP; **COMBINE** the owned-creature count | Same count written three times: `economy.js sellCreature`, `shop.js ownedCreatureCount()`, `feeding.js:22 ownedCount()` |
| `feeding.js` | 113 | KEEP | Build B feeding |
| `fusion.js` | 337 | KEEP all | Sealed path. `withoutDisabledBodies` (86-108) is dead while every body is on, but not worth touching fusion for 23 lines. `accentElementFor` (234-251) still writes data that saves and share strings carry |
| `growth.js` | 74 | KEEP | Levels and stages |
| `legacy.js` | 64 | KEEP | The v4 → v5 migration and old share strings both call it |
| `lineage.js`, `ui_lineage.js` | 75, 107 | KEEP | Family tree |
| `main.js` | 282 | KEEP | Boot and tick |
| `objectives.js` | 114 | KEEP | Dailies, milestones |
| `rng.js` | 49 | KEEP | Every seeded roll |
| `save.js` | 509 | KEEP | All 11 migration steps stay (hard rule 5) |
| `share.js`, `ui_share.js` | 138, 80 | KEEP | Share strings |
| `shop.js` | 150 | KEEP (rewritten as a catalogue in brief 7) | |
| `sparring.js` | 119 | KEEP | Ring rewards and caps |
| `state.js` | 142 | KEEP | The reserved v11 fields (`clock.maxSeen`, `xpPool`, `skills`, `fixture`, `counters.skillsLearned`) are unused but in players' saves; brief 4 uses `maxSeen` |
| `traits.js` | 132 | KEEP | Traits and burdens |
| `ui.js` | 711 | KEEP | Shared UI; fix F1 here |
| `ui_battle.js` | 331 | KEEP | Ring screen (brief 3) |
| `ui_collection.js`, `ui_den.js`, `ui_hatch.js`, `ui_help.js`, `ui_menagerie.js`, `ui_money.js`, `ui_objectives.js`, `ui_shop.js`, `ui_tutorial.js` | 264, 225, 106, 151, 352, 68, 119, 127, 523 | KEEP, no merges | Only 22 long lines are repeated across files, most of them inside `art.js`. Merging tabs would risk more than it saves |

Kit-sync, one finding: about 15 modules read config through an alias (`const B = CONFIG.battle`), against the playbook's full-name rule. Not worth a brief of its own.

### css/, page, build tools
| File | Lines | Verdict | Evidence |
|---|---|---|---|
| `css/style.css` | 662 | **DELETE about 20 lines** | `.log-grid`, `.log-entry`, `.lname`, `.lmeta`, `.dex-unknown`: no element uses them |
| `index.html` | 62 | KEEP | |
| `tools/build-single.mjs`, `sw.template.js`, `sw.kill.js`, `check.sh`, `hook_check.sh`, `check_deploy.sh`, `browser_floor.sh`, `release_guard.sh` | 772 together | KEEP | Each is called by the check, the hook, the build or a test |
| `tools/measure_delivery.cjs`, `measure_rerender.cjs` | 141, 74 | KEEP until brief 034 is run or closed | Nothing calls them; they belong to open brief 034 |

### tools/art/ (38 files, 4,928 lines)
| Group | Files | Lines | Verdict | Evidence |
|---|---|---|---|---|
| One-off brief runners: `brief_017/018/019/020/021/022/023/025/026/031.py`, `run_015/025/026/031.cmd`, `wyrm_v1_2_sheet.py` | 15 | 1,496 | **DELETE** | No file imports or calls them; the art skill does not name them; git history keeps them |
| No reference anywhere: `delivery_sheet.py`, `outline_compare.py`, `seed_compare.py`, `style_history_sheet.py`, `v2_sync_monsters.py` | 5 | 317 | **DELETE** | No code, doc, brief or skill names them |
| `__pycache__/process_grok_exports.cpython-313.pyc` | 1 | n/a | **DELETE**, add to `.gitignore` | A compiled file committed by mistake |
| Live: `build_creature_art.py`, `build_game_art.py`, `comfy_style_v1.py`, `comfy_style_v2.py`, `comfy_url.py`, `contact_sheet.py`, `v2_contact_sheet.py`, `outline.py`, `process_grok_exports.py`, `process_class_sheet.py` | 10 | 1,316 | KEEP | Named by CLAUDE.md, the art skill, or imported by one that is |
| Hand-run, unsure: `overnight_015.py` (666), `review_ops.py` (364), `comfy_concept_batch.py`, `autopick.py`, `colour_swap.py`, `promote_v1.py`, `build_final_gallery.py`, `concept_batch_sheets.py` | 8 | 1,799 | KEEP for now | No callers, but they look like tools you run by hand. If the creature set is final, say so and they join the delete list |

### Repo root
| Item | Size | Verdict | Evidence |
|---|---|---|---|
| `DESIGN_THESIS.md` | 23 lines | **DELETE** (or fold two lines into README) | Status dated 28 Nov, nothing links to it |
| `CLAUDE.md` milestone paragraph | 1,013 words | **CUT to about 80** | Part 4 |
| `NOTES.md` | 209 lines, 69 KB | **CUT to open items** | Every session reads it first |
| `_archive/wyrm` | 173 MB, 318 files | **MOVE OUT** | Nothing reads it |
| `_final_art` | 1.7 GB, 2,434 files | **MOVE OUT** later | Only `build_creature_art.py` reads it; it needs a path setting first. The repo is 1.21 GiB to clone. History stays as it is: never rewrite it |
| `configs/` (12), `workflows/` (3), `_prompts/`, `Anchor Art` (7 files, 2.1 MB) | | KEEP | Frozen style v1 and its references |
| `_fixes/V1_KNOWN_ISSUES.md`, 3 `_briefs/QUEUE-*.md` | | KEEP or fold into NOTES | Small |

### Tests (not a target; flagged only)
- Four tests each wait a fixed 60 s on the same thing ("detached art boxes stay under `sweepAt`"): `tests/run.mjs:1930`, `4511`, `4547`, `4566` (61, 62, 62 and 94 s), plus a 40 s one at `1963`. They could share one wait, or run side by side: about 4 minutes back with no coverage lost.
- Tests that only cover the old drawing paths go with them: `tests/run.mjs:2366`, `2416`, and parts of `1401`, `1431`, `2444`.

### Cut briefs, lowest risk first
1. **2a, no behaviour change:** the 21 `tools/art` files, `DESIGN_THESIS.md`, dead CSS, dead config keys, `variantOf`, the two small merges. About 1,900 lines, 22 files. 1.0× to 1.5×, two-way.
2. **2b, docs diet:** milestone line, NOTES, the stale lines in Part 4. Two-way.
3. **2c, old art paths:** Cinder's picture and the placeholder test first, then about 287 lines of `art.js` and 44 pictures out of the first download. 1.5×, two-way, big blast (art delivery): one review.
4. **Later:** art masters out of the repo (needs your yes and a new home for them).

---

## Part 3. The Ring

**In practice it is an auto battle with a charge meter.** One action every 750 ms (`js/config.js:298`), sides alternate, so your creature acts every 1.5 s whether you touch the screen or not. A fight lasts 11 to 20 actions: 8 to 15 seconds.

Simulation: 4,000 fights per row, commons at level 1 (other rarities are within a few points).

| What the player does | Win rate |
|---|---|
| Nothing at all | 41% |
| Taps the bar 4 times a turn, never presses a special | 39% |
| Presses specials when affordable, never taps | 46% |
| Taps and presses any affordable special (what the on-screen tip says) | 55% |
| Taps and presses the dearest affordable special | 63% |
| **Taps and presses only button 4 (the element special)** | **85%** |
| Same, 2 taps a turn / 0 taps | 77% / 65% |

- **Decisions per fight:** 2 to 5 special presses, of which 2 or 3 are real choices (two specials affordable at once), plus 22 to 25 bar taps that are effort, not decisions.
- **What tapping changes:** nothing on its own (39% against 41% hands-off). It only buys specials sooner.
- **Nothing is instant.** A tap moves the bar only at the next step, a special waits for your next turn, and there is no hit animation: the feedback is two bars and a seven-line text log.
- **Nothing reacts to the rival.** No move is better because of what the rival just did.
- **Four buttons are traps**, worse than not playing (41%): Trickster energy drain 21%, Seer foresight 25%, Tender cleanse 33%, Guardian taunt 41%. Brute heavy slam alone is 87%.
- **The tip is wrong** (`js/ui_battle.js:288`, "tap a special as soon as its energy is ready"): following it wins 55 to 63%; ignoring three of the four buttons wins 85%.

### How to make it feel live under Option A (basic stays automatic)
| Change | Where | Why | Cost | Door |
|---|---|---|---|---|
| The bar fills the instant you tap | `ui_battle.js` | The tap is the only thing the player does every turn and it shows nothing for up to 750 ms | 1.0× | two-way |
| A queued special fires at once when it is your turn next (shorten the wait, same order of actions) | `ui_battle.js` step timer | Press → effect within a beat; the sealed result and the replay do not change | 1.5× | two-way |
| Hit feedback: shake, flash, floating damage number, from the events the engine already emits | `ui_battle.js`, `css/style.css` | Today a 30-damage slam and a miss look the same | 1.5× | two-way |
| Fix the tip, or the balance behind it | `ui_battle.js:288` | It teaches the losing line | 1.0× | two-way |
| Make the class buttons situational: the rival telegraphs a big move one step ahead, and guard, taunt, foresight and cleanse beat it | `battle.js`, `CONFIG.battle` | This is what turns presses into decisions; today one button dominates | 3× (win-rate tests retuned) | two-way, big blast (balance) |

The first four are one brief with no balance change. The fifth is the one that matters most for "live" and needs your yes because it is a balance change.

### What Option B (manual basic move) would cost
About 3× of brief 069 plus a balance round: the fight loop in `ui_battle.js`, the Ring tour steps (`ui_tutorial.js:220-286`), about 12 Ring tests (roughly 900 lines) and every win-rate target. No save change, so it is two-way. But a fight that waits for a press every turn is turn-based, not the real-time feel you chose A for, and it adds 9 to 11 presses a fight that are not decisions. **Recommend: stay with A.**

---

## Part 4. Process cost

**Briefs 035 to 070** (30 run, with a report in the tree):

| Kind | Briefs | Count |
|---|---|---|
| Player-visible feature | 046, 053, 058, 067, 069 | 5 |
| Player safety (saves, service worker) | 035, 038, 044, 056 | 4 |
| Fix rounds | 036, 037, 039, 040, 041, 043, 045, 048, 049, 054, 062, 070 | 12 |
| Reviews | 050, 055, 057, 059, 068 | 5 |
| Records, design, flake hunt | 051, 064 / 052 / 061 (blocked) | 4 |

Features to everything else: **5 to 25**. Counting safety work as earned: 9 to 21. In five days (5 to 9 Dec) there were 5 production deploys, 40 reports (73,772 words) and about 106 Needs-Eugene items.

**Check time.** Reports give 5.5 minutes at 82 tests (6 Dec) and 7 minutes at 106; brief 054 added about 4.5 minutes of waiting tests; today it is 142 tests and **12 min 34 s** here. `tools/check.sh:12` still says "normally 7 to 10 minutes".
Per-test times (measured here with a timing copy of the runner, then deleted; 142 tests, 776 s in total):

| Group | Tests | Seconds | Share |
|---|---|---|---|
| Five picture-download waiting tests (`043 F3, F4` 94 s; `043 F1c` 62 s; `054 N5` 62 s; `054 F2` 61 s; `054 N14` 41 s) | 5 | 320 | 41% |
| Newer-save-is-never-overwritten tests (`brief 035` 34 s; two `brief 056` at 24 s each) | 3 | 82 | 11% |
| Cinder's tours and hints (tutorial 23 s, currency hints 17 s, ring tour 15 s) | 3 | 55 | 7% |
| Other tests of 10 s or more | 4 | 49 | 6% |
| Everything else | 127 | 270 | 35% |

114 of the 142 tests take under 5 seconds. Fifteen tests are 65% of the run.

**Flaky.** New here: the tutorial test (2 failures in 8 runs), cause found (F1). Known: `brief 039 B` (named in 13 reports, cause never found), `043 F1a` (about 1 in 3 alone), `043 F3, F4` (about 1 in 20). Brief 061 was spent on them and blocked. At least 8 full check runs have been lost to flakes.

**What to fix or quarantine** (each with where, why, cost):
| Change | Where | Why | Cost |
|---|---|---|---|
| Print each test's name and seconds as it finishes | `tests/run.mjs` `test()` | 12 minutes of silence looks like a hang; nobody could see which tests are slow | 1.0×, 10 lines |
| Fix F1 | `js/ui.js` | Removes the tutorial flake at its cause | brief 1 |
| Long-wait picture tests run only before a release | a flag in `tools/check.sh` | Five tests are 5 min 20 s of waiting (41% of the run) on code that rarely changes; the check drops to about 7.5 minutes | 1.0×; changes "full check before any commit" for those tests: E7 |
| Quarantine `brief 039 B`, `043 F1a`, `043 F3, F4`: run them, report them, do not fail the check | `tests/run.mjs` | Three reports of hunting found no cause; a flake that fails 1 run in 3 teaches people to rerun | 1.0×. Risk: a real break in those three paths shows as a warning, not a failure |
| One hook limit that can fire | `.claude/settings.json:4` is 900 s; `check.sh` is 1,500 s; `hook_check.sh` is 1,800 s | The outer 900 s kills the check before either inner limit can print its "a test hung" message; the check is now 754 s | 1.0× |
| Record a release in the release itself | `ets-release` | Separate record briefs 051 and 064 cost two sessions, and PR #24 still went unrecorded | saves a session per release |

**Stale or contradicting docs.**
- `CLAUDE.md:9` and `:74-75` describe greyscale bodies, gear sets and only `art_assets.js`; the game draws 625 finished pictures from `art_creatures.js`.
- `CLAUDE.md:19` (the milestone line): 1,013 words, says "not pushed" 13 times (11 of those are merged), omits PR #24, lists 16 items as waiting for you of which 11 were closed elsewhere. "Kit synced 2026-12-07" against `NOTES.md:173`, 2026-12-05.
- `GLOSSARY.md:49` and `README.md:104-105`: relics only from milestones, never bought. `js/shop.js:97` forges them.
- `GLOSSARY.md:94-95` (`BODY_ANCHORS`, `GEAR_LAYOUT`) and `GLOSSARY.md:52`, ADR 0008 (`canSell()`): not in the code.
- `README.md` file map omits `feeding.js`, `growth.js`, `lineage.js`, `ui_lineage.js`, `ui_money.js`; `README.md:29` and `:261` describe colour variants that are no longer drawn.
- `docs/design/ring-and-growth.md:3` still says "paper only"; builds A and B are live.
- `DESIGN_THESIS.md`: status of 28 Nov.

---

## Part 5. Top risks for players today
1. **F1, dropped taps** (Confirmed, High): every tab, every session.
2. **F2, free essence** (Confirmed): harmless to a player today, fatal to a store.
3. **F3, clock** (Confirmed): same.
4. **F4, two tabs** (Confirmed, Medium): real loss of progress, rare on one phone.
5. **F5 and F6, the Ring's charges and tip** (Confirmed, Medium): players spend essence and follow advice that does not help them.

Not found: no new save-loss, odds or service-worker problem. The save migration tests, the shipped-bundle tests and the hard-rule tests all passed in the baseline run. Odds and fusion were not re-read line by line in this audit.

## Hunt list
- Economy loops: F2, F5; exchange round trips lose value (clean); unchecked amounts (Part 1 e).
- Clock: F3.
- Odds: not re-audited; the one-odds-source tests passed.
- Saves and shares: F4; no player export (Part 1 c); rest clean.
- Shipped build vs tested build: clean (shipped-over-http tests ran and passed).
- Service worker and caching: clean; 44 unused pictures in the first download (Part 2).
- Asset delivery and re-render loop: F1.
- Ads and billing: n/a today; Part 1.
- Platform: iOS below 16.4 still open.
- Kit hygiene: F7, F8, stale docs (Part 4).

## Playbook
- A screen that is rebuilt on a timer must not rebuild while a finger is down. Worth a line in the code principles: it cost a flaky test and real taps here.
- A test runner prints each test and its time as it goes.
- A reserved save field for a guard is not the guard: when a design defers one, name the brief that builds it.
- Before a game sells anything: one function for every currency change, and no daily limit on the device date alone.
- A release is recorded by the release, not by a later brief.
