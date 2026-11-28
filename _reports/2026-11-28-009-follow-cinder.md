# Report 009: the tutorial follows Cinder (2026-11-28)

## Problem
Eugene: after buying the egg the tour "stops letting you travel around". Fine for him, confusing for a new player. Each screen change relied on spotting a glowing tab at the bottom while every other tap was blocked. On Samsung Internet, rapid egg taps can also trigger double-tap zoom, which pushes the tab bar out of reach. Not reproduced exactly in emulation; fixed every plausible way to get stuck.

## Fix
- Screen-change steps have a **"Follow me →"** button in Cinder's bubble that takes the keeper there (the tab still works).
- If the keeper ends up on another screen mid-tour, the game **brings them back** to Cinder's screen.
- `touch-action: manipulation` on buttons, cards, tabs, the hatch screen and the tour: no double-tap zoom. Viewport `viewport-fit=cover`.
- Tests: Follow me goes to the Den, wandering off is undone, a replay finishes via Next/Follow me.

## Tested
`tools/check.sh` green; full tour on a touch-phone emulation using only Cinder's buttons, zero console errors, ends with ~900 coins.

## Needs Eugene
Play it fresh on the Samsung (⚙️ → Start over). If it still sticks, send a screenshot of the exact screen.
