# 071: Store, ads and accounts design (paper only)

**Status:** done (report 092, 2026-12-09)
**Written:** 2026-12-09 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
A design document for how Monster Fusion Tycoon makes money, written the way brief 052 wrote the Ring design: reasoning, numbers and a build plan, with decisions listed for Eugene. **No code.**

Eugene's direction, in his words (chat, 9 Dec):
- "I don't think it should be pay to win I think we should build a fair hybrid let grinders grind let whales spend cash essentially"
- "it kind of has to be essence relics etc because thats what gate keeps time"
- "a 4hr roll over for a purchaseable monster say you are chasing a particular breed to improve the rarity every so often the store rotates … a monster can be purchased with coins or cash"

What Eugene agreed in chat:
- He agreed to this plan ("yes thats fine") after being told that selling essence and relics for cash means an M rating in Australia for chance-based in-game purchases.
- That rating is advisory and doesn't restrict sale. It applies to new games: Pokémon TCG Pocket was rated M in November 2024. Older games such as DragonVale (rated before September 2024) keep their old ratings.
- List the M rating as a decision for him to confirm.

## Run order
After brief 070. One session on this folder at a time.

## Do
Write `docs/design/store-and-ads.md`. Cite evidence as `file:line` (the brief 052 style). Mark every number as a proposal. It should have these sections:

1. **Today's economy.** Every source and sink of coins, essence and relics, with `file:line`, including Build B (tap charges, feeding) and the levels and XP pool from `docs/design/ring-and-growth.md`. Also: what a free player earns per hour and per day at three stages (day 1, week 1, month 1). Say how you modelled it.
2. **Earn vs buy.** A table of everything that can be bought with cash, each with the way to earn it by playing and how long that takes. **The rule: anything bought with cash can also be earned.** Flag anything that breaks it.
3. **Cash catalogue:**
   - essence and relic bundles in AUD, with bundle values compared with grinding hours;
   - a one-off starter pack;
   - cosmetics, if useful.
   - Keep it to 6-8 items.
   - Compare against public price lists of DragonVale and Pokémon GO, and cite the sources.
   - No discounts that only last a few minutes, fake countdowns or "last chance" pressure.
4. **The rotating monster shop:**
   - **Rotation:** a 4-hour rotation. Lay out the cycle so all 125 base species appear before any repeats. Work out one slot versus two (about 3 weeks versus about 10 days per cycle). Say whether hybrids ever appear.
   - **What's for sale:** what rarity is offered, and what it costs in coins and in cash.
   - **Feeding guard:** a purchase limit per rotation, or a price that climbs per copy. **Show that buying copies, feeding them up and selling the result always loses coins**, against the feeding numbers in ring-and-growth 2a (brief 070's guard test). Then propose the test that keeps it true.
   - **Clock:** a coins-only version can run offline (the clock guard in ring-and-growth 4). A cash version needs server time. Say exactly what a moved phone clock can and can't get.
5. **Ads:**
   - Rewarded ads, always optional, with fixed rewards only. Google's rewarded ad policy bars random rewards, so there are no free eggs or fusion rolls from an ad.
   - Interstitials, following the studio rules in the `ets-marketing` skill: natural breaks only, frequency caps, none before the first few sessions.
   - The route: Google H5 Games Ads (by application, and approval isn't guaranteed) versus a web portal's SDK. Check the current rules on the web and cite them.
6. **Accounts and payments:**
   - why cash needs them (a local save can be lost or edited);
   - cloud save and login options;
   - a server record of every purchase;
   - the payment provider (Stripe or similar) and what runs where (Netlify functions or other);
   - restoring purchases, refunds, GST, the privacy page.
   - Give rough cost and build effort for each option.
   - Explain how a save edited in the browser can't create paid items.
7. **Rating and fairness:**
   - answering the IARC questionnaire honestly (expect M, "chance-based in-game purchases");
   - the true odds shown before every fusion (already, via `fusionOdds()`);
   - no hidden odds, no pressure tactics;
   - spending limits or a monthly cap for players: propose one.
8. **Build plan.** Phases with risk and effort:
   - rewarded ads;
   - the rotating shop for coins only;
   - accounts and payments;
   - cash switched on.
   - Say which ADRs each phase needs.
9. **Numbers table.** Every proposed `CONFIG` key and value.

Then write a report with **Needs Eugene** (7 at most, worst first, each with a recommendation). It must include the M rating confirmation, cash prices, one or two shop slots, and the purchase limit versus a climbing price.

## Done when
- `docs/design/store-and-ads.md` exists with sections 1-9.
- The report is in `_reports/` and `bash tools/check.sh` passes (nothing in the code changes).

## Out of scope
- Any code, `CONFIG`, save or test change.
- Signing up for or contacting any service (Google, Stripe, portals).
- Any push, PR, merge or deploy.

## Read first
- `CLAUDE.md`
- `docs/design/ring-and-growth.md`
- `docs/adr/`
- `js/config.js`, `js/shop.js`, `js/economy.js`, `js/objectives.js`, `js/feeding.js`, `js/fusion.js` (read only)
- `_reports/2026-12-09-090-review-brief-067.md` (F1, the feeding guard)

## Housekeeping
- Branch `design/store-and-ads`, from the tip of `feat/build-b`. Commit, don't push.
- Report with the next free number on any branch (check `git log --all --name-only -- _reports`). Sections: Done, Blocked, Needs Eugene, Playbook, Production deploys: 0.
- Mark this brief done and update `NOTES.md`.
