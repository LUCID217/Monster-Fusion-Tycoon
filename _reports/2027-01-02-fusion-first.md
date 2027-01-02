# A new game opens on a fusion (2 Jan 2027)

ADR 0028. Answers ASTRA-011 and ASTRA-013 (Astra's review of 2 January). Branch `claude/project-thread-8zh26c`, draft pull request, not merged.

1. **Done**
   - Title, pick two of the three starters, Fuse: **4 taps to the first fusion, down from 13**. At the same 4 seconds between taps a script got there in 18.4 s, against 56.1 s. Nobody has timed it on a person.
   - After it: the free egg, hatch, Auto-place, Collect. New games only. No save version change, no odds or price change.
   - Nobody gets stuck: every starter pair, Skip at each moment, a reload while picking, while fusing and before the egg, coming back after it finished, a second tab, and tours left half-way in the older versions. One child each time, one free egg, and somebody always earning.
   - ASTRA-011: hiding and showing the tab on the title screen reports nothing to CrazyGames. Astra's own probe shows `[]` there now.
   - Found on the way and fixed, all in the live game today: opening a monster's card (its i button) during the tour could not be closed, so a curious new player was stuck; the first monster picked lost its picture when the second was picked; the page jumped under the second tap; in a small window Cinder covered two of the three monsters.
   - The portal test expected no link out of the itch.io copy; it now allows the studio line added in `08ef86cb`, and nothing else.
2. **Checks**
   - The whole browser suite with the release-only tests, on the final commit's game files: 355 of 355, in Chromium 158, run in four parts side by side. The build, the release guard, the browser floor, the forwarding page and the page budget (1,019 KiB of 1,024) too.
   - The CrazyGames and itch.io copies: inside every limit (954 files, 133.4 MB for CrazyGames) and 14 of 14 of their own tests.
   - Loading, shipped build, slow 4G (1.6 Mbit/s, 150 ms) and a 4x slower processor: the title is ready at the same moment (8.4 s) with the same 1,469 KB. A tap 3 s later finds the three monsters drawn in 0.7 s (the island took 1.3 s before). A tap the instant the title is ready waits 3.9 s for them (3.4 s before): three pictures instead of two.
   - Looked at by day at 390x844, 360x640, 821x462, 907x510, 1216x684 and 3440x1440, and by night at 390x844.
3. **Not tested:** a real phone, a person's timing, CrazyGames' own preview tool.
4. **Needs Eugene:** nothing now. The merge comes after round two of the testers. It also rebuilds the old address's forwarding page, so Netlify counts one deploy (15 credits).
5. **Playbook:** the cloud session can run the browser suite after all: `npm i @sparticuz/chromium`, start it once to unpack, and give Playwright its path with `--no-sandbox`. Four parts side by side take about 8 minutes, against 27 in one.
