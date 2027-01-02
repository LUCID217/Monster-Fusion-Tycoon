# 0028: A new game opens on a fusion

Date: 2 January 2027. Part of Eugene's target of 2,000 players a day (action plan, job 3). For round two of the testers and the CrazyGames upload.

## Why
A new player needed 13 taps before pressing Fuse for the first time: the title, Cinder's hello, Collect, the Shop, an egg and its hatch. The fusion is the game,
and CrazyGames counts a visit as a play only after a minute. The fusion now comes first.

## Decision
- A new game's first screen is the Fusion Chamber. The player picks two of the three starters, reads that both are given up, taps Fuse, and the new monster
  shows by itself. Title, two picks, Fuse: four taps. There is no button to press before the first choice; Cinder says hello on the same card.
- The same six actions as before (ship item 16f), in a new order: pick, fuse, free egg, hatch, place, collect. One Auto-place puts everybody to work at the end.
- New games only. `setupFreshGame()` sets `S.tutorial.step` to `FIRST_RUN_BASE` (200); steps below it are the tours from before, and the replay. **No save
  version change and no new saved field.** An older build that meets such a step reads it as the tour's last step: it pays the gift and ends.

## Where it could have gone two ways
- **Both earners can be fused away.** They are not locked, and the third monster is not placed for the player beforehand: the free choice of two from three is the
  point. The tour's own Auto-place covers it, and Skip places whoever is left when nobody is at work.
- **Skip after the fusion.** The free egg used to come first, so a skipper had it already. It now stays free in the Shop for a new game's keeper who has fused,
  once (`tutorialFreeEgg()`). Skip before the fusion is as it was: no free egg, no free fusion, 800 coins.
- **Where Skip leaves the player.** On the island, where the monsters are and the next hint shows; unless a fusion is running, which they watch to its end.
- **The replay from the menu** keeps the older order. It is for keepers who know the game.

## Also changed, because this is now the first screen
- Cinder's card is shorter when there is nothing to press on it (Skip sits beside the name), and on these two steps it sits above the monsters and the outcome at every window
  size. In a small window (907x510, as on CrazyGames) it used to cover two of the three monsters, and the outcome.
- A pick in the Fusion Chamber never moves the tray, and the first monster picked keeps its picture when the second is picked (it went blank in the live game).
- A tap on Fuse in the moment before Cinder's card changes now counts.
