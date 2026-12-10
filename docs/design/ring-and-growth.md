# Ring and growth: design (brief 052)

**Status:** builds A (levels, PR #23) and B (tap energy, charges, feeding, PR #24) are live; build C and the clock guard are not built. Written 2026-12-07 (overnight queue) as a proposal. Decisions for Eugene are in report `_reports/2026-12-07-073-ring-and-growth-design.md` (E1 to E7); this file is the reasoning and the numbers behind them.

**In one paragraph.** A creature gets its **species** from a fusion or an egg, as today. From then on it climbs two ladders. **Levels 1 to 15** come from XP, earned mostly by sparring; the level sets its growth stage (baby 1-5, kid 6-10, teen 11-15) and makes it a little stronger. **Rarity** still comes from the fusion dice, and on top of that, feeding a **duplicate of the same species** into a creature moves it one rarity step up, as far as legendary (mythic stays a fusion-only prize). The tap-to-fill energy bar, five element trainers, a store in every habitat and a shared XP pool hang off those two ladders. Today's "T3" stays in the game as **fusion depth** (it drives fusion cost and time) but leaves the creature cards. One save change (schema 11) carries all of it.

Evidence is cited as `file:line` against branch `chore/after-046` at `ebb5757`.

---

## 1. How it works today

**Tier = fusion depth.** A child's tier is the higher parent's tier + 1, capped at `CONFIG.fusion.maxTier` 12 (`js/fusion.js:188`, `js/config.js:28`). Eggs and starters are tier 1 (`js/creature.js:119`). Tier drives:
- fusion cost: 50 coins + 60 per combined tier above 2, 5 essence + 4 per combined tier (`js/fusion.js:36-44`, `js/config.js:17-20`);
- fusion time: 6 s + 4 s per combined tier, cap 90 s (`js/fusion.js:47-51`, `js/config.js:21-23`);
- the fusion stop: tier-12 creatures can't be fused (`js/fusion.js:55`);
- child stats: +6% per child tier (`js/fusion.js:214`, `js/config.js:26`);
- the body-type tie-break after rarity (`js/fusion.js:73-78`);
- sell value: +25 coins per tier above 1 (`js/economy.js:164-166`, `js/config.js:94`);
- Ring win coins: 25 + 10 per tier above 1 (`js/sparring.js:24-26`, `js/config.js:293-294`);
- the rival's tier (`js/battle.js:124`);
- the **growth-stage picture**: tiers 1-3 baby, 4-6 kid, 7+ teen (`js/art.js:41-45`, `STAGE_TIERS` `js/config.js:429-435`, which says "the game has no creature level").
Cards show it as "T3" (`js/ui.js:454`, `js/ui_battle.js:50`, `js/ui_lineage.js:43`) and "Tier 3" elsewhere (`js/ui.js:559`, `js/ui_den.js:167,202`, `js/ui_hatch.js:63`, `js/ui_share.js:51`, `js/ui_collection.js:223`). Tier travels in share strings (`js/share.js:52,116`). Gen (1 + the higher parent's Gen, `js/lineage.js:59-64`) is almost the same number, but it is worked out from the ledger and isn't capped.

**Rarity** has six steps, common to mythic (`js/config.js:157`). Eggs hatch common 75 / uncommon 25 only (`js/config.js:168-172`), shifted toward uncommon by Seers on exhibit (`js/shop.js:34-42`). Radiant eggs (1 relic, after 15 fusions) give rare 70 / epic 25 / legendary 5 (`js/config.js:225-227`, `js/shop.js:56-73`). Fusion starts from the higher parent's rarity and rolls one die: +2 at 4%, +1 at 20%, −1 at 10%, plus upgrade bonuses from Prism Heart, Seers and volatile pairs (`js/fusion.js:139-155`, `js/config.js:159-161`). The preview and the roll read the same `fusionOdds()` (`js/fusion.js:108`, `:205-208`). **The fusion dice are frozen**: the 9 → 10 save step replays old fusions with today's `computeChild()` (`js/fusion.js:15-18`, ADR 0013 "Frozen").

Rarity sets almost everything a creature is worth: base revenue 1 to 110 coins/s (`js/config.js:56-58`), upkeep 0 to 45 coins/s (`js/config.js:65-67`), sell value 30 to 10,000 (`js/config.js:91-93`), base stats +8 per step (`js/creature.js:111`, `js/config.js:104`) and trait counts (`js/config.js:115-118`; legendary+ always carries a burden).

**Traits** are rolled from the creature's seed and rarity (`js/traits.js:61-70`): boons and burdens change revenue, upkeep, happiness and fusion (`js/traits.js:89-126`), and become Ring passives (`js/battle.js:64-79`, `js/config.js:299-310`).

**The Sparring Ring.** `beginSpar()` stores a seed; the fighter earns nothing while it fights (`js/sparring.js:40-47`, `js/economy.js:120-122,240`). The rival copies the fighter's rarity, tier and stats × 0.88 ± 10% with a random species (`js/battle.js:114-132`, `js/config.js:286-287`). Each creature has 4 moves: its element's builder and special and its class's two specials (`js/battle.js:27-30`, `js/config.js:315-353`). Builders fire on their own and add 25 energy, more with charm, capped ×2 (`js/battle.js:86-89`, `js/config.js:277-278,331-335`); the keeper taps a special to fire it on the next action (`js/battle.js:244-247`, `js/ui_battle.js:132-137`). One action every 750 ms, at most 80 actions (`js/config.js:285,290`). Settling re-runs the fight from the seed + taps and pays once (`js/sparring.js:54-78`, ADR 0009). A win pays coins + 3 essence for the first 5 wins a day; losing costs nothing (`js/config.js:292-297`). The day is the phone's local date (`js/objectives.js:25-28`, `js/sparring.js:19`). The W/L record lives in `S.battle` (`js/state.js:57-65`).

**Economy.** Revenue = rarity base × power/100 × class × happiness^1.3 × habitat quality × themed ×1.25 × sanctuary ×0.5 for exotics × own traits × auras (`js/economy.js:238-254`, `js/creature.js:135-138`). Upkeep is charged everywhere except Meadow sanctuaries (`js/economy.js:258-261`). Revenue pools up to 1 hour (`js/economy.js:312-317`, `js/config.js:80`); offline progress counts at most 2 hours (`js/economy.js:333-343`, `js/config.js:81`). A manual collect adds 1 essence (`js/economy.js:320-330`). Selling pays the sell value and is refused at or below 2 owned creatures (`js/economy.js:168-180`, ADR 0008).

**Currencies.** Coins: revenue, Ring wins, dailies (200 each, `js/objectives.js:60-66`), selling, 15 per essence sold (`js/shop.js:77-82`), the tutorial gift of 800 (`js/state.js:122-127`). Essence: start 20, collects, 5 per new species (`js/fusion.js:326-327`), dailies 10, Ring wins 3, 40 per relic broken (`js/shop.js:90-95`). Relics: only milestones, 1 a step (`js/objectives.js:97-104`, `js/config.js:256-261`), or 120 essence each (`js/shop.js:97-101`).

**Shops.** Eggs at 100 coins ×1.15 per egg ever bought, +50% to pick the element, free under the mercy rule (`js/shop.js:17-22`, `js/config.js:210-216`); radiant eggs; exchange; three one-time staff hires gated by counters (`js/shop.js:112-149`, `js/config.js:228-239`). Habitat upgrades (`js/economy.js:71-81`), decorations (`:97-102`), re-biome (`:84-95`), new habitats (`:54-69`).

**Milestones.** Five ladders on lifetime counters and the Dex size (`js/objectives.js:70-95`); discovery steps are pinned to schema 10 (`js/save.js:17-18,145-162`).

**Art for stages.** All 125 base species have a baby, a kid and a teen picture, all approved: 375 of the 625 keys in `js/art_creatures.js`. Each of the 250 hybrid species has **one** picture with no stage (`hybrid_<pair>_<cls>_<element>`, `js/art.js:81-85`); a hybrid shows that picture at every tier.

---

## 2. The two ladders

### 2a. Rarity: five tiers climbed by duplicates

Eugene's call: "if you get the same monster again it contributes to the tier class going from common to uncommon etc." The game has six rarities, not five (`js/config.js:157`). Proposal: **duplicates climb the five steps from common to legendary; mythic stays a fusion-only prize.** That gives the "5 tiers" players know and keeps a reason to fuse at the top.

| Question | Proposal | Why |
|---|---|---|
| Does fusion still roll rarity? | **Yes, unchanged.** | The fusion dice are frozen for the 9 → 10 replay (`js/fusion.js:15-18`, ADR 0013). Fusion is the rarity engine and the reason eggs stay common/uncommon (`js/config.js:168-172`). Duplicates are a second, slower road, not a replacement. |
| Used up or only counted? | **Used up ("fed in").** The duplicate is consumed; its XP pays 25% into the XP pool. | Counting without consuming means every egg of a species upgrades the others for free: that is a loop. Consuming makes it a roster choice like fusion. |
| Per creature or per species? | **Per creature.** | Per species would change the rarity of every owned creature of that species at once: upkeep (`js/config.js:65-67`), traits and fusion floors would all jump without the keeper choosing. |
| What is "the same monster"? | The same **species key** (`speciesSignature()`, `js/creature.js:84-86`): base or hybrid. | One rule for both; the Dex already uses it. |
| How many per step? | common→uncommon 2, uncommon→rare 3, rare→epic 4, epic→legendary 5 (one creature each, any level). The fed creature may not be rarer than the target. | See the sell check below. 14 duplicates from common to legendary. |
| What does a step do? | `rarity` +1; each stat +8 (the egg step, `js/config.js:104`); traits re-rolled from the same seed at the new rarity (`js/traits.js:61-70`), so legendary still gets its burden; the Dex best specimen updates, no discovery bounty. | Keeps one rule for "what a rare is". Re-rolling from the seed is deterministic and the first boon stays the same (the boon draws come first). |
| Selling duplicates for coins | Unchanged: sell at `sellValue()`. Feeding pays no coins. | |
| Why it can't bring back the free-egg sell loop | Feeding is refused at or below the sell floor (owned ≤ `mercyMinCreatures`, `js/economy.js:172-175`), exactly like selling, so a keeper can't feed down to one creature to make eggs free again (`js/shop.js:18`). And the coins never pay, because of the **egg price** (Eugene's E1 b, review 090, brief 070). A copy only has to be not rarer than the target, so 14 commons (420 coins sold) climb a common to legendary (3,200 sold): the copies' sell value is not the guard. The guard is where copies come from: eggs, at 100 coins, +15% for every egg ever bought, and an element pick (+50%) is the only aim a keeper has. Even at the impossible best case (the target and its 14 copies are the first 15 eggs ever bought, no element pick, every egg the wanted species) the eggs cost 100 + 115 + 132 + … + 708 = **4,758 coins**, more than the legendary's 3,200 plus the 14 commons' 420 (3,620). With real luck it's far worse: with an element pick about 1 egg in 25 is the wanted species (5 bodies × 5 classes), and each costs 1.5×. Fusion stays the rarity engine. (Tested by `brief 070: feeding`, from `CONFIG`.) |

Warning in the feed dialog: the new rarity's upkeep (an uncommon bills 0.25/s, a legendary 14/s outside a Meadow).

### 2b. Levels 1 to 15

**Stage bands.** The notes say 1-5, 5-10, 10-15, which overlap. Proposal: **baby 1-5, kid 6-10, teen 11-15**, five levels each, so the "evolution" happens on reaching 6 and 11 (`growth.stageMinLevel`). Alternative in E5.

**XP curve.** XP to the next level = round(40 × 1.25^(level − 1)):

| Level | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| To next | 40 | 50 | 63 | 78 | 98 | 122 | 153 | 191 | 238 | 298 | 373 | 466 | 582 | 728 |
| Total to reach next | 40 | 90 | 153 | 231 | **329 (kid)** | 451 | 604 | 795 | 1,033 | **1,331 (teen)** | 1,704 | 2,170 | 2,752 | **3,480 (max)** |

**XP sources.**
- **Sparring:** a win gives 30 XP, a loss 12 (taking part counts; walking away gives nothing, as today `js/sparring.js:81-83`). Full XP for the keeper's first **15 fights a day** (all creatures together); after that fights are for fun, like paid wins after 5 today. 15 fights is about 8 minutes at 750 ms an action.
- **The XP pool** (section 6): spend it on any creature, but it can't take a creature across a stage line: the last level into kid and into teen is always earned in the Ring. This keeps Eugene's rule, "to unlock kids and teens you level them up through sparring".
- **Items:** the Training Ground fixture (+25% fight XP for its residents).
- At level 15, fight XP goes to the pool.

So a favourite with ~70% wins reaches kid on day 1, teen about day 4, and 15 about day 10; the pool shortens the levels inside a stage.

**What a level does.** A growth multiplier on stats where they are *read*, not stored: × (1 + 0.03 × (level − 1)), so ×1.42 at level 15.
- Revenue (power) and happiness (charm) read it, so a teen earns up to +42%. Upkeep keeps reading the stored vitality (no double effect).
- The Ring reads it for HP, damage, energy and crit. The rival copies the fighter's grown stats × 0.88 (`js/battle.js:116-117`) and its level, so the fight stays fair; the payoff of growth is the stage, revenue, skill slots and the stage card, not an easier Ring.
- **Fusion reads the stored stats** (`js/fusion.js:211-220` unchanged), so growth never compounds through generations.

**Fused and hatched creatures start at level 1, as babies** ("the monsters fuse or hatch from eggs and to unlock kids and teens you level them up"). So that sparring isn't thrown away, 25% of the parents' lifetime XP goes to the XP pool when the child resolves. Alternatives in E3.

### 2c. What today's "T3" becomes

| Option | Card shows | Tier | Notes |
|---|---|---|---|
| **A (recommended)** | "Lv 7 · rare" | Stays as data and keeps every job it has today except the picture: shown as **"Fusion depth 3"** in the creature window, the den and the lineage tree. | Two numbers on a card, one of them a word. No fusion rule changes, so the frozen dice are safe. |
| B | "Lv 7 · T3 · rare" | Unchanged. | Three numbers: what Eugene wants to avoid. |
| C | "Lv 7 · rare" | Removed; level takes over cost, time and the tie-break. | Changes `fusionOdds()` (the type tie-break reads tier, `js/fusion.js:76`), so it breaks the frozen replay; fusing a leveled creature would cost more. Not recommended. |

With A, `STAGE_TIERS` (`js/config.js:432-435`) is used only by the migration, and `stageOf()` (`js/art.js:42-45`) reads the level.

---

## 3. Existing creatures and saves

**Starting level** (nobody's teen turns back into a baby): the level that gives the picture they show today.

| Today's tier | Stage today (`js/art.js:42-45`) | Level after v11 |
|---|---|---|
| 1-3 | baby | 1 |
| 4-6 | kid | 6 |
| 7-12 | teen | 11 |

XP 0 into that level. Rarity unchanged. No XP is paid for the levels given (`xpTotal` 0), the same "nothing is paid" rule as ADR 0013.

**Existing creatures keep their stage and get its growth boost from the first v11 load** (Eugene, review 081 E1, 2026-12-08: accepted as a thank-you to existing players). The level multiplier (2b) reads given levels like earned ones, so a migrated kid earns about +17% coins/sec and a teen about +34% straight away, with a little more happiness from charm and bigger Ring stats; nothing (XP, relics, refund) is paid for those levels. Pinned by the brief 062 test in `tests/run.mjs`. The table is frozen into `save.js` like `DISCOVERY_STEPS_V9` (`js/save.js:17-18`), not read from `STAGE_TIERS`, so a later change to `STAGE_TIERS` can't change old migrations.

**One save change: schema 11.** Every field for all three build briefs goes in at once, so the later briefs don't bump the schema.

| Where | New field | Default / migrated value |
|---|---|---|
| each creature | `level` (1-15) | from the table above |
| | `xp` (into the current level) | 0 |
| | `xpTotal` (lifetime XP, for the fusion and feed refund) | 0 |
| | `copies` (duplicates fed toward the next rarity step) | 0 |
| | `skills` (learned move ids, up to 2) | `[]` |
| each habitat | `fixture` (null or a fixture key) | null |
| `S.xpPool` | XP in the pool | 0 |
| `S.items` | `{ tapX3, tapX5, tapX10 }` charge counts | 0 each |
| `S.battle` | `xpFights` (full-XP fights today; reset with `dailyWins`) | 0 |
| `S.battle.active` | `boost` (tap multiplier and fixture effects sealed when the fight starts) | none (an active fight at migration keeps none) |
| `S.discovered[key]` | `bestLevel` (drives the Dex stage cards) | the table above applied to the entry's best-specimen tier, raised by any owned creature of that species |
| `S.counters` | `levelUps`, `feeds`, `skillsLearned`, `xpEarned` | 0 |
| `S.clock` | `maxSeen` (latest time seen, section 4) | the load time |

**The 10 → 11 step** (`MIGRATIONS[10]`, after `js/save.js:145-162`): fills the creature fields from the table, habitats `fixture: null`, the new top-level fields, `bestLevel` on each Dex entry, then `version = 11`. Pending-fusion parent snapshots and lineage records are **not touched** (append-only, ADR 0004); a snapshot without `level` is drawn at its tier's stage by a display rule. Proposal: add 10 to `BACKUP_BEFORE_STEPS` (`js/save.js:20`) so the save as stored is kept once as `mft_save.backup.<stamp>` (cheap, and the step re-files what the keeper sees on every card).

**What it does to `dexV9`, the Dex and milestones.** `dexV9` is not read or changed (ADR 0013). The Dex keeps its keys and counts and gains `bestLevel`; the discovery count and the discovery milestones don't move (`js/save.js:145-162` stays). One new milestone ladder, "Creatures raised to teen" 1, 5, 15, 40 (`counters`-based, +4 relics lifetime), starts at 0 after migration, so migrated teens don't pay relics (their levels were given, not earned).

**Share strings** stay MFT2 with no new fields (`js/share.js`); an import shows the stage its tier gives. A later brief can add `level`.

**One-way door: needs Eugene's sign-off (E1).** Two risks to close first:
- **Review 067 F6** (still open, CLAUDE.md): an old page left open overwrites a newer save. A v10 tab saving over a v11 save would drop levels and XP, and the next load would migrate again from tiers. Fix F6 in or before the v11 brief.
- **Rollback floor** moves to the v11 release, the same way PR #21 did.

---

## 4. Tap energy

Eugene's note: "an energy bar you tap to fill, with store items adding tap multipliers ×3, ×5, ×10". The bar is the Ring's existing energy bar (0-100, `js/config.js:275`).

- **Builders give less on their own**: 25 → 10 energy each (`CONFIG.battle.moves.*.gain`), so tapping matters.
- **Tap the bar**: each tap during the fighter's action adds `tapEnergy` 4 energy × the multiplier. Only the first `tapsPerActionCap` 4 taps of an action count, and taps add at most `tapEnergyCapPerAction` 25 energy an action (brief 070, report 089 E1: was 40, which let a charged keeper win 95%; at 25 it's 74% against 63% without a charge).
- So per action: idle 10; tapping 4 times 26 (today's 25); ×3 needs 3 taps to reach 35 (10 + 25); ×5 2 taps; ×10 1 tap. A multiplier makes the cap quicker to reach and raises what a normal tapper gets; it never goes past 35 an action.
- **Multipliers are charges**, one per fight, chosen before it starts and sealed into the fight (`S.battle.active.boost`): ×3 for 5 essence, ×5 for 12, ×10 for 30. Bought in the Ring corner of the Meadow store (section 6). They are an essence sink: a win pays 3 essence. Permanent multipliers are option B in E6.
- **The rival** keeps the builder gain of 25 it has today and doesn't tap, so a keeper who taps 4 times is where they are now, and charges give an edge.
- **Replay (ADR 0009).** Tap counts are recorded per fighter action next to the specials (`b.taps`, `js/battle.js:245`), e.g. `charge: { 3: 4, 4: 2 }`, and `finishSpar()` re-simulates with them; the multiplier comes from the sealed boost, never from what the UI showed. `battle.js` stays pure.
- **Auto-clickers.** Only 4 taps an action count, and 4 taps in 750 ms is something a person can do, so a clicker gets nothing a keen player can't. Fight XP stops after 15 full fights a day and coins after 5 wins, so even a script settling fights in a loop gets one day's capped amount.
- **A moved clock.** Charges have no timer. The day counters (paid wins, full-XP fights, dailies) use the local date (`js/objectives.js:25-28`); moving the clock forward already resets paid wins and dailies today. Proposal: keep `S.clock.maxSeen`; if the clock reads more than 10 minutes before it, don't start a new day and don't count offline time. A forward jump can't be caught offline, but it gets at most one day's caps and 2 hours of offline income per jump (`js/config.js:81`). This is a known limit, not new.
- **Taps count on basic turns only; button order 1-2-3-4** (Eugene, 9 Dec, option A; brief 069): the basic move stays automatic, the fight shows 1 basic, 2-3 the class's moves, 4 the element special, and bar taps add energy only on actions where the basic move fires.
- **Cinder's Ring tour** explains energy as filling by itself (`js/ui_tutorial.js:246`); its words change in brief B.

---

## 5. Trainers

Five trainers, one per element. **A skill is a learned move**: the trainer of an element teaches that element's special (Flare Burst, Rockslide, Hailstorm, Undertow, Bramble Wall, `js/config.js:315-321,337-341`). This uses the moves the battle code already has (`js/battle.js:27-30`); traits stay rolled from the seed.

- **Where.** A trainer runs the store of the habitat of its element (section 6): own an Ember habitat to meet the Ember trainer. No trainer for the Meadow.
- **Slots.** One skill slot at kid (level 6), a second at teen (level 11): `movesOf()` gives 5 or 6 moves, and the Ring shows 4 or 5 special buttons (to check at 390px in the build brief).
- **Limits.** A creature can't learn its own element's special (it has it). No duplicates. Re-learning a slot replaces it, at the same cost.
- **Cost.** 300 coins × (rarity step + 1) + 20 essence; a legendary costs 1,500 coins + 20 essence.
- **The rival** gets a seeded random skill per unlocked slot at its level, so the fight stays fair.
- **Saved** in `creature.skills` (v11). Off-element specials hit with the creature's own element for the ×1.3 / ×0.8 matchup (`js/battle.js:102-106`).
- **Needs Eugene:** five trainer characters (names, look), like Cinder. Portraits are art work for the art pipeline, outside the build briefs.

---

## 6. Habitat stores and the XP pool

**One store per habitat**, opened from the habitat card. Every store sells the same four **fixtures**; an elemental store also has its trainer, and the Meadow store sells the tap charges.

A habitat has **one fixture slot** (besides its 5 decorations). Fixtures cost 500 coins + 250 per habitat level, and a fixture can be swapped (the old one isn't refunded).

| Fixture | Boost | Who | Where it enters the numbers |
|---|---|---|---|
| Ritual Brazier | fusion: −15% coins and essence | a fusion where either parent lives here | `fusionCost()` (`js/fusion.js:36-44`), a cost multiplier next to Fertile. **Never the dice**: fusion odds are frozen (ADR 0013), and a boost read from `S` inside `fusionOdds()` would change the 9 → 10 replay. |
| Market Stall | production: +15% revenue | residents | one more factor in `revenuePerSec()` (`js/economy.js:247-253`) |
| Sparring Post | sparring power: +10% damage | a fighter who lives here | sealed into `S.battle.active.boost` at `beginSpar()`, passed to the simulation like a trait passive (`js/battle.js:64-79`); not given to the rival |
| Training Ground | XP: +25% fight XP; the habitat fills the pool twice as fast | residents | the fight XP payout in `finishSpar()`; the pool fill in the tick |

**No runaway.** One fixture per habitat, so a boost can't stack with itself. Each only touches its own residents, and the biggest, the Market Stall's ×1.15, is the size of today's themed-exhibit bonus (`js/config.js:191`): one more bounded factor, not a growing one. The Brazier lowers cost only. The Sparring Post raises win rate, but coins stop after 5 wins and XP after 15 fights a day.

**The XP pool.** One keeper-wide pool.
- **Fills** by 4 XP an hour per habitat (8 with a Training Ground), in the economy tick, so offline time counts up to the 2-hour cap (`js/economy.js:333-343`). Also: 25% of the parents' XP when a fusion resolves, 25% of a fed duplicate's XP, and fight XP at level 15.
- **Cap** 200 + 40 per habitat (240 with one habitat, 600 with ten). The passive fill stops at the cap; refunds may go over it.
- **Spent** by tapping "Give XP" on a creature: as much as it needs, but it **can't cross a stage line** (it stops 1 XP short of level 6 and of level 11). The step into kid or teen comes from a fight.

---

## 7. The Dex growth-stage cards

A discovered species' window shows three cards: the **baby** picture, and the **kid** and **teen** pictures blacked out (the real art drawn with `filter: brightness(0)`, no new art) with "Level up by sparring to find out". A card unlocks when the species' `bestLevel` reaches 6 or 11, the best level any creature of that species has reached. A level-up updates it, as `registerDiscovery()` updates the best specimen (`js/fusion.js:306-330`).

**Art check.** Every base species has all three stages, all approved: 125 × baby, kid and teen in `js/art_creatures.js` (375 keys, 625 approved in all, 0 provisional). **The 250 hybrid species have one picture each and no stages** (`hybrid_<pair>_<cls>_<element>`, `js/art.js:83`). Gap: 500 hybrid pictures (250 kid + 250 teen) don't exist.

**Fallback (E7, recommended A):** a hybrid shows its one picture at every level, and its Dex window shows that picture once, with three stage chips (baby ✓, kid 🔒, teen 🔒) instead of silhouette cards. A blacked-out copy of the same picture would give away nothing and look broken. Commissioning 500 pictures is option B.

Brief 047's card visuals sit on top of this: its Part B rollout needs the level and stage to exist first.

---

## 8. Economy table after the change

Rates are rough estimates from the formulas, not measured in play. A first-week player: 1-2 Meadow habitats, 4-8 commons and uncommons, a few short sessions a day. A heavy player: 6-10 habitats, rare to legendary creatures in matching biomes, the Auto-Collector, plays daily.

| Currency | Source / sink | First week | Heavy | Flag |
|---|---|---|---|---|
| Coins | + revenue (`js/economy.js:238-254`) | ~3k an hour of play (a Meadow common nets ~0.2/s) | 100-300/s net | Level adds up to +42% (teens): bounded by 15 levels |
| | + Ring wins, 5 a day (`js/sparring.js:24-26`) | ~150/day | ~400-500/day | unchanged |
| | + dailies (`js/objectives.js:60-66`) | 600/day | 600/day | |
| | + selling (`js/economy.js:164-180`) | small | large | feeding pays nothing; floor kept |
| | − eggs, fusion, habitats, upgrades, decorations, re-biome, staff | most of income | most of income | |
| | − upkeep (`js/economy.js:258-261`) | ~0 (Meadow) | large | **can go negative after a rarity step**: feeding a creature in an elemental habitat adds upkeep; the feed dialog says so |
| | − **new:** fixtures (500 + 250/level each), trainer skills (300-1,500 each) | 0-1 fixture | 10 fixtures, ~20 skills | sinks only |
| Essence | + start 20, collects +1, discovery +5, dailies 30/day, Ring 15/day, relic +40 | ~70-110/day | ~60/day (few new species) | |
| | − fusion, relic forge 120, buying coins | | | |
| | − **new:** tap charges 5/12/30 a fight, trainer 20 a skill | optional | ~100-300/day if used every fight | sink; can't go negative (bought up front) |
| Relics | + milestones only, 1 a step (`js/objectives.js:97-104`) | ~1-2/day early | rare | **+4 lifetime** from the new "raised to teen" ladder |
| | − radiant egg 1, staff 3 and 5, break for 40 essence | | | unchanged |
| XP (new) | + fights: 30 a win, 12 a loss, 15 full fights a day | ~150-250/day | ~370-450/day (all 15) | **capped per day per keeper** |
| | + pool fill 4/h per habitat (×2 Training Ground), cap 200 + 40/habitat | ~30-80/day (offline counts only 2 h an absence) | ~200-400/day | can't cross a stage line |
| | + refunds: 25% of fused parents' and fed duplicates' XP | small | moderate | **pays twice?** No: 75% is lost each time, so fusing or feeding can't make XP |
| | − levels (3,480 to reach 15) | | | at 15, fight XP → pool |

**Checked for loops:**
- *Pays twice:* migrated levels pay no XP, no relics (the teen ladder starts at 0) and no refund (`xpTotal` 0). A rarity step updates the Dex best specimen but pays no discovery bounty. A fight's XP is paid in `finishSpar()`, which already settles once (`js/sparring.js:58`).
- *Farmable:* duplicates through free eggs (blocked by the sell floor); XP through fights (daily cap); XP through fuse/feed refunds (75% loss); fixtures can't stack. Tap charges are consumed.
- *Goes negative:* upkeep after a rarity step (warned). Essence and coins are spent only when affordable (`js/state.js:97-103`).

---

## 9. Numbers (proposals only)

| `CONFIG` key | Value | Section |
|---|---|---|
| `growth.maxLevel` | 15 | 2b |
| `growth.stageMinLevel` | `{ kid: 6, teen: 11 }` | 2b |
| `growth.xpBase` | 40 (XP from level 1 to 2) | 2b |
| `growth.xpGrowth` | 1.25 (× per level) | 2b |
| `growth.statPerLevel` | 0.03 (stats × 1 + this × (level − 1), read-time) | 2b |
| `growth.fusionXpRefund` | 0.25 (share of parents' `xpTotal` to the pool) | 2b |
| `growth.feedXpRefund` | 0.25 | 2a |
| `growth.tierLevelFloor` | frozen in `save.js`, not CONFIG: tiers 1-3 → 1, 4-6 → 6, 7+ → 11 | 3 |
| `battle.xp.win` / `battle.xp.loss` | 30 / 12 | 2b |
| `battle.xp.fullFightsPerDay` | 15 | 2b |
| `battle.moves.<builder>.gain` | 10 (was 25) for the fighter; `battle.rivalBuilderGain` 25 | 4 |
| `battle.tap.energy` | 4 | 4 |
| `battle.tap.perActionCap` | 4 taps | 4 |
| `battle.tap.energyCapPerAction` | 25 (brief 070, report 089 E1; was 40) | 4 |
| `battle.tap.multipliers` | `{ tapX3: 3, tapX5: 5, tapX10: 10 }` | 4 |
| `shop.tapCharges` | `{ tapX3: { essence: 5 }, tapX5: { essence: 12 }, tapX10: { essence: 30 } }` | 4 |
| `rarityUp.copiesPerStep` | `{ common: 2, uncommon: 3, rare: 4, epic: 5 }` | 2a |
| `rarityUp.maxRarity` | `'legendary'` | 2a |
| `rarityUp.statPerStep` | reuse `creatures.baseStatPerRarity` (8) | 2a |
| `trainers.slotLevels` | `[6, 11]` | 5 |
| `trainers.coinsPerRarityStep` | 300 (× rarity step + 1) | 5 |
| `trainers.essence` | 20 | 5 |
| `fixtures.costBase` / `fixtures.costPerLevel` | 500 / 250 | 6 |
| `fixtures.ritualBrazier.fusionCostMult` | 0.85 | 6 |
| `fixtures.marketStall.revenueMult` | 1.15 | 6 |
| `fixtures.sparringPost.damageMult` | 1.10 | 6 |
| `fixtures.trainingGround` | `{ fightXpMult: 1.25, poolFillMult: 2 }` | 6 |
| `xpPool.perHabitatPerHour` | 4 | 6 |
| `xpPool.capBase` / `xpPool.capPerHabitat` | 200 / 40 | 6 |
| `objectives.teenMilestones` | `[1, 5, 15, 40]` | 3 |
| `clock.backwardsToleranceSec` | 600 | 4 |
| `save.schemaVersion` | 11 | 3 |

---

## 10. Build plan

Three build briefs, in order. None changes `computeChild()` or `fusionOdds()`.

**Brief A: levels, save v11 and the Dex stage cards.** Highest risk (save).
- First: fix review 067 F6 (an old open page overwrites a newer save), or prove it can't drop v11 fields.
- Schema 11 with **every** field in section 3, the 10 → 11 step, backup, migration tests (frozen v10 fixture, a pending fusion, a creature at each tier band, a newer-version save untouched, a reload changes nothing).
- Level, XP and the stage from level (`stageOf()`); growth multiplier where stats are read; fusion child at level 1 with the refund to the pool (the pool fills only from refunds until brief C); fight XP with the daily count; cards "Lv · rarity", fusion depth in the window; Dex stage cards and `bestLevel`; the teen milestone ladder.
- Needs Eugene: E1 (sign-off), E3, E4, E5, E7.

**Brief B: tap energy and duplicates.** Medium risk (the fight replay and the economy).
- Tap-to-fill with the per-action caps, tap counts in the replay (ADR 0009 test: same seed and taps, same fight), tap charges in the Meadow store, Cinder's Ring tour wording.
- Feeding duplicates: the rarity step, the sell-floor guard, the trait re-roll, the Dex best-specimen update, tests for the loop guards in section 8.
- Needs Eugene: E2, E6.

**Brief C: trainers, habitat stores and the XP pool.** Medium risk (more boosts in the economy).
- Habitat stores, fixtures (each entering the numbers where section 6 says), the XP pool fill and spend with the stage-line rule, trainers and skill slots, the rival's seeded skills.
- Needs Eugene: the five trainer characters (names; portraits go through the art pipeline separately).

**Brief 047 (creature cards):** its Part A prototype doesn't depend on this; its Part B rollout should come after brief A so the cards show level and stage. **The economy tutorial (brief 053)** is separate and runs first; its "How money works" Help section gains an XP card after brief C.
