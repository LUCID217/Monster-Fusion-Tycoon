# Coding standards

Every agent reads this before writing code. The reviewer checks every change against it. When a review or playtest finds a new mistake, add a rule here (or better, a test) so it can't happen again. The hard rules in `CLAUDE.md` still apply; this file adds the how.

## Language and naming
- Use the terms in `GLOSSARY.md` exactly. No synonyms (a body type is never an "archetype" in new code; "archetype" survives only in the legacy migration maps).
- Files: `snake_case.js`, UI modules `ui_<tab>.js`. Functions and variables `camelCase`, constants `UPPER_SNAKE`.

## Data, not hard-coding
- Every tuning number lives in `CONFIG` in `js/config.js`. A number in logic or UI is a bug unless it's a true constant (0, 1, 100 for percent).
- On-screen text that states a tuning number ("earns ×1.3", "locked until 15 fusions") builds that number from `CONFIG`, so it can't go out of date.
- Element, type and class lists come from `ELEMENT_CYCLE`, `TYPE_KEYS` and `CLASS_KEYS`. Never re-list them by hand.

## Determinism and state
- Game logic draws randomness only from `rng.js` with a seed. `Math.random()` is allowed only for cosmetic effects that never touch state.
- Only `state.js` holds mutable state (`S`). Logic modules change `S`; UI modules render it and call logic.
- Anything written to the save goes through `save.js` and the schema/migration rules (ADR 0004).

## Robustness
- No `window.confirm/alert/prompt`, no `location.origin`, storage access only behind `storageOk()`, no external fetches or CDNs.
- Zero console errors and no horizontal overflow at 390px wide (the smoke test checks both).

## Tests
- Test behaviour through a module's public functions or the real UI, not internals.
- Every hard rule and balance guard in `CLAUDE.md` has a test. Never weaken a test to make it pass.
- A test may name a spec number when its purpose is to pin the spec (say so in the message); otherwise read it from `CONFIG`.
- `tools/check.sh` must pass before any commit.

## Scope
- Build only what the current brief asks for. Ideas go in `NOTES.md` under "Ideas".
