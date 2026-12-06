# 064: Release of PR #20 (art delivery for phones): pre-flight and after-release check
Branch: `perf/art-delivery` (PR #20) → `main`, merged; this record is on `feat/storybook-dex`   Check: `bash tools/check.sh` CHECK: OK (99 tests, all green) on `f981ed0`'s game files before the merge; one flaky test, `brief 039 B`, failed in 2 of 4 full runs today (see Check below)   Pushed: by Eugene (`3b1c273`); this session pushed nothing   **Production deploys: 1** (Eugene merged PR #20, 2026-12-06 02:00 UTC, merge commit `01685ec`)   Game code changed: none
Asked for by Eugene in the thread (2026-12-06, `ets-release`): prepare PR #20 for release; his phone re-test and eye check passed. This run prepared and checked; Eugene pushed and merged; this run then checked the live site.

## Verdict
- **Released and live.** Every pre-flight check below passed, the fresh review (report 063) found nothing that blocks, Eugene approved the save changes (N1) and merged PR #20. The live site serves the new build (see After the release).
- **Worst open thing (Low, after release):** a picture download that hangs with no end keeps its loading shape until the browser drops the connection (report 063 E2). A reload clears it and nothing is lost.
- **Needed from Eugene:** nothing for the release. After it: N2, and the force-push of the rebased `dev` if he wants it (see After the release).

## What ships
- PR #20, `perf/art-delivery` into `main`: 73 commits at `f981ed0` plus this notes commit. `main` has nothing the branch lacks; GitHub shows it mergeable and clean.
- What players will notice:
  1. **The game opens far faster on a phone.** The page is 532 KiB instead of 8.2 MB; pictures download as their cards come near the screen.
  2. **It plays offline after the first visit** (first release with a service worker).
  3. **A weak signal no longer leaves black "?" cards.** A picture that fails shows a pale loading shape and is asked for again by itself. And a save the game can't read is never overwritten: it is backed up, or saving switches off and the keeper is told.

## Pre-flight checklist
- [x] **Check.** Run by this session, 2026-12-06, `bash tools/check.sh` with `NODE_PATH="$APPDATA/npm/node_modules"`, on the working folder at `f981ed0` plus the brief 042 edit (the release commit adds only `_reports/`, `_briefs/`, `NOTES.md` and `CLAUDE.md`; the check reads none of them).
  - **Run 2, alone: passed.** 99 tests, 0 failed, `All green.`, `CHECK: OK`, exit 0, 6 min 50 s, `dist/` rebuilt with no diff.
  - **Run 1: failed 1 of 99**, while I ran the deploy check, a download of the 8 MB live page and git commands at the same time. The test was `brief 039 B`: "a Dex cell waiting for its picture should have the loading class", but the picture was already drawn (`state: shown`). The game did nothing wrong that I can see: the test expects a picture to be held back and it wasn't.
  - **The same test failed again after the release**, in the full check on the rebased `dev` copy with nothing of mine running beside it. The PC was not idle, though: ComfyUI had been opened at 12:58, and a second session is working on brief 046 in this folder (uncommitted changes to `js/`, `css/` and `tests/run.mjs` appeared during this run; four headless Chromium processes that were not mine were alive 20 s after my check ended). So today: 2 failures in 4 full runs that I saw the output of, and 12 of 12 passes when the test runs alone (6 on each tree). **Cause not established.** My first reading (the test opens the page, then blocks picture requests at `tests/run.mjs:1584-1585`, and the idle warm from brief 041 gets in first) is unproven, and load from other jobs fits both failures but is not proven either. Stopped there (fails twice). Not fixed here: see N2.
  - Report 063 also ran it green twice on `d5e29de`.
- [x] **Review.** Report 063, a fresh session, reviewed `d5e29de`: safe to release, no Critical or High open, all eight findings of report 059 fixed and each confirmed by undoing it. `f981ed0` adds only that report. Earlier fresh reviews on this PR: 048, 051, 053, 059, all fixed or written down.
- [x] **Needs Eugene.** Every item is answered or deferred (N1, the save review, was answered after the first version of this report):
  - Phone re-test and eye check of the loading and no-signal shapes: **passed** (Eugene, thread, 2026-12-06). Closes 063 E1, 059 E7, 056.
  - Deferred to after the release (all Low): 063 E2 (a download that never ends), E3 (five test gaps, one test that fails on a busy PC), E4 (brief 042's guard doesn't cover a page with no worker; now written into brief 042 step 4, committed here).
  - Deferred, known before: restore-from-backup screen, two-tab saving, dev kit "Reset REAL", `release_guard.sh` grep for the saving-off lock (reports 047, 048, 051); 053 F7, F8, F10 (brief 042); warm cap counts creatures only (061); Den after the full Dex about 175 ms grey, more than 24 creatures not warmed, Safari has no idle callback (052, 057).
- [x] **Open briefs.** None half-done on this branch. 042 is open and not started (it runs after the release). 033, 009, 014, 015 are not on this branch. 046 (written today) is untracked and not in the PR.
- [x] **Release switches off.** `ART_ALLOW_PROVISIONAL = false` and `DEV_KIT_BUILD = false` in `js/config.js`; `MFT_CHECK_BRANCH=main bash tools/release_guard.sh` exits 0.
- [x] **Ad and billing IDs.** None in this game.
- [x] **Saves.** `CONFIG.save.schemaVersion` is 9 on `main` and on the branch: no bump, no migration needed. The share format is untouched (`js/share.js` not in the diff). `js/save.js` did change (briefs 035, 036): new backup keys `mft_save.backup.<time>` and the saving-off state; the saved shape is the same.
- [x] **Rollback floor: this release.** Never roll production back to a deploy from before PR #20 (ADR 0004). If this release goes wrong the ways out are a fix forward or the kill switch (`node tools/build-single.mjs --kill-sw`, ADR 0012); each is one production deploy and Eugene's call. My reading, not tested: going back to the PR #19 deploy would also leave the new service worker on phones with no `/sw.js` on the server to update or remove it.
- [x] **Bundle.** The check rebuilt `dist/` with no diff, so the committed bundle is the source. Page 545,061 bytes, `sw.js` 33,526 bytes, build id `ef38514b3b`.
- [x] **Caching: this is the first release that puts a service worker and cache rules on players' phones.** `/sw.js` is at a fixed address and `no-cache`; the page and `/assets/*` are `no-cache`; the one-year `immutable` rule is off until brief 042. Production today has no worker (`/sw.js` is 404) and serves the 8,245,264-byte page with `max-age=0`, so there is nothing on phones to undo first.
- [x] **Deploy header check.** `bash tools/check_deploy.sh https://deploy-preview-20--monster-fusion-0125bf.netlify.app` (this run): `DEPLOY HEADERS: OK`, `deployed ef38514b3b, local dist/ ef38514b3b`, both missing-file probes `404`, `no-cache`. Pushing this commit rebuilds the preview from the same `dist/`, so the build id stays.
- [x] **Credits.** One production deploy, 15 credits from the pool every ETS site shares. Nothing else is waiting to ride with it. Glance at Usage and billing in Netlify before the merge.

## Needs Eugene
- **N1 [answered 2026-12-06]** Briefs 035 and 036 asked for Eugene's own look at the save changes before PR #20 merges ("save review" on the milestone line). His answer in the thread: "Save review done: I approve the briefs 035 and 036 save changes, based on reviews 048 and 051, the later reviews 053, 059 and 063, and my own testing." Still open, not blocking: whether he wants a restore-from-backup button (report 047); it stays on the deferred list.
- **N2 [after the release]** Report 063 E2 and E3: approve them as one small brief, or fold them into brief 042. Add one more to it from this run: test `brief 039 B` is flaky in the full check (2 of 4 runs today, never alone). Find the cause first; blocking the picture requests before the page opens is the first thing to try.
- **N3 [done by Eugene]** The push of `3b1c273` and the merge of PR #20 (production, 15 credits).

## The release
Eugene pushed `3b1c273` (the pre-flight notes and the brief 042 edit) and merged PR #20 himself: merge commit `01685ec` on `main`, 2026-12-06 02:00 UTC (13:00 local). One production deploy, 15 credits. This session pushed and merged nothing. The folder was then moved to a new branch, `feat/storybook-dex`, cut from the new `main`; this record's commit is the first on it and is not pushed.

## After the release (checked by this session, 02:07 to 02:15 UTC)
- **The live site serves the new build.** `https://monster-fusion-0125bf.netlify.app`: `/sw.js` answers 200 with 33,526 bytes and the page is 545,061 bytes, both the same sizes as `dist/` at `01685ec` (before the merge: 404 and 8,245,264 bytes). `bash tools/check_deploy.sh https://monster-fusion-0125bf.netlify.app`: `DEPLOY HEADERS: OK`, `deployed ef38514b3b, local dist/ ef38514b3b`, both missing-file probes `404`, `no-cache`.
- **One round played** on the live site with `?notrack=1` in the app's browser at phone width, on a fresh game: the starters' pictures drew, Collect paid out, a fusion in the Den (Tidepounce Brute × Emberclaw Trickster) gave a Tidepounce Tender with its picture, and the Dex and Ring opened. The service worker controls the page; caches `mft-shell-ef38514b3b` and `mft-art` exist. 0 console errors, no loading or no-signal shapes left on screen, no sideways overflow.
- **Not checked here:** a real phone on the live site, Safari, and an existing player's save loading on the new build (the app's browser started a fresh game). Eugene's own phone is the check for the last one.
- GitHub shows the merge commit's combined status as "pending" with no statuses listed, so the deploy was confirmed from the live site, not from Netlify's status.
- **Off `main`:** the folder is on `feat/storybook-dex`, where another session has brief 046 work in progress (uncommitted). This run touched and committed only `CLAUDE.md`, `NOTES.md` and this report there, by path, and left that work alone. An earlier commit of this report on that branch (`6543d98`) said "waits only for the merge" after the merge had happened; this commit corrects it. The local `main` branch is 207 commits behind `origin/main` and was not touched.
- **`dev` rebase: done locally, not pushed.** The local `dev` branch is now the new `main` plus its 4 commits (`e558361`, `5c38231`, `ae0a212`, `ae9f3fe`), rebased in a scratch worktree so this folder's branch was not touched. Three conflicts: the built page (rebuilt from the dev sources, build `8fce9f2e3f`, with `sw.js`), `.gitignore` (both blocks kept) and `NOTES.md` (main's text kept, dev's brief 030 line added). Check on it: 98 of 99, the one failure being `brief 039 B` again; alone it passed 6 of 6. `origin/dev` is unchanged (`753cc68`); moving it needs a force-push, which is Eugene's: `git push --force-with-lease origin dev` replaces the 4 old commits on GitHub with their rebased copies and loses nothing.

## Done
- Brief 042 step 4 edit from the chat committed as written (settle report 063 E4 before `immutable` returns).
- This report, `NOTES.md` and the `CLAUDE.md` milestone line. No game code, tests or `dist/` changed.
- After the merge: the live-site check above, recorded here.
- Left alone, untracked and not in the PR: `_briefs/046-storybook-dex.md`, `_final_art/_provisional/fixes/`, `assets/_reference/island/`.

## Blocked
Nothing.

## Playbook
- **A release pre-flight reads the milestone line's "waits for" list and matches each item to a recorded answer.** Here "phone re-test" and "eye check" were answered in the thread but "save review" was not; the fresh reviews covering the same code are not the owner's answer.
- **When a test fails once in the release check, count before explaining.** I wrote "a busy PC" after one failure; a second failure under different conditions showed that was a guess. Record runs failed out of runs made, alone and in the full check, and say "cause not established" until a forced repeat proves it.
- **Read the branch and the PR state again before every commit in a release session.** The owner merged and moved the folder to a new branch between two of my turns; my next commit landed on that branch with text that was already out of date. `git status -sb` and `gh pr view` first would have caught it.
