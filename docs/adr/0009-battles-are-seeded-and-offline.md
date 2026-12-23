# 0009: Battles are seeded and offline

**Date:** 2026-11-29 · **Status:** Accepted

**Decision:** A Sparring Ring fight is simulated by `battle.js` from a seed, the two creatures and the keeper's taps (fighter action index → special). Rivals are generated from the same seed. No network, no `Math.random()`, no async in the simulation. When a fight is settled, `sparring.js` re-runs the simulation from the stored seed + taps and pays from that result, once.

**Why:** the same seed and taps always replay the same fight (testable, and the payout can't disagree with the rules); offline play keeps the no-network rule (CLAUDE.md rule 7) and needs no server.

**Don't:** use `Math.random()` or timers inside `battle.js`, read `S` from the simulation, pay a reward from what the UI showed instead of the re-simulation, or add PvP/network play without a new ADR.

**Update (22 Dec 2026, ADR 0021):** what is sealed for the replay is the seed, the rival and whether the fight is coached; the taps are the queued actions only.
