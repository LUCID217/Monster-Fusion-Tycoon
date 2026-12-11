# 034 – Performance and smoothness audit (PR #20 branch)

Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Why
Brief 028 (PR #20) cut load time hugely: the page went from 8.2 MB to 492 KiB, and the first creature appears in 2.3 s instead of 26.6 s. The habitat stutter is fixed. But Eugene can feel a small lag, a few hundredths of a second, when he switches screens with the bottom bar. On current main (all art inline) screen switching felt instant. He wants it smooth before he merges.

## Rules
- Work on `perf/art-delivery`. Do not merge, and do not touch main.
- **Audit first, fix second.** Measure and write the findings report before changing any code.
- Compare each finding against current main (production) on the same device profile, so we know what 028 made worse and what was already there.

## Part A – Measure
1. **Tab switching.** Do Menagerie → Den → Ring → Shop → Dex → Objectives and back, at 390×844 with 4× CPU throttle, both on main and on the PR preview. For each switch, record:
   - time from tap to the first frame of the new screen and to the last image painted
   - long tasks over 50 ms
   - image requests and decodes
   - DOM nodes created
   - layout and style recalculation time
2. **First visit vs repeat visit** to each screen, to tell cold cost from rebuild cost.
3. **Steady state.** On each screen, measure 30 s of the income tick: frame times, dropped frames and memory growth (check for leaks across 50 tab switches).
4. **Startup.** Check what still blocks first paint after 028.
5. **Real device, if you can:** a Chrome remote trace or a Lighthouse mobile run on the preview. Otherwise state clearly that the numbers come from emulation.

## Part B – Code review for smoothness
Read and review:
- `mountArt`, the art pool and caches in `ui.js`
- the IntersectionObserver lazy loading
- the tick and re-render loop
- tab and screen switching
- CSS (expensive filters, the SVG gradient-map filters per creature, box-shadows, backdrop-filter, and anything animating that isn't transform or opacity)
- the service worker
- event listeners added per render

Likely suspects to confirm or rule out:
- Pictures decode on demand when a screen opens; before 028 they were already decoded.
- The SVG element filters are rebuilt per card per render.
- The whole screen is rebuilt on a tab switch instead of hidden and kept.
- Lazy-load thresholds are too tight, so pictures start loading only once they're on screen.

## Part C – Report
Write `_reports/034-perf-audit.md`:
- a findings table ranked by how much each one is felt: what, where (file:line), the measured cost, main vs PR, the proposed fix and its effort
- quick wins kept separate from bigger changes
- a plain-English summary for Eugene at the top: what causes the tab lag and what will fix it

Stop there and report back. Eugene approves which fixes go in.

## Part D – Fixes (only after Eugene approves)
- Implement the approved fixes on the same branch, with a test or a measurement for each.
- Re-run the Part A numbers. The goal: tab switches on the PR feel at least as fast as main, while keeping 028's load gains, budgets and offline support.
- `tools/check.sh` is green. Push to update PR #20, and post the before/after numbers on the PR.

## Status
**Closed 2026-12-11, superseded** (Eugene, plan report 100 E9).
Parts A–C done 2026-12-05 (report 049). **Done:** Part D 2026-12-05 (report 052): fixes 1–4 as approved, plus a follow-up to fix 2; repeat tab switches 0 grey frames like main. Fixes 5–9 not approved.
