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
- **One Claude Code session per game folder at a time** (playbook, 2026-12-06). Two sessions in this folder share one checkout: one switches branches under the other, and notes land on the wrong branch (it happened in PR #20 and brief 046). Run briefs one after another, or give a parallel session its own worktree.
- **A player's save never reaches a preview** (playbook section 9a, 2026-12-07). A deploy preview is a different site address, so it can't see a save kept on the live site, and Chrome on Android blocks pasted `javascript:` code. Never copy saves onto previews, and reports never list "your own save on a preview" as a merge step. Before a merge, a save change is proved in the shipped bundle on test saves (the `shipped build over http (051)` test does this for the v9 → v10 step); Eugene checks his own save on the live site straight after the merge.

## Current milestone
Art catalogue v1 is in the game. **PR #20 is live** (2026-12-06, `01685ec`: pictures as files, service worker, save safety from briefs 028 to 045; report 064). **PR #21 is live** (Eugene, 2026-12-07, merge commit `d0263bc`, one production deploy; release report 071): brief 046's storybook Dex, 375 species, save schema 10 (ADR 0013), with briefs 048 and 049's fixes; Eugene confirmed his own phone save on the live site; live `check_deploy.sh` `DEPLOY HEADERS: OK`, build `4c9effa85e`. Rollback floor is now PR #21 (fix forward). Brief 051 done (report 072: release recorded, kit synced, shipped-bundle v9 → v10 save test that also fails on a stale `dist/`, `check.sh` 25-minute limit and `hook_check.sh` 30-minute limit; on `chore/after-046` from `origin/main`, not pushed). Brief 053 done (report 074: Help "How money works" cards from `CONFIG` and Cinder's one-time currency hints, seen-flags backfilled on load, schema still 10; E1-E3 wait for Eugene; on `chore/after-046`, not pushed). Brief 054 done (report 075: a picture download that never ends is given up after 15 s in the page and the service worker, one waiting list per download, 6 new tests for report 063 F1-F4; on `chore/after-046`, not pushed; `043 F1a` flakes on this PC, E3). Review 055 done (report 076, report only): 053 and 054 safe to release; two Lows for Eugene (E1 `.at()` raises the browser floor, E2 "from" fusion price wording). Brief 056 done (report 077: an old open page never overwrites a newer save, review 067 F6, checked before every save, wipe, backup and migrated write; `.at()` removed and `tools/browser_floor.sh` in `check.sh`, oldest browsers Chrome 80 / iOS 13.4; fusion price wording fixed; schema still 10; on `chore/after-046`, not pushed; review 057 next, then release). Review 057 done (report 078, report only: brief 056 safe to release, guard proven in `dist/` with a stored v11 save; E1 the real browser floor is Chrome 89 / iOS 16.4 because of the import map, E2 `browser_floor.sh` skips the service worker template; on `chore/after-046`, not pushed; release next). Brief 052 done (report 073, paper only): `docs/design/ring-and-growth.md` proposes levels 1-15 from sparring, duplicates raising rarity to legendary, tap energy, trainers, habitat fixtures and an XP pool, with one save change (schema 11); 7 decisions (E1-E7) wait for Eugene before build briefs A-C. `dev` was rebased onto the PR #20 `main` locally, not pushed, and is now behind PR #21. Known flaky test: `brief 039 B` (cause not established). Still open from reviews 067 and 070: F7, F8, a `null` creature entry throws at boot, a string "9" version reruns every step, the brief 039 B flake. Brief 060 done (reports 080 and 084: `tools/clips/` marketing clip pipeline from the live game; the 6-clip sample for 2026-W50 is cut, 30 language files, self-check OK after a colour-range fix; Eugene judges the look; on `tools/clip-pipeline` from `origin/main`, not pushed). Brief 063 done (report 085, same branch, not pushed): clips now 8-12 s (`tools/clips/config.json`), title hook 0-1 s, pill from 1.5 s, end card last 1.8 s, sound effects synthesised in code (`tools/clips/sfx/`, -14 LUFS), self-check covers length, loudness, title, pill and end card; W50 recut, `SELF-CHECK: OK` on all 36 files, the old 16-21 s files kept in `output/clips/2026-W50/_replaced/`; Eugene watches and listens (E1). Brief 066 done (report 088, same branch, not pushed): Eugene's pick 2C is the clips' logo hook (0-2.2 s) and end card, studio watermark (white on a dark pill, 60%) from 1.9 s to the end card, pill from 2.3 s, end card 2.0 s; brand files in `tools/clips/brand/` from `tools/brand/make_logo.mjs --clip-assets`; masters renamed `_master-no-text.mp4`; hatch hold from the picture appearing; W50 recut, `SELF-CHECK: OK` on 36 files. Brief 087 done (report 105, same branch, pushed): attention cut, 7-10 s clips from moving gameplay with zoom to 62%, hook line, attention beats and new code-made sounds, capture at `--force-device-scale-factor=4`; W51 14 clips, `SELF-CHECK: OK` on 84 files. Brief 098 done (report 117, same branch, pushed): W51 re-cut with 3-egg hatch clips, every reveal held 1.1 s or more, fusion clips opening on their parents, hook pools and a music bed; `SELF-CHECK: OK` on 84 files; Eugene watches, picks the music and adds its `LICENCE.md`. Brief 099 done (report 118, same branch, pushed): W52 14 clips, `SELF-CHECK: OK` on 84 files; the clip tool now reads hatch reveals on the creature card (PR #29). Brief 100 done (report 119, same branch, pushed): the W52 hatch clips re-made with no odds, prices, headings or counters in the egg frames, checked by `verify.mjs`; `make.mjs --only`. Open briefs: 009 (creature redesign), 014, 015, 033, 042, 047 (creature cards; Part B after build brief A). Kit synced to playbook: 2026-12-07. Keep this line up to date at the end of every run.

## Commands (run from the repo root)
| Task | Command |
|---|---|
| Dev server | `python3 -m http.server 8000` |
| Build the shipped game | `node tools/build-single.mjs` → `dist/` (page + picture files + `sw.js`; `--offline` for one file, brief 028) |
| Tests (needs the `playwright` package + Chromium) | `node tests/run.mjs` |
| Full check (bundle + tests; must pass before any commit) | `bash tools/check.sh` (if Playwright is installed globally, set `NODE_PATH` to that `node_modules`; its version must match the installed Chromium) |
| Deploy header check (release pre-flight: run against the preview before any release; must print `DEPLOY HEADERS: OK`) | `bash tools/check_deploy.sh https://deploy-preview-<PR>--monster-fusion-0125bf.netlify.app` (briefs 040, 044: the page, `sw.js` and `/assets/*` no-cache, a missing `/assets/` file's 404 not kept; warns if the deployed build id isn't the one in `dist/`). A save change is proved in the shipped bundle by `tools/check.sh` on test saves, never with a player's save on a preview; after the merge Eugene checks his own save on the live site |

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

At the end of every run: `tools/check.sh` passes (rebuilds the bundle and runs the tests), write a report in `_reports/` (done, blocked, needs Eugene, playbook), mark the brief done, update `NOTES.md` and the "Current milestone" line. One task per session; a different, fresh agent reviews the work using `REVIEW.md`. **One review round after fixes, then ship** unless that review finds something Critical or High; tiny fixes (labels, wording) go into the next brief, not a session of their own (playbook, 2026-12-07). If something fails twice, stop, commit what works and write the blocker down.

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
- Any production rollback. **Never roll production back past PR #21** (merged 2026-12-07, `d0263bc`, save schema 10): the PR #20 page meeting a v10 save shows players a fresh game with Cinder's tutorial and saving off (their v10 save is kept, review 067 E6). Problems after PR #21 are fixed forward.
  - History (still true): never roll production back to a deploy from before PR #20: that code backs a newer save up to the single `mft_save.backup` key and then saves a fresh game over it (ADR 0004).
- Any service worker kill-switch deploy (`node tools/build-single.mjs --kill-sw`, ADR 0012). It costs one production deploy.

## Where decisions live
- **Design decisions** are made in the "Monster Fusion" chat thread with Claude, then written into README.md. If the code and the README disagree, stop and ask rather than guess.
- **Art direction:** vinyl toy style. Modular 2D parts: 5 greyscale bodies recoloured per element, 5 class-gear sets, element FX. Thick dark-plum outline (#2A2238), flat or 2-tone shading. Art is generated in Grok from the "Monster Fusion art context" doc. Original IP only, so never imitate Pokémon, Digimon or Palworld.
- **Art is in:** `assets/` holds the Grok vinyl-toy library; `js/art_assets.js` is generated from it (`python3 tools/art/build_game_art.py`, never hand-edit). The procedural SVG parts in `art.js` stay as the fallback.
- **Local generation: MFT style v1 is FROZEN** (approved by Eugene 2026-12-02; the look of the first ComfyUI type-test run, `output/monster-fusion/type-test-ember/`). The style lives in `configs/mft_style_v1.json` + `workflows/mft_style_v1_api.json` (SDXL + IPAdapter style transfer, weight 0.5), with the 5 references in `assets/_reference/style_v1/`. Run it only through `tools/art/comfy_style_v1.py` (modes: `sprite` for single game figures, `concept` for multi-view sheets); it refuses to run if the config, workflow or any reference has changed.
  - **Overnight and unattended runs may change only seeds, elements and types.** Never change prompts, negatives, weights, sampler settings, model or references without Eugene's approval. An approved change becomes a new style version (`mft_style_v2`, ...); never edit v1 in place.
  - **Prompts come only from `_prompts/` files written in the chat** (brief 010, `_prompts/README.md`). Run them with `tools/art/comfy_style_v2.py --prompt-file`, which sends them verbatim. Code agents never write, reword or edit prompt files; if one looks wrong, report it.
- **Planned, not started:** hidden secret recipes (after the 125 base species are working). Art work follows the `mft-art-pipeline` skill.
