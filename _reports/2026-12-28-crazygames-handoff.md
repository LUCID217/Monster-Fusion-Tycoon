# CrazyGames handoff, 28 Dec 2026

Branch `mft/crazygames-2026-12-27` (draft PR #40). It now holds PR #41 (title lettering) too, so #41 has nothing left to merge.
No save, price, odds, ad ID or product ID change.

## Done
- Full release check on `f7a3e67c`: `CHECK: OK`, 335 of 335 passed, none skipped, 1,609 s on 2 processors.
- After that, only portal files changed (`tools/build-single.mjs`, portal branch only, and `tools/test-portals.mjs`). A fresh build leaves `dist/` and `dist-moved/` byte for byte the same. The full check was not run again.
- `bash tools/build-portals.sh`: all 14 portal tests pass. Basic zip: 926 files (limit 1,500), 130.3 MB unzipped (limit 250 MB), about 10 MB loaded before play starts (limit 50 MB, 20 MB for the mobile home page).
- The number on a tab was 10.56 px in the portal copy; CrazyGames asks for 11 px. Fixed there and tested.
- Played from the zip at 1216x684, 390x844 and 821x462: title, first egg, first fusion and its reveal, all six tabs. No errors, missing files or outside requests. The CrazyGames SDK was a stand-in; the real one is only met in their Preview tool.
- Covers and listing text: `_marketing/crazygames-2026-12-28/`. Remake: `python3 _marketing/crazygames-2026-12-28/covers.py . <out folder>`.

## Left, in order
1. **Two preview videos (required by CrazyGames):** 1920x1080 and 1080x1620, 15 to 20 s, silent, under 50 MB, opening on the cover.
   - First look in the 27 Dec day chat's workspace, `/home/claude/helper-out/`, for `mft-store-land` and `mft-store-port`. Branch `film/linux-gpu` says "Store videos" (`bba1f0ce`), but no finished file is in git.
   - If the clean parts exist, only the last step is needed, once each for `mft-store-land` and `mft-store-port` with the matching cover:
     `python3 tools/clips/cloud/store_video.py --part mft-store-land --parts DIR --cover mft-cover-1920x1080.png --out mft-preview-1920x1080.mp4`
   - If nothing exists, it must be filmed: five wide takes (`wide-griffin`, `wide-dragon`, `wide-home`, `wide-ring`, `wide-world`) and six upright ones (`story-griffin`, `story-dragon`, `port-home`, `port-ring`, `port-world`, `port-bookturn`). `film-hour.sh` skips the store parts, so run `film-take.mjs`, then `build_part.py`, then `store_video.py`. Renting a machine needs Eugene's yes with a price.
2. Eugene uploads the Basic zip, covers, videos and text. Merging PR #40 is not needed for that.
3. Before merging PR #40: if code outside the portal files changes, run the full check again. Merging is a production deploy and Eugene's alone.

## Commands
    CHECK_TIMEOUT_S=2700 MFT_RELEASE=1 bash tools/check.sh
    bash tools/build-portals.sh
The zips land in `out/` (not in git). On a slow machine the default 1,500 s limit cuts the release check off: every test after it then reads as failed with "browser has been closed". Run it alone, in the background.

## Flaky tests
| Test | Why | State |
|---|---|---|
| `043 F1b` (pictures held 6 s) | The old page was still loading pictures when the hold began, so its request was counted as a second ask | Fixed. Under load: 5 of 15 failed before, 0 of 8 after |
| `egg hatch juice ... identical` | Compared a creature id that ends in a page-wide counter, which moves with time | Fixed. Under load: 3 of 10 failed before, 0 of 8 after |
| Portal test, phone size, last tour step | Looked once for Auto-place after 0.3 s and missed it | Fixed. 2 failures seen before; 9 of 9 and a full portal run passed after |
| `waiting for a fusion` | Failed once on 27 Dec on a loaded machine. Expects the clock to read 1:04 to 1:06, so a slow machine may miss it (not proven) | Not changed. Not seen failing on 28 Dec |
| `039 B`, `043 F1a`, `043 F3, F4` | On the quarantine list in `tests/run.mjs` | Not changed. All passed on 28 Dec |

## Polish seen, not blocking
- Phone, last tour step: once, Auto-place sat half under the bottom bar. Its top half still shows.
- 821x462 window: Cinder's bubble covers the top of the fusion result, and the essence hint covers part of the island.

## Do not touch
- `main`: never merge or push. Save format, ad IDs, product IDs, prices, odds.
- The `-basic` zip goes up first. The other CrazyGames zip has ads, which Basic Launch does not allow.
- Do not reuse the 20 Dec covers (`mft/portal-assets`): old lettering and a studio line, and CrazyGames allows only the title.
- Do not use the 20 Dec description: it says every species is "painted by hand", which is not true.
