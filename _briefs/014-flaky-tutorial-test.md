# 014: Fix the flaky tutorial test

**Status:** done (closed 2026-12-10 on Eugene's yes to report 094 E3, recorded in report 097: the cause, the tick rebuilding under a press, was fixed in brief 072, and the tutorial test stayed green through review 074, report 096). Logged 2026-12-03 with Eugene.

**Why:** `tests/run.mjs` test "tutorial: a new keeper is walked through every core action by doing it" fails some of the time with no code change: 2 of 7 runs of `tools/check.sh` on 2026-12-03, while ComfyUI was generating on the same machine. The test walks the tour with fixed `page.waitForTimeout(...)` sleeps (120 to 500 ms) between clicks, so a slow machine can click before the game has caught up.

## Task
- Replace the fixed sleeps in that test with waits for game state or the DOM: e.g. `page.waitForFunction` on `S.tutorial` step, the active tab, `#hatch:not(.hidden)`, `#tut-next` / `#tut-go` being present, the roster card count, `S.counters` values.
- Keep every assertion. Don't weaken the test (CLAUDE.md rule 8). Only the waiting changes.
- Check the other tutorial and ring-tour tests for the same pattern while there, and say in the report what else you changed.

## Done when
`bash tools/check.sh` passes 10 runs in a row, including with ComfyUI or another heavy process running.
