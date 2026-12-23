# 0023: Every rival teaches once

**Date:** 23 December 2026 · **Decided by:** Eugene (playtest), details by Claude

**Problem.** A rematch against a rival you beat easily paid full XP every time, so one good matchup took a baby past kid in one sitting (15 wins = 450 XP; kid is 328). New rivals were free and unlimited.

**Decision.**
- A rival pays each fighter at most one win's XP (30). A loss pays 12; winning the rematch pays the other 18. After a win, rematches pay no XP.
- Beating a rival brings the next one free. Skipping a rival you haven't beaten uses 5 free skips per 4-hour window.
- A win against a rival whose element beats yours (Risky) pays double coins and XP; losing pays the same 12 XP. Simulated win rates: Advantage 95-99%, Even 65-94%, Risky 14-71%.
- With none left: coins or essence, each skip dearer than the last in that window (200 / 2, then 400 / 4 ...), or a rewarded ad that refills all 5, twice a window. The ad button shows only when an ad can play.
- The rival is saved, so a reload never swaps it.
- The daily limit of 15 XP fights stays as it was.
- Relics are not a price here: one relic is worth 120 essence, so it would be a trap.

**Save.** `battle.rival` is new and optional: backfilled as null, tidied on load. No version bump: schema 16 has not shipped.
