# NOTES: Monster Fusion Tycoon

What is open and what still holds, newest first. `README.md` is the design reference; history lives in git and `_reports/` (brief 072 cut this file to open items). Each run updates it.

## Open, newest first
- **Review 074 done (report 096, report only): safe to release, nothing Critical or High.** Three Mediums for the next build brief (E1-E3): the `brief 073 UI` test writes `energy = 60` into the live fight, so its replay check fails about 1 run in 3 (it failed the start check; the game's replay is identical); a background tab left open reloads the tab in use every 20 s while the keeper only looks around (ends at the first saving action; no progress lost); Brute and Tender win more pressing their answer whenever they can than answering signals. Win rates re-measured on other fights: the same as report 095. `feat/taps-and-ring` pushed to origin (no PR). The two-tab interpretation below holds for two focused tabs only (report 096 F2).
- **Brief 073 done (report 095, `feat/taps-and-ring`, not pushed).** The bar fills on the tap (taps that will count show as a lighter part of the bar); a special queued for the fighter's turn fires within `fireMs` (250 ms); after a signal the fighter's turn waits `signalSteps` (2) steps; hits shake, crits flash, damage and heal numbers and "miss" / "blocked" / counter words float. Counter-moves: the rival plans one action ahead (`foe.plan`) and signals its element special (`foe.signal`, "Winding up" on its card) only when it can pay; one class move per class answers it (`CONFIG.battle.moves.*.answer`) and glows. Element specials cost ×1.5, `opponentStatMult` 0.88 → 0.65, `windup` knobs in `CONFIG.battle`. Win rates (4,000 fights, commons Lv 1): nothing 35.8%, taps alone 36.0%, only button 4 67.0%, answering 80.0%, classes 70-83%; nothing and only-4 miss their targets by about 2 points (report 095 E1). The page's fight replays identically (test). `ui_battle.js` exports `fightRecord()` for tests. Next: review 074, which pushes.
- **Brief 072 done (report 094, `feat/taps-and-ring` from `origin/main`, not pushed).** Taps land under the tick (the visible tab is not rebuilt while a pointer is down in it); a tab whose save another tab wrote stops saving and reloads; the test runner prints each test's time; five long-wait picture tests run only with `MFT_RELEASE=1`; `brief 039 B`, `043 F1a`, `043 F3, F4` are quarantined (listed at the top of `tests/run.mjs`); time limits nest (check 780 s < hook script 840 s < Stop hook 900 s); cuts 2a and the docs diet. Check times and Needs Eugene: report 094. Next: brief 073 (Ring feels live), then review 074, which pushes.
- **Audit 093** (`origin/audit/2026-12-10`, report only): an 8-brief plan. Eugene answered E1-E8 "Yes" (10 Dec). Still to build: economy floor (F2 Collect gives free essence, F3 the phone clock resets daily caps, F5 charges ×3/×5/×10 give the same result; brief 4 of the plan, schema 12), save transfer and the new address, login and cloud saves, Stripe and the shop, ads. F6 (the Ring tip and trap buttons) was fixed in brief 073.
- **Brief 071 done (report 092, paper only):** `docs/design/store-and-ads.md`. E1-E7 wait for Eugene, worst first the M rating and the uncapped coin → essence exchange. Branch `design/store-and-ads` was pushed to origin as a backup on 2026-12-10 (brief 072 step 0); no PR.
- **PR #24 is live** (Build B, merge `bccf598`, 2026-12-10): tap energy, ×3/×5/×10 charges, feeding duplicates, `energyCapPerAction` 25; schema 11. **Rollback floor: PR #23** (`20381f5`, schema 11); fix forward. Never roll back past PR #21 or before PR #20 either (CLAUDE.md).
- **Still open from reviews 067 and 070:** F7, F8; a `null` creature entry throws at boot; a string `"9"` version reruns every migration step.
- **Browser floor:** iOS below 16.4 and Chrome / WebView below 89 get a blank page (the import map; report 078 E1, brief 061).
- **Quarantined flakes:** `brief 039 B` (cause never found), `043 F1a` (about 1 in 3 alone), `043 F3, F4` (about 1 in 20); reports 082, 093. The tutorial walk-through flake had its cause found (report 093 F1, the tick rebuilding under a press) and fixed in brief 072; see report 094 for its reruns. Brief 014 (flaky tutorial test) can likely close once 094's count holds up.
- **Picture caching:** `immutable` stays off for `/assets/*` until brief 042 adds hashed file names and the worker guard (ADR 0011, brief 044).
- **Waiting on Eugene, older:** the N7 interpretations below (report 013); the Ring element bonus ×1.3 or ×1.15; a restore-from-backup button (brief 035); fix 5 of brief 034 (first visit to a screen); whether `_final_art/_provisional/` can be deleted; `origin/dev` needs his `git push --force-with-lease origin dev` after a rebase onto `main` (never merge `dev` into `main`).
- **Open briefs:** 009, 014, 015, 033, 034, 042, 047; queue 2026-12-10 finished (074 done, report 096).

## Interpretations
(Rules the README left unclear, and how the code reads them. Recorded by review 001; asked again in report 013, Eugene to confirm.)
- New creatures (eggs, radiant eggs, starters) are seeded by `freshSeed()` (Date.now ^ Math.random), so only fusion is sealed. The UI saves straight after each purchase.
- `baseMutationChance` (and the Trickster bonus) applies to every pairing, including same-element pairs.
- Body type with rarity and tier fully tied: 50/50 coin flip.
- Seer egg luck counts only Seers placed in a habitat (not the reserve pen).
- Uncommon and rare creatures roll one boon (`CONFIG.traits.countsByRarity`).
- Element-guaranteed eggs cost +50% (`CONFIG.shop.elementEggSurcharge`), confirmed by Eugene 28 Nov.
- Imports are view-only (no adopt), decided by Eugene 28 Nov.
- Two-tone: when the child's element mutated away from both parents, parent A's element is the accent.
- Migrated kids and teens keep their stage and its growth boost from the first v11 load (review 081 E1, accepted).
- Feeding keeps "not rarer than the target"; the guard against farming is the egg price (review 090 E1 b).
- Two tabs (brief 072): the tab that saves last is the one in use; any other tab stops saving and reloads from the stored save when it is shown or focused. A tab reloaded this way skips its boot save, so tabs never reload each other in a loop. No revision counter in the save yet (the economy brief adds one).

## Process notes
- One Claude Code session per folder; a player's save never reaches a preview (CLAUDE.md).
- LF line endings via `.gitattributes`. On Windows, a Python script that rewrites a file must open it with `newline=''`, or it writes CRLF.
- For art changes, use the `mft-art-pipeline` skill. The shipped vinyl art maps its darkest tone to plum #2A2238 (`elementFilter()` in art.js); only the procedural fallback outlines in element dark tones.
- Older modules still alias `CONFIG` (`const B = CONFIG.battle`) and use `?? 1` fallbacks (not fixed).

## Ideas
- Sparring Ring follow-ups (not scheduled): team battles (2v2/3v3, "feeds" ally effects), a rival ladder, the barcode-scanner hatch (own brief).
- Barcode-scan creature hatching paired with NFC sticker collectibles. Not scheduled.
- Hidden secret recipes after the 125 base species (shown as ??? dex slots). Hybrid classes are parked with them.
- Small art polish: Crawler and Construct accent streaks look faint.
