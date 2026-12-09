# tools/clips: marketing clip pipeline (brief 060)

Records real gameplay from the **live** game by script, cuts vertical 1080×1920 clips of 8-12 s with sound effects, and burns in the logo, the studio watermark, the CTA pill and the end card in five languages (EN, ES, PT-BR, ID, FIL).

**Clip shape (briefs 063, 066):** the 2C logo (sun bear + ptarmigan, `brand/logo_2C.png`) over gameplay already moving: fading in over 0.1 s, fully on screen and still from 0.1 s to 1.9 s so it can be read, fading out over 0.25 s and gone by 2.2 s. Then straight into the action (taps, crack, fusion, Dex pages), cutting only waits; the payoff; the studio watermark (`brand/watermark_ets.png`, white on a soft dark pill, 60%) from the logo's fade-out to the end card; the pill from ~2.3 s; the end card (the 2C logo, "link in bio" and the sub line) for the last 2 s. Total 8-12 s. Lengths and timings live in `config.json`, not in code. Sound effects are synthesised by our own code (`sfx/`, see its README): no music, no samples. The output is the ets-creative hand-off. Nothing here posts, schedules or uploads anything: everything stays on the laptop.

The tool only reads the game. It changes nothing under `js/`, `css/`, `dist/` or the save schema.

## Run it

```
node tools/clips/make.mjs --week 2026-W50 --count 6 --seed 1
```

- `--count N`: clips to make. Moments take turns: hatch, fusion, dex, hatch, ... (`--moments` changes the cycle).
- `--seed S`: same seed, same eggs, pairs and Dex pages. Use a new seed each week.
- `--capture-only`: no ffmpeg needed. Captures, overlays, `cover.jpg`, `sheet.jpg`, `handoff.md` and `manifest.json` (planned lengths), but no MP4s and no self-check. Exits 3 when ffmpeg is missing, because the batch is not finished.
- `--reuse`: use each clip's existing `raw/capture.json` instead of capturing again. Run this after `--capture-only` once ffmpeg is installed, or to recut a week after the shape or sounds change.
- A run never deletes an earlier run's files: MP4s, covers, sheet, hand-off, manifest and overlays already in the week folder are moved to `_replaced/<date-time>/` with a `REPLACED.md` note first. Don't post anything from `_replaced/`.

Without `ffmpeg` and `ffprobe` on PATH, `make.mjs` stops before capturing anything (exit 2). The tool never installs anything.

Needs: Node, the `playwright` package and its Chromium (the same ones `tests/run.mjs` uses; `NODE_PATH` set as for `tools/check.sh`), and `ffmpeg` + `ffprobe` on PATH for the MP4s. Run time is about 1.5 min per clip on Eugene's PC (most of it is building the keeper save by hatching eggs).

## Output: `output/clips/<week>/` (gitignored)

| File | What |
|---|---|
| `<id>/_master-no-text.mp4` | the text-free master (brief 066 renamed it from `master.mp4`): **not a clip to watch or post**, only the source the language files are burnt from. No logo, pill, watermark or end card on it. H.264 High, yuv420p, 30 fps, 1080×1920, CRF 20, `+faststart`, AAC stereo 48 kHz with the sound effects at about -14 LUFS |
| `<id>/<id>_<LANG>.mp4` | **the clips to watch and post**, one per language: logo 0-2.2 s, watermark from 1.9 s, pill from ~2.3 s, end card for the last 2 s; the master's sound copied |
| `<id>/cover.jpg` | the payoff frame, full size |
| `<id>/raw/` | the capture: `frames/*.jpg`, `capture.json` (segments, marks, what it shows), `cut.ffconcat`, `cut.json` (windows kept, sound cues), `sfx-mix.wav` (the mix before loudnorm) |
| `_overlays/` | `<LANG>_logo.png`, `<LANG>_pill.png`, `<LANG>_watermark.png`, `<LANG>_end.png` (transparent 1080×1920) and `boxes.json` (where each draws, for the self-check) |
| `manifest.json` | the batch: seed, source, save schema, shape, audio, and per clip what it shows (creature names, rarity), length, timings, sounds |
| `_replaced/<date-time>/` | an earlier run's files, kept, with `REPLACED.md` |
| `handoff.md` | the ets-creative table, one row per clip with its 5 files grouped under it |
| `sheet.jpg` | contact sheet: one row per clip, as cut (logo at 0.5 s, mid, payoff, end card; EN) |

Ids: `mft-<week>-<nn>-<moment>`, for example `mft-2026-W50-03-dex`.

## The steps (one script each, all runnable alone)

| Script | Does |
|---|---|
| `preflight.mjs` | ffmpeg and ffprobe on PATH? Prints versions, or exits 2 |
| `capture.mjs` | builds a keeper save on the live site, records one moment (`--moment hatch\|fusion\|dex --seed S --out dir`) |
| `recipes.mjs` | per moment: which windows of footage the clip keeps and where the sounds go |
| `cut.mjs` | raw capture → `_master-no-text.mp4` with the sound mix (`--raw <id>/raw --out <id>/_master-no-text.mp4`) |
| `sfx/synth.mjs` | the sound effects, made in code (`--out <dir>` writes them as WAVs to listen to) |
| `overlays.mjs` + `overlay.html` | logo, pill, watermark and end card PNGs per language, from `strings.json` and `brand/` |
| `burn.mjs` | master + overlays → the 5 language files |
| `verify.mjs` | self-check of a week (`--week 2026-W50`): size, fps, codec, pixel format, length 8-12 s, audio at -14 LUFS ± 1.5 and not clipping, logo on screen at 0.5 s and 1.8 s and gone at 2.4 s, pill not there at 2.2 s and on screen mid-clip, watermark on screen mid-clip, the end card's logo and pill in the last second, all 5 languages |
| `make.mjs` | all of the above in order |
| `selftest.mjs` | checks the pure parts (cut plan and recipes, sound cues, synthesised sounds, ffconcat list, burn arguments, probe and loudness checks) without a browser or ffmpeg |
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

## Brand files (brief 066)

`brand/logo_2C.png` (900 px wide, transparent) and `brand/watermark_ets.png` are committed. They are made by `tools/brand/make_logo.mjs` (brief 065, drawn in code, no image model):

```
node tools/brand/make_logo.mjs --clip-assets tools/clips/brand
```

The run gives byte-identical files. Where the logo and watermark sit, how long the logo holds and the watermark's opacity are in `config.json` (`logo`, `watermark`), not in code.

## Strings

`strings.json` holds the CTA table from ets-marketing, word for word. ID and FIL are marked `"draft": true` until a native speaker checks them; the hand-off always says so. Never change a string from code: report it.

## Safe zones

Nothing is drawn in the bottom 320 px or the right 140 px (TikTok and Reels buttons). `overlays.mjs` measures every text box and fails if one crosses into those zones; long lines (ES "enlace en el perfil", FIL "LARUIN NANG LIBRE") shrink to fit.

## How a clip is cut (brief 063)

`recipes.mjs` picks windows of real footage per moment, in order:

- **hatch**: the first egg tapped open (taps, crack, reveal), one egg from the middle (dropped if the clip would run past 12 s), the last egg held on its reveal. The egg fades out and the creature's picture fades in after "It hatched!", so the hold starts on the first frame where the picture has appeared (brief 066: `cut.mjs` `withPicture` reads the picture's ink in `config.json` `hatchPicture.box`; about 0.28 s after the card opens in W50).
- **fusion**: two creatures tapped, the odds, Fuse and the bar starting, the reveal; then the newborn fused again and held on its reveal. The fusion timer is cut, never sped up. The first round is dropped if the clip would run long.
- **dex**: the fullest element's page turning to the silhouettes, one species opened, then the last species opened and held.

Times come from what `capture.mjs` recorded and its fixed waits, snapped to the screencast's own record of when the screen changed (a new frame after a still stretch). Any still stretch longer than `idle.keepSec` (0.7 s) is cut down to that, except the payoff hold. If `capture.mjs`'s moment scripts change their waits, change the offsets at the top of `recipes.mjs`.
