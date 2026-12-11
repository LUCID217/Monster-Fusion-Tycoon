# 093: Release review of 090, 091 and 092 (cards, faux-3D menus, islands)

**Status:** done (report 113, 2026-12-11). Scheduled cloud run on Eugene's standing yes (10 Dec, playbook 3a).

## Before you start
Fetch `origin/feat/rotating-shop` and `origin/feat/islands`. If `_briefs/092-habitat-islands.md` on `feat/islands` isn't marked done, review whatever of 090-092 is done (the furthest pushed branch of `feat/cards`, `feat/menus-3d`, `feat/islands`) and say which; if 090 isn't done, stop: "090 not ready; nothing reviewed".

## Do
`ets-code-review` on `origin/feat/rotating-shop..<furthest branch>`, report only; `MFT_RELEASE=1 bash tools/check.sh` at the start and end. Look closest at: the asset delivery and re-render loop (hunt list: no new image nodes or requests per tick, tab switch or modal; the regression test still exists); phone frame times; reduced motion; zero console errors; 390 px overflow; that every habitat action still works; that each switch really cuts its feature. Commit the report on the branch you reviewed, push it only.

## Rules
About 60 minutes; report only; two strikes and stop; no other sessions, agents, scheduled tasks or briefs; no merge, PR, deploy or Netlify action.
