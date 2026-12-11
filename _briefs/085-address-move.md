# 085: Address move to monsterfusion.ebontidestudios.com (with save-transfer fixes)

**Status:** done (report 106, 2026-12-11)
**Written:** 2026-12-11 by Claude (chat). It runs as a one-off scheduled cloud session.
**Eugene's answers:** plan report 100 E3 yes (10 Dec): the game moves to its own subdomain, `monsterfusion.ebontidestudios.com`, not a folder on the studio site (R3: saves are kept per site name). Report 105 E1, E2, E3 and report 104 E1-E2: **yes** (Eugene, 11 Dec: "E1-E4 Yes approved"). Record these in NOTES.

## Goal
Players move to the studio's own address and bring their saves with them. Batch 3 of plan report 100. It's one-way for players (saves live per address), so it gets its own review and release. Release takes 2 deploys: the new site, then the old site's "We've moved" build.

## Before you start
- Fetch `origin/feat/address-move` (chat cut it from `main` at `79a08e6`, after PR #28 merged) and work on it.
- Read the repo's CLAUDE.md, ADR 0004, ADR 0012 (service worker kill switch), ADR 0014 (save transfer) and reports 104 and 105.

## Do
0. **Save-transfer fixes from report 105** (all three approved), in their own commit:
   - E1: a transfer never prunes a backup that can't be read; when the pool is full, the import and restore confirms name the backup that will be removed (date, creatures). `CONFIG.save.maxBackups` stays as it is.
   - E2: Export refuses with the saving-off message while `savingOffReason()` or `otherTabSaved()` is set; for `backup-failed` it offers `lockedSaveText()` instead.
   - E3: a creature entry missing the fields every creature has is dropped by the boot tidy (or the import refuses it); zero console errors.
   - A test for each, as report 105 describes.
1. **Hand-over from the old address.** A build mode for the old site (`monster-fusion-0125bf.netlify.app`) that, on load:
   - reads the stored save the same way the boot loader does (never `S` while saving is off);
   - shows one screen: "Monster Fusion Tycoon has moved", with a **Take my save** button and a plain link to the new address;
   - **Take my save** opens the new address with the save code (brief 082 format, `MFTS1...`) in the URL **fragment** (`#import=...`), which browsers never send to a server;
   - if there's no save, it just links to the new address;
   - keeps the stored save untouched, and offers Export as a fallback.
2. **Receiving end on the new address.** On boot, a `#import=` fragment opens the existing import screen (summary, "Replace your current save?", backup first), then clears the fragment from the address bar (`history.replaceState`). A newer, corrupt or non-save code is refused and changes nothing, exactly as a pasted code is. No import without the keeper's yes.
3. **Address strings.** Every place that names the address (share links, README, `netlify.toml`, the service worker scope, the Open Graph tags, `tools/check_deploy.sh` defaults) uses the new address. List them in the report.
4. **Old site frozen.** The old site's build is the hand-over page plus a service worker that hands control to it (ADR 0012's kill-switch path, so phones holding the old worker get the new page). No game code runs there after the move.
5. **Tests:**
   - the hand-over carries a v12 save to a second origin and the import round-trips it (apart from `deviceId`), between two local ports (two ports are two sites to a browser);
   - no save: just the link;
   - a refused code changes nothing on the new address;
   - the fragment is cleared after import, and on refusal;
   - 390 px screenshots of the hand-over screen and the import screen arriving from it.
6. **Release notes for Eugene** in the report: the two deploys in order, the Netlify site settings the new site needs (custom domain, HTTPS certificate), and the one DNS record he adds in Cloudflare (a CNAME `monsterfusion` → the new Netlify site, proxy off). Chat gives him the steps; nothing here touches Netlify or Cloudflare.

## Done when
- The tests pass, and `MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK`.
- `dist/` is rebuilt (both build modes, if the build writes two outputs; say how).
- The report says first: whether the save format changed (it shouldn't) and the exact deploy order.

## Out of scope
- Creating or configuring Netlify sites, DNS, or any deploy (Eugene, with chat's steps).
- Login and cloud saves, the shop, any `CONFIG` balance value.

## Rules (playbook 3a)
- Time box: about 90 minutes. Past it, commit what works, report where you got to, push, stop.
- Two strikes and stop.
- Don't start other sessions, helper agents or scheduled tasks, and don't write briefs.

## Housekeeping
- Commit, then push `feat/address-move` (never `main`, no PR, no merge).
- Report with the next free number (Production deploys: 0, run time). Mark this brief done; update NOTES and the CLAUDE.md milestone line.
- Its release review (brief 086) is scheduled separately by chat.
