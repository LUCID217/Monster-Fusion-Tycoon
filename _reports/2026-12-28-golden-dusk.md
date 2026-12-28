# Golden Dusk and Night mode (28 Dec 2026)
Branch `look/bright-twilight`, from `mft/crazygames-2026-12-27` (`3fb6fa91`). Decision: ADR 0026.

## Done
- Everybody starts on Golden Dusk: the day sky baked into 27 paintings and the World map, cream cards, buttons, pills and tab bar.
- Night mode in Settings: today's look, a short dusk between the two, remembered on the device, safe with storage blocked. No save change.
- One set of colour names, two sets of values. Only the pictures in use load; offline, a night painting never seen falls back to its day copy.
- 44 screens shot in each mode at 390x844 and 1080x1920; text measured on the pixels behind it (`tools/look/`).
- The build drops CSS comments (the first page is smaller than before). CrazyGames 954 of 1,500 files, itch.io 879 of 1,000.

## Night against the look before it
The same but for: a wider Settings menu with the new switch, deeper name plates on uncommon, rare, epic and mythic cards, a deeper red tab number, a lighter red
in windows (all for 4.5:1), and shades of near-black shadow and cream that were merged (not visible).

## After the first look (same day)
- By day the tours no longer darken the world: a ring of light and Cinder's lifted card lead the eye instead. Every step of both tours walked by tapping (`tools/look/newplayer.mjs`).
- The chest on Collect no longer covers the first letter, both modes, 320 px wide and up.

## Not done
- Not tried on a real phone. Store covers and clips still show the old look.

## Needs Eugene
- E1: a look on his phone, both modes, on the preview.

## Playbook
- Name colours by job from the start; a second look then costs one block of values.
- Measure contrast on a second shot with the text made see-through; it finds what a list of colour pairs misses.
