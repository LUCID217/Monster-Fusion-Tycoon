# 2026-12-20 Objectives check (ship item 11) + twilight icon touch-ups

Branch `mft/launch-2026-12` (PR #32 draft). No save change (schema 14), no odds, no economy numbers other than one objective target list. Production deploys: 0.

## A. Objectives: logic and pacing (ship item 11)

How: `tests/objectives_sim.mjs` plays a fresh save on a virtual clock. Cinder's first run is done by its actions (collect, free egg, place, free fusion, second Meadow island, farewell gift), then a plain keeper bot every 15 s: Collect every 30 s, Tend, hatch an egg when there's room, place, fuse the two shallowest once it has 4, upgrade the smallest island when it has spare coins, build when full, hire a Keeper when it can, one Ring fight every 2 minutes, claim whatever is ready. The game's own loop is stopped so only the bot moves time. Runs of 30, 75 and 120 virtual minutes (egg rolls vary, so minutes vary a little run to run).

Objectives are date-seeded dailies (3 of 6 kinds a day) and lifetime milestones. Every daily kind is offered from day one; milestones are always visible.

| Objective | Unlocks | Minutes to complete (fresh save) | Reward | Change |
|---|---|---|---|---|
| Perform 1 / 2 / 3 fusions | day 1 | 0.3 / 0.5 / 0.8 (tutorial fusion counts) | 200 coins + 10 essence | none |
| Collect 3 / 5 / 10 times | day 1 | 1.3 / 2.3 / 4.8 | same | wording: "Collect revenue" is now "Collect your island chests" (chests since the economy rework) |
| Hatch 1 / 2 / 3 shop eggs | day 1 | 0.3 / 0.5 / 0.8 | same | none |
| Earn 500 / 1,500 / 4,000 coins | day 1 | 6-10 / 18-31 / ~72 | same | target 2,000 → 1,500, 8,000 → 4,000 (`CONFIG.objectives.dailyTargets.earn`): 8,000 took ~91 min of play, out of reach on a new keeper's day |
| Discover 1 / 2 / 3 new species | day 1 | 0.3 / 0.3 / 0.5 | same | never asks for more species than the Bestiary has left (stall fix) |
| Upgrade habitats 1 / 2 / 3 times | day 1 | 0.5 / when bought (200, 380, 722 coins) | same | never offered once every island is built and at the top level (stall fix) |
| Milestone: Total fusions 1 / 5 | always | 0.3 / 1.3 | 1 relic | none |
| Milestone: Habitats built 2 | always | 0.3 (tutorial island) | 1 relic | none |
| Milestone: Eggs hatched 3 / 10 | always | 0.8 / ~38-54 | 1 relic | none |
| Milestone: Species discovered 9 / 24 | always | 1.0 / ~49 | 1 relic | none |
| Milestone: Lifetime coins 1,000 / 10,000 | always | 11-16 / ~108 | 1 relic | none |
| Milestone: Raised to teen 1 | always | days (15 full-XP fights a day; ~1,330 XP to level 11) | 1 relic | none (long track by design) |

Stalls found: 2, both late-game, both fixed in `js/objectives.js`: a keeper with every island at level 8 (and 10 islands) could be offered "Upgrade habitats N times" forever unfinishable; "Discover N" could ask for more species than are left. The pool now skips a kind with nothing left and caps the target at what is left; for everyone else the roll is unchanged (same seed, same pool). Nothing depends on sharing or purchases (both off). Rewards fit: by minute 2 a keeper has 5 relics, and the Groundskeeper (3 relics) unlocks at 8 discoveries, about the same time; dailies pay about 4 minutes of early income plus two fusions' essence.

Test: `ship item 11: a fresh save completes the first objectives in order without a stall (30 virtual minutes)`: every daily kind's first target and four middle targets inside 30 minutes, the six early milestones in order, rewards claimed, and 40 rolled days on a maxed save offer no upgrade daily and no discover target above what's left (fails on the old code). About 1 s.

Seen but not changed (economy, out of scope):
- The first Keeper unlocks at 15 Collects (~8 minutes) but costs 1,500 coins; the bot, spending on eggs and fusions, never had 1,500 spare in 2 hours.
- Tend pays 10 XP into the XP pool, and nothing spends the pool yet ("spent from build C"), so Tend's XP reward is invisible to a player today.

## B. Twilight icon touch-ups (from the twilight report)

- `js/ui_icons.js`: every symbol sits on a light warm rim (`RIM` #ffe9bd at 0.85, its own shapes drawn 2.6 units wider underneath, built once into the sprite by `rim()`; no CSS filter). Dark ink line kept, so it reads dark-to-light on dusk glass and still holds on gold buttons. Checked at 360 px.
- Relic currency icon (`assets/ui/relic-48/96.webp`): rebuilt from the same Grok master, brighter pale stone with the gold glyph (`tools/ui/build_journal_assets.py`: `bright`, `color`, `warm` for the relic only). Kept clearly apart from the gold coin at 20 px.
- Cinder's loading flame (`css/style.css`, `.tut-cinder.art-loading::before`): same warm rim.
- Favicon: the emoji data URI replaced by the app icon (`assets/app/icon-192.png` at 32 px, 96 colours, inline data URI, ~4 KB): no fetch, no favicon.ico 404, works in the offline file too.
- No new art generated.

Before | after (360 px): `_reports/shots/twilight-icons-objectives-before-after.jpg`, `-shop-`, `-menagerie-`, `-flame-`.

Page 788 KiB (was 785; the favicon).

## Needs Eugene
- E1 (yes/no): keep the new earn targets (500 / 1,500 / 4,000). Recommendation: yes.
- E2 (yes/no): the Keeper price (1,500 coins at Keeper 1) or Tend's XP pool reward for the economy brief. Recommendation: yes, look at both in the next economy pass; no change made here.

## Playbook
- A virtual-clock playthrough bot (Date.now offset + the game's interval cleared, logic called directly) checks pacing in about a second; worth reusing for any idle game's first-30-minutes check.
