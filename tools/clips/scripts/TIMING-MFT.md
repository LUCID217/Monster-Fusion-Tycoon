# TIMING-MFT: Monster Fusion timing sheet (job 261222-0735, measure only, no clip filmed)

**Build:** worktree `output/wt-film-release`, detached at `58eb81e` (`mft/launch-2026-12`), served locally from the source tree (the same code `dist/` is built from at that commit; source is served so the harness can prepare state through `/js/state.js`). Home still checked first: Twilight look (starry dusk sky, frosted glass panels, gold rims): `timing-mft/home-still.jpg`.
**Browser:** Playwright Chromium 1259, **headed** (real GPU, `--use-angle=d3d11 --ignore-gpu-blocklist`), fresh persistent profile per run in `timing-mft/profile/`, viewport 360×640 CSS × DPR 3 = **1080×1920 portrait**.
**Seed:** `Math.random` = mulberry32(**2612**) from page start. **Clock:** the clip kit's stepped clock (`clock.js`, copied read-only from `output/clip-stepped/tools/clips`): setup runs live, then the clock freezes and each output frame = 2 game steps (**30 fps capture**, every frame a new game frame). Activity = `beatcheck.py` (Orbit Rush clip kit, read only) measure: mean abs grey diff on 135×240, per 100 ms slice. `beatcheck.py` was run on every capture (`--fps 30 --cta 0`); grids in `timing-mft/grids/<moment>.jpg`.
**Frame rate:** a separate real-time run per moment (no stepped clock, no screenshots), rAF intervals logged from the first tap. The laptop display runs at ~100 Hz, so "fps" is the rAF rate it held.

Reading the strips: one character per 100 ms from the first captured frame: `.` < 1, `-` 1-3, `#` ≥ 3. "≤33 ms" = moving on the first captured frame after the tap (finest step this capture can resolve).

## Table

| # | Moment | Tap → first movement | Total length (tap → last motion) | Brightest / biggest moment | Activity strip (100 ms) | Same twice? (seed 2612, same taps) | Frame rate held (real time) |
|---|---|---|---|---|---|---|---|
| 1 | **Collect**: chest burst + coins | ≤33 ms | 2.1 s (burst ≥1 for 1.1 s, coin tail to 2.1 s) | 0.05 s after tap (18.7) | `.#-------..-..............` | Same shape (slice Δ mean 0.14, max 1.5). Pixels differ slightly (coin count depends on live boot time) | 74 fps mean, p95 10.1 ms, **one 570 ms hitch** (4 frames > 20 ms) |
| 2 | **Egg hatch**: Buy egg → 4 taps → card | ≤33 ms (hatch screen) and each egg tap ≤33 ms | 2.1 s from Buy (taps at 0.5, 0.9, 1.3, 1.7 s after Buy, 400 ms apart) | Shell split **1.75 s** after Buy, right after tap 4 (21.2); a run of 8 `#` slices | `.#....#-..---.########...............` | Same timing and shape (slice Δ 0.27). **Different creature** each run (Rimemira Tender vs Sparkwick Guardian): the egg roll depends on random draws used during live boot | 79 fps, p95 10.2 ms, **400 ms hitch**, 11 frames > 20 ms. Real-time run hatched on 3 taps, stepped runs on 4 |
| 3a | **Fusion, common** (Cloudhorn Brute): Fuse → helix → tap-out → card | ≤33 ms (helix opens at once) | Helix **3.0 s solid** (taps ignored first 2.5 s); tap-out at 3.0 s; card motion ~1.3 s after completion | Card reveal **0.93 s after completion** (35.2, the biggest number on the sheet) | `.###############################..........-..####-................` | Same creature, same shape (slice Δ 0.85; one 100 ms slice shifted at the card) | 93 fps, p95 10.1 ms, 300 ms hitch (4 frames > 20 ms) |
| 3b | **Fusion, high (epic parents)**, same pair | ≤33 ms | Same: helix 3.0 s; card motion ~1.2 s | Card reveal **0.67 s after completion** (29.6) | `.###############################..........#####-..................` | Same creature (epic Cloudhorn Brute), same shape (slice Δ 0.33) | as 3a |
| 4 | **Habitat home**: idle wander, swipe, tap creature | Swipe ≤33 ms; creature tap ≤33 ms | Swipe slide ~0.1-0.2 s; card pop ~0.3 s | Creature card pop **2.85 s** into run (23.6) | `...............#............##-.............` | **Identical** (slice Δ max 0.18) | 91 fps, p95 10.2 ms, 410 ms hitch (5 > 20 ms) |
| 5 | **World map**: idle, zoom + ×2, pan | Zoom ≤33 ms; pan ≤33 ms | Zoom is a **snap** (one slice, no tween); pan follows the finger (~0.3 s) | Pan 3.85-4.05 s (13.7) | `...............#.........#............###..........` | **Identical** (slice Δ max 0.07) | **100 fps, worst 20 ms, 0 frames > 20 ms** (smoothest) |
| 6 | **Level-up baby → kid** (via a Ring fight with XP 1 short of Lv 6) | Spar ≤33 ms | Fight 7.1 s (run a) to the result card | Result card: **text only**, "+12 XP · Level up! Lv 6 Now a kid!" (4.4, low). No growth animation, picture unchanged on the card | `.##.....#..#..........................--.....#.#....................####-..................` | Fight plays **differently** each run (a 7.1 s, b 16.8 s); the line appears both times | 96 fps, p95 10.1 ms, 280 ms hitch (8 > 20 ms) |
| 7 | **Ring fight**: Spar, special, result | Spar ≤33 ms; special ≤33 ms | Fight 8.4 s (run a) to result | Spar screen change 0.05 s (20.0); special hit 2.1 s (23.7, one slice); result card at 8.4 s (14.9) | `.##.....#............#................--........…####-............` | Fight course **differs** per run (slice Δ max 9.2); not repeatable frame for frame | 96 fps, p95 10.1 ms, 280 ms hitch (6 > 20 ms) |

Kid → teen: **not reached**. It needs a second stage-up (Lv 11), and in this build it is the same text line on the Ring result card, so it would show nothing new.

## Five strongest moments by activity
1. **Fusion helix** (3a/3b): 3.0 s of unbroken `#` from the Fuse tap. It is the only moment that holds ≥3 for longer than 1 s.
2. **Fusion card reveal** (NEW! card): peak 35.2 (common) / 29.6 (epic), 0.7-0.9 s after completion, about 0.5 s of `#`.
3. **Egg hatch shell split → card**: peak 21.2 at 1.75 s, 8 `#` slices (0.8 s), with taps every 400 ms before it.
4. **Habitat home creature tap → card pop**: peak 23.6, ~0.3 s; the swipe is a single strong slice.
5. **Collect chest burst**: peak 18.7 on the first slice, ≥1 for 1.1 s. (The Ring special, 23.7, is one slice only; ranked below.)

## Dead spots (> 800 ms under 1.0)
- Collect: 1.2-2.6 s (after the coins land).
- Hatch: 2.2-3.7 s (card settled; nothing moves until "Yay!").
- Fusion: 3.2-4.2 s (chamber after tap-out, waiting on the timer); 5.0-6.6 s (common) / 4.8-6.6 s (epic) after the card settles.
- Habitat home: **idle wander reads 0.0-0.4**, so the whole idle is dead to the meter (0-1.5 s, 1.6-2.8 s, 3.1-4.4 s). The creatures do move, but too gently to register.
- World map: **ambient reads 0.0-0.1** (0-1.5, 1.6-2.5, 2.6-3.8, 4.1-5.1 s). At 360 px wide the map is only 200 CSS px tall (31% of the screen) under the earning and advisor panels.
- Ring: 2.2-3.8, 3.9-6.0, 6.2-8.3 s (auto turns between hits), 8.8-10.0 s.
- Level-up: 1.2-3.8, 4.8-6.8, 7.3-9.1 s (the same fight gaps, then the still result card).

## Notes for the clip plan
- Every tap answers on the first frame. The game never lags a tap.
- Hitches of 280-570 ms appear once per moment in real time (first-use picture decode or canvas set-up is the likely cause; not traced). A clip should warm each screen once before the take.
- The headed window shows a classic scrollbar on the right edge in every frame. Hide it (or crop) when filming.
- Fusion outcome repeats exactly with the same parents. Egg rolls and Ring fights do not repeat across runs, even with the seed fixed, because live boot uses a varying number of random draws. To film a specific hatch or fight, prepare the result rather than relying on the seed.
- For the fusion card, the harness forces completion (`S.pendingFusion.resolveAt = 0`). In play the card comes when the fusion timer ends.

## Repeat each moment
From `output/clips/timing-mft/`, with `NODE_PATH="/c/Users/eugen/Documents/Claude/Orbit Rush/output/clip-calm-hd/node_modules"`:
```
node measure.mjs <moment> <label>          # stepped, 30 fps frames into runs/<moment>-<label>/f/
node measure.mjs <moment> rt --realtime    # real-time rAF only
python analyze.py && python marks.py       # analysis.json, marks.json, contact sheet
```
Moments: `home-still`, `collect`, `hatch`, `fusion-common`, `fusion-high`, `home`, `world`, `levelup`, `ring`. Save: none, a fresh game in a fresh profile. Cinder's tutorial is skipped (`#tut-skip`), the Ring tour and money hints are marked seen, then `prepare()` adds 3 habitats (meadow, ember, tide) × 4 base creatures (seeds 7100+, rarity per moment), 1,000,000 coins and 10,000 essence. Collect also sets each chest pool to 900. Level-up sets every creature to Lv 5 with xp = need − 1 (98).

| Moment | Taps (CSS px at 360×640, or the element) | Frame of each tap (30 fps, run a) | Peak still frame |
|---|---|---|---|
| collect | Island tab → `#btn-collect` | 3 | f4 |
| hatch | Shop tab → `#buy-egg`, then `#hatch-egg` centre ×4, 400 ms apart | 3, 18, 30, 42, 54 | f61 |
| fusion-common / -high | Fusion tab, first 2 `#den-roster .creature-card` (live) → `#btn-fuse`; tap (180,380) at 3.0 s; force completion | 3, 93, completion 108 | f142 / f134 |
| home | idle 1.5 s; swipe from (300,420) to (60,420) in 6 moves; tap first `.hm-mon` | 45, 85 | f85 |
| world | Island → `#hm-world`, map scrolled to centre; `#wld-zoom-in` ×2; drag from map centre −120,−80 px in 8 moves | 45, 75, 115 | f116 |
| ring | Ring tab, first `#ring-roster .creature-card` → `#btn-spar`; 4th `#specials` button; then any enabled move every 10 frames until `#fight-result` | 3, 63, result 253 | f64 |
| levelup | as ring, without the special; result card | 3, result 213 | f222 |

Files: `output/clips/timing-mft/` (measure.mjs, analyze.py, marks.py, clock.js, analysis.json, marks.json, runs/, grids/, home-still.jpg). Contact sheet: `C:/Users/eugen/Documents/Claude/_manager/shots/mft-timing/mft-timing-sheet.jpg`.

---
# CORRECTION 2026-12-25: live build 18f4e07 (job 261225-1200). Replaces rows 3a/3b above for new clips.
Measured on the uncropped page during the take (60 fps stepped, same activity measure). The old numbers were per 30 fps frame, so these read roughly half for the same speed.
- **Chamber:** parents stand on the rune circle as 136 CSS px pictures (A centre x 80, B centre x 280, y about 225-242), facing the helix, no card frames. A crop 152 px wide per parent fills half a 9:16 frame.
- **Helix:** opens on the first frame after Fuse, steady 2.4-2.8 per slice. Taps still ignored for 2.5 s, closes itself at 10 s.
- **Card:** resolve during the helix goes straight to it. Pop: 11.6 then 22 in the first two slices, at or above 3 for 0.4 s, then below 0.6 from 0.5 s, still (0.0) by about 1.4 s. A hold needs a camera push.
- **Card size:** 332x498 CSS px, picture 294x294 (was about 135), cream name at 1.5rem. Camera can push to 1.08 before the card edge crops.
- **Rarity (ADR 0025):** starts from the middle of the parents. Rare + rare: about 62% rare, 30% epic, 3% legendary. The epic pair P5: 54% epic, 39% legendary, 2% mythic.
- **Sound:** a Fuse chime, the ding, and a 3.6 s fanfare (reveal.mp3) that dips the music to a quarter.
- **Harness:** set `__mftNoStart` to skip the title screen. Film one browser at a time: three headed windows at once stall on load.

---
# SHOWCASE SCOUT 2026-12-27: live build 18f4e07 (job 261226-0110). Scripts and stills, nothing filmed.
Headless, local copy `output/wt-film-live`, 30 fps stepped, same activity measure (frame to frame, 100 ms slices). Every script was run twice in fresh profiles: **no frame differs by more than 0.2 of 255**. Times are seconds from the script's first frame.

| Script (seed) | Length | Taps | Best instant | Still for more than 0.8 s |
|---|---|---|---|---|
| `eggs` (11; egg rolls 131, 7, 332) | 10.6 | buy 0.2 / 3.2 / 6.1; last crack 1.53 / 4.43 / 7.73 | shell splits 7.77, legendary card from 8.15 | 8.6 to end |
| `ring` (61; rival 1383) | 24.5 | start 0.7; Heavy Slam queued at the second warning, Flare Burst on the last turn | interrupted 16.0; 8 HP 20.2; Victory 21.6 | most gaps between turns |
| `bookgap` (41; egg roll 55) | 8.6 | Shop 1.3, buy 1.7, cracks 2.2-2.97, Book 4.8 | 25/25 at 4.8, "Goal reached" about 5.1 | 0-1.3, 4.9 to end |
| `bookturn` (31) | 8.6 | swipes 0.7, 1.7, 6.0, 6.9; tabs 2.7, 3.5, 4.3, 5.1 | page turn 0.87 | after 7.2 |
| `home` (21) | 9.6 | Collect 0.9; swipes 2.9, 4.1, 5.3, 6.5, 7.7 | chest 1.43; Ember 3.1; Tide 6.7 | between swipes |
| `world` (51) | 8.4 | World 0.9; then the camera moves, not the game | Grove and Ember 2.6, Frost 4.4 | after 6.6 |
| `mythic` (81; fusion counter 21) | 5.4 | Fuse 0.7; finished by the harness at 2.9 | card 3.0-3.5 | after 3.4 |
| `grow` (71) | 5.8 | window 0.5; baby 1.9, kid 3.1, teen 4.3 | teen 4.3 | while each card is up |

**Replay:** in `output/clips/mft-showcase/`, `NODE_PATH="<Orbit Rush>/output/clip-calm-hd/node_modules" bash run.sh <script> <a|b> [still frames]`. Scripts: `scenes.mjs`. Cuts: `cuts.json`, added up by `cutcheck.py`.
**Page size:** eggs, ring, home, mythic, grow 432x768; book and world 540x960 (a small tablet). All come out at 1080x1920.
**For filming:**
- Give the browser its own scale factor (`--force-device-scale-factor`). With emulated scale only, cards come out soft.
- Pause new animations straight after each tap, or the hatch flash is lost.
- Fix the clock before making creatures: their ids hold the time, and the map wander follows the id.
- After a book tab tap, the pictures are blank for about 0.15 s. Cut in 0.4 s after the tap.
- These replace the older note that egg rolls and Ring fights can't repeat.
