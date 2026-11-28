# Report 007: "Build a new habitat" was hidden on phones (2026-11-28)

## Bug
Eugene couldn't find the button to build an Ember Ridge (or any new habitat). It was always rendered, but on phones the last section of every tab sat behind the fixed bottom tab bar: a `max-width: 640px` rule reset `#main` padding to 10px, wiping the space reserved for the bar. With a long reserve pen the build box was last and could never scroll into view.

## Fix
- `css/style.css`: the phone rule keeps the tab-bar room (`calc(84px + safe-area)`) at the bottom.
- `js/ui_menagerie.js`: "Build a new habitat" moved up, right under the habitats and above the reserve pen.
- Test: "layout: the last thing on every tab can scroll clear of the bottom tab bar (390px)". Fails on the old CSS (Menagerie and Den), passes now.

## Tested
`tools/check.sh` green.

## Needs Eugene
Nothing beyond merging. Note: other tabs' last items (e.g. the last objective) were also partly hidden before; this fixes them too.
