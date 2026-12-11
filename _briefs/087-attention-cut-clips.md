# 087: Attention cut for clips: zoom, payoff first, hook line, attention beats

**Status:** done (report 105, 2026-12-11)
**Written:** 2026-12-11 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
The W50 clips are losing viewers in the first 1-2 seconds. Instagram average watch is 1.1-2.4 s on 9-12 s MFT clips, against 4.7-6.7 s for the Orbit Rush clips. Viewers swipe before anything happens. Chat watched the frames:
- the first 2.2 s are a full-screen logo over a still menu;
- the creature fills about a quarter of the width;
- most of the screen is small UI text;
- the hatch clip holds on its last creature for about 4 s.

This replaces brief 063's title-first shape (Eugene asked for that on 9 Dec). **Eugene, 11 Dec:** "I agree with your pick ups but I also think we need attention beats so time in 1-2 2-5-9 seconds etc with a new noise a camera angle change a rotation or something that reanchors the person's attention to this content". Change the clip tool so every week comes out this way, then make week 2026-W51 with it.

Reference: chat's quick re-cut of W50-04 in `output/clips/2026-W50/_demo/mft-W50-04-hatch_RECUT-DEMO_EN.mp4` (zoomed about 1.8x, no logo opener, hook line, trimmed hold). It shows the direction but is soft, because it was zoomed from 1x footage, and it has no beats.

## Do
0. **Numbering:** this brief was first saved as `_briefs/084-attention-cut-clips.md`, but 084 is taken on `feat/save-transfer` (084 is the save-transfer review, and 085-086 are kept for the address move). Delete the leftover untracked stub `_briefs/084-attention-cut-clips.md`; it was never committed. Don't use 084, 085 or 086 for anything.
1. **Capture sharper:** capture at device scale factor 2, keeping the same 390-wide phone layout, so a 2x crop stays sharp. Record the on-screen box of the action area for each segment in `capture.json`: the egg dialog, the reveal card, the den parents and result. The tool may already store boxes (`_overlays/boxes.json`).
2. **Shape (all in the tool's config, not code):**
   - **Frame 0:** gameplay already moving, cropped to the action area. Never a menu, a still or a full-screen logo. The title logo moves to the end card only. The small studio watermark stays.
   - **Hatch:** start mid-tap on the first egg. **Fusion:** start at the Fuse press with both parents in frame (drop the parent picking). The **first reveal is on screen by 1.5 s.**
   - **Zoom:** at each reveal the creature art fills at least 55% of the frame width. Cut UI text out of the crop wherever the action allows.
   - **Hook line**, big, in the top band, from frame 0 for about 2.5 s, in each language. The strings are in step 4.
   - **Order:** end the gameplay on the best reveal of the clip (highest rarity, then a new species), with no hold longer than 1 s before the end card, so the clip loops.
   - **Length:** 7-10 s in total, with the end card for the last 1.5 s. Keep the pill from about 2 s, and it must never cover the creature.
   - **Mix per week (config):** about 60% hatch, 30% fusion, 10% Dex. Hatching is the angle that's working: the EN egg clip got 618 views on YouTube against 13 for fusion.
3. **Attention beats (Eugene's ask).** Every beat pairs a visual change with a new sound, snapped to a real event in the capture timeline (a tap, a crack stage, a reveal, a cut to the next egg).
   - **Timing:** at least one beat in each of 0-2 s, 2-5 s and 5-9 s, and never more than 3 s without one.
   - **Visual beats, all done in post on the real footage:**
     - a punch-in (about 1.0 → 1.15 over 6 frames, easing back);
     - a small rotation kick on a crack (±3° for 4-6 frames);
     - a slide or whip transition between eggs;
     - a 1-2 frame white flash on a reveal, at most 3 flashes a second (photosensitivity);
     - a rarity pop on the reveal.
   - **New sounds, made in code like the rest:** a riser into each reveal, a low thump on the reveal, a whoosh on transitions, and a chime by rarity (common < uncommon < rare).
   - **Rarity pops must match the real in-game rarity and new-species flag** (honest-creative rule). Common gets no pop unless it's a new species. Uncommon and rare get a bigger beat.
   - Put the beat timings, sizes and the beat types allowed in the config.
   - **Speed-up is allowed up to 1.3x.** Eugene, 11 Dec: "the content sped up to 130% is an engagement trick ... I think it's fine to use that trick in my marketing". This replaces brief 063's no-speed-up rule.
     - The default is 1.3x on taps, cracks and reveal animations, with the factor in config.
     - Keep the sound effects on their real events after the speed change, and don't pitch the sound effects up.
     - Never speed up a counter, timer or number the viewer reads as a promise (coins, the fusion timer, odds). Cut those waits as now, don't rush them.
   - **Not allowed:** staged moments, fake rarity, invented UI, or anything faster than 1.3x.
4. **Strings:** add these to `tools/clips/strings.json`. ID and FIL are drafts and must be flagged in the hand-off as not native-checked.

| key | EN | ES | PT-BR | ID | FIL |
|---|---|---|---|---|---|
| hook.hatch | WHAT HATCHES FROM YOURS? | ¿QUÉ SALE DEL TUYO? | O QUE SAI DO SEU? | APA YANG MENETAS DARI PUNYAMU? | ANO ANG LALABAS SA IYO? |
| hook.fusion | GUESS WHAT THESE TWO MAKE | ¿ADIVINA QUÉ CREAN ESTOS DOS? | ADIVINHA O QUE ESSES DOIS CRIAM | TEBAK, JADI APA MEREKA BERDUA? | HULAAN MO KUNG ANO ANG MABUBUO |
| hook.dex | 375 TO FIND. HOW MANY CAN YOU GET? | 375 POR ENCONTRAR. ¿CUÁNTOS LOGRAS? | 375 PARA ACHAR. QUANTOS VOCÊ PEGA? | 375 UNTUK DITEMUKAN. BERAPA YANG KAMU DAPAT? | 375 ANG HAHANAPIN. ILAN ANG MAKUKUHA MO? |
| pop.uncommon | UNCOMMON! | ¡POCO COMÚN! | INCOMUM! | TAK BIASA! | DI-KARANIWAN! |
| pop.rare | RARE! | ¡RARO! | RARO! | LANGKA! | BIHIRA! |
| pop.new | NEW SPECIES! | ¡ESPECIE NUEVA! | ESPÉCIE NOVA! | SPESIES BARU! | BAGONG URI! |

5. **Self-check** (`make.mjs`) must pass on every file. It checks:
   - the length is 7-10 s;
   - no title logo in the first 1.5 s;
   - the first reveal is at or before 1.5 s;
   - the creature box is at least 55% of the frame width at each reveal;
   - the pill box never overlaps the creature box;
   - a beat (visual change and sound cue) falls in each window and no gap is over 3 s;
   - flashes are at most 3 a second, counted after the speed-up;
   - no segment plays faster than 1.3x;
   - audio is present, about -14 LUFS, not clipping;
   - the hook line, pill and end card are present in each language.
6. **Make week 2026-W51:** a fresh capture, 14 clips × 5 languages, run with `node tools/clips/make.mjs --week 2026-W51 --count 14 --seed <any>`. Produce `handoff.md`, `sheet.jpg` and the `_upload/` set as before. In the hand-off, add a beat list for each clip (time, visual, sound), plus a contact strip of frames at 0, 1, 2, 5 and 8 s.

## Done when
`make.mjs` ends with `SELF-CHECK: OK` on all 70 W51 files, `handoff.md` and `sheet.jpg` exist for W51, and `bash tools/check.sh` passes on the branch.

## Out of scope
- Any game code change. Music, voice-over, downloaded or AI audio (still Eugene's decision).
- Re-cutting W50. Posting or scheduling anything. Changing the bios or links.
- No merge, no PR, no deploy.

## Read first
- `CLAUDE.md`
- the `tools/clips/` code and its README
- brief 063 and its report (085)
- `output/clips/2026-W50/handoff.md`
- the demo file above
- `tools/clips/strings.json`

## Housekeeping
- **Branch:** `tools/clip-pipeline`. Switch the main folder to it, and note the branch it was on so you can switch back. **No other session may be open on this folder.**
- **When done:** commit, then push `tools/clip-pipeline` (never `main`, no PR, no merge).
- **Time box:** about 90 minutes. Past it, stop and report where it got to. Two strikes and stop.
- **Limits:** don't start another session, helper agent or scheduled task, and don't write new briefs.
- **Report** in `_reports/` with these sections: Done, Blocked, Needs Eugene, Playbook, run time, production deploys: 0. Include each clip's length and beat list.
- **Wrap up:** mark this brief done, update `NOTES.md`, and switch the main folder back to the branch it was on.
