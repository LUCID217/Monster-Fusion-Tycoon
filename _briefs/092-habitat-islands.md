# 092: Habitats as faux-3D floating islands (brief 033, rewritten)

**Status:** done (report 112, 2026-12-11)
**Written:** 2026-12-11 by Claude (chat). Scheduled cloud run.
**Eugene (8 Dec):** a faux-3D floating island for each habitat instead of the scroll-down menus, with the monster still visible on that screen; tried 3/4 then 5/5. **11 Dec:** build it now, refine or cut later.

## Before you start
- Fetch `origin/feat/menus-3d`. Start only if `_briefs/091-faux-3d-menus.md` on it is marked done; otherwise stop, push nothing, end with "091 not done; 092 not started".
- `git switch -c feat/islands origin/feat/menus-3d`. Read `_briefs/033-island-menu.md` for the earlier design; this brief replaces it.

## Do
1. The Habitats tab shows each habitat as a floating island: the existing habitat art on an island shape drawn in code (SVG/CSS: top surface, rocky underside, a soft shadow below), the 091 depth system, a gentle idle bob (off under reduced motion). Its creatures stand on the island using their existing pictures.
2. Swipe or tap between islands; a 3/4 view by default, with a toggle to the 5/5 (straight-on) view so Eugene can compare both. Tapping an island opens its detail (the current habitat actions: upgrade, decorate, re-biome, move creatures), with the island still visible above.
3. The island art is a placeholder until the ComfyUI island art exists (brief 089's style test decides that); keep the island drawing behind one function so art can replace it.
4. Same performance rules as 090/091. A `CONFIG.ui.islands` switch, **on**, with the old list view still there when off.
5. Tests: every habitat action still works from the island view (the existing habitat tests pass through it); zero console errors; 390 px screenshots in 3/4 and 5/5; phone-profile frame times while swiping.

## Done when
`MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK`; `dist/` rebuilt; no save change (if the view toggle is stored, it's a setting outside the save, or say so first).

## Out of scope
New art; habitat stores and boost items (a later design); balance.

## Rules and housekeeping
About 90 minutes; two strikes and stop; no other sessions, agents, scheduled tasks or briefs; push `feat/islands` only; mark this brief and 033 done; report (Production deploys: 0); NOTES and milestone line.
