# 099: Clips for week 2026-W52 (no tool changes)

**Status:** done (report 118, 2026-12-12)
**Written:** 2026-12-12 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Eugene, 12 Dec:** wants a last push before the weekly limit resets: next week's MFT clips made now, so the marketing is a week ahead.

## Goal
Make next week's 14 MFT clips with the clip tool exactly as brief 098 left it (3-egg hatches, reveal holds, rotating hooks, music tracks a/b/c, fusion clips opening on the parents). No changes to the tool unless a check fails.

## Do
1. `git fetch --all`. Check out `tools/clip-pipeline` and pull it. If the working tree has uncommitted changes, stop and report: don't stash, commit or discard anything. There is already a stash `pre-098` with Eugene's store-cover edits: never pop, apply or drop it.
2. Check `tools/clips/Music/` has the three tracks and `LICENCE.md`.
3. Run `node tools/clips/make.mjs --week 2026-W52 --count 14 --seed 52`. Same moment mix as W51 (about 9 hatch, 4 fusion, 1 Dex) unless the tool's defaults say otherwise. Music rotation restarts at a for clip 01.
4. If the self-check fails on a clip, re-make only that clip once. If it fails twice, drop it from the week and say so (two strikes).
5. After `SELF-CHECK: OK`, delete W52's raw frame folders (keep masters and finals) and say how much space was freed.

## Done when
`make.mjs` ends with `SELF-CHECK: OK` on every W52 file, `output/clips/2026-W52/` has `handoff.md` (with the `music` and hook columns), `sheet.jpg`, `manifest.json`, `_upload/` (EN, ES, PT-BR) and `_music-test/` if the tool makes one, and `bash tools/check.sh` passes.

## Out of scope
Any change to the game or to the clip tool (unless a check fails, then the smallest fix, named in the report); posting, scheduling, uploading anywhere; W51 files; the `pre-098` stash.

## Read first
`tools/clips/README.md` and `_reports/2026-12-12-117-brief-098.md`.

## Housekeeping
Branch `tools/clip-pipeline`. Output is gitignored, so there may be nothing to commit; if a fix was needed, commit it and push this branch only (never `main`, no PR, no merge). Time box: about 60 minutes; past it, stop and report where it got to. Don't start another session, helper agent or scheduled task, and don't write new briefs. Report in `_reports/` (next free number across every branch on GitHub; Done, Blocked, Needs Eugene as yes/no with a recommendation, run time, production deploys: 0). Mark this brief done. At the end, leave the folder on the branch it was on when you started.
