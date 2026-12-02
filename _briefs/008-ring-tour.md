# 008: Cinder's Ring tour

**Status:** done 29 Nov 2026 (report 014, branch `feature/sparring-tutorial`).

## Ask (Eugene, 29 Nov 2026)
Testers with no gaming background found the Sparring Ring hard to follow. Add a sparring tutorial in the same style as Cinder's first-run tour. Show it the first time a player opens the Ring, and make it replayable from the ⚙️ gear menu.

## Done when
- First Ring visit (after the first-run tour) starts Cinder's Ring tour; it never repeats on its own, survives reloads as "seen".
- ⚙️ → "Ring tour with Cinder" replays it.
- Written for non-gamers: what a fight is, health and energy, automatic move vs specials, tapping a special, elements, rewards, losing costs nothing.
- Hands-on: the keeper picks a fighter, starts a real fight and fires a real special. The fight holds while Cinder explains.
- Save change behind a schema bump + migration + test; existing keepers meet the tour once.
- `tools/check.sh` green, 390px, zero console errors.
