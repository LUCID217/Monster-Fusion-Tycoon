# 076: Economy floor on a 4-hour clock (save schema 12)

**Status:** done (report 098, 2026-12-10, `feat/economy-floor`, not pushed)
**Written:** 2026-12-10 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Eugene's decisions:**
- 10 Dec, on the decision sheet (Q1-Q5 and the 4-hour clock): "yep im happy with all that approved". Before that: "why don't we gate all this stuff at 3 or 4 hours giving players multiple reasons to come back each day?"
- Earlier anchors: "a relic is worth 120 essence is the game so model it off that number"; "I want 100 coins to buy 1 essence".

## Goal
Give each currency one job and close the holes report 093 found (F2 free essence, F3 clock, F5 charges), before anything is sold:
- coins run the menagerie
- essence is time and fusions
- relics are rare

Every limit runs on one 4-hour clock, so players have reasons to come back several times a day. This changes the save format (schema 11 → 12): one-way, so it ships with a migration, tests and one release review (brief 077).

## Do
1. **One currency function.**
   - Add `grant(currency, amount, reason)` and `spend(currency, amount, reason)` in one module.
   - They refuse an amount that is negative, zero, fractional or NaN.
   - Every currency change in `economy.js`, `fusion.js`, `objectives.js`, `shop.js`, `sparring.js` and `state.js` goes through them (report 093 Part 1 e lists the lines).
   - A test fails if any other code writes `S.resources.*`.
2. **The 4-hour clock.**
   - Window number `w = floor(utcSeconds / CONFIG.limits.windowSeconds)`, with `windowSeconds: 14400`. This is the same rotation the shop will use (design store-and-ads 4a).
   - Each limited thing has an allowance that refills by one refill's worth at each new window, stored up to `CONFIG.limits.maxStoredRefills: 2`.
   - The relic limit has its own 12-hour period, holding 1.
3. **Limits and rates** (all in `CONFIG`, none in code):

| What | Rate | Limit |
| --- | --- | --- |
| Coins → essence | 100 coins each (`essenceCostCoins` 25 → 100) | 10 per window, holds 2 |
| Essence → coins | 25 coins each (`coinsPerEssence` 15 → 25) | none |
| Forge relic | 120 essence (unchanged) | none |
| Break relic | 40 essence (unchanged) | none |
| Coins → relic | 12,000 coins (new) | 1 per 12 hours, holds 1 |
| Collect essence | 1 per press (unchanged) | 2 per window, holds 2 |
| Ring paid wins | as today | 1 per window, holds 2 (replaces `dailyRewardedWins: 5`) |
| Tap charges | One charge, 10 essence, ×5 (replaces ×3/×5/×10 at 5/12/30) | as today |

   - Daily objectives, the daily reward and `fullFightsPerDay` stay daily.
   - A charge already owned in a save carries over as one charge each. Say in the report how ×3 and ×10 owned charges were converted.
4. **Clock guard** (report 093 F3, designed in `docs/design/ring-and-growth.md:157`):
   - Read `S.clock.maxSeen`.
   - A device clock more than `CONFIG.clock.backwardsToleranceSec` (600) behind it starts no new window or day and pays no offline time.
   - A forward jump can't be caught offline: note it in NOTES, since login will settle it.
5. **Save schema 12.**
   - Migration step v11 → v12 for:
     - the allowances
     - the 12-hour relic period
     - converted charges
   - Also add, unused for now, so the format changes once (report 093 Part 1 b):
     - a save `rev` counter that each save increments
     - a random `deviceId`
     - `grantsApplied: []` for future purchase grants
   - Backup-first and newer-save rules as for every migration (hard rule 5, ADR 0004).
   - Tests:
     - a frozen v11 save boots as v12 with every field
     - a v99 save is left untouched
     - a reload changes nothing
6. **The radiant egg shows its odds** (70/25/5) wherever it's sold, read from the same function that rolls it.
7. **Screens.**
   - The Shop shows each limit as "7 of 10 left · refills in 2h 14m", and the same for paid wins in the Ring and the Collect essence.
   - The Help "How money works" cards are redrawn from `CONFIG`, with one exchange table players can read.
   - README, GLOSSARY (relics can be bought and forged) and the `CONFIG.shop` comments are updated to match.
8. **Tests for the holes:**
   - 500 collects in one window give at most the allowance.
   - Moving the clock back 1 hour, 1 day and 7 days starts no new window. Moving it forward refills at most 2.
   - Every round trip loses value (coins → essence → coins; essence → relic → essence; coins → relic → essence → coins).
   - `buyEssence(-1000)` and other bad amounts are refused.
9. **Record PR #25** (taps-and-ring, `1c261bb`, live 10 Dec) in the CLAUDE.md milestone line and NOTES. That release records itself from now on.

## Done when
- The tests above pass, and `MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK`.
- `dist/` is rebuilt.
- The report has the before/after exchange table, the migration's field list and screenshots at 390 px of the Shop limits and the money cards.

## Out of scope
- Cash, Stripe, accounts, the rotating shop itself (only its clock), ads.
- Charge tiers (Build C).
- `fullFightsPerDay` and the daily objectives.
- Fusion odds and `computeChild()`.
- Any merge, PR or deploy.

## Read first
- `CLAUDE.md`
- Report 093 (Part 1 e, F2, F3, F5)
- `docs/design/store-and-ads.md` 4a and 4d (on `origin/design/store-and-ads`)
- `docs/design/ring-and-growth.md` (clock guard)
- `js/shop.js`, `js/economy.js`, `js/save.js`, `js/state.js`, `js/sparring.js`, `js/config.js`

## Housekeeping
- `git fetch origin`, then `git switch -c feat/economy-floor origin/main` (main is `1c261bb`).
- Commit; don't push (brief 077 pushes).
- Report with the next free number. Sections: Done, Blocked, Needs Eugene (yes/no with a recommendation), Playbook, Production deploys: 0.
- Mark this brief done; update NOTES and the CLAUDE.md milestone line.
