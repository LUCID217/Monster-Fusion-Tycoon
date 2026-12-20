# Portal page assets: Monster Fusion Tycoon (launch 28 Dec 2026)

Made 20 Dec 2026 on `mft/portal-assets` (from `mft/launch-2026-12` 6fff0d3, Keepers included). Marketing only: no game code changed.
Sizes and fields come from `_reports/2026-12-20-portal-packages.md`. `sheet.jpg` shows every file below with its label.

## Covers (`covers/`, PNG + JPG q92 of each)
Two looks for every size. **A** = fire and ice creatures fusing into a crystal creature, with a violet glow between them. **B** = the floating islands with a row of creatures in front.
The title is the only text on any cover. There are no borders.

| File | Portal field |
|---|---|
| `crazygames-1920x1080-A/B` | CrazyGames Developer Portal: cover **1920x1080** (landscape) |
| `crazygames-800x1200-A/B` | CrazyGames: cover **800x1200** (portrait) |
| `crazygames-800x800-A/B` | CrazyGames: cover **800x800** (square) |
| `itch-630x500-A/B` | itch.io edit page: **Cover image** (630x500) |

Pick A or B per portal. Upload the PNG; the JPG is there in case an upload form wants a smaller file.

**The wordmark is a placeholder.** It is set in the game's display font (Alegreya SC ExtraBold) with a gold bevel, a violet outline and "by Ebon Tide Studios". It stands in until a real logo exists. `Anchor Art/Monster fusion Icon.jpg` has lettering, but it carries a Grok watermark and a fire + leaf pairing, so it was not used. When a logo arrives, replace `wordmark()` in `tools/covers.py` with that file and run the script again.

## Screenshots (`screenshots/`, JPG q92)
Real game screens from the launch build, set up with a rich test save: five element islands with Keepers and trainers, hybrids, Mastered monsters and a full Bestiary. No dev kit is visible.
- `portrait-*` is 1080x1920 (phone).
- `landscape-*` is 1920x1080 (desktop).

| # | File | Moment |
|---|---|---|
| 1 | `*-1-islands`, `*-1b-islands-close` | Floating island menagerie with Keepers and trainers at their huts (overview and a closer view) |
| 2 | `*-2-fusion-helix`, `*-2b-fusion-card` | Fusion Chamber helix, then the new-species card |
| 3 | `*-3-bestiary` | Bestiary page (375/375) |
| 4 | `*-4-mythic-card` | Mythic, Mastered creature card |
| 5 | `*-5-trainer-lesson` | Ember trainer Rin's lesson window |
| 6 | `*-6-hatch-egg`, `*-6b-hatch-reveal` | Egg hatch: the cracked egg, then the reveal |

Where they go:
- **itch.io:** Screenshots. Upload 3-5 of the portrait set, for example 1, 2, 4, 5 and 6b.
- **CrazyGames:** has no screenshot field. Use them for the preview video and for social posts.

## Videos
The CrazyGames preview videos are **not** in this folder. They are 15-20 s, silent, 1080p, landscape 16:9 plus portrait 2:3, and open on the cover. They are made on the laptop under the clip rules: full HD, calm pace, smooth playback. Eugene OKs a sample first.

## Re-making
Run these from the repo root:
- `python3 _marketing/portal-2026-12/tools/covers.py` needs Pillow, numpy, fontTools and brotli.
- For the screenshots, first run `python3 -m http.server 8131`, then `NODE_PATH=<playwright node_modules> node _marketing/portal-2026-12/tools/shots.mjs /tmp/shots both`. It captures several frames per moment. Choose the frames and copy them here as JPG.
- `python3 _marketing/portal-2026-12/tools/sheet.py` rebuilds `sheet.jpg`.
