# tools/clips: marketing clip pipeline (brief 060)

Records real gameplay from the **live** game by script, cuts vertical 1080×1920 clips of 15-30 s, and burns in the CTA pill and end card in five languages (EN, ES, PT-BR, ID, FIL). The output is the ets-creative hand-off. Nothing here posts, schedules or uploads anything: everything stays on the laptop.

The tool only reads the game. It changes nothing under `js/`, `css/`, `dist/` or the save schema.

## Run it

```
node tools/clips/make.mjs --week 2026-W50 --count 6 --seed 1
```

- `--count N`: clips to make. Moments take turns: hatch, fusion, dex, hatch, ... (`--moments` changes the cycle).
- `--seed S`: same seed, same eggs, pairs and Dex pages. Use a new seed each week.
- `--capture-only`: no ffmpeg needed. Captures, overlays, `cover.jpg`, `sheet.jpg`, `handoff.md` and `manifest.json` (planned lengths), but no MP4s and no self-check. Exits 3 when ffmpeg is missing, because the batch is not finished.
- `--reuse`: use each clip's existing `raw/capture.json` instead of capturing again. Run this after `--capture-only` once ffmpeg is installed, to cut what was already captured.

Without `ffmpeg` and `ffprobe` on PATH, `make.mjs` stops before capturing anything (exit 2). The tool never installs anything.

Needs: Node, the `playwright` package and its Chromium (the same ones `tests/run.mjs` uses; `NODE_PATH` set as for `tools/check.sh`), and `ffmpeg` + `ffprobe` on PATH for the MP4s. Run time is about 1.5 min per clip on Eugene's PC (most of it is building the keeper save by hatching eggs).

## Output: `output/clips/<week>/` (gitignored)

| File | What |
|---|---|
| `<id>/master.mp4` | text-free master: H.264 High, yuv420p, 30 fps, 1080×1920, CRF 20, `+faststart`, silent AAC stereo |
| `<id>/<id>_<LANG>.mp4` | one per language: pill from ~3 s, end card for the last ~2 s |
| `<id>/cover.jpg` | the payoff frame, full size |
| `<id>/raw/` | the capture: `frames/*.jpg`, `capture.json` (segments, marks, what it shows), `cut.ffconcat`, `cut.json` |
| `_overlays/` | `<LANG>_pill.png`, `<LANG>_end.png` (transparent 1080×1920) |
| `manifest.json` | the batch: seed, source, save schema, and per clip what it shows (creature names, rarity), length, timings |
| `handoff.md` | the ets-creative table, one row per clip with its 5 files grouped under it |
| `sheet.jpg` | contact sheet: one row per clip (hook, mid, payoff, end card in EN) |

Ids: `mft-<week>-<nn>-<moment>`, for example `mft-2026-W50-03-dex`.

## The steps (one script each, all runnable alone)

| Script | Does |
|---|---|
| `preflight.mjs` | ffmpeg and ffprobe on PATH? Prints versions, or exits 2 |
| `capture.mjs` | builds a keeper save on the live site, records one moment (`--moment hatch\|fusion\|dex --seed S --out dir`) |
| `cut.mjs` | raw capture → `master.mp4` (`--raw <id>/raw --out <id>/master.mp4`) |
| `overlays.mjs` + `overlay.html` | pill and end card PNGs per language, from `strings.json` |
| `burn.mjs` | master + overlays → the 5 language files |
| `verify.mjs` | self-check of a week (`--week 2026-W50`): size, fps, codec, pixel format, length, audio, all 5 languages |
| `make.mjs` | all of the above in order |
| `selftest.mjs` | checks the pure parts (cut plan, ffconcat list, burn arguments, probe check) without a browser or ffmpeg |
| `compare_capture.mjs` | recordVideo vs CDP screencast on the same screen (why the tool uses screencast) |

## How a capture works

1. **Fresh browser, no profile.** Every capture uses a throwaway Playwright context (mobile, touch, 432×768 CSS px at device scale 2.5 = 1080×1920, service workers blocked). No real save is read or written.
2. **Keeper save, built by playing.** A new game on the live site writes a fresh save; its `version` is the live schema (read, never assumed). The tool marks Cinder's tour and the one-time hints as seen and tops up the purse (`CAPTURE.purse`), then hatches 14-44 eggs through the real Shop. Every creature and Dex entry is the game's own.
3. **The moment.** The recording context starts from that save (seeded with `addInitScript` before the page loads) and a script taps the real UI:
   - **hatch**: 4-5 eggs (mystery or an element, seeded), three taps each, the last reveal held ~2.4 s.
   - **fusion**: two parents picked (seeded), the odds preview, Fuse, the reveal; then the newborn is fused again with a seeded partner. The fusion timer is cut, not sped up (the clip shows the bar starting and finishing).
   - **dex**: the storybook Dex on its fullest element, two hybrid pages of silhouettes, then two more elements with a species opened on each.
4. **Fails loudly** if the page logs any error, the dev kit is on screen, or Cinder's tutorial opens.

### Capture method: CDP screencast

`compare_capture.mjs` recorded the same Dex page turn with Playwright `recordVideo` (size 1080×1920) and with `Page.startScreencast` (JPEG quality 92). `recordVideo` draws the page at its CSS size, 432×768, in the top-left corner of the frame: 84% of every frame is grey padding, so it can never give a sharp 1080×1920 clip. Screencast frames are full device resolution. Screencast sends a frame only when the screen changes (about 29 fps during motion); the cut holds each frame until the next one arrives, so timing stays real.

## Strings

`strings.json` holds the CTA table from ets-marketing, word for word. ID and FIL are marked `"draft": true` until a native speaker checks them; the hand-off always says so. Never change a string from code: report it.

## Safe zones

Nothing is drawn in the bottom 320 px or the right 140 px (TikTok and Reels buttons). `overlays.mjs` measures every text box and fails if one crosses into those zones; long lines (ES "enlace en el perfil", FIL "LARUIN NANG LIBRE") shrink to fit.
