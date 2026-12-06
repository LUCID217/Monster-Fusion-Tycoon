# CLAUDE.md: Monster Fusion Tycoon

Rules and workflow for any AI agent working in this folder. **README.md is the reference** for the game design, file map, CONFIG knobs, save schema and share format. Read it before changing anything. This file covers how to work here and what never to break.

## What this is
- A fusion/breeding collection game with an idle zoo tycoon layer, played in a mobile browser. Owner: Eugene (ETS / Deadweight Developments).
- **Own IP.** It has nothing to do with Cinderwrought or Ebon Tide, so no dieselpunk, no Thrum, no Solar Surfer lore.
- **Design goal:** fusion should *feel* limitless without *being* limitless. There are 125 base species (5 elements × 5 body types × 5 classes), kept varied by dice, traits and lineage, plus 250 hybrid species for creatures fused from two different bodies: 375 in the Dex (ADR 0013).
- **Purpose in the studio:** prove that a large network of art parts can combine coherently (15 layered parts → 125 base species).

## Scope
- This repo (`LUCID217/Monster-Fusion-Tycoon`) is the game; it moved out of the Solar Surfer repo on 28 Nov 2026 with its history.
- Agents work on a branch. Never push to `main`; Eugene merges.
- **Netlify credits (playbook rule 12, section 9a).** Netlify production deploys cost credits (15 each, one pool shared by every ETS site): test on deploy previews, and production deploys happen only for a release Eugene has approved. `netlify.toml` deploys every merge to `main` to production, so work on a branch and merge to `main` only for a release Eugene has approved. Reports list any production deploy.

## Current milestone
Art catalogue v1 is in the game. Briefs 028 (pictures ship as files, loaded on demand), 035 (a save the game can't use is never overwritten) and 036 (save fixes from review 048: no rollback past PR #20, full store makes room, Start over while saving is off downloads first, backups pruned in write order; report 050) plus review 051's fixes (Start over: check-the-file wording, Copy save text, refuses if the save changed; not pushed) are done on `perf/art-delivery` (PR #20). Brief 034 done (reports 049, 052: fixes 1–4, repeat tab switches 0 grey frames like main; first visits still ~150–200 ms grey, fix 5 not approved). PR #20 pushed; waits for Eugene's phone re-test, save review and merge. Review 053 done; brief 037 done (report 054: shipped build tested over http with its service worker, worker page timeout/fallback, page-only storage, awaited writes; on `perf/art-delivery`, not pushed). Brief 038 done (report 055: service worker kill switch `--kill-sw`, ADR 0012; on `perf/art-delivery`, not pushed). Brief 039 done (report 056: failed pictures retry without a reload, worker returns an error not an SVG, pale loading shape and no-signal shape replace the black "?"; on `perf/art-delivery`, not pushed; Eugene's eye check). Brief 041 done (report 057: no 60 ms art delay for known pictures, own creatures and the Dex page warmed at idle, .09 s fade; first visits 0 grey frames in emulation; on `perf/art-delivery`, not pushed). Brief 040 done (report 058: build writes `dist/_headers`, `tools/check_deploy.sh` passes on the PR #20 preview; on `perf/art-delivery`, pushed). Brief 043 done (report 060: stalled downloads keep the loading shape and are never drawn or pooled, used-up retries keep asking on screen every 15 s and on the tab shown again, waiting list swept; brief 034 fix 4 test expectation changed, E1 approved; on `perf/art-delivery`, not pushed). Brief 045 done (report 061: worker follows a redirect on the game's address, slow-body limit in ADR 0011, tests for six more report 059 mutations, test (4) waits on events; 98 tests; on `perf/art-delivery`, not pushed). Brief 044 done (report 062: `/assets/*` no-cache, not immutable, until brief 042 adds hashed names and the worker guard; `check_deploy.sh` probes a missing file's 404 and compares build ids; 99 tests; on `perf/art-delivery`, pushed, preview `DEPLOY HEADERS: OK`). Review 063 done (report only: briefs 043 to 045 safe to release; E2 to E4 Low, after release). Everything up to `f981ed0` is on origin, so the "not pushed" notes above are out of date. Eugene's phone re-test and eye check passed (2026-12-06). Release pre-flight done (report 064: check green, switches off, save schema unchanged, preview deploy check OK). Eugene approved the briefs 035 and 036 save changes (2026-12-06). **PR #20 is merged and live** (Eugene, 2026-12-06, merge commit `01685ec`, one production deploy; live site checked, report 064). `dev` is rebased onto the new `main` locally, not pushed. Known flaky test: `brief 039 B` (2 of 4 full checks, never alone; cause not established). The folder is on `feat/storybook-dex`. Brief 046 Part A done (report 065: hybrid discoveries can be rebuilt from v9 saves, a sold hybrid by replaying its sealed fusion; save design proposed, not built; storybook Dex prototype behind the dev kit only, 375 species on 3 pages an element; 101 tests; on `feat/storybook-dex`, not pushed). Brief 046 Part B done (report 066: Eugene approved report 065 E1 to E5; the storybook Dex is on for everyone; hybrid species have their own Dex keys; save schema 10 with the Dex rebuild, the v9 log kept as `dexV9`, a backup before the step; discovery milestones 9, 24, 60, 150, 360; ADR 0013; on `feat/storybook-dex`, not pushed). Review 067 done (report only: safe for saves; Dex faults F1, F2, loose replay limit F3). Brief 048 done (report 068: F2 a creature in the save keeps its base slot, F1 falling total pinned, F3 replay limit 50,000, F4 reached-but-unclaimed relic claimable once, F5 milestone steps pinned to schema 10; no shipped `main` ever had a body off; on `feat/storybook-dex`, not pushed). Brief 049 done (report 069: an owed discovery step shows a full bar, 60/60, "earned before the Dex grew"; on `feat/storybook-dex`, not pushed). Review 070 done (brief 050, report only: briefs 048 and 049 safe for saves; the shipped bundle's v9 → v10 step matches the source; E2 a dist migration test and E3 a kit sync, both Low). It waits for Eugene's sign-off, a phone test and the release pre-flight before any merge: a merge to `main` is a release and makes live saves v10. Open briefs: 009 (creature redesign), 014, 015, 033, 042. Kit synced to playbook: 2026-12-05. Keep this line up to date at the end of every run.

## Commands (run from the repo root)
| Task | Command |
|---|---|
| Dev server | `python3 -m http.server 8000` |
| Build the shipped game | `node tools/build-single.mjs` → `dist/` (page + picture files + `sw.js`; `--offline` for one file, brief 028) |
| Tests (needs the `playwright` package + Chromium) | `node tests/run.mjs` |
| Full check (bundle + tests; must pass before any commit) | `bash tools/check.sh` (if Playwright is installed globally, set `NODE_PATH` to that `node_modules`; its version must match the installed Chromium) |
| Deploy header check (release pre-flight: run against the preview before any release; must print `DEPLOY HEADERS: OK`) | `bash tools/check_deploy.sh https://deploy-preview-<PR>--monster-fusion-0125bf.netlify.app` (briefs 040, 044: the page, `sw.js` and `/assets/*` no-cache, a missing `/assets/` file's 404 not kept; warns if the deployed build id isn't the one in `dist/`) |

The dist bundle is what players load. Netlify is linked to this repo and deploys `dist/` on every merge to `main` (`netlify.toml`), so a merge is a release. **Rebuild it after every source change and commit it with that change**, so the source and the bundle never drift apart.

## Hard rules: never break these
1. **Fusion is deterministic and synchronous.** The outcome is sealed from `childSeed` when Fuse is pressed (seeded `rng.js`, no `Math.random()` in game logic). That rules out save-scumming, network calls and async work in `fusion.js`.
2. **One odds source.** The den preview and the actual roll both use `fusionOdds()`. Never let them diverge.
3. **All balance numbers live in `CONFIG` in `config.js`.** Don't hard-code magic numbers in logic or UI.
4. **`state.js` owns all mutable state (`S`).** UI modules render and call logic. No stray globals.
5. **Saves never break.** Any change to saved data means bumping `CONFIG.save.schemaVersion`, adding a forward step in `MIGRATIONS` and adding a migration test. The lineage ledger is append-only: never rewrite or drop records.
6. **No secrets in the client.** Real image APIs go through a server proxy only (see the TODO in `art.js`). `generateCreatureArt()` stays the single async art boundary, and the game must stay playable if art never loads.
7. **Robustness:** never `window.confirm()` (use the in-game dialog in `ui.js`), use `location.href` and not `location.origin`, guard storage with `storageOk()`, no external fetches or CDNs, zero console errors, no overflow at a 390px width.
8. **Balance guards that have already been fixed and must stay fixed:** no early-game coin bleed (Meadow sanctuaries charge zero upkeep), eggs never hatch rare or above (Seers included), radiant eggs stay locked until 15 fusions, and legendary and above always carry at least one burden. Tests cover all of these, so don't weaken a test to make it pass.

## Agent kit: read first, every session
1. `GLOSSARY.md`: the shared language. Use these exact terms.
2. `CODING_STANDARDS.md`: how code must be written.
3. `docs/adr/`: decisions already made and why. Don't reopen them.
4. `NOTES.md`: what the last run did and what's outstanding.
5. The task: the brief you were given in `_briefs/` (lowest-numbered open brief if none was named).

At the end of every run: `tools/check.sh` passes (rebuilds the bundle and runs the tests), write a report in `_reports/` (done, blocked, needs Eugene, playbook), mark the brief done, update `NOTES.md` and the "Current milestone" line. One task per session; a different, fresh agent reviews the work using `REVIEW.md`. If something fails twice, stop, commit what works and write the blocker down.

- **Playbook sync:** if the run found a better way of working that other games would benefit from, list it in the report under "Playbook". Don't edit `_playbook/` from here; Claude as manager promotes it (`_playbook/PLAYBOOK.md` section 11).
- **Staying sharp:** one task per session, read only what the task needs, hand over through files, not memory. Medium effort by default; high effort for debugging, performance and checking work.

## Workflow: plan, build, test, explain
1. **Understand.** Read README.md and the files you will touch. Say what is there before proposing changes.
2. **Plan.** For anything bigger than a one-file fix, write a short plan covering the files, the approach, the risks and whether the save schema is affected. Wait for Eugene's OK.
3. **Build in small commits.** Each commit does one thing, with a clear message.
4. **Test.** Rebuild the bundle, then run `node tests/run.mjs`. It must be all green. Add a test for every new rule or bug fix.
5. **Explain back.** Finish with a plain-English summary: what changed, why, how it was tested, and anything Eugene should check by playing. Keep it short enough to read on a phone.

## Needs Eugene's sign-off first
- Schema version bumps or migrations
- Balance changes outside the task's stated scope
- Deleting files, features or save data
- New dependencies, network calls, a backend, or anything that costs money (image APIs, Meshy credits)
- Deploying, merging, or any push outside the working branch
- Any production rollback. Never roll production back to a deploy from before PR #20: that code backs a newer save up to the single `mft_save.backup` key and then saves a fresh game over it (ADR 0004).
- Any service worker kill-switch deploy (`node tools/build-single.mjs --kill-sw`, ADR 0012). It costs one production deploy.

## Where decisions live
- **Design decisions** are made in the "Monster Fusion" chat thread with Claude, then written into README.md. If the code and the README disagree, stop and ask rather than guess.
- **Art direction:** vinyl toy style. Modular 2D parts: 5 greyscale bodies recoloured per element, 5 class-gear sets, element FX. Thick dark-plum outline (#2A2238), flat or 2-tone shading. Art is generated in Grok from the "Monster Fusion art context" doc. Original IP only, so never imitate Pokémon, Digimon or Palworld.
- **Art is in:** `assets/` holds the Grok vinyl-toy library; `js/art_assets.js` is generated from it (`python3 tools/art/build_game_art.py`, never hand-edit). The procedural SVG parts in `art.js` stay as the fallback.
- **Local generation: MFT style v1 is FROZEN** (approved by Eugene 2026-12-02; the look of the first ComfyUI type-test run, `output/monster-fusion/type-test-ember/`). The style lives in `configs/mft_style_v1.json` + `workflows/mft_style_v1_api.json` (SDXL + IPAdapter style transfer, weight 0.5), with the 5 references in `assets/_reference/style_v1/`. Run it only through `tools/art/comfy_style_v1.py` (modes: `sprite` for single game figures, `concept` for multi-view sheets); it refuses to run if the config, workflow or any reference has changed.
  - **Overnight and unattended runs may change only seeds, elements and types.** Never change prompts, negatives, weights, sampler settings, model or references without Eugene's approval. An approved change becomes a new style version (`mft_style_v2`, ...); never edit v1 in place.
  - **Prompts come only from `_prompts/` files written in the chat** (brief 010, `_prompts/README.md`). Run them with `tools/art/comfy_style_v2.py --prompt-file`, which sends them verbatim. Code agents never write, reword or edit prompt files; if one looks wrong, report it.
- **Planned, not started:** hidden secret recipes (after the 125 base species are working). Art work follows the `mft-art-pipeline` skill.
