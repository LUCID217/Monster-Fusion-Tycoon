# 0026: Golden Dusk for everybody, Night mode in Settings

Date: 28 December 2026. Decided by Eugene ("go with the mixed version for the game that the player gets automatically ... just give the
player that flexibility ... we don't take the option away").

## Decision
- The game opens on **Golden Dusk**: an evening sky, cream cards and buttons, plum text. People who played before get it too.
- **Night mode** is the look the game had until then, a switch in Settings. It is a device setting (`mft_mode`, unset = day) beside the
  save like the mute switch, so there is no save change. It changes at once under a short dusk; with storage blocked it works for the visit.
- One set of colour names, two sets of values (css/style.css, "TWO SETS OF COLOURS"). `:root` holds Night, `html:not(.night)` Golden Dusk.
  A new screen uses the names and has both. Never write a navy or a cream straight into a rule.
- The day sky is baked into `day-*` copies of the paintings (`tools/art/bake_dusk.py`), so no phone pays for a live colour layer. Only the set
  in use is loaded; the day set is precached, a night painting is kept by the worker once shown.

## Consequences
A changed painting needs `bake_dusk.py` run again. `tools/look/screens.mjs` and `contrast.py` shoot every screen in one mode and measure
its text (4.5:1); run both modes after a change to colours.
