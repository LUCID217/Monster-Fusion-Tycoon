# 0025: A baby's rarity comes from both parents

Date: 23 December 2026. Decided by Eugene ("if we give away all the mythics, they don't really feel like mythics"; about two and a half weeks
of play to a first one).

## Context
Rarity started from the rarer parent and rose with the same odds at every step, so a mythic and any common made another mythic 90% of the
time, and a first mythic took about 19 fusions, one sitting. No player has it yet, and making mythics harder later would feel like a loss.

## Decision
- The start is the middle of the two parents' rarities (half-way: a coin flip). Then the start's own row in `CONFIG.rarity.fusion`:
  up 1 / up 2 / down 1. Common 35/5/0, uncommon 28/4/5, rare 26/3/5, epic 24/2/5, legendary 20/0/5, mythic 0/0/5 (%).
- Seers, clashing elements and Prism Heart add to "up 1" only.
- Monsters already owned keep their rarity. No save change.

## Consequences
Rare and epic come as quickly as before; legendary and mythic need two strong parents. The days are simulated on the essence a player earns
free, so real numbers after launch should check them. Long waits for rare pairs and a second fusion slot are a later brief.
