# 064: Release pre-flight for PR #20 (art delivery for phones)
Branch: `perf/art-delivery` (PR #20) → `main`   Check: `bash tools/check.sh` CHECK: OK (99 tests, all green) on `f981ed0`'s game files, run alone; one earlier run failed 1 of 99 while other commands ran beside it (see Check below); this commit is docs only   Pushed: no (this commit only; everything up to `f981ed0` is on origin)   Production deploys this run: 0   Game code changed: none
Asked for by Eugene in the thread (2026-12-06, `ets-release`): prepare PR #20 for release; his phone re-test and eye check passed. This run prepares and checks. The push and the merge are Eugene's.

## Verdict
- **Ready to release, with one thing to confirm.** Every check below passed and the fresh review (report 063) found nothing that blocks.
- **Worst open thing (Low, after release):** a picture download that hangs with no end keeps its loading shape until the browser drops the connection (report 063 E2). A reload clears it and nothing is lost.
- **Needed from Eugene:** say the save changes (briefs 035, 036) are reviewed or knowingly deferred (N1 below), then push this commit and merge PR #20. The merge is one production deploy, 15 credits.

## What ships
- PR #20, `perf/art-delivery` into `main`: 73 commits at `f981ed0` plus this notes commit. `main` has nothing the branch lacks; GitHub shows it mergeable and clean.
- What players will notice:
  1. **The game opens far faster on a phone.** The page is 532 KiB instead of 8.2 MB; pictures download as their cards come near the screen.
  2. **It plays offline after the first visit** (first release with a service worker).
  3. **A weak signal no longer leaves black "?" cards.** A picture that fails shows a pale loading shape and is asked for again by itself. And a save the game can't read is never overwritten: it is backed up, or saving switches off and the keeper is told.

## Pre-flight checklist
- [x] **Check.** Run by this session, 2026-12-06, `bash tools/check.sh` with `NODE_PATH="$APPDATA/npm/node_modules"`, on the working folder at `f981ed0` plus the brief 042 edit (the release commit adds only `_reports/`, `_briefs/`, `NOTES.md` and `CLAUDE.md`; the check reads none of them).
  - **Run 2, alone: passed.** 99 tests, 0 failed, `All green.`, `CHECK: OK`, exit 0, 6 min 50 s, `dist/` rebuilt with no diff.
  - **Run 1: failed 1 of 99**, while I ran the deploy check, a download of the 8 MB live page and git commands at the same time. The test was `brief 039 B`: "a Dex cell waiting for its picture should have the loading class", but the picture was already drawn (`state: shown`). My reading of the cause (from the code, not proven by a forced repeat): the test opens the page first and only then blocks the picture requests (`tests/run.mjs:1584-1585`); the idle warm from brief 041 starts 1 s after boot, so on a busy PC it fetches the first Dex page's pictures before the block is in place. The game did the right thing; the test lost a race. Alone it passed 6 of 6, then run 2 passed in full. Same family as report 063 F4. Not fixed here (a release pre-flight changes no tests): see N2.
  - Report 063 also ran it green twice on `d5e29de`.
- [x] **Review.** Report 063, a fresh session, reviewed `d5e29de`: safe to release, no Critical or High open, all eight findings of report 059 fixed and each confirmed by undoing it. `f981ed0` adds only that report. Earlier fresh reviews on this PR: 048, 051, 053, 059, all fixed or written down.
- [ ] **Needs Eugene.** One item has no recorded answer: N1 below. The rest are answered or deferred:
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
- **N1 [before the merge]** Briefs 035 and 036 asked for your own look at the save changes before PR #20 merges ("save review" on the milestone line), and report 047 asked whether you want a restore-from-backup button. Fresh reviews 048, 051 and 053 covered that code and their fixes are in, but no answer from you is on file. Reply "save review done" or "save review deferred", and "restore button: later" if that is the call.
- **N2 [after the release]** Report 063 E2 and E3: approve them as one small brief, or fold them into brief 042. Add one more to it from this run: test `brief 039 B` should block the picture requests before the page opens (or wait on the block), so a busy PC can't fail it.
- **N3 [yours alone]** The push of this commit (preview only, no credits) and the merge of PR #20 (production, 15 credits).

## The release (Eugene's hands, Git Bash)
1. `cd "/c/Users/eugen/Documents/Claude/Monster Fusion Tycoon"` (prompt ends `(perf/art-delivery)`).
2. `git push origin perf/art-delivery` (success: a line ending `perf/art-delivery -> perf/art-delivery`). Wait for the PR's Netlify preview to go green.
3. `gh pr merge 20 --merge` (success: `Merged pull request #20`), or the green "Merge pull request" button on GitHub. This is the production deploy.

## Afterwards (next run, once merged)
- Live site with `?notrack=1`: `/sw.js` answers 200, the page is about 532 KiB, `bash tools/check_deploy.sh https://monster-fusion-0125bf.netlify.app` prints `DEPLOY HEADERS: OK` with build `ef38514b3b`; play one round; 0 console errors. A merge that didn't deploy is a finding, not a retry.
- Stay on a working branch, not `main`. Rebase `dev` onto `main` (it is 4 commits ahead of the old `main`).
- Record it: report with **Production deploys: 1**, `NOTES.md`, the milestone line. Then brief 042 can run.

## Done
- Brief 042 step 4 edit from the chat committed as written (settle report 063 E4 before `immutable` returns).
- This report, `NOTES.md` and the `CLAUDE.md` milestone line. No game code, tests or `dist/` changed.
- Left alone, untracked and not in the PR: `_briefs/046-storybook-dex.md`, `_final_art/_provisional/fixes/`, `assets/_reference/island/`.

## Blocked
Nothing.

## Playbook
- **A release pre-flight reads the milestone line's "waits for" list and matches each item to a recorded answer.** Here "phone re-test" and "eye check" were answered in the thread but "save review" was not; the fresh reviews covering the same code are not the owner's answer.
- **Run the release check with nothing else going, not even read-only commands.** A header check and a large download beside it were enough to fail one timing-sensitive test here. Report 063 said the same about two browser jobs; it holds for any load.
- **A test that blocks requests must set the block before the page loads.** Once the game warms pictures at idle, "open, then block" is a race.
