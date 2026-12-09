# 066: Put the 2C logo and the studio watermark into the clips

**Status:** done (report 088, 2026-12-09): 2C logo hook 0-2.2 s, pill from 2.3 s, studio watermark, 2C end card, `_master-no-text.mp4`, hatch hold from the picture; W50 recut, SELF-CHECK: OK on 36 files
**Written:** 2026-12-09 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Eugene picked logo **2C** (sun bear + ptarmigan, compact, report 087) on 2026-12-09: "2C it is, let's put it all together so I can see the full clip. The logo has to last long enough that someone can actually read it, so less than a second probably won't work." Wire 2C and the studio watermark into the clip tool, so every week comes out this way, and recut week 2026-W50 so he can watch full clips.

## Do
1. **Bring the logo in:** on `tools/clip-pipeline`, take `tools/brand/` from branch `art/brand-logo` with `git checkout art/brand-logo -- tools/brand` (don't merge the branches). Run it to make 2C and the watermark, and commit the two files the clips need as assets in `tools/clips/brand/`: `logo_2C.png` (about 1000 px wide, transparent) and `watermark_ets.png`. Keep them under about 400 KB each.
2. **Hook, 0 to 2.0 s:** the 2C logo replaces the text title. Put it in the top third, about 80% of the frame width, over gameplay that's **already moving** (as now). Fade in 0.1 s, hold, fade out 0.25 s, and be gone by 2.2 s. It must be fully on screen and still from 0.15 s to 1.9 s, so it can be read. Put the timings in `tools/clips/config.json`, not in code.
3. **CTA pill:** move it to start after the logo has gone (from about 2.3 s), not underneath it.
4. **Studio watermark, from the logo's fade-out to the end card:** the medallion + "Ebon Tide Studios", **white on a soft dark rounded pill** (report 087 E3 option c), about 60% opacity, small (about 28% of the frame width), top centre just below the game's top bar. Keep it out of the side and bottom strips where TikTok and Reels put their buttons.
5. **End card, last 2.0 s:** the 2C logo (with its "by Ebon Tide Studios" line), then the language's "link in bio" pill and sub line from `strings.json`. The logo replaces the current text logo there.
6. **Length:** keep the 8 to 12 s limit. The hook sits over gameplay, so it shouldn't need extra length; if a clip can't fit, say which and why rather than speeding anything up.
7. **Small fixes carried in:** rename each clip's `master.mp4` to `_master-no-text.mp4` (Eugene watched the master by mistake and thought the hook and CTA were missing), and update the hand-off and README to match. In hatch clips, if the payoff hold starts before the creature picture has appeared, start the hold on the first frame where it has.
8. **Self-check:** logo on screen at 0.5 s and 1.8 s and gone at 2.4 s; pill on screen mid-clip and not before 2.2 s; watermark on screen mid-clip; logo and pill on the end card in the last second; length 8 to 12 s; loudness as now.
9. **Recut W50** with `--reuse` (no new capture): all 6 clips × 5 languages, covers, `sheet.jpg`, `handoff.md`. Earlier files go to `_replaced/` as the tool already does.

## Done when
`make.mjs` ends with `SELF-CHECK: OK` on all files, `bash tools/check.sh` passes on the branch, and the report lists each clip's length and gives one EN and one ES path to watch first.

## Out of scope
The font (the lettering stays as report 087 made it; a rounded font is a separate decision for Eugene). New captures. Game code, `dist/`. Posting or scheduling. No push, no PR, no deploy.

## Read first
`CLAUDE.md`, report 085 (brief 063), report 087 (brief 065), `tools/clips/README.md`, `tools/clips/config.json`, `tools/clips/overlay.html`.

## Housekeeping
Switch the folder to `tools/clip-pipeline` (no other session open on this folder). Commit; don't push. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, Production deploys: 0). Mark this brief done; switch the folder back to `chore/steady-tests-2`.
