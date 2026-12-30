# 0027: The game lives in the studio site, and brings saves with it

Date: 30 December 2026. Decided by Eugene ("have all of this under the Ebon Tide Studios umbrella and just be one merge"). Replaces the address part of
ADR 0015.

## Decision
- Players get the game at `https://ebontidestudios.com/play/monster-fusion-tycoon/`, a folder of ets-site. `node tools/build-single.mjs --studio --out <folder>`
  makes that copy (its page is `index.html`); ets-site's `tools/add-build.sh monster-fusion-tycoon` runs it. A merge here publishes nothing.
- This repo's Netlify site keeps the old address and serves `dist-moved/`: `tools/moved-forward.js` sends a visitor on at once with their save in the
  fragment (`#import=`, ADR 0014's code). `moved.html`'s own screen shows only when the save can't be packed.
- The game asks for the save too, so a keeper who comes in by the studio site gets it without ever opening the old address: `askOldHome()` opens the old
  address's `save.html` in a hidden frame. That works because the old address is a subdomain of the new one (the browser counts them as one site, so the
  frame sees the same storage). It runs behind the title screen and holds nothing up. No answer: it asks again next visit.
- A game nobody has played (no fusion yet, and new here or still in the tour) takes the old save without asking. Any other asks "Replace your current save?".
  `mft_carried` remembers the save already brought or refused, so the same one never asks twice.

## Consequences
- Storage at the new address is shared with the site and the other games. Every key here starts with `mft_`; never clear storage as a whole.
- The old stored save is never changed or removed. The hand-over site must stay up for as long as anyone may still hold a save there.
- The manifest's `id` is the folder, so the game and Orbit Rush install as two apps.
