# Twilight preview · 21 December 2026

Based on PR #32 at 68c666ab. Preview build 653d5c16d1. No release or merge.

## Changes

- Applied the twilight meadow art, enamel navigation, warm gold controls, and bundled Fraunces and Nunito fonts across the existing game. The World map retains the original traced geography and hit areas.
- Island → Zones changes the background independently of production. The same menu switches owned habitats. Swiping, arrows, World and ground management remain available.
- Island → Display shows up to five owned monsters in selection order, including reserve monsters. Auto restores the usual residents. Sold and consumed favourites drop out. Settings use device storage per habitat and are outside the v15 save.
- Kept all seven eggs and the existing Radiant unlock. The three taps reveal illuminated branches, throw faceted chips and split the shell. The existing optional skip and reduced-motion mode remain.
- Replaced both helix renderings with rotating gold-edged strands coloured by the parents. The introductory tour now gives the reveal priority. Book opens the full 375-species Bestiary. Ring uses the original battle, timing, energy, charge, XP and reward systems.

## Verification

The initial HTML is 881 KiB against the 1 MiB limit. Browser floor and creature budgets passed. Ran all 281 release tests in eight groups using TEST_GREP and MFT_RELEASE=1. Of those, 279 passed together. The two below passed in the subsequent focused tools/check.sh run along with all three home tests.

- The worker update check saw an extra empty old cache once. It passed three consecutive isolated runs and the focused check.
- The hatch effects comparison saw different generated ID suffixes under concurrent load. Seed, monster, stats, price, count and discovery were identical. The focused rerun passed. Neither assertion was relaxed.

Both portal packages passed at 412 × 915 and 1366 × 768. Additional Chromium touch playthroughs at 360 × 640, 390 × 844 and 1366 × 768 exercised onboarding with the fusion overlay explicitly enabled, hatch, fusion, placement, reload, zone selection, display, Book and Ring. A file-based offline copy was played at 390 × 844. Physical phone testing is still outstanding.

## Before merging

Check the feel of the three taps and the readability of Ring actions on a real phone. Keep the release candidate separate pending review. No save migration, new runtime dependency, balance change, or publishing action is included.
