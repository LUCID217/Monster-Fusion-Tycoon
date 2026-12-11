# 087: Rotating monster shop (batch 4; schema 13)

**Status:** done (report 108, 2026-12-11)
**Written:** 2026-12-11 by Claude (chat). It runs as a one-off scheduled cloud session.
**Eugene's answers (11 Dec):** plan report 100 E4 yes (build the rotating shop); economy sheet Q7 yes: 2 slots, commons only, no hybrids, no discovery bounty, **4,000 coins or 40 essence a copy**; Q8 yes: **at most 5 copies per slot per rotation**, fixed price. "We can adjust from here once it's implemented." Design: `docs/design/store-and-ads.md` section 4 (its 600-coin price is out of date; use 4,000).

## Goal
A shop tab where a keeper can buy copies of a common base species to feed up a breed, on the game's 4-hour clock. Coins and essence only; no cash in this brief.

## Before you start
- Fetch `origin/feat/address-move`. Start only if `_briefs/085-address-move.md` on it is marked done. Otherwise stop: write nothing, push nothing, end with "085 not done; 087 not started".
- `git switch -c feat/rotating-shop origin/feat/address-move`. It stacks on the address move, so it releases after it.

## Do
1. **Rotation** (design 4a): `r = floor(utcSeconds / 14400)`; the 125 base species in a seeded shuffle per cycle with the game's RNG (`rng.js`); 2 slots, every species once per cycle, the swap rule so nothing shows twice in a row; never a hybrid. Read the time through the clock guard (brief 076/079): while the clock is behind, the shop shows the last rotation it saw and sells nothing new.
2. **What's for sale** (4b): common, tier 1, level 1. Each copy's seed is `hash(r, slot, copyIndex)` and its stats and variant are shown before the buy. Price `CONFIG.shop.rotating` = 4,000 coins or 40 essence a copy; at most 5 per slot per rotation. Every payment through the one `spend()` function. A bought species logs in the Dex like a hatch, with no discovery essence.
3. **Feeding guard** (4c): a test proves that buying copies, feeding them and selling the result always loses coins on today's numbers. If it doesn't at 4,000, stop and report the price that does; don't change the price yourself.
4. **Schedule view:** the next 6 rotations, and "when is my species next?" for any base species.
5. **Save:** bump `CONFIG.save.schemaVersion` to 13 with a migration step (rotation number and bought counts) and a migration test from 12. Extend the shipped-bundle save test to cover 12 → 13.
6. **ADR 0015 "The shop rotation"** (seeded, UTC, 4 h, no hybrids, the guard and its test). Glossary terms.
7. **Tests:** rotation is the same for everyone at the same time; every species once per cycle; no hybrid ever; the limit holds; coins and essence prices; the clock-behind case; the feeding-guard test; 390 px screenshots of the shop and the schedule.

## Done when
- The tests pass, and `MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK`.
- `dist/` is rebuilt.
- The report says first: the save format changed (12 → 13), with the migration and its tests, and the new rollback floor this release sets.

## Out of scope
- Cash, Stripe, packs, the starter pack and theme (batch 6). Ads.
- Any other `CONFIG` balance value.

## Rules (playbook 3a)
- Time box: about 90 minutes. Past it, commit what works, report where you got to, push, stop.
- Two strikes and stop.
- Don't start other sessions, helper agents or scheduled tasks; don't write briefs; don't answer Needs Eugene questions yourself.

## Housekeeping
- Commit, then push `feat/rotating-shop` (never `main`, no PR, no merge).
- Report with the next free number (Production deploys: 0, run time). Mark this brief done; update NOTES and the CLAUDE.md milestone line.
- Its release review (brief 088) is scheduled separately by chat.
