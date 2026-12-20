# Store, ads and accounts: design (brief 071)

**Status:** proposal, paper only. Nothing here is built, and every number is a **proposal** until Eugene approves it. Written 2026-12-09. Decisions for Eugene are in report `_reports/2026-12-09-092-brief-071.md` (E1 to E7); this file is the reasoning and the numbers behind them.

**In one paragraph.** A fair hybrid: grinders grind, spenders can pay to go faster, and **everything bought with cash can also be earned by playing**. Cash buys **essence and relics** (the currencies that gate time), a one-off starter pack and a cosmetic; it never buys anything coins and play can't. A **rotating monster shop** shows two base species every 4 hours, so a keeper chasing one breed to feed up its rarity can buy copies with coins or essence; the price is set so that buying copies, feeding them and selling the result always loses coins. Ads are **optional rewarded ads with fixed rewards** plus a few capped interstitials at natural breaks. Cash needs **accounts, a server record of every purchase and a payment provider**, so it comes last. Selling essence and relics for cash makes the game **M in Australia ("chance-based in-game purchases")**, which Eugene accepted in chat and is asked to confirm (E1).

**The biggest finding:** today a keeper can turn coins into essence at 25 coins each with **no limit** (`js/shop.js:84-88`), and from week 1 coins pile up far faster than essence (section 1). So essence and relics don't really gate time once coins flow, and a cash essence bundle would be worth less than a few minutes of play. The exchange needs a daily limit before cash goes on sale (E2).

Evidence is cited as `file:line` against `feat/build-b` at `f421a4c`. Web sources are listed at the end, with the date they were read (9 Dec 2026).

---

## 1. Today's economy

### 1a. Every source and sink

**Coins**
| | What | Where |
|---|---|---|
| + | Start 500 | `js/config.js:84` |
| + | Cinder's farewell gift 800, once | `js/state.js:135-140`, `js/config.js:436` |
| + | Revenue: rarity base × power/100 × class × happiness^1.3 × habitat quality × themed ×1.25 × sanctuary ×0.5 (exotics) × traits; pools up to 1 hour; a return after an absence pays at most that pool | `js/economy.js:238-254`, `:312-317`, `:333-343`, `js/creature.js:175-178`, `js/config.js:56-58,80-81` |
| + | Ring wins: 25 + 10 a tier above 1, first 5 wins a day | `js/sparring.js:26-28`, `:100-106`, `js/config.js:300-305` |
| + | Dailies: 200 each, 3 a day | `js/objectives.js:60-66`, `js/config.js:253-255` |
| + | Selling: 30 to 10,000 by rarity + 25 a tier; refused at or below 2 owned | `js/economy.js:164-180`, `js/config.js:91-94` |
| + | Selling essence: 15 coins each | `js/shop.js:77-82`, `js/config.js:218` |
| − | Upkeep: 0 (common) to 45/s (mythic); none in a Meadow | `js/economy.js:258-261`, `js/config.js:65-68` |
| − | Eggs: 100 × 1.15 per egg ever bought, +50% to pick the element; free under the mercy rule | `js/shop.js:17-22`, `js/config.js:210-216` |
| − | Fusion: 50 + 60 per combined tier above 2 | `js/fusion.js:37-45`, `js/config.js:17-18` |
| − | Habitats: new 400 × 2.2^(n−1); upgrade 200 × 1.9^(level−1); decoration 120; re-biome 150 a level | `js/economy.js:54-102`, `js/config.js:184-192` |
| − | Auto-Collector 1,500 | `js/shop.js:112-118`, `js/config.js:236` |
| − | Buying essence: 25 coins each, **no limit** | `js/shop.js:84-88`, `js/config.js:219`, `js/ui_shop.js:88` |

**Essence**
| | What | Where |
|---|---|---|
| + | Start 20 | `js/config.js:85` |
| + | 1 per manual collect (not the Auto-Collector) | `js/economy.js:320-330`, `js/config.js:87` |
| + | 5 per new species | `js/fusion.js:333-334`, `js/config.js:95` |
| + | Dailies 10 each | `js/objectives.js:60-66`, `js/config.js:254` |
| + | Ring wins 3 each, first 5 a day | `js/sparring.js:100-106`, `js/config.js:303` |
| + | Breaking a relic: 40 | `js/shop.js:90-95`, `js/config.js:220` |
| + | Buying with coins: 25 coins each | `js/shop.js:84-88` |
| − | Fusion: 5 + 4 per combined tier above 2 | `js/fusion.js:37-45`, `js/config.js:19-20` |
| − | Forging a relic: 120 | `js/shop.js:97-101`, `js/config.js:221` |
| − | Tap charges (Build B): ×3 5, ×5 12, ×10 30, one per fight | `js/sparring.js:52-58`, `js/config.js:227-231` |
| − | Selling for coins (15 each) | `js/shop.js:77-82` |
| − | Trainer skills, 20 each (build C, not built) | `docs/design/ring-and-growth.md` section 5 |

**Relics**
| | What | Where |
|---|---|---|
| + | Milestones, 1 a step, six lifetime ladders: **27 relics in a whole game** | `js/objectives.js:99-106`, `js/config.js:263-269` |
| + | Forging: 120 essence each | `js/shop.js:97-101` |
| − | Radiant egg 1 (after 15 fusions; rare 70 / epic 25 / legendary 5) | `js/shop.js:62-73`, `js/config.js:232-234` |
| − | Groundskeeper 3, Fusion Ritualist 5 (once each) | `js/shop.js:120-133`, `js/config.js:237-240` |
| − | Breaking for 40 essence | `js/shop.js:90-95` |

**Build B and the levels (ring-and-growth).** Feeding duplicates pays nothing: no coins, no essence, no bounty; 25% of the fed creature's XP goes to the XP pool (`js/feeding.js:81-113`, `js/config.js:391,401-404`). Charges are bought up front and used up at `beginSpar()` (`js/sparring.js:52-58`). XP is a fourth currency with no cash link: 30 a win, 12 a loss, 15 full fights a day (`js/config.js:316-320`); the XP pool fills only from refunds until build C (`js/growth.js:6-8`). Levels raise revenue up to ×1.42 at level 15 (`js/config.js:389`).

### 1b. What a free player earns

**How it's modelled.** `_reports/2026-12-09-092-brief-071/econ_model.mjs` reads `js/config.js` live and applies the revenue, happiness and upkeep formulas above to three made-up rosters. Stats are the average egg roll (35) + 8 per rarity step, +6% a fusion tier, × the level multiplier. No class or trait effects (they roughly cancel across a roster). A return after any absence pays one hour of revenue (the collect pool cap). It is a model from the formulas, **not a measurement of real play**; a playtest should check it.

| Stage | Roster assumed | Net coins/s | Coins per active hour | Coins a day (roster) | + Ring | + dailies | Essence a day |
|---|---|---|---|---|---|---|---|
| Day 1 | Meadow level 2, 4 commons/uncommons; 45 min of play, 2 returns | ~1 | ~3,600 | ~10,000 | 75 | 400 | ~67 |
| Week 1 | Meadow + Ember + Tide (levels 2-3), 9 creatures, 2 rares in matching biomes, levels 4-8; 1 h of play, 3 returns | ~17 | ~63,000 | ~250,000 | 225 | 600 | ~72 |
| Month 1 | 6 habitats (levels 4-5), 22 creatures, an epic and 2 rares in each element, one legendary, levels 8-12, Auto-Collector | ~300 | ~1,070,000 | ~4,300,000 | 375 | 600 | ~56 |

Essence a day = collects (8/12/6) + Ring (3 × wins) + dailies (10 each) + new species (5 each).

**What this says.**
- **Coins grow ~300× from day 1 to month 1; essence stays flat at ~55-75 a day.** Essence comes from capped daily things (dailies, 5 paid Ring wins, collects), so it does gate time, as Eugene said ("essence relics etc… gate keeps time").
- **Relics are finite for a free player**: 27 from milestones in a whole game, then only by forging (120 essence, so about one every 2 days of essence).
- **But the coin → essence exchange is open.** At 25 coins an essence with no limit (`js/shop.js:84-88`), a week-1 keeper's ~250,000 coins a day buy ~10,000 essence (≈83 relics). From week 1 nothing is really gated, and a cash bundle can't compete with a few minutes of coins. **Before cash goes on sale the exchange needs a daily limit** (proposal: 50 essence a day at 25 coins; E2).
- The model's month-1 figure is above design 052's "heavy 100-300/s" (`docs/design/ring-and-growth.md` section 8) because it includes level multipliers and themed bonuses; both say the same thing: coins stop being scarce.

---

## 2. Earn vs buy

**The rule: anything bought with cash can also be earned by playing.** With the exchange limit from E2 in place (50 essence a day from coins), a free player gets ~65 essence a day from play + 50 from coins ≈ **115 essence a day**. "Days" below use that; without the limit everything is minutes of coins (the flag in the last column).

| Bought with cash | Earned by playing | How long for a free player | Flag |
|---|---|---|---|
| Essence (bundles, section 3) | Collects, dailies, Ring wins, discoveries, the exchange | 100 essence ≈ 1 day; 1,000 ≈ 9 days | Without E2's limit: 25 coins each, minutes from week 1 |
| Relics (bundles) | 27 milestones, then forging at 120 essence | 1 relic ≈ 1 day (forged) | Same as essence |
| Starter pack (essence + relics + a banner) | Its essence and relics as above; the banner from a milestone (below) | ≈ 3-4 days | The banner must have an earned route, or it breaks the rule |
| Cosmetic habitat theme | A milestone: proposal, "Species discovered: 60" also unlocks it | Weeks (60 of 375 species) | **Breaks the rule unless the milestone route is built with it** |
| Rotating-shop copies paid in essence | The same copies paid in coins | One rotation (4 h) per slot | None: coins and essence buy the same thing |
| Ad-free for 30 days after any purchase | Not an item: a thank-you on any purchase | n/a | Not sold on its own, so not covered by the rule |

Nothing in the catalogue is cash-only. **Flagged:** the cosmetic only keeps the rule if its earned route ships in the same build.

---

## 3. Cash catalogue

**Prices in AUD (shown as A$ only; no "GST included": the company is not registered for GST, Eugene 21 Dec 2026), all proposals.** Seven items. No discounts that last minutes, no countdowns, no "last chance", no "best value!" badges; each item shows what's in it and what it is worth in days of play.

| # | Item | Contents | AUD | Essence per $ | Days of free play it saves (≈115 essence/day, 1 relic/day) |
|---|---|---|---|---|---|
| 1 | Pouch of Essence | 100 essence | 2.99 | 33 | ~1 |
| 2 | Satchel of Essence | 400 essence | 9.99 | 40 | ~3.5 |
| 3 | Chest of Essence | 1,000 essence | 19.99 | 50 | ~9 |
| 4 | Relic trio | 3 relics | 7.99 | (≈ 360 essence) | ~3 |
| 5 | Relic hoard | 8 relics | 19.99 | (≈ 960 essence) | ~8 |
| 6 | Keeper's starter pack, **once per account**, no timer | 200 essence + 2 relics + the "Founder" habitat banner | 4.99 | n/a | ~3.5 |
| 7 | Habitat theme "Lantern Night" (cosmetic: re-skins one habitat's decorations) | cosmetic only | 3.99 | n/a | also earned at 60 species |

**Why these sizes.** A$2.99 is the floor because Stripe's fixed 30c is 10% of A$2.99 and 30% of A$0.99 (section 6). The steps (A$2.99 / 9.99 / 19.99) match what the comparison games use, with a gentle bonus for bigger bundles (33 → 50 essence a dollar), not a cliff. No bundle above A$19.99: whales can buy several, under the monthly cap (section 7). Relic prices follow the forge rate (120 essence a relic: 3 relics ≈ 360 essence ≈ the satchel's A$9.99 less a little).

**Compared with public price lists** (Australian App Store listings, read 9 Dec 2026; the pages show "$" without a currency code, so AUD is assumed from the AU storefront):

| Game | Small | Mid | Large | Notes |
|---|---|---|---|---|
| Pokémon GO (PokéCoins) | 100 for $1.59 | 550 for $7.99; 1,200 for $14.99 | 2,500 for $30.99; 5,200 for $62.99 | its web store gives bonus coins at the same prices |
| DragonVale (gems) | Pile $2.99 | Sack $7.99; Bag $14.99 | Box $39.99 | gem counts per pack (50 / 130 / 275 / 700) come from a fan wiki, not checked: treat as unverified |
| **MFT (proposal)** | Pouch 2.99 | Satchel 9.99 | Chest 19.99 | smallest top tier of the three |

MFT's range sits inside both: a similar entry price, and a lower top bundle than either.

---

## 4. The rotating monster shop

### 4a. Rotation

- **Clock:** rotation number `r = floor(t / 14,400 s)` (4 hours), from UTC, so every keeper sees the same shop at the same moment.
- **Order:** the 125 base species in a seeded shuffle per cycle (`mulberry32(hash('shop-cycle-' + cycleNo))`, the game's own RNG, `js/rng.js`). Every species appears once per cycle before any repeats. A new cycle gets a new shuffle; if its first species equals the old cycle's last, the two swap so nothing appears twice in a row.
- **One slot vs two:**

| Slots | Species a day | One full cycle (125) | Longest wait for one species |
|---|---|---|---|
| 1 | 6 | 20.8 days (~3 weeks) | ~3 weeks |
| **2 (recommended)** | 12 | 10.4 days | ~10 days |

  With 2 slots and 125 species, rotation 63 shows the cycle's last species and the next cycle's first (same swap rule).
- **Show the schedule.** The shop lists the next 6 rotations (24 hours) and answers "when is my species next?" for any species. Knowing when it comes back is the opposite of fear of missing out.
- **Hybrids never appear.** A hybrid's species key comes from its lineage record (ADR 0013, `js/fusion.js:306`); a bought hybrid would need a made-up ledger record, and the ledger is append-only and true (ADR 0004). Fusion stays the only way to get a hybrid.

### 4b. What's for sale

- **Common only, tier 1, level 1.** Eggs never hatch rare or above (CLAUDE.md rule 8, `js/config.js:168-172`); the shop follows the same rule, so it can never hand a new keeper an upkeep bomb. The point is copies to feed (Eugene: "chasing a particular breed to improve the rarity").
- **No chance in a shop buy.** Each copy's seed is `hash(r, slot, copyIndex)`, and the shop shows that copy's stats, variant and (none: commons carry no traits, `js/config.js:116`) traits **before** the keeper buys. What you see is what you get, every time.
- **Price: 600 coins or 40 essence a copy** (proposal). Cash buys it through essence (a 40-essence copy is about A$1 from the satchel), so there is no A$0.99 card charge losing 30% to fees and one wallet for everything. A direct cash price is option B in E4.
- **Dex:** a bought species is logged in the Dex like a hatch, but **pays no discovery essence** (the 5-essence bounty is for hatching and breeding, `js/fusion.js:333-334`).

### 4c. Feeding guard: buying, feeding and selling always loses coins

Feeding needs `copiesPerStep` copies not rarer than the target (`js/feeding.js:63`, `js/config.js:402`). The most one fed copy can add to a sell value (`js/config.js:91-93`):

| Step | Sell value gained | Copies | Gain per copy |
|---|---|---|---|
| common → uncommon | 90 − 30 = 60 | 2 | 30 |
| uncommon → rare | 300 − 90 = 210 | 3 | 70 |
| rare → epic | 1,000 − 300 = 700 | 4 | 175 |
| epic → legendary | 3,200 − 1,000 = 2,200 | 5 | **440** |

(Fed copies don't change tier, so the +25/tier in the sell value doesn't move.) The worst case is a keeper who already owns an epic of that species and feeds it 5 bought commons: +2,200 sell value. So:

- **Coin price > 440.** At 600 a copy, 5 copies cost 3,000 for +2,200: **−800 coins**. Every other step loses more (rare → epic: 2,400 for +700).
- **Essence price × 15 > 440** (the sell rate, `js/config.js:218`), or essence bought cheaply could be turned into coins through feeding. 40 essence sells for 600: same margin.
- **A shop copy pays nothing else:** level 1, `xpTotal` 0, so the 25% XP refund is 0 (`js/feeding.js:85`); no discovery bounty (4b); selling a copy straight back pays 30 against a price of 600.
- **Limit: at most 5 copies per slot per rotation** (one full epic → legendary step), coins and essence together. The price already closes the loop; the limit is for pacing, and it's what still bites for a month-1 keeper with millions of coins (section 1b), where any coin price is small.
- **Limit vs a climbing price (E5).** A climbing price (×1.25 a copy in one rotation) also closes the loop, but against a coin-rich keeper it only gets steep after many copies, and it's harder to read. A fixed price and a fixed limit are easy to explain and test. Recommended: the limit.

**The test that keeps it true** (for the build brief): `shop copies can't be fed for profit`, reading everything from `CONFIG`:
1. `worstGain = max over r below maxRarity of (sellValue[next(r)] − sellValue[r]) / copiesPerStep[r]`; assert `shop.copyCoins > worstGain` and `shop.copyEssence × shop.coinsPerEssence > worstGain`.
2. Simulate: a save with an epic of species X; buy `shop.copiesPerRotation` copies of X (coins), feed them all, sell the result; assert coins end lower than they started. Same with essence counted at the sell rate.
3. Assert a bought copy's `xpTotal` is 0 and buying it pays no essence.
4. Mutations it must catch: price 400, essence price 25, copies per step for epic 4, bounty paid on a shop buy.

### 4d. Clock

**Coins-only (phase 2) runs offline** on the phone's clock, with the clock guard from ring-and-growth section 4: `S.clock.maxSeen` is saved (`js/state.js:80`, `js/save.js:202`) but **nothing reads it yet**, so the guard must be built with the shop. The save keeps the rotation number and how many copies of each slot were bought in it.

What a moved phone clock **can** get in the coins-only shop:
- Forward: later rotations now, so any species within days instead of waiting; a fresh 5-copy limit per rotation jumped to; and the jumps already possible today (one day's dailies and paid wins, up to 2 hours of offline income, `js/config.js:81`).
- It **can't** get: anything cheaper, a hybrid, more than 5 copies in one rotation, or a loop (the price guard holds at any rotation). Going back is refused by the guard (more than 10 minutes before `maxSeen`: no new rotation, no new day), and a rotation's bought count is kept, so stepping back and forward doesn't reset it.

**Cash (phase 4) needs server time.** The server says which rotation it is and records copies bought per account per rotation; the phone's clock only moves the countdown on screen. A moved clock gets nothing in the cash shop. If the coins-only offline shop stays alongside, a signed-in keeper uses the server's rotation for both, so the two never disagree.

---

## 5. Ads

### 5a. Rewarded ads: optional, fixed rewards

- **Two placements** (proposal): "+10 essence" up to 3 a day, and "a free ×3 tap charge" up to 2 a day (worth 5 essence each, `js/config.js:228`). At most ~40 essence a day from ads, about a third of a free day.
- **Fixed rewards only: no eggs, no fusion rolls, no radiant eggs, no relics from an ad.**
- **A correction to the brief.** The brief says Google's rewarded ad policy bars random rewards. What I found: AdMob's policy for ads that offer rewards **allows random rewards if the odds are shown before the ad** (and bans cash-like rewards); the H5 Games Ads page doesn't address random rewards at all. Fixed rewards are still recommended, as a studio choice: it keeps chance out of ads, keeps the rating story to cash purchases only, and is what the `ets-marketing` rules ask for ("always deliver the promised reward").
- Each rewarded ad is chosen by the keeper, one at a time, from a button that says the reward first; skipping or failing to load costs nothing and blocks nothing; a reward button that can't deliver is hidden (CrazyGames rejects "rewarded ad buttons that do nothing").

### 5b. Interstitials (studio rules, `ets-marketing`)

| Rule | Proposal |
|---|---|
| Where | Only at natural breaks: after the keeper closes a Ring result, or closes a fusion reveal. Never during a fight, a hatch, a tap, the tutorial or before the game has opened. |
| How often | At most every 3rd break, never within 180 s of the last one (CrazyGames paces midgame ads at one per 3 minutes; Orbit Rush uses 60 s), at most 6 per session |
| When not | None in a keeper's first 3 sessions; none for 30 days after any purchase |
| Consent | Only after consent where the law needs it (the privacy page, section 6) |

All in `CONFIG.ads` (section 9), so tuning is one file.

### 5c. Route

| Route | What it needs | What it allows | Risk |
|---|---|---|---|
| **Google H5 Games Ads** on our own site | An application; **an approved AdSense account**; "approval is not guaranteed" | Full-screen and rewarded ads through `adBreak()` / `adConfig()`, at natural transitions; not before the page opens, not during continuous play, not after every interaction, not straight after another full-screen ad | Approval; needs the privacy page and consent first |
| A web portal's SDK (CrazyGames checked; Poki not checked this run) | The portal's SDK in a portal build; portal review | Ads **only** through the portal SDK; midgame ads paced by the SDK (one per 3 min); the game must run with ads off | Their rules, their audience. **In-game purchases on CrazyGames are invite-only through Xsolla and guests can't buy**, so Stripe can't run there |

**Recommendation:** apply for H5 Games Ads for the main site (Eugene applies: this run contacted no service), and treat a portal build as a separate distribution later, with the portal's SDK and no Stripe.

---

## 6. Accounts and payments

### 6a. Why cash needs them
- A local save is lost when browser data is cleared or the phone changes; a keeper who paid would lose what they paid for, with no proof.
- A local save can be edited (it's `localStorage`), so the save can't be the record of what was paid for.
- Refunds, GST and chargebacks need a record per purchase.

### 6b. Options

| Option | Login | Where it runs | Rough cost | Build effort |
|---|---|---|---|---|
| **A. Supabase + Netlify Functions (recommended)** | Email magic link and Google sign-in (Supabase Auth) | Postgres tables for accounts, cloud saves, purchases, grants; Netlify Functions for the Stripe Checkout session and the Stripe webhook | Supabase free tier to start, paid tier later (price not re-checked this run); Netlify Functions use credits (Free 300 a month, Personal US$9 for 1,000; production deploys cost 15) | 3 briefs: accounts + cloud save; payments + ledger; restore, refunds, privacy |
| B. Firebase Auth + Firestore + Cloud Functions | Google, email | Google Cloud | Pay-as-you-go plan needed for functions (not re-checked) | Same as A |
| C. A portal's accounts (CrazyGames + Xsolla) | The portal's login | The portal | Invite-only; portal's share | Only on that portal |
| D. No accounts: Stripe receipts + an emailed restore code | none | Netlify Functions | lowest | weakest: a lost code is a lost purchase |

**Payments: Stripe Checkout** (Stripe's own hosted payment page: card details never touch our pages). Fees: 1.7% + A$0.30 for domestic cards (Stripe announced lower domestic fees from 1 Oct 2026: check the dashboard), 3.5% + A$0.30 for international cards, +2% currency conversion. On A$2.99 that's about A$0.35 (12%), on A$19.99 about A$0.64 (3%).

### 6c. The record of every purchase
- **`purchases`**: Stripe session id, account, item key, amount, currency, status (paid, refunded, disputed), times. Written **only by the Stripe webhook** (signed by Stripe), never by the game.
- **`grants`**: one per paid purchase: a grant id and what it gives (essence, relics, a flag such as `starterPack` or `theme.lanternNight`).
- The game asks the server for grants it hasn't applied, applies each once by grant id (the ids are kept in the save, so applying twice does nothing), and tells the server it applied them.

### 6d. Restoring, refunds, GST, privacy
- **Restore:** a signed-in keeper's save is copied to the server (cloud save). A new phone signs in and gets the save back, with everything bought already in it. One-off items (starter pack, theme) are re-granted from `purchases` even without a cloud save.
- **Refunds:** on request through a support email (a written policy that follows Australian Consumer Law). A refund marks the purchase refunded; an unapplied grant is cancelled; a one-off item is removed; spent consumables are not clawed back from the save. A chargeback stops purchases on that account until it's resolved.
- **GST:** (21 Dec 2026) not registered, so prices show as A$ only, with no GST wording. The ATO's threshold for registering is A$75,000 turnover; below it registering is optional. Eugene's business decides (with the accountant), not the game.
- **Privacy page:** what is collected (email, cloud save, purchase records, ad identifiers if ads run), who processes it (Stripe, Supabase, Netlify, Google), how to delete an account, and ad consent. Needed before ads or accounts go live.

### 6e. Why an edited save can't create paid items
- Paid things are **grants on the server**, made only by Stripe's signed webhook. Editing the save can't make a purchase row or a grant.
- One-off items (starter pack, theme, the 30-day ad-free) are read from the server's purchase record for a signed-in keeper, not from the save.
- The honest limit: the game is single-player and its economy runs on the phone (`js/state.js`, rule 4 in CLAUDE.md), so someone can already edit their essence in `localStorage` today. That cheats only themselves: there's no trading, no gifting and no leaderboard of currencies. If a leaderboard ever ranks currencies or creatures, it needs server checks first.

---

## 7. Rating and fairness

- **IARC questionnaire, answered honestly:** yes to in-game purchases; **yes to random items**, because cash buys essence and relics, and those buy fusions (random by design) and radiant eggs (random). Expect **M in Australia with "chance-based in-game purchases"** (the rule for games classified from 22 Sept 2024; M is advisory and doesn't restrict sale), and the ESRB-style "In-Game Purchases (Includes Random Items)" notice on IARC storefronts. Older games keep their old ratings; this one would be rated new. A coins-only phase (no cash) doesn't trigger it.
- **True odds before every random outcome.** Fusion: the den shows `fusionOdds()`, the same numbers the roll uses (`js/ui_den.js:141-146`, `js/fusion.js:109`, CLAUDE.md rule 2). Eggs: the shop shows the egg odds (`js/ui_shop.js:29-34`). **Gap: the radiant egg shows only "rare or better"** (`js/ui_shop.js:38`), not 70 / 25 / 5 (`js/config.js:234`). Must be fixed before cash; recommended now.
- **No hidden odds, no pressure:** no countdowns on offers, no discounts that last minutes, no "only 2 left", no fake scarcity; the shop shows its next 24 hours (4a); the starter pack never expires.
- **Spending limit:** a monthly cap per account of **A$100** (proposal), shown in the account screen with what's been spent this month. The keeper can lower it at any time (takes effect at once) and raise it back up to A$100 (takes effect after 7 days). The ets-marketing rules ask for revenue from "purchases players are glad they made", not from a few heavy spenders; A$100 lets a keen spender buy five chests a month.
- **Every purchase confirmed** in one dialog with the item, the price in AUD and the month's total after it (the in-game dialog, never `window.confirm()`, CLAUDE.md rule 7).

---

## 8. Build plan

None of the phases changes `computeChild()` or `fusionOdds()` (the frozen dice, ADR 0013).

| Phase | What | Risk | Effort | ADRs | Save |
|---|---|---|---|---|---|
| **0. Fixes now** | Show radiant egg odds; limit coin → essence buying (E2) | Low | 1 small brief | none | no change |
| **1. Rewarded ads (+ interstitials)** | Ad wrapper behind one module (no network calls in `fusion.js`, rule 1); `CONFIG.ads`; the game plays the same with ads blocked; privacy page and consent | Medium (third-party script, consent, CSP and the service worker) | 1-2 briefs, after H5 approval | **New: "Ads are optional and fixed"** (placements, caps, no chance); amends rule 7's "no external fetches or CDNs" for the ad script only | per-day ad counters: schema 12 |
| **2. Rotating shop, coins and essence** | Seeded rotation, 2 slots, schedule view, shown seeds, price + limit, no bounty; the clock guard | Medium (clock, economy loop) | 1-2 briefs | **New: "The shop rotation"** (seeded, UTC, 4 h, no hybrids, the guard and its test) | rotation number + bought counts: schema 12 (fold with phase 1 if they ship together) |
| **3. Accounts and payments (test mode)** | Supabase auth + cloud save; Netlify Functions; Stripe Checkout in **test mode**; purchases + grants; restore; refunds; spending cap | High (server, money, personal data) | 3 briefs | **New: "Accounts and the server"** (amends rule 6: the first backend), **"Payments and the purchase record"** | granted ids, account link: schema 13 |
| **4. Cash switched on** | IARC questionnaire; live Stripe; catalogue live; server-time rotation for signed-in keepers | High (real money, rating) | 1 brief + Eugene's sign-ups | **New: "Cash purchases and the rating"** (rule "everything bought can be earned", the cap, odds shown) | none |

Every phase needs Eugene's sign-off (CLAUDE.md: schema bumps, network calls, a backend, anything that costs money). Phases 1 and 2 don't depend on each other.

---

## 9. Numbers table (proposals)

| `CONFIG` key | Value | Section |
|---|---|---|
| `shop.essenceBuyPerDay` | 50 (essence a day buyable with coins) | 1b, E2 |
| `shop.rotation.periodSec` | 14400 (4 h) | 4a |
| `shop.rotation.slots` | 2 | 4a |
| `shop.rotation.scheduleAhead` | 6 rotations | 4a |
| `shop.rotation.rarity` | `'common'` | 4b |
| `shop.rotation.copyCoins` | 600 | 4b, 4c |
| `shop.rotation.copyEssence` | 40 | 4b, 4c |
| `shop.rotation.copiesPerRotation` | 5 per slot (coins and essence together) | 4c |
| `shop.rotation.discoveryBounty` | false | 4b |
| `ads.rewarded.essence` | `{ amount: 10, perDay: 3 }` | 5a |
| `ads.rewarded.tapCharge` | `{ key: 'tapX3', perDay: 2 }` | 5a |
| `ads.interstitial.everyNthBreak` | 3 | 5b |
| `ads.interstitial.minGapSec` | 180 | 5b |
| `ads.interstitial.maxPerSession` | 6 | 5b |
| `ads.interstitial.graceSessions` | 3 | 5b |
| `ads.interstitial.adFreeDaysAfterPurchase` | 30 | 5b |
| `store.items` | the 7 items in section 3 (key, contents, AUD price) | 3 |
| `store.starterPackOnce` | true | 3 |
| `store.monthlyCapAud` | 100 | 7 |
| `store.capRaiseDelayDays` | 7 | 7 |
| `store.minPriceAud` | 2.99 | 3, 6b |
| `objectives.themeUnlockDiscoveries` | 60 (Lantern Night earned) | 2 |
| `clock.backwardsToleranceSec` | 600 (already proposed in ring-and-growth 9; built with the shop) | 4d |

---

## Sources (read 9 Dec 2026)

- Google, H5 Games Ads (AdSense help, "Get started with AdSense H5 Games Ads"): https://support.google.com/adsense/answer/9959170
- Google, Ad Placement API sign-up ("by-application product", "approval is not guaranteed", needs an approved AdSense account): https://developers.google.com/ad-placement/docs/signup
- Google, AdMob policies for ad units that offer rewards (random rewards allowed with odds shown first; no cash-like rewards): https://support.google.com/admob/answer/7313578
- Australian Classification, new classifications for gambling-like content (from 22 Sept 2024; M for chance-based in-game purchases; advisory): https://www.classification.gov.au/classification-ratings/new-classifications-for-gambling-content-video-games and the fact sheet https://classification.gov.au/sites/default/files/documents/factsheet-new-mandatory-classifications-for-gambling-like-content-in-video-games.pdf
- ESRB, In-Game Purchases (Includes Random Items), also adopted by IARC: https://www.esrb.org/blog/in-game-purchases-includes-random-items/
- CrazyGames developer docs, ad requirements and in-game purchases: https://docs.crazygames.com/requirements/ads/ and https://docs.crazygames.com/resources/midgame-ads-pacing/
- Pokémon GO, App Store (Australia) in-app purchase list: https://apps.apple.com/au/app/pok%C3%A9mon-go/id1094591345 ; web store bonus coins: https://pokemongo.com/news/pokemon-go-web-store-global-launch
- DragonVale, App Store (Australia) in-app purchase list: https://apps.apple.com/au/app/dragonvale/id440045374 ; gem counts (fan wiki, unverified; the page refused automated reads): https://dragonvale.fandom.com/wiki/Nogard%27s_Market
- Stripe, Australian card pricing and the Oct 2026 update: https://support.stripe.com/questions/updates-to-card-pricing-in-australia-from-october-2026 ; https://support.stripe.com/questions/april-2024-pricing-update-for-businesses-on-standard-pricing-in-australia
- Netlify, credit-based plans: https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/
- ATO, GST registration threshold: https://www.ato.gov.au/businesses-and-organisations/international-tax-for-business/gst-for-non-resident-businesses/how-australian-gst-works and https://business.gov.au/finance/tax/international-tax
