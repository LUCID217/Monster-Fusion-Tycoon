# 0003: Fusion is sealed when Fuse is pressed

**Date:** 2026-07 · **Status:** Accepted

**Decision:** The outcome comes from the seeded `rng.js` and `childSeed`, synchronously, and the den preview shows odds from the same `fusionOdds()` the roll uses.

**Why:** no save-scumming, and the odds the player sees are the odds they get.

**Don't:** use `Math.random()` in game logic, make fusion async, or compute preview odds separately.
