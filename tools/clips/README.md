# tools/clips: marketing clip pipeline (briefs 060, 063, 066, 087, 098, 100)

Records real gameplay from the **live** game by script, cuts vertical 1080×1920 clips of 7-10 s with sound effects, and burns in the hook line, the studio watermark, the rarity pops, the CTA pill and the end card in five languages (EN, ES, PT-BR, ID, FIL).

**Clip shape (briefs 087, 098 and 100; all numbers in `config.json`):**
- **Frame 0** is gameplay already moving, cropped to the action: hatch starts mid-tap on the first egg; fusion on its two parents, zoomed (two crops of the den's own parent cards), as Fuse is pressed; Dex on a settled species card. Always a sharp creature or egg at least 40% of the width. Never a menu or a full-screen logo, and never the den's odds panel or the "Fusion in progress" screen.
- **No game text around an egg** (brief 100): while an egg is being tapped, the frame never shows the Shop's odds, prices, unlock lines or headings, or the currency counters. Reveals keep their own framing: a strip of the counters still shows at the top of a reveal on the creature card.
- **The hook line** (`strings.json` `hook.<moment>.<n>`: a pool per moment; each clip takes the next line, never the one the clip before it had, and a line too long for the box at full size in any language is skipped), big in the top band, from frame 0 for 2.5 s. The 2C logo is **only on the end card** (the last 1.5 s). The small studio watermark stays, from frame 0 to the end card.
- **The first reveal is on screen by 1.5 s.** At each reveal the creature picture fills about 60% of the frame width (55% at least).
- **Every reveal is held** (brief 098): at least 1.0 s sharp and settled, the last at least 1.2 s. The game pops a creature in over 0.3-1.5 s; the cut goes to just before it has settled (`settle.mjs`). A hold longer than the footage stays on the last real frame, when the game's screen is still anyway. Hatch clips have 3 eggs.
- **The best reveal last** (highest rarity, then a new species), held about 1.5 s before the end card, so the clip loops.
- **Attention beats:** every beat is a visual change with its own sound, on a real event: a punch-in on a tap or press, a ±3° rotation kick on a crack, a whip between eggs, rounds or pages, a 2-frame white flash and (when earned) a rarity ring and pop on each reveal, the end card. At least one in 0-2, 2-5 and 5-9 s, never more than 3 s without one, at most 3 flashes a second.
- **Rarity pops are the game's own:** none for a common unless it is a new species; uncommon, rare, epic and legendary get a bigger beat and their own word (LEGENDARY! is EN only so far). The pop sits over the top of the glow ring, clear of the game's own text. Rarity and the new-species flag are read from the game's reveal.
- **Speed:** taps, cracks and reveal animations at 1.3x (Eugene, 11 Dec); holds at 1x; nothing faster. The fusion timer and the odds are not shown. Sounds stay on their real events after the speed change and are never pitched up.
- **Mix per week:** about 60% hatch, 30% fusion, 10% Dex (`config.json` `mix`).

**Music (brief 098).** Put the licensed tracks in `tools/clips/music/` as `a-<name>.mp3`, `b-<name>.mp3`, `c-<name>.mp3`, with one `LICENCE.md` beside them (each track's page, author, licence and date). The tool never downloads music. The tracks rotate in clip order (01 = a, 02 = b, ...), sit about 12 dB under the reveal sting (`config.json` `music`), start at frame 0 and fade out over the end card, and are never sped up. They are mixed into the language files only, so changing the music needs no new cut. The MP3s are gitignored (this repo is public).

Sound effects are synthesised by our own code (`sfx/`), no samples. Nothing here posts, schedules or uploads anything: everything stays on the laptop.

The tool only reads the game. It changes nothing under `js/`, `css/`, `dist/` or the save schema.

## Run it

```
node tools/clips/make.mjs --week 2026-W51 --count 14 --seed 51
```

- `--count N`: clips to make. The moments follow the week's mix (`config.json` `mix`, spread out); `--moments a,b,c` sets a fixed cycle instead.
- `--seed S`: same seed, same eggs, pairs and Dex pages. Use a new seed each week.
- `--capture-only`: no ffmpeg needed. Captures, overlays, `cover.jpg`, `sheet.jpg`, `handoff.md` and `manifest.json` (planned lengths), but no MP4s and no self-check. Exits 3 when ffmpeg is missing, because the batch is not finished.
- `--only 01,03,04`: make just these clips of the week again, with the `--count` and `--seed` the week was made with. The other clips' files stay as they are; the hand-off, sheet, manifest and `_upload/` are rebuilt for the whole week. Music and hook lines stay with their clip numbers. A clip that can't be made is dropped, and said so.
- `--reuse`: use each clip's existing `raw/capture.json` instead of capturing again. Run this after `--capture-only` once ffmpeg is installed, or to recut a week after the shape or sounds change.
- A run never deletes an earlier run's files: MP4s, covers, sheet, hand-off, manifest and overlays already in the week folder are moved to `_replaced/<date-time>/` with a `REPLACED.md` note first. Don't post anything from `_replaced/`.

Without `ffmpeg` and `ffprobe` on PATH, `make.mjs` stops before capturing anything (exit 2). The tool never installs anything.

Needs: Node, the `playwright` package and its Chromium (the same ones `tests/run.mjs` uses; `NODE_PATH` set as for `tools/check.sh`), and `ffmpeg` + `ffprobe` on PATH for the MP4s. Run time is about 1.5 min per clip on Eugene's PC (most of it is building the keeper save by hatching eggs).

## Output: `output/clips/<week>/` (gitignored)

| File | What |
|---|---|
| `<id>/_master-no-text.mp4` | the text-free master (brief 066 renamed it from `master.mp4`): **not a clip to watch or post**, only the source the language files are burnt from. No logo, pill, watermark or end card on it. H.264 High, yuv420p, 30 fps, 1080×1920, CRF 20, `+faststart`, AAC stereo 48 kHz with the sound effects at about -14 LUFS |
| `<id>/<id>_<LANG>.mp4` | **the clips to watch and post**, one per language: hook line 0-2.5 s, watermark to the end card, rarity pops at their reveals, pill from ~2 s, end card (with the 2C logo) for the last 1.5 s; the master's sound copied |
| `<id>/cover.jpg` | the payoff frame, full size |
| `<id>/raw/` | the capture: `frames/*.jpg`, `capture.json` (segments, marks, what it shows), `cut.ffconcat`, `cut.json` (windows kept, sound cues), `sfx-mix.wav` (the mix before loudnorm) |
| `_overlays/` | `<LANG>_hook_<moment>_<n>.png`, `<LANG>_pop_*.png`, `<LANG>_pill.png`, `<LANG>_watermark.png`, `<LANG>_end.png` (transparent 1080×1920) and `boxes.json` (where each draws, and per clip the game's own text, buttons and frame-0 subject, for the self-check) |
| `manifest.json` | the batch: seed, source, save schema, shape, audio, and per clip what it shows (creature names, rarity), length, timings, sounds |
| `_replaced/<date-time>/` | an earlier run's files, kept, with `REPLACED.md` |
| `_music-test/` | clip 01 and the first fusion clip (EN) under every track, to compare by ear. **Not for posting** |
| `handoff.md` | the ets-creative table, one row per clip with its 5 files grouped under it |
| `sheet.jpg` | contact sheet: one row per clip, as cut (logo at 0.5 s, mid, payoff, end card; EN) |

Ids: `mft-<week>-<nn>-<moment>`, for example `mft-2026-W50-03-dex`.

## The steps (one script each, all runnable alone)

| Script | Does |
|---|---|
| `preflight.mjs` | ffmpeg and ffprobe on PATH? Prints versions, or exits 2 |
| `capture.mjs` | builds a keeper save on the live site, films one moment on the stepped clock (`--moment hatch\|fusion\|dex --seed S --out dir`) |
| `settle.mjs` | measures when each captured reveal has stopped moving, into `capture.json` (`settledAt`), and where a fusion reveal's last fade-in starts to move (`popAt`) |
| `recipes.mjs` | per moment: which windows of footage the clip keeps and where the sounds go |
| `cut.mjs` | the clip plan (`planClip`) and raw capture → `_master-no-text.mp4` with the sound mix (`--raw <id>/raw --out <id>/_master-no-text.mp4`) |
| `sfx/synth.mjs` | the sound effects, made in code (`--out <dir>` writes them as WAVs to listen to) |
| `music.mjs` | reads the tracks, sets their level under a clip, and finds which track a file carries |
| `overlays.mjs` + `overlay.html` | hook lines, rarity pops (3 landing steps), pill, watermark and end card PNGs per language, from `strings.json` and `brand/` |
| `render.mjs` | draws a clip's planned frames (crop, zoom, punch, kick, whip, flash, ring) in Chromium |
| `burn.mjs` | master + overlays + music → the 5 language files |
| `verify.mjs` | self-check of a week (`--week 2026-W51`): size, fps, codec, pixel format, length 7-10 s, audio at -14 LUFS ± 1.5 and not clipping; from the plan: first reveal by 1.5 s, creature ≥ 55% of the width at each reveal, the pill never over the creature, a beat (visual and sound) in each window and no gap over 3 s, ≤ 3 flashes a second, nothing over 1.3x, every reveal sharp for 1.0 s (the last 1.2 s), the pop over no game text, the pill over no game button, frame 0, no odds panel or progress bar in a fusion clip, no game text in a hatch clip's egg frames (captures from before brief 100 have no boxes, and their line says they were not checked); from the pictures: the hook line at 0.3 and 2.0 s, no title logo at 0.5 and 1.2 s, the pill mid-clip, the end card's logo and "link in bio" in the last second, each held creature still; from the sound: the manifest's track, at its level; all 5 languages |
| `clean.mjs` | `--week 2026-W51`: after a passing self-check, deletes the week's raw frames (about 2 GB). `capture.json` stays, so the self-check still runs; cutting again needs a new capture |
| `make.mjs` | all of the above in order |
| `selftest.mjs` | checks the pure parts (step waits, repeats, profiles, the calm-hd plan, the smooth check's holds, cut plan and recipes, sound cues, synthesised sounds, ffconcat list, burn arguments, probe and loudness checks) without a browser or ffmpeg |
| `clock.js` | the stepped clock, put into the recording page (see "Capture method") |
| `smooth.mjs` | distinct frames per second of a clip, play, holds and end card apart |
| `run-calm-hd.sh` | one calm HD sample clip per moment (profile `calm-hd`) |
| `compare_capture.mjs` | history: recordVideo vs CDP screencast on the same screen (neither is used now: captures are stepped) |

## How a capture works

1. **Fresh browser, no profile.** Every capture uses a throwaway Playwright context (mobile, touch, the 390×693 CSS px phone layout, service workers blocked), in a browser started with `--force-device-scale-factor` (`config.json` `capture`). No real save is read or written.
2. **Keeper save, built by playing.** A new game on the live site writes a fresh save; its `version` is the live schema (read, never assumed). The tool marks Cinder's tour and the one-time hints as seen and tops up the purse (`CAPTURE.purse`), then hatches 14-44 eggs through the real Shop. Every creature and Dex entry is the game's own.
3. **The moment.** The recording context starts from that save (seeded with `addInitScript` before the page loads) and a script taps the real UI:
   - **hatch**: 4-5 eggs (mystery or an element, seeded), three taps each, the last reveal held ~2.4 s. Once an egg is up, the Shop page behind its card is scrolled to the place that leaves the most room round the egg with no page text in it, and every line of text still on screen is recorded with its box (`events[].noShow`). If no place leaves room, the capture stops with "no place on the Shop page leaves the egg clear": the Shop's layout has changed, or a long name in the Monster shop wraps.
   - **fusion**: two parents picked (seeded), the odds preview, Fuse, the reveal; then the newborn is fused again with a seeded partner. The fusion timer is cut, not sped up (the clip shows the bar starting and finishing).
   - **dex**: the storybook Dex on its fullest element, two hybrid pages of silhouettes, then two more elements with a species opened on each.
4. **Fails loudly** if the page logs any error, the dev kit is on screen, or Cinder's tutorial opens.

### Capture method: the stepped clock, lossless, in real device pixels (15 Dec, port of Orbit Rush job 005)

**The kit never films in real time** (Eugene, 14 Dec). The old method (a CDP screencast of the live page, JPEG, brief 087) got about 29 pictures a second on this laptop and fewer when it was busy, so clips stuttered. Now:

- `clock.js` goes into the **recording** context first, before the save seed and the game (`addInitScript`). It makes the page's time virtual: `requestAnimationFrame`, `performance.now`, `Date.now`, `new Date()`, `setTimeout` / `setInterval` and CSS animations and transitions all move exactly 1/60 s per step. The page boots with the clock running in real time; just before the moment the recorder freezes it. Building the keeper save stays in real time, in a context without the clock.
- Each step is one `__clock.step()` and then one **lossless PNG** (`Page.captureScreenshot`) at the real device pixels: the browser is started with `--force-device-scale-factor=4`, so a frame is 1560×2772 on the 390-wide layout, and the page is told a phone's pixel ratio (3) so the game draws its 256 px creature pictures. One picture per step, 60 per second of game time, however slow the laptop is: filming speed only changes how long a capture takes.
- A frozen clock never moves by itself, so every wait in the moment scripts is "step and grab": `wait(page, ms)` is `stepsFor(ms)` steps (ms / 16.67), `until(page, …)` steps until a condition with a step limit, and taps go straight to the mouse at the button's centre (Playwright's own click waits on page timers that no longer run). The same helpers fall back to Playwright's waits where a page is not being filmed. Watchdogs: a step or a picture that takes over `CAPTURE.stepHangMs` of real time, or a capture over `CAPTURE.maxSteps`, stops the capture with "stepped clock: …".
- A picture file still downloads and decodes in real time between steps (it is not part of the page's clock), so a creature's picture is there a step or two after its card opens, sooner than on a phone.
- The fusion timer (the cut never shows it) is stepped like everything else, but only one picture in `CAPTURE.sparseEvery` is kept (`capture.json` `sparse`). **Fusion was first filmed stepped on 15 Dec (the calm-hd sample); the Dex moment has the stepped waits but has not been filmed yet.** A stepped tap goes to the button's centre whatever covers it, so the fusion script scrolls the Fuse button clear of the tab bar before it measures the boxes (a long odds panel pushes it under the bar: the third press of the first take landed on the bar), and the capture stops with "the Fuse press did not start a fusion" if a press misses.
- `capture.json`: `method: "stepped"`, `stepped: true`, `msPerFrame` and `filmSec` (filming time, real), `steps`, `frameSize`, and `repeats`: how many pictures have the same hash as the one before (the game drew nothing new in that 1/60 s; the egg's idle wobble keeps a hatch moving, a settled creature card is still). Each frame is `{ f, t, h }`: file, time (frame k is at k / 60 s) and hash. Event times (taps, reveals, marks) are on the same clock, so `settle.mjs`, `recipes.mjs`, `cut.mjs` and `verify.mjs` read the same schema as before; the recipes read motion from the frames whose hash changed.
- Each timed event is recorded with the on-screen boxes of the action (egg, picture, parents, Fuse button, timer, Dex book, species pictures) in `events`. A reveal's time is when its picture has decoded and painted, not when its card opened.
- `CLIP_TEST_KEEP_PAGE_TEXT=1` is for test takes of the tool only: when no place on the Shop page leaves the egg clear, it films anyway. The self-check still fails such a clip (game text in the egg frames); never post one.
- `compare_capture.mjs` is the old recordVideo-vs-screencast comparison, kept as history.

Disk: a hatch capture is about 1 500 lossless frames (several GB); `clean.mjs` frees them.

### Profile calm-hd (15 Dec; Eugene approved the Orbit Rush calm clips on 14 Dec)

`bash tools/clips/run-calm-hd.sh [folder name] [moments] [seed]` films one EN clip per moment given (default: one hatch clip, seed 52) with `CLIP_PROFILE=calm-hd` and writes `<main checkout>/output/clips/<folder>/`: the mp4, `sheet.jpg`, `summary.txt`, `verify.txt`, `run.log` and three stills at full size in `_check/`. A sample first, never a batch.

The profile is `config.json` `profiles` → `calm-hd`, laid over the weekly settings (`lib.mjs` `withProfile`); the weekly settings are unchanged. It gives:

- 1080×1920, **60 fps**, H.264 High, yuv420p, **CRF 15** `-preset slow`, `+faststart`; the drawn frames between the cut and ffmpeg are lossless PNGs. Nothing in the kit caps the bitrate or the file size, and a clip is never compressed to fit an upload limit.
- A calm pace: everything at **1x**; **no white flash, no rotation kick, no whip**. A tap and a reveal are a small punch-in (1.04x), a change of egg is a plain cut, the rarity ring and pop stay, the reveal holds are the weekly ones. Hook line, watermark, pill and end card as the weekly clips. 10-16 s. Beats are named `punch`, `tap`, `cut`, `reveal`, `endcard`.
- So that every second of play is new frames: the bot taps an egg again just as the game's 400 ms tap wobble ends (`capture.tapGapMs` 400; at the weekly 480 the egg sits still for 4 frames before each tap), an egg's footage ends when the egg has gone (the weekly cut holds its last frame until the reveal), and a hatch clip has 3 or 4 eggs (`hatch.eggs`), so it reaches its length with gameplay, not longer stills.
- Sound: the game has none, so the clip's sounds are the kit's own effects (`sfx/`) on their real events, timed on the virtual clock, plus the music bed when licensed tracks with `LICENCE.md` are on the laptop (`tools/clips/music/`; a worktree borrows the main checkout's through `CLIP_MUSIC_DIR`).
- `verify.mjs` checks the profile's own numbers when `CLIP_PROFILE=calm-hd` is set (60 fps, 10-16 s, its beat windows, 1x, no flash, EN only).
- **Calm fusion (15 Dec).** Up to three fusions, ending on the best (`profiles.calm-hd.fusion`). Each is: its two parents, zoomed and held with the slow push-in, the Fuse press (a small punch-in); a plain cut; the game's own reveal fade-in at 1x; the settled creature held. At 1x with the timer and the odds never shown, a fusion has little motion of its own, so **the parents and the settled creatures are planned holds** (the den is still until the press) and the only play is each fade-in, about 0.3 s. The live den plays a reveal's fade-in up to three times over, the card blank between (seen stepped and in the old real-time captures' 0.3-1.5 s pop-in): the clip shows only the last run, from where the picture is visibly moving (`popAt`, `settle.mjs`). `fusion.targetSec` 12 keeps a three-fusion clip inside music track a (12.0 s long). Two fusions (the best was the second) stretch to about 10.1 s; a capture whose best reveal is its first is filmed again.
- `CLIP_REUSE=1 bash tools/clips/run-calm-hd.sh …` cuts the capture already in the worktree again, without filming.
- **Not tuned for Dex.** Its recipe has not been cut at 1x.

### A planned calm week (15 Dec, `mft-calm-w52`)

A week where every clip is chosen beforehand, so parents, elements and bodies differ and the rolls are known. Set `NODE_PATH` (playwright) and `CLIP_PROFILE=calm-hd` first, then:

1. `keepers.mjs --out <dir> --only main,page --seed 1` builds the keeper saves by playing the live site (the purse is topped up while hatching). `--train <name>=<creature id>` raises one of `main`'s creatures from baby to teen with real Sparring Ring wins, moving the page's clock on by days.
2. `scout.mjs --src <folder with the live game's js/> --keeper main.json --seed N --out picks.json` uses the game's own fusion code to say what each pair will make. Nothing is forced: the capture fuses the pair in the live game and stops if it makes anything else. `--keep old.json --keep-keys a,b` keeps picks already filmed. `chance` is how likely a run at least that good was.
3. Write `plan.json` beside the saves: `{ "clips": [{ "moment", "hook", "keeper", "pick", "clockDays"? }] }`. This step has no tool yet: the plan is put together from `picks.json` and the saves. `hook` is a pool key (`fusion.1`); no two neighbours may share one.
4. `bash tools/clips/run-calm-week.sh <week> <plan.json> [jobs]` films, cuts, checks and copies to `<main checkout>/output/clips/<week>/`. `CLIP_RESUME=1` makes only unfinished clips, `CLIP_REUSE=1` recuts without filming, `CLIP_ONLY=3,8` makes only those, `CLIP_SKIP_MAKE=1` only checks and copies, `CLIP_LANGS` picks languages (default EN, ES, PT-BR).

Moments besides `fusion` (1, 2 or 3 rounds): `dexfill` (a fusion's new Dex entry fills in), `dexpan` (a card, then a camera move over two nearly full, still Dex pages), `sparring` (both fighters, an exchange, the last blow, the win; a lost bout is filmed again) and `growup` (baby, kid, teen). Sparring and growing up have no hook pool of their own yet and borrow a line. A language with no line for a rarity shows the new-species line alone. Under a reveal card the page is drawn plain, so the next heading is not cut mid-word.

Raw frames: about 46 GB for 14 clips. `clean.mjs` only accepts week names like `2026-W51`, so it refuses `mft-calm-w52`: its raw frames have to be cleared another way until that is widened.

Run `selftest.mjs` **without** `CLIP_PROFILE`: it checks the weekly shape, then starts itself again for calm-hd. With the variable set, 10 weekly checks fail because they are run on calm settings.

### Smoothness check: `smooth.mjs`

`node tools/clips/smooth.mjs <mp4 or folder> --cut <id>/raw/cut.json --capture <id>/raw/capture.json [--min 58] [--diff 40]` decodes every frame and counts the frames that differ from the one before, per second, as a table: second, distinct / 60, and what the second is: **play**, **hold** (a planned hold: `cut.json` `holds`, a settled creature held still on purpose), **end card**, or a mix. The rule: in every second, at most 2 of the play frames repeat (58 of 60), and the frame count is duration × fps. Holds and the end card are listed, not failed. The exact count of stalls is the capture's `repeats` (hashes of the lossless source frames).

## Filming on a rented Linux machine (27 Dec 2026, branch `film/linux-gpu`)

`cloud/film-hour.sh` films every wardrobe part once (hooks, pivots, runs), side by side, and leaves clean films in `parts/`. The parts, camera moves and sample recipes are all in `cloud/parts.json`; the takes are the overnight scripts in `scripts/`. `cloud/assemble.py` puts parts, words, music and the poster card together afterwards, on any machine. The game comes from the commit in `cloud/GAME_COMMIT`. Nothing here is part of the game: never merge this branch to main.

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

## How a clip is cut (brief 087)

`recipes.mjs` picks pieces of real footage per moment, each with its speed, the box to frame and how (creature or action):

- **hatch**: 3 of the captured eggs, the best one last. The first starts just after its first tap lands; later ones a frame before their first or second tap. An egg piece is framed by `eggCrop` (`cut.mjs`, numbers in `config.json` `zoom.egg`): the widest crop clear of every recorded no-show box, the egg above the pill and at least 40% of the width.
- **fusion**: each round is its two parents (two tiles), the Fuse press, a whip, the reveal. Rounds after the best reveal are dropped; a capture whose best reveal is its first can't make 7 s and is captured again.
- **dex**: a settled species card zoomed on its first stage, a page turn, a second species, the second turn (the silhouettes), then the best species. The live species window shows the species' stages side by side: those pictures together are the creature in the later reveals.

`cut.mjs` `planClip` lays the pieces end to end, works out each piece's crop (`cropFor`), puts the beats and sounds on the clip's clock, and lists every output frame (source frame, crop, punch, kick, whip, flash, ring). `render.mjs` draws those frames on a canvas in Chromium; ffmpeg encodes them with the sound mix. Mid holds, parents and page turns stretch toward the target length within the footage. `verify.mjs` rebuilds the same plan from `capture.json` and checks it, then checks the files.

Extra outputs per week: `<id>/strip.jpg` (the EN file at 0, 1, 2, 5 and 8 s), `sheet.jpg` (the strips, one row per clip), `_upload/` (this week's EN, ES and PT-BR files, flat; `config.json` `upload`), and a beat list per clip in `handoff.md`. `raw/out/` holds the drawn frames of the last cut.
