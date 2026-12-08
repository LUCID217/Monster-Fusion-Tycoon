# 060: Marketing clip pipeline (capture, cut, five languages)

**Status:** done (report 084, 2026-12-08): ffmpeg installed, the 6 sample clips cut and burnt in 5 languages, self-check OK after a colour-range fix; built in report 080
**Written:** 2026-12-08 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
ETS marketing now runs on Monster Fusion Tycoon: ~14 new clips a week, each in 5 languages (EN, ES, PT-BR, ID, FIL), ~70 posts. Build a tool that records real gameplay from the **live** game by script, cuts vertical 15-30 s clips, and burns in the CTA pill and end card per language. This brief builds the tool and one **sample batch** for Eugene to judge the look. Weekly production runs come later, after he has seen it.

Eugene's decisions (chat, 8 Dec 2026): capture is by Playwright script on the live MFT site with `?notrack=1`; moments are hatching, the fusion reveal and the Dex; output vertical 1080×1920, 15-30 s; pill and end card burnt in for EN/ES/PT-BR/ID/FIL; hand-off as the ets-creative table.

## Do
1. **Tool folder** `tools/clips/` (Node, ES modules, uses the Playwright already used by `tests/run.mjs`; no new npm dependency). Add `tools/clips/README.md`: what it does, how to run it, where output goes.
2. **Preflight** (`tools/clips/preflight.mjs`): checks `ffmpeg` and `ffprobe` are on PATH and prints their versions. If ffmpeg is missing, **stop and report under Needs Eugene**; do not install anything.
3. **Capture** (`tools/clips/capture.mjs`):
   - Target `https://monster-fusion-0125bf.netlify.app/?notrack=1` (URL in a config at the top of the file, never scattered).
   - Always a **fresh, throwaway browser context** (no persistent profile), so no real save is read or written. Mobile viewport 432×768 CSS px with deviceScaleFactor 2.5 (gives 1080×1920), touch on.
   - Starting state: either a new game (Cinder's tutorial, for hatch clips) or a save injected with `addInitScript` before load, built from the shapes the tests already use (`tests/run.mjs`, `tests/fixtures/`). Saves must be valid for the **live** schema (10); read the version from the live page, don't assume.
   - Three scripted moments, each a function that drives the real UI (find selectors by reading `js/ui*.js`; no changes to game code):
     - **hatch**: tap an egg until it hatches, hold on the reveal ~2 s.
     - **fusion**: in the Den pick two parents, show the odds preview, press Fuse, hold on the reveal ~2 s.
     - **dex**: open the storybook Dex and page through it (filled entries and silhouettes).
   - Variety: each run takes a seed and varies parent pairs, eggs and Dex pages, so 14 clips a week are not the same clip. Record what each clip shows (creature names, rarity) in a `manifest.json`.
   - Recording: try Playwright `recordVideo` at 1080×1920 first. If it looks blocky on fast motion (compare a frame against a `page.screenshot` at the same moment), switch to CDP `Page.startScreencast` frames (JPEG quality ≥ 90) into an image sequence. Say in the report which was used and why.
   - The game must show **no dev kit, no test overlays, no console errors**; fail the capture if the page logs an error.
4. **Cut** (`tools/clips/cut.mjs`): from each raw capture make one **text-free master**: H.264 High, yuv420p, 30 fps, 1080×1920, 15-30 s, `-preset veryfast -crf 20`, `+faststart`, with a silent AAC stereo track (some platforms reject video with no audio). Shape: hook in the first ~2 s (the egg wobble or the two parents side by side), build-up, payoff (the reveal). Trim dead time (loading, waits); never speed-ramp in a way that misrepresents the game.
5. **Overlays** (`tools/clips/overlays.mjs` + `tools/clips/overlay.html`): render the pill and end card as transparent PNGs with Playwright from HTML/CSS (handles á, ã, ñ cleanly), one set per language, from this table (ets-marketing, word for word):

   | Lang | Pill | Bio line | Sub line |
   |---|---|---|---|
   | EN | PLAY FREE | link in bio | in your browser · no download |
   | ES | JUEGA GRATIS | enlace en el perfil | en tu navegador · sin descargas |
   | PT-BR | JOGUE GRÁTIS | link na bio | no navegador · sem download |
   | ID | MAIN GRATIS | link di bio | di browser · tanpa unduhan |
   | FIL | LARUIN NANG LIBRE | link sa bio | sa browser · walang download |

   - Pill: yellow, small, bottom third above the platform UI safe zone (keep clear of the bottom ~320 px and right ~140 px where TikTok/Reels put buttons), on from ~3 s to the end card.
   - End card: last ~2 s, the game name "Monster Fusion Tycoon", the bio line large and the sub line small, over a blurred or dimmed last frame. Studio identity only: "Ebon Tide Studios" may appear; no personal name, face or location.
   - Strings live in one file `tools/clips/strings.json`; the ID and FIL rows are marked `"draft": true`.
6. **Burn** (`tools/clips/burn.mjs`): master + overlay PNGs → one MP4 per language with ffmpeg `overlay` (timed with `enable=`). Same encode settings as the master.
7. **One command** `node tools/clips/make.mjs --week 2026-W50 --count N --seed S` runs capture → cut → overlays → burn and writes to `output/clips/<week>/` (already gitignored):
   - `<id>/master.mp4`, `<id>/<id>_<lang>.mp4` for the 5 languages, `<id>/cover.jpg` (payoff frame), `manifest.json`.
   - Ids: `mft-<week>-<nn>-<moment>` (e.g. `mft-2026-W50-03-fusion`).
   - `handoff.md`: the ets-creative table, one row per clip with its 5 language files grouped under it: `id · game · type · source · languages done · file paths · hook or angle (calm or high-energy) · real-gameplay check · CTA pill and end card present · anything unchecked` (always lists "ID and FIL strings not native-checked").
   - `sheet.jpg`: contact sheet, one row per clip (hook frame, mid frame, payoff frame, end card in EN).
8. **Self-check** (`tools/clips/verify.mjs`, run at the end of `make.mjs`): every output passes ffprobe for 1080×1920, 30 fps, h264, yuv420p, 15 ≤ duration ≤ 30 s, has an audio stream; each clip has all 5 language files. Any failure exits non-zero.
9. **Sample batch:** run it with `--count 6` (2 hatch, 2 fusion, 2 dex) = 30 files. That's what Eugene judges.

## Done when
`node tools/clips/make.mjs --week 2026-W50 --count 6 --seed 1` finishes with the self-check passing, `output/clips/2026-W50/` holds 6 masters, 30 language files, `handoff.md` and `sheet.jpg`, and `bash tools/check.sh` passes.

## Out of scope
- Any change under `js/`, `css/`, `index.html`, `dist/`, `assets/`, `_final_art/`, `_prompts/`, `configs/`, the save schema or the tests' existing groups. The tool only reads the game.
- Posting, scheduling, Buffer, or any social account. Nothing leaves the laptop.
- Music or sound design (silent track only; Eugene decides music later).
- Paid-ad openings, thumbnails beyond `cover.jpg`, Orbit Rush clips.
- Netlify: no deploy, no preview, no push of anything that triggers one.
- Changing the CTA strings. If a string looks wrong, report it.

## Read first
- `CLAUDE.md` (hard rule 7 and the sign-off list), top of `NOTES.md`
- `js/ui.js`, `js/ui_hatch.js`, `js/ui_den.js`, `js/dex.js`, `js/ui_tutorial.js` (selectors and flow only)
- `tests/run.mjs` around the `launch`/`addInitScript` helpers, and `tests/fixtures/` (save shapes)

## Housekeeping
Branch `tools/clip-pipeline` from `origin/main`. Don't run while another Claude Code session (e.g. the overnight queue) is using this folder. Commit the tool only (no video files: `output/` is ignored). Don't push. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0), including: capture method used, clip run time per clip, total size of the sample batch, and anything in the live game that made a moment hard to script. Mark this brief done; update `NOTES.md` and the Current milestone line.
