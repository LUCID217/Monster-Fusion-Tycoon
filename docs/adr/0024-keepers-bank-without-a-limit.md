# 0024: A Keeper banks everything while you play

Date: 23 December 2026. Decided by Eugene (asked whether Keepers should bank without a limit during play: yes).

## Context
A Keeper moved at most one chest's worth of coins every 4 hours while the game was open. Players could not see the limit, and
hiring one felt pointless.

## Decision
- While the game is open a Keeper moves every whole coin from its island's chest to the purse, with no limit.
- Nothing changes while the player is away: chests fill to their cap and stop, and what is inside waits for the player's tap.
- A better Keeper is worth having for the bigger chest (1,500 to 100,000 coins).
- The save keeps `kW` and `kBanked` as a record of the window's banking. No version change.

## Consequences
Leaving the game open earns at the islands' normal rate all day. That is the same rate as tapping Collect, so nothing new is created.
