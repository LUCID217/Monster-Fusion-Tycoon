# Coding standards

Every agent reads this before writing code. The reviewer checks every change against it. When a review or playtest finds a new mistake, add a rule here (or better, a test) so it can't happen again. The hard rules in `CLAUDE.md` still apply; this file adds the how.

## Language and naming
- Use the terms in `GLOSSARY.md` exactly. No synonyms (a body type is never an "archetype" in new code; "archetype" survives only in the legacy migration maps).
- Files: `snake_case.js`, UI modules `ui_<tab>.js`. Functions and variables `camelCase`, constants `UPPER_SNAKE`.

## Data, not hard-coding
- Every tuning number lives in `CONFIG` in `js/config.js`. A number in logic or UI is a bug unless it's a true constant (0, 1, 100 for percent).
- On-screen text that states a tuning number ("earns ×1.3", "locked until 15 fusions") builds that number from `CONFIG`, so it can't go out of date.
- Element, type and class lists come from `ELEMENT_CYCLE`, `TYPE_KEYS` and `CLASS_KEYS`. Never re-list them by hand.
- Read config by its full name (`CONFIG.battle.critMult`), never through an alias like `const B = CONFIG.battle`: an alias hides the read from a key check, so a misspelt key slips through. Some older modules still alias; don't add new ones.
- No fallback defaults when reading `CONFIG` (`?? 1`, `|| 0`): a default hides a misspelt or missing key behind an old number. If a key is optional, say so in `CONFIG` with an explicit value.
- Differences come from data, one function per concept: elements, body types and classes differ by their `CONFIG` entries, not by `if (cls === ...)` branches. Refactor to data before adding the 4th special case.

## Fair, never rigged
- One function decides each outcome, and any preview runs that same code from the same state, never an approximation (`fusionOdds()` for the den preview and the roll). A test compares preview and outcome over many cases, including the edges where the preview changes.
- Scan the code around a single source of truth for exits that bypass it.
- Anything that moves over time steps in fixed time steps, so outcomes never depend on frame rate. Any comeback or pity mechanic is visible to the player and gets an ADR first.

## Determinism and state
- Game logic draws randomness only from `rng.js` with a seed. `Math.random()` is allowed only for cosmetic effects that never touch state.
- Only `state.js` holds mutable state (`S`). Logic modules change `S`; UI modules render it and call logic.
- Anything written to the save goes through `save.js` and the schema/migration rules (ADR 0004).
- A save the code can't use is never overwritten. A save from a newer version switches saving off for the session (a cached older page can meet one once the service worker is live). An unreadable save is copied to a timestamped backup (newest few kept) before anything writes over it; if the backup fails, saving switches off. Old backups are pruned before the new one is written (so a full store makes room), in write order, never by the clock. Deleting a protected save means downloading it first and a plain confirm. Test it through boot plus autosave, not just the loader. (Briefs 035, 036.)
- Anything that hands the keeper their save (Export, the hand-over page) reads the stored save or refuses; it never hands out `S` while saving is off or another tab has saved, because the game in memory isn't their save then. (Brief 085, report 105 F2.)

## Robustness
- No `window.confirm/alert/prompt`, no `location.origin`, storage access only behind `storageOk()`, no external fetches or CDNs.
- Oldest browsers: Chrome / Android WebView 89 and Safari / iOS 16.4, because the shipped page loads the game through `<script type="importmap">` (an older browser shows a blank page). Use no feature newer than these (`.at()`, `structuredClone`, `findLast` and, by choice, `replaceAll`, `??=`, `||=`, `&&=` are refused in `js/` and the service worker by `tools/browser_floor.sh`, run by `tools/check.sh`; it also fails if this line names an older floor while the build uses an import map). Check anything else new on caniuse first. (Briefs 056, 061.)
- Zero console errors and no horizontal overflow at 390px wide (the smoke test checks both).
- No hard-coded screen size: lay out from the viewport, and check narrow phones (390px) and wider screens.
- Every action works with touch, mouse and keyboard. No hover-only information.
- A picture is drawn and kept only after its bytes arrived; a timeout shows the loading shape and never stands in for success. (Brief 043.)
- Check any plugin, browser or third-party API call against the pinned version's own type definitions or docs, never memory, and add a test that fails on the wrong call.

## Tests
- Test behaviour through a module's public functions or the real UI, not internals.
- Every hard rule and balance guard in `CLAUDE.md` has a test. Never weaken a test to make it pass.
- A test may name a spec number when its purpose is to pin the spec (say so in the message); otherwise read it from `CONFIG`.
- `tools/check.sh` must pass before any commit.
- Test the build you ship. Where the shipped `dist/` differs from the source the tests load (service worker, cache headers, hashed or lazy-loaded files, http(s)-only paths), the check must exercise the shipped build too, or a green check proves nothing about it; and the host's headers, with a script run against the preview (`tools/check_deploy.sh`).

## Scope
- Build only what the current brief asks for. Ideas go in `NOTES.md` under "Ideas".
