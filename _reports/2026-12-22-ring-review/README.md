# Monster Fusion Tycoon — Claude review handover

22 December 2026 · Review only · [GitHub branch](https://github.com/LUCID217/Monster-Fusion-Tycoon/tree/codex/mft-ring-review-20261222) · [Release PR #32](https://github.com/LUCID217/Monster-Fusion-Tycoon/pull/32) · [Review files](https://github.com/LUCID217/Monster-Fusion-Tycoon/tree/codex/mft-ring-review-20261222/_reports/2026-12-22-ring-review)

[Setup](#1-start-here) · [Before launch](#3-pre-launch-decisions-in-order) · [Combat data](#5-combat-evidence-and-what-could-still-go-wrong) · [Revenue](#7-revenue-and-growth) · [Roadmap](#8-development-roadmap-after-launch) · [Review questions](#9-what-claude-should-return-to-eugene)

**Decision requested from Claude** — Give Eugene three verdicts. Can the current release candidate go to a small audience safely? Which parts of the sandbox should be ported before wider release? What has to work before the first real transaction? Report findings first, ranked by severity with file, function, reproduction, player impact and the smallest useful fix or test. Review only. Leave editing, merging, deploying, payment activation and production saves to a separate decision.

**My recommendation** — Keep #32 as the reference build. Invite a small test group once the release checks hold. Carry the facing fix, uninterrupted result panels, free favourite protection and one achievable Bestiary target into the first integration pass. Trial the revised Ring against the reference before replacing it for everyone. The paid launch needs a working, tested revenue path. Leave the Monster League for a decision at months 4–6.

Eugene likes the Twilight direction and the revised Ring. He specifically asked that creatures face one another where the artwork allows. He accepts the Australian M trade-off for a collector audience that already plays games such as Pokémon GO and DragonVale. Preserve the ability to earn currency in play. These design decisions do not establish player retention, willingness to pay or an official classification.

## 1. Start here

Branch **codex/mft-ring-review-20261222** descends from **mft/launch-2026-12** at **60e88ac760cf237b164dee90e4d7ef354ba86033**. At handover, #32 was open and main was at a10c16f. Compare with the pinned head so the review does not accidentally include all the launch work.

**Opening the repository’s ordinary index or dist page shows the release candidate.** The experiment is in the review folder. It reconstructs the exact standalone HTML Eugene tried from the committed assets. The local review data, simplified ad module and 256 px artwork have no effect on the release build. This branch is a reference for a selective port. Merging it alone would deliver no gameplay changes.

From a clone with access to the public repository, use a separate worktree to leave any existing checkout alone.

```bash
git fetch origin refs/heads/codex/mft-ring-review-20261222:refs/remotes/origin/codex/mft-ring-review-20261222
git worktree add --detach ../mft-ring-review origin/codex/mft-ring-review-20261222
cd ../mft-ring-review
git diff --stat 60e88ac760cf237b164dee90e4d7ef354ba86033 HEAD
python3 _reports/2026-12-22-ring-review/reproduce.py --test
```

On Windows, use Git Bash and substitute `py -3` for `python3` if needed. Python 3.9+ and Git rebuild the file. Node 20+ runs the checks. No new packages for the build or simulation. A sparse checkout needs the whole `dist/` folder and this report directory. Open the printed `MFT_Sandbox.html` in Chrome or Edge. Use a fresh browser profile and synthetic saves. The combined ZIP Eugene tried was `MFT_Ring_Facing.zip`.

The script creates a unique ignored `out/ring-review-…/` directory. Its `release/` and `review/` subdirectories contain readable modules. Diff those two directories to inspect the full behavioural change. For the additional progression experiment and optional Chromium exercise, set `RUN` to the printed output directory, excluding the HTML filename.

```bash
node _reports/2026-12-22-ring-review/progression.mjs "$RUN"
node _reports/2026-12-22-ring-review/smoke.cjs "$RUN"
```

The second command uses the repository’s existing Playwright and Chromium setup. The recorded browser exercise passed on the rebuilt file, including the example fight, same-opponent rematch, protection after reload, pin-to-pair path, test purchase, skip and reward. The test blocks and reports HTTP requests. If reviewing on GitHub without running code, start with the files below. Repository paths are relative to the branch root unless they begin with `overlay/`.

| File in the review folder | Purpose |
|---|---|
| `changes.diff` | 23 small module changes against the release HTML’s comment-stripped import map. Search for the filename, then compare the named function with the real `js/` source. Never apply this diff directly to `js/`. |
| `overlay/ui_battle.js` and `overlay/ring.css` | Full sandbox Ring, including rival selection, queueing, cues, pause, results, rematches and styles. CSS also includes other review screens. |
| `overlay/ring_facing.js` | Native orientation for every existing sprite, keyed by the artwork actually displayed. |
| `overlay/review.js` | Discovery, locks, card export, test checkout, reward demo and local playtest log. Split these responsibilities on a production port. |
| `overlay/ui_ads.js` | Deliberate offline stub. Keep it out of the release application. |
| `reproduce.py` and `order.json` | Local builder and the original packing order. Reuses 625 sprite files plus 79 other images and fonts. Checks both input and output. |
| `verify.mjs`, `progression.mjs`, `smoke.cjs` and `results.txt` | Matched tests, a broader progression diagnostic, browser checks and captured numerical output. |

Verified SHA-256 of the final playable file is `9985ea334a58671e03c63f337b0a46957578bcef300f92acca5a0a1a50bd4817`. The runtime module order and asset order matter for this check. Rebuild the normal release via the repository’s build process when porting. The 23 MB offline HTML exceeds the release’s 1 MiB initial page budget.

## 2. What to try in ten minutes

1. **Walk through Cinder once.** Collect, buy the free egg, crack it in three taps, choose two parents, watch the double helix, then auto-place. The initial chest contains five coins in the sandbox. Offers stay out of the walkthrough. Check the small portrait and landscape layouts, taps behind the reveal and tab switching while hints are pending.
2. **Find a reason to fuse again.** Open Book → See pair. Tap a different question mark, pin a target, return to Island and open the pin. Review the parents and the chance before committing. Protect one parent, return to the plan and try all three ways to consume it. Reload. A trained pair must show the exact consequences before confirmation.
3. **Play the Ring.** For a fresh profile, Try the Ring skips the normal tour and pays its one-time farewell gift. That shortcut is for review. Scout the threat, change fighter, answer the paused first warning and leave the next one alone. On Rematch, reverse the decision. Check whether you can explain the outcome without opening Help. New rival changes the draw.
4. **Exercise the edges.** Tab away during a warning, pause twice, leave mid-fight, reload, retry after levelling and run the daily XP allowance down on a test save. Confirm no duplicate reward, stuck fighter, stray hint, lost chest production after leaving or accidental purchase.
5. **Inspect the shop.** Cancel checkout, then simulate the welcome pack. Check the wallet, reload and verify the one-time restriction. Skip one reward demo and finish three. The fourth should be unavailable. Gear → Sandbox · Playtest log exports local JSON. This checks the flow only.

## 3. Pre-launch decisions, in order

| When | Change and player benefit | Evidence or acceptance test |
|---|---|---|
| Before integrating any persistent feature | Protect existing saves, purchases, lineage and the active fight. A keeper must never lose a collection to an experiment. | See section 6. Prove the transition on synthetic shipped saves, including interrupted writes, older devices, two tabs and reload. |
| First integration pass | Keep currency and trainer hints away from Cinder, hatching, fusion reveals, fights and results. Retain urgent warnings when a tab changes. | The original playthrough showed an essence hint over a result. The sandbox clears every toast on navigation. Narrow that behaviour to low-priority hints so storage errors remain visible. |
| First integration pass | Protect favourite for free. Prevent sale, use as a parent and consumption as a duplicate. A protected creature may still receive food. | Enforce in `economy.sellCreature`, `fusion.canFuse/startFusion` and `feeding.cantFeedWith`. Recheck stale selections after locking or unlocking. No resource debit on refusal. |
| First integration pass | Explain permanent loss when trained parents are used. Both disappear. A child starts at level 1 without lessons. The shared pool receives the floor of 25% of combined accumulated XP. | Show the exact refund from `growth.fusionXpRefund`. The prototype duplicates 0.25 in text. Test cancellation, rapid repeat taps and an existing pending fusion. |
| First integration pass | Turn a missing species into a concrete next goal. Preserve the full Book, hybrid pages, Island display controls and zones. | The first review reached 5/375. Test whether a keeper can pick a sixth unaided. Use `fusionOdds` and the real class, body, hybrid and mutation rules. Check both orders, affordability, protection, pending fusion, full roster and impossible targets. |
| First integration pass | Keep creatures facing one another. Preserve the existing art and the animation direction. | Verify all 625 keys, stages, hybrids and asymmetric gear. Check original cards after fights and on poor connections. See section 4. |
| Before adopting the new Ring | Let a player make an informed choice and recover from a mistake. Keep a free way to practise the first unassisted counter. | Compare completed second fights, first losses and exits, missed warnings, unassisted responses and returns. A higher simulated win rate cannot decide this. |
| Before monetising | Verify one working revenue route on the intended platform. Keep normal play useful without paying. | Test completion, cancellation, interruption, no fill, refunds, restore, caps, offline play and the free earning route. Do not count sandbox receipts. |
| Before scaling acquisition | Measure meaningful new play, day-specific returns, recurring cost and net cohort contribution. | No tracked user population exists in this sandbox. See section 7 for definitions and decisions. |

**Tycoon progression.** Show the first Keeper’s remaining collections and 600-coin cost. The first upgrade increases chest capacity from 500 to 1,500. An elemental island’s first Keeper brings its trainer. The first lesson across the account is free once a suitable creature reaches level 5. Later lessons unlock at 10 and 15. Avoid promising that every trainer’s first lesson is free. Keep the existing 15-collection gate initially. If players repeatedly bank tiny balances, compare an earned-coins milestone calibrated against actual time to hire.

**Discovery and sharing.** The suggested pair checks at most the last 48 eligible creatures. The target search can scan all pairs, with quadratic cost. Suggestions look at ordinary inheritance, while direct target estimates include mutations. Profile large saves, cache on roster changes, expose why a pair is unavailable, and keep the final preview authoritative. Validate the persisted target against the Dex. The optional PNG includes the creature, generation and parents when known. It is a local export. Check naming, studio mark, legibility and privacy. A download alone cannot be counted as an invite or a new player.

## 4. Sparring design and implementation notes

**Why change it?** Under the release rules, adding a fourth tap to a counter-first strategy lifted wins by only 0.76 percentage points. Recognising the incoming attack and countering instead of always firing the elemental special lifted wins by 16.49 points with four taps. A queued special could shorten the response window to 250 ms. Reward reading the threat and choosing a response.

- The rival’s identity, element and signature threat appear before selection. Choosing a fighter recalculates the opponent’s stats using the same seed. Rematch holds the actual rival and seed, even across a level-up. A player can repeat an outcome by making the same choices. Decide how many convenient rematches are desirable before introducing competitive rewards.
- Automatic basics generate energy. Three actions remain visible. Each class has one response, one other class skill and the elemental special. The first affordable warning pauses until the highlighted action is tapped. Further signals get 2.78 seconds. Tapping a queued action again cancels it. The prototype clears a queued skill at a warning. Test a visible override cue and a non-destructive choice so the player understands where their input went.
- Brute interrupts with Heavy Slam. Guardian blocks with Bulwark. Tender heals and wards with Cleanse. Seer dodges and previews moves with Foresight. Trickster drains the enemy’s energy. Keep the result visible, including HP saved, cancellation, healing and exposure. Log actual effects separately from button presses. The prototype counts a played answer even when its intended effect may fail.
- Keep XP and coin limits separate. The first 15 fights daily award 30 XP for a win or 12 for a loss. A first win leaves 10 XP to level 2. Kid begins at 6, Teen at 11. A signature requires the third lesson at 15. Bonus wins start with one, refill one per four hours and hold two. An eligible win gives 25 coins plus 10 per tier beyond the first, and three essence. XP and cash limits must never read as a ban on free sparring.

| Tuning | #32 | Review |
|---|---:|---:|
| Starting energy | 0 | 10 |
| Player energy on basic | Builder plus bar taps | Builder plus 4 automatically |
| Rival stat multiplier | 0.65 | 0.84 |
| Advantage / resistance | 1.30 / 0.80 | 1.20 / 0.85 |
| Signalled power multiplier | 2.30 | 1.72 |
| Beat / regular warning | 750 / 1,500 ms | 1,390 / 2,780 ms |
| Heavy Slam cost / power | 65 / 44 | 40 / 16 |
| Cleanse cost / power / heal | 25 / 0 / 20% | 25 / 5 / 25% |
| Energy Drain cost / drain | 20 / 35 | 40 / 35 |

The rival prioritises its first affordable elemental special. Coaching can top up the answer on that signal. The sandbox disables off-window answers, leaving the old fired-up penalty largely irrelevant. The display still has a fireMs setting of 1,320 ms in the review config, but the new schedule uses stepMs and a hard-coded double beat on a warning. Remove that ambiguity in a port. An early candidate with extra energy of 12 per basic produced 98.18% counter-first wins. Another left Brutes an affordable window in only 0.61% of their encounters. Both were discarded. These were intermediate builds with different tuning. Keep the proposed values open to review.

**Artwork.** 484 illustrations were marked left-facing, 138 right-facing and 3 frontal. `resolveCreatureArt(creature)?.key` selects the exact image. Flip a left-facing player or right-facing rival only. Leave frontal and unknown art alone. CSS targets the nested SVG image tagged `data-art`. The enclosing actor controls movement, while the effects, HP bars, text and cached artwork keep their orientation. In the reported Cinderwyn Tender versus Thistlewyn Guardian example only Cinderwyn needs a flip. The review also exercised two flips, no flips, a right-facing pair and frontal birds. Direction is a visual judgement. Require a quick human check for replacement art that keeps an old key.

## 5. Combat evidence and what could still go wrong

Each entry is a win percentage over 10,000 common level-one encounters per strategy. The first two columns reuse seed pairs so the contrast is fair. The final column uses a new sequence. “Counter first” describes a simple rule, with no claim that it is optimal.

| Strategy | #32 · 9292 | Review · 9292 | Review · 721991 |
|---|---:|---:|---:|
| No input | 35.80 | 10.34 | 9.86 |
| Elemental special whenever ready | 70.95 | 30.92 | 31.12 |
| Counter only | 81.60 | 86.18 | 86.67 |
| Answer half of available warnings, otherwise special | 78.90 | 57.10 | 57.33 |
| Answer 75%, otherwise special | 83.09 | 72.71 | 72.47 |
| Answer all, otherwise special | 87.44 | 90.17 | 90.17 |
| Guided first response, then no input | — | 66.82 | 66.94 |

1. **Acting on the warning matters more.** An affordable counter appeared in 53.92% of reference counter-first fights and 100% of both starter review sets. In #32, 2,948 had no warning and another 1,660 had no affordable response. In the review, the middle 80% of first-set counter-first fights lasted about 16.68–31.97 seconds. Medians were 22.24 and 23.63 seconds across the two sets.
2. **One prompted success may disguise poor learning.** Only 3,441/10,000 first-set coached fights under the counter-first rule had two or more affordable windows. The second set gave 3,463. A player who only follows the first prompt wins roughly two in three. Check unassisted use in fight two. Consider offering a replayable practice pause with no extra payout.
3. **Missing cues can punish collectors.** Answering half the chances lost 21.80 percentage points of wins against the comparable release strategy. Elemental-only play fell 40.03 points. Test a longer response window or optional repeat coaching before further damage changes. Never sell relief from a problem created by the controls.
4. **The glowing button could solve the game.** The review’s counter-only rule wins 86.18%. Adding the elemental special adds just 3.99 points. Ask players when they would use their second class skill. Reward a decision beyond reacting to the highlight before investing in a large combat expansion.
5. **Free rerolls may trivialise results.** In the first set, favourable matchups won 99.49% of 1,972 fights, neutral 93.67% of 6,034, and disadvantaged 70.36% of 1,994. A roster picker can do better than these random draws. Keep casual scouting. Use fixed, equal conditions if testing competitive challenges.
6. **Class differences remain.** Counter-first win rates were Brute 90.87%, Guardian 90.66%, Tender 84.05%, Seer 90.52% and Trickster 94.70%. Trickster received multiple affordable responses in 1,674/2,017 fights, Brute in just 157/1,983. Investigate how often a keeper has something meaningful to do, even where overall wins look fine.

**Progression check.** A separate diagnostic used 200 draws for each of 25 element/class combinations, 5,000 fights per row per strategy. Common level-15 counter-first wins rose from 90.82% without lessons to 94.58% with the signature. Element-only wins went from 34.58% to 63.60%. Mastered legendary fighters won 91.78% counter-first, but 221/5,000 had no warning and only 4,513/5,000 had an affordable one. Median duration fell to 16.68 seconds. Keep starter guarantees scoped to the tested starter cases. Check fast finishes, maxed hybrids, extra traits and newly mastered creatures before extending that promise.

**Method and limitations.** `verify.mjs` cycles Ember, Grove and Tide. Mulberry32 draws successive fighter and rival seeds. Active #32 rules add four taps to basics unless otherwise labelled. The sandbox removes bar taps. Half and 75% use seeded omissions, without modelling real human delay. Counters take priority when affordable and indicated. Other class moves are omitted. Replay checks compare winner and player HP for 200 counter-first fights per run. Duration uses simulated actions plus one extra beat per warning, excluding teaching waits, device rendering and result time. `progression.mjs` uses a separate seed, synthetic levels, lesson ranks, rarity and base bodies. Its “hold” rule waits for the first answer before spending on element specials. These are engine experiments. They cannot tell us what people enjoy, how long they return or what they will spend.

## 6. Keep test features out of production

**Persistence is the highest-risk change.** At the handover snapshot, the repository recorded schema 13 live and schema 15 in #32. Recheck the live floor before acting. If #32 has shipped, fix forward from schema 15. The sandbox uses `mft_offline_review_20261222` and a separate local log. It adds data while retaining a prototype version number. Preserve the real save key, the append-only lineage ledger and all existing grants. Any production save changes need Eugene’s sign-off, the next available schema, a forward migration and a migration test per ADR 0004.

| Review-code risk | Production work and proof |
|---|---|
| New fields include creature `favourite`, `S.target`, `S.battle.coached` and additional active fight data. The simulated store uses `S.reviewShop`. | Define defaults and sanitise invalid values. Keep test wallet, local log and all sandbox keys out of production. Prove v13 and v15 fixtures, pending fusion, active fight, backup restore, full storage, newer-version refusal and repeated reload with the real service worker. |
| The review credits 10 essence per held ×5 charge at boot and zeroes inventory. Existing code still defines charges, ad rewards and boost-related functions. | Decide compensation before retirement. Trace earned and bought inventory, in-flight boosts, cross-tab and cloud restore. Make any approved compensation idempotent. Retire purchase, ad reward, Help, tutorial, storage and stale displays together. |
| `beginSpar` accepts a rival and `finishSpar` replays against stored data. The review checks mismatch after settlement. The UI may clear a queued skill before the warning. | Preserve deterministic simulation in ADR 0009. Seal and validate inputs, derive rewards once from authoritative replay, cover stale callbacks, pause, burn, leave, replay and level-up. Record actual response outcomes and lost input. New competitive features cannot trust a local result. |
| Inline constants, global callbacks, direct event writes, dynamic imports and lazy assets are mixed in review-only code. | Move tuning into `CONFIG`, state into `state.js` and presentation into UI modules. Keep `fusion.js` synchronous. Replace `??=` and `replaceAll`, check canvas support such as `roundRect`, and test the project’s browser floor. The sandbox’s test logger must never interrupt a transaction if storage is unavailable. |
| The sandbox uses a private save key but shares the release save structure. A local file is unsuitable for live transfer. | Test the real release’s optional import, backup and transfer paths. Reject test-only balances and records. Keep sandbox files separate from any real save, account or cloud synchronisation. |
| The portable file has a restrictive network policy, local images, no service worker, simulated checkout, stub ads and no production telemetry. | Port source selectively. Restore normal asset loading, high-resolution previews, lazy providers, accessibility, sound settings, offline cache, build hashes, portal variants and the release’s CSP. Never upload the review HTML into `dist/`. |

**Existing release findings.** Read `_reports/2026-12-22-release-audit.md`. Its whole-release check reported 290 passes on 9865ff4 plus five picture tests. PR #32 reports 293 passes on 60e88ac. Neither result tests this new Ring as shipped code. The existing fixes cover moved-clock offline earnings, hatch reachability, hidden-tab helix work, escaping imported text and duplicate lesson taps. Preserve their tests. The report still lists full-slot restore removing two backups, errors on damaged saves, import-field coverage before accounts, outdated economy notes, sideways Collect obstruction and an ad over 120 seconds potentially resuming gameplay underneath. Recheck those against the current head and prioritise restore safety and ad pause before exposing those flows.

**Release procedure.** For an actual port, read `CLAUDE.md`, `README.md`, `REVIEW.md`, `NOTES.md`, `GLOSSARY.md`, `CODING_STANDARDS.md` and ADRs 0003, 0004, 0009, 0011–0014, 0017, 0018 and 0020. Follow the existing `bash tools/check.sh`, release-only pictures, portal checks and preview-header preflight on an authorised preview. Use a real Android phone and iPhone for touch latency, audio, landscape, background resume, slow art and long sessions. The review used Chromium emulation at 360×640, 390×844 and 1366×900, plus the supplied matchup at 550×746. Physical phones, production provider settings, live payments and production restore were not verified.

## 7. Revenue and growth

**At least one viable revenue route is needed.** The release includes payment and ad plumbing. The reviewed site config has accounts and payment activation off, Stripe test mode, a blank web ad client and web test mode. The separate CrazyGames and itch builds have different provider rules. No transaction demand, ad completion rate or real revenue has been observed here.

**Suggested order**

1. **Choose the launch channel.** Test the optional +10 essence reward where the provider is approved. Keep it player-initiated with the existing three-per-day limit. Do not interrupt onboarding, a reveal, a rematch, a loss or an active fight. Keep forced breaks off for the first measurement period. The existing release has interstitial hooks, including the path to another fight. Remove or gate those deliberately if adopting this plan.
2. **Test one clear item.** Keeper’s welcome simulates A$4.99 once for 200 essence and two relics. It has the base essence cost of 40 starter fusions, subject to other costs, traits and progression. Two relics can buy two Radiant eggs after 15 fusions. It could shorten the very chase that keeps players returning. Compare a smaller fixed bundle if progression compresses.
3. **Resolve the catalogue difference first.** `netlify/lib/catalogue.mjs` reserves `starter` and `lantern-night` off sale until the founder banner and theme exist. The sandbox welcome offer grants no banner. Keep those holds in place. Either deliver and test the entitlement, or obtain approval for a separately defined offer. Verify which site owns checkout before changing the catalogue. Never run two independent grants for one purchase.
4. **Validate the purchase path before accepting money.** Follow ADRs 0017 and 0018. Use server-defined prices, verified paid events, claims that can be retried and exactly-once grants. Test cancel, duplicate callback, lost reply, expiry, simultaneous open checkouts, wallet save failure, cross-device restore, full refund, dispute and account switching. The documented A$100 monthly limit includes open sessions. The local Sydney-month counter cannot enforce it.
5. **Keep the earning path visible.** Show free discovery, dailies, allowance refills, bonus wins and milestone grants. Keep the same combat opportunity and disclosed odds for everyone. After the first test, consider earned or paid cosmetics, matching card frames, a Keeper banner and Lantern Night with its earned route at 60 species. Do not sell an undrawn item or charge twice for an existing entitlement.

| Prototype / catalogue item | AUD | Contents or state |
|---|---:|---|
| Pouch / Satchel / Chest | 2.99 / 9.99 / 19.99 | 100 / 400 / 1,000 essence |
| Relic trio / hoard | 7.99 / 19.99 | 3 / 8 relics |
| Welcome simulation | 4.99 | 200 essence and 2 relics once. Review only. |
| Lantern Night | 3.99 | Held. Excluded from the six sandbox offers. |

All prices are proposals. Recalculate against the actual allowances in `js/config.js` and `limits.js`. Older economy documents describe superseded rates. Essence can buy coins or become relics. Coins buy eggs. One relic buys a random Radiant egg at the gate, with 70% rare, 25% epic and 5% legendary. The Australian [classification FAQ](https://www.classification.gov.au/sites/default/files/documents/game-guidelines-for-gambling-like-content-faq.pdf) addresses indirect paid routes to chance rewards even with earnable currencies. Preserve Eugene’s M decision and verify applicable classification, platform, purchase disclosure, consent and audience requirements before activation. Never imply official approval from this assessment.

**Why test both revenue models?** [AppsFlyer’s monetisation report](https://www.appsflyer.com/company/newsroom/pr/app-monetization-report/) found a hybrid advantage on Android mid-core and a purchase-only advantage on iOS mid-core. These are different populations from MFT’s browser players. Compare packs alone with packs plus a voluntary reward in MFT. The three-second placeholder tests navigation only. For the live integration use `js/ads.js`, ADR 0020 and the existing ad test doubles. Handle no consent, no fill, dismissal, interruption, clock rollback, audio restoration and duplicate callbacks. Never configure a live ID in a review.

**Proposed operating goals, subject to actual data**

| Question | Measure and decision |
|---|---|
| Does the game earn a return? | Exact-day D1 / D7 / D30 targets of 30% / 8% / 2%. Use new-player cohorts old enough for each day. [GameAnalytics 2026](https://www.gameanalytics.com/reports/2026-mobile-pc-gaming-benchmarks) reports 2025 mobile medians near 22%, under 4% and around 0.7–0.8%. Browser collectors may differ. |
| Does the audience expand? | Aim for +10% monthly active players in each of three consecutive complete calendar months. Use unique players with meaningful play and a consistent time zone. Split retained, new and reactivated. Compare cohorts by platform, source, region and paid spend. No matched early-stage web growth benchmark was established. Retention medians cannot establish above-industry MAU growth. |
| Does acquisition pay? | Count new players needed as target MAU less retained and reactivated, floored at zero. At 10,000 last month, 60% retained and 500 reactivated, reaching 11,000 requires 4,500 new. Distinguish unpaid referrals from purchased traffic. |
| Does the game pay for its upkeep? | Track net receipts per eligible player at 7, 30 and 90 days, including zero spenders. Deduct fees, refunds, applicable taxes, variable delivery costs, acquisition spend, support, hosting and creator time without double-counting. Compare cohort contribution before acquisition to acquisition cost over the same horizon. |

Illustration only. At 4,500 eligible new players and 2% conversion, 90 welcome sales at A$4.99 give A$449.10 gross. With an assumed 15% deduction, 10,000 completed paid impressions at A$8 net per thousand, no other revenue and A$500 operating costs, the shortfall is about A$38.26 before any paid acquisition. Breaking even needs 100 sales, roughly 2.22% of those new players. A one-time pack must be modelled against fresh eligible players. Every assumption here is editable in the earlier offline playtest calculator.

**Data quality.** The local log counts browser launches, UTC days and the latest 500 timestamped events, plus daily totals. Events include tour completion or skip, hatch close, guided and voluntary fusion starts, reveal, auto-placement, Keeper hires, suggestions, pinned and found goals, locks, card exports, Ring starts, warnings, affordability, guided and other answers, results, rematch clicks, shop visits, test checkout and reward demo. Test spend is fictional. There is no production funnel. A visit is not a unique person. Closing a hatch is not proof of understanding. A rematch click is not a completed second fight.

For a separately approved player test, distinguish prompted and voluntary actions, first-time and returning keepers, and eligible versus unavailable offers. Define events for first playable screen, meaningful action, abandoned fights, first unassisted answer, completed rematch, order fulfilled and refund. Exclude QA, internal traffic and test payments. Use minimal consent-appropriate data. Do not transmit saves, names, card images or payment details into analytics. Report denominators, confidence intervals and acquisition mix. Do not declare a winner from a handful of players.

## 8. Development roadmap after launch

The windows below are proposed sequencing. Use observed player behaviour to decide scope. The League is the one feature Eugene explicitly placed four to six months out.

| Window | Player question | Smallest useful release or experiment | Decision |
|---|---|---|---|
| Before broad release | Can I find a goal and keep a favourite safe? | Observe 8–12 unfamiliar players with the two builds split between them. Let them start cold. Ask which species they want, what fusion costs and why they won. Check touch, sound, saving and offline recovery across devices. | Treat these as usability observations. Fix irreversible mistakes and blocked interactions first. |
| First two weeks | Do I return on my own? | Validate the acquisition and activity denominators. Track the first voluntary fusion, pin to discovery, first hire, first unassisted response, first loss and day-one return. Offer a replayable practice prompt. | Prioritise the largest evidenced loss of players. Keep the shop and acquisition source stable during the Ring comparison. |
| Weeks 3–4 | Is another spar worth my time? | Randomly assign comparable new players to current or revised Ring. Count second completed fights within ten minutes of the first result, divided by first finishers. Also count two completions per entrant to catch early exits. | Prefer the variant that improves voluntary replay without harming completion, voluntary fusion or next-day return. Predefine a worthwhile improvement and size the test from the baseline. Track losses separately. |
| Month 2 | Can I bring a favourite back for a different challenge? | Trial one fixed daily opponent per element, an optional forgiving practice mode and one harder AI pattern. Show one actionable loss tip, such as holding energy for Bulwark. Let players change fighter freely. | Keep the daily rival if subsequent-day return and roster variety improve. Avoid gating the normal collection behind combat. |
| Month 3 | Does training change how I play? | Trial a short sequence of named AI rivals, three to five encounters, using existing art and moves. Teach resistances, interruption and spending after a counter. Award a visible mastery mark or frame. Test a limited seasonal collection goal separately. | Check whether trained creatures, mixed classes and the second class move see use. If one button dominates or one class is consistently avoided, fix that before adding modes. |
| Months 4–6 | Is there demand for a Monster League? | Start with a seeded solo ladder and deterministic rival teams. Give every keeper a fair attempt, a clear ruleset and cosmetic recognition. Keep ranked rewards independent of spending. Consider a two-creature tag format only after the solo ladder works. | Proceed if players replay across weeks even after bonus wins run out, and the mode supports collection without displacing it. Defer if replay is mostly reward farming. |
| Beyond month 6 | Is social competition worth the operating cost? | Consider opt-in asynchronous challenges with versioned team snapshots, shared seeds and validated settlement. Assess 2v2 or 3v3, ally effects and spectator replays separately. | Require a new architecture decision for network play, fairness, abuse handling, privacy, moderation and operating cost. Live PvP and guild systems have no launch dependency. |

**Sparring’s long-term role.** Let the Book show a missing family, fusion create a candidate, the Island raise it, a trainer change its tactical options, and the Ring give it a story worth keeping. A close loss should lead to a clear choice between changing tactics, switching creatures and training. A collector must still be able to enjoy the rest of MFT without mastering combat.

**Growth experiments.** First, let a keeper save the card of a rare discovery. Only after attribution and privacy review, test a voluntary share flow with a clean game landing page. Count referred players who hatch and return. Compare that against a rotating family spotlight in the Bestiary. If traffic grows but the next cohort retains worse or costs more than it contributes, investigate traffic quality before scaling.

## 9. What Claude should return to Eugene

1. A separate go, conditional go or hold for #32, the Ring port and activating real monetisation. Name the smallest scope that could safely launch.
2. A ranked list of reproducible issues, with the exact version affected, evidence, consequence for a player, recommended fix and regression test. Separate release defects from prototype shortcuts, hypotheses and design preferences.
3. An assessment of whether the Ring teaches an unassisted counter, rewards decisions beyond a flashing button, preserves all five class identities and gives a fair rematch. Challenge the simulation assumptions. Identify which changes need human testing.
4. A selective port order with rough effort, one-way risks and any decisions reserved for Eugene. Include schema handling, old ×5 charges, ad inventory, the real checkout owner, permitted offers and testing on physical phones.
5. A short list of ideas to explicitly defer. Give a reason to revisit or drop the League at months 4–6. Finish with the three most important things Eugene should personally play or decide.

**Done** — Review snapshot, exact offline rebuild, changed modules, comparison tests, UI smoke test, progression diagnostic, growth and monetisation plan. The branch leaves release code and its generated distribution intact.

**Blocked or unproven** — Human replay, actual cohort growth, spending, retention, physical device performance and live provider behaviour. The existing release suite exercises the reference game. The dedicated review checks exercise the experiment.

**Needs Eugene** — Approval for a production port, any schema migration or credit conversion, real pricing, provider activation and eventual release. A second reviewer can start independently now.

**Playbook** — Keep a reproducible, offline prototype separate from the shipping bundle. Store the source differences, pinned input and output hashes and the player-facing decision the experiment is meant to test. No production deployment is part of this handover.
