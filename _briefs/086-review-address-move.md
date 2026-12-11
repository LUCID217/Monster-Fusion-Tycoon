# 086: Release review of brief 085, address move (scheduled cloud session)

**Status:** done (report 107, 2026-12-11)
**Written:** 2026-12-11 by Claude (chat). It runs as a one-off scheduled cloud session that chat set up on Eugene's standing yes (10 Dec, playbook 3a, unattended runs).

## Goal
The one fresh review before the address move ships. Every player's save crosses from one site to another here, so this review looks hardest at the hand-over.

## Before you start
- Fetch `origin/main` and `origin/feat/address-move`.
- If `_briefs/085-address-move.md` on that branch isn't marked done, stop. Write nothing and push nothing. End with "085 not ready; nothing reviewed".

## Do
1. Use the `ets-code-review` skill on `origin/main..origin/feat/address-move`, report only. You built none of it.
2. Run `MFT_RELEASE=1 bash tools/check.sh` at the start and at the end.
3. Look closest at:
   - the save leaves the old site only in the URL fragment, only on the keeper's tap, and the old site's stored save is never changed;
   - the new address never imports without the keeper's yes, backs up first, and clears the fragment;
   - a newer, corrupt, cut-short or non-save code is refused and changes nothing;
   - the old site's worker hands over cleanly (ADR 0012), including a phone holding an old worker and an old page in another tab;
   - every address string moved; nothing still points at the old address except the hand-over;
   - report 105's E1-E3 fixes;
   - whether the save format changed (it shouldn't).
4. Run the hunt list's saves-and-shares and service-worker groups in full.
5. Check the deploy order and Netlify/DNS notes in the build report make sense for a two-site release; say so in the verdict.

## Done when
- Commit the report on `feat/address-move` and push that branch (never `main`, no PR, no merge). Chat opens the PR.

## Rules (playbook 3a)
- Time box: about 60 minutes. Past it, commit what you have marked "time box reached", push, stop.
- Report only: fix nothing. Two strikes and stop.
- Don't start another session, helper agent or scheduled task, and don't write briefs.
- No merge, PR, deploy, Netlify or DNS action.
