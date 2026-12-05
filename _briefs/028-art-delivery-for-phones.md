# 028: Art delivery for phones (lazy loading, game-size images, offline cache)

**Status: QUEUED. Run after the art catalogue is finished, not before.** (Eugene, 2026-12-05: "make it part of a brief post art".)
**Written:** 2026-12-05 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Why
- The game embeds every creature image in one file as base64 text, so it can be a single offline file.
- At 625 images (205 unique designs and 420 colour swaps, as of 2026-12-05), the file is already 8.2 MB and will keep growing.
- The images are up to 1024×1024. Decoded, each is about 4 MB of memory but is shown at about 150px. A Dex or gallery screen that decodes dozens at once can stutter or crash a phone browser tab.
- The save is already "recall only": creatures are stored as codes and art is looked up by code. Only the art packaging needs to change.

## Target
- First load well under 1 MB.
- The phone only downloads and decodes the creatures on screen.
- The game still works offline after the first play.
- The catalogue can grow to thousands of images with no slowdown.

## Plan
1. **Game-size images.** In the art build step, export each creature at 256px in WebP (quality about 85, alpha kept), plus a 128px copy for list and Dex thumbnails. Keep the 1024px PNG masters in `_final_art/` (never shipped). Check by eye on a sheet that the 256px versions look identical at game size.
2. **Separate files, loaded on demand.** Ship the images as files (`assets/creatures/<size>/<code>.webp`) instead of base64 in JS. The art resolver returns a path, and images are created only when a card is rendered.
3. **Only render what's visible.** The Den, Menagerie, Dex and the dev-kit gallery render only the cards in view (IntersectionObserver or a virtual list), with placeholders while loading. Release offscreen images in long lists.
4. **Offline cache.** Add a service worker that:
   - precaches the app shell, eggs, the starter creatures, habitats and FX (the essentials)
   - caches every creature image the first time it's shown (cache-first)
   - is versioned with the build hash so an update replaces old art
5. **Optional single-file build.** Keep a separate "full offline file" build target (everything inlined, as today) for emailing or archiving. It's not the default.
6. **Budgets and tests.**
   - check.sh fails if the main bundle goes over 1 MB, or if any shipped creature image is over 60 KB.
   - A test checks that every catalogue code resolves to a shipped image.
   - A Lighthouse-style mobile load check: report the first-load size and time on a throttled 4G profile.
7. **Report:**
   - first-load size before and after
   - total shipped image size
   - memory on the Dex screen before and after (Chrome performance tools)
   - anything that changed for offline play

## Notes
- This replaces the single-file packaging decision from brief 025 part C. Record it as a new ADR.
- It doesn't change saves, IDs or game rules.
