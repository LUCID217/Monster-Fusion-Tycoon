# 0015: The address move hands the save over in the URL fragment; the old site is frozen

**Date:** 2026-12-11 · **Status:** Accepted (Eugene, plan report 100 E3; brief 085); the address replaced by ADR 0027 · **Builds on:** ADR 0012, ADR 0014

**Decision:** the game moves to `https://monsterfusion.ebontidestudios.com` (`moved.html`'s `mft-moved-to` meta), its own subdomain,
because saves live per site address and a folder on the studio site would share storage with everything else there.
The old address (`monster-fusion-0125bf.netlify.app`) is frozen: its Netlify site publishes `dist-moved/`
(`node tools/build-single.mjs --moved`), which is
- the **hand-over page** (`moved.html`, `js/moved.js`) at `/`, at `/monster-fusion-tycoon.html` and, by `_redirects`,
  at any other path. No game code runs: it reads the stored save as the boot loader does (the stored text, checked by
  the import's dry run) and offers **Take my save**, a plain link to the new address, and Export (file or code). With
  no save it only links. It never writes to storage, so the old save stays exactly as it was;
- the **kill worker** as `sw.js` (ADR 0012), so a phone still holding the game's worker drops it and its caches and
  loads the hand-over page from the network.

**Take my save** opens the new address with the brief 082 save code in the fragment: `#import=MFTS1.…`. Browsers
never send a fragment to a server. The new address opens Import save with that code: the same check, summary, "Replace
your current save?" and backup first (ADR 0014). It clears the fragment with `history.replaceState` straight away,
whatever happens next. A newer, damaged or non-save code is refused and changes nothing, exactly like a pasted one.

**Why not a redirect:** a redirect moves the keeper but not their save (it lives in the old address's storage), and a
phone on an old worker would keep serving its cached copy (ADR 0012). The hand-over page is the only place that can
read the old save.

**Release:** two production deploys, in this order: the game on its new Netlify site (with the custom domain and its
certificate), then the old site switched to `dist-moved/`. The old site must never get the custom domain (Netlify
would redirect it to the new address and strand the saves there).

**Don't:** run game code on the old address, write to its storage, put the save code in a query string or anything
a server sees, or import without the keeper's yes.
