# 088: Release review of brief 087, rotating shop (scheduled cloud session)

**Status:** done (report 109, 2026-12-11)
**Written:** 2026-12-11 by Claude (chat). One-off scheduled cloud session on Eugene's standing yes (10 Dec, playbook 3a).

## Before you start
- Fetch `origin/main`, `origin/feat/address-move` and `origin/feat/rotating-shop`.
- If `_briefs/087-rotating-shop.md` on that branch isn't marked done, stop. Write nothing, push nothing. End with "087 not ready; nothing reviewed".

## Do
1. The `ets-code-review` skill on `origin/feat/address-move..origin/feat/rotating-shop` (the shop only; the address move has its own review, 086), report only.
2. `MFT_RELEASE=1 bash tools/check.sh` at the start and the end.
3. Look closest at: the 12 → 13 migration and its test, including in the shipped bundle; the feeding guard (no buy-feed-sell loop gains coins); the per-slot limit can't be beaten by reloads, two tabs or the clock; the rotation reads the clock guard; no hybrid can appear; every payment goes through `spend()`; the shop shows exactly the copy it sells.
4. The hunt list's economy-loops, clock and saves groups in full.

## Done when
- Commit the report on `feat/rotating-shop` and push that branch (never `main`, no PR, no merge). Chat opens the PR.

## Rules
- About 60 minutes; report only; two strikes and stop; no other sessions, agents, scheduled tasks or briefs; no merge, PR, deploy or Netlify action.
