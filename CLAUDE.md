# CLAUDE.md: Monster Fusion Tycoon

Rules and workflow for any AI agent working in this folder. **README.md is the reference** for the game design, file map, CONFIG knobs, save schema and share format. Read it before changing anything. This file covers how to work here and what never to break.

## What this is
- A fusion/breeding collection game with an idle zoo tycoon layer, played in a mobile browser. Owner: Eugene (ETS / Deadweight Developments).
- **Own IP.** It has nothing to do with Cinderwrought or Ebon Tide, so no dieselpunk, no Thrum, no Solar Surfer lore.
- **Design goal:** fusion should *feel* limitless without *being* limitless. There are 125 base species (5 elements × 5 body types × 5 classes), kept varied by dice, traits and lineage, plus 250 hybrid species for creatures fused from two different bodies: 375 in the Dex (ADR 0013).
- **Purpose in the studio:** prove that a large network of art can combine coherently. Creatures are 625 finished pictures (`js/art_creatures.js`: 125 base species × 3 stages + 250 hybrids).

## Scope
- This repo (`LUCID217/Monster-Fusion-Tycoon`) is the game; it moved out of the Solar Surfer repo on 28 Nov 2026 with its history.
- Agents work on a branch. Never push to `main`; Eugene merges.
- **Netlify credits (playbook rule 12, section 9a).** Netlify production deploys cost credits (15 each, one pool shared by every ETS site): test on deploy previews, and production deploys happen only for a release Eugene has approved. `netlify.toml` deploys every merge to `main` to production, so work on a branch and merge to `main` only for a release Eugene has approved. Reports list any production deploy.
- **One Claude Code session per game folder at a time** (playbook, 2026-12-06). Two sessions in this folder share one checkout: one switches branches under the other, and notes land on the wrong branch (it happened in PR #20 and brief 046). Run briefs one after another, or give a parallel session its own worktree.
- **A player's save never reaches a preview** (playbook section 9a, 2026-12-07). A deploy preview is a different site address, so it can't see a save kept on the live site, and Chrome on Android blocks pasted `javascript:` code. Never copy saves onto previews, and reports never list "your own save on a preview" as a merge step. Before a merge, a save change is proved in the shipped bundle on test saves (the `shipped build over http (051)` test does this for the v9 → v10 step); Eugene checks his own save on the live site straight after the merge.

## Process has to earn its cost
**Process has to earn its cost (Eugene, 10 Dec 2026).** Any process added or tightened (an extra review, a gate, a split brief, a stricter test, another report step) states where it applies, why (the real risk, with evidence) and roughly what it costs (1.5×, 3×, 5×, 10×). Eugene decides. Heavy process is for one-way risks to players (saves, money, odds, what's on their phones). Defaults: one fresh review per release, not per brief; one build brief per feature with small fixes folded in; flaky tests fixed or quarantined; Claude Code may push the working branch (never main, never merge); short reports with yes/no Needs Eugene items; a release is recorded by the release, not a later brief.

## Current milestone
**UI look pass done 2026-12-17** on `mft/ui-parchment` (NOTES): explorer's journal look (parchment, leather, brass), new currency icons and fonts; presentation only, no save change. **Egg hatch juice done 2026-12-17** on `mft/egg-juice` (NOTES): cracks, chips, crack sound, shell split, flash, sparkles, ding, NEW!; presentation only, no save change. **Economy follow-up done 2026-12-17** on `mft/economy`: away coins wait for the tap, chest burst on Collect and Collect all (NOTES). **Economy brief A done 2026-12-17** (report 126) on `mft/economy` from `mft/launch-2026-12`: island chests, Keepers, bands, Tend, upkeep from the chest, egg curve; **save schema 14** (13 → 14 backs up first; the new rollback floor once live); `feat/accounts` and `feat/payments` need v14. **Add to Home Screen (light) done 2026-12-17** on `after-release/installable-2026-12` (PR to `main`, merge after Fri 18 Dec): `manifest.webmanifest` + `assets/app/` icons (192, 512, apple-touch 180, cropped from `Anchor Art/Monster fusion Icon.jpg`), head tags, copied into `dist/` by the build (dropped from `--offline`); no change to `sw.js` source, saves or schema; test `add to home screen` in the shipped-build group. **Brief 107 done** (report 125, 2026-12-13): `release/2026-12-13-cards` = `feat/list-cards` + the new Cinder (no brief 104 effects), pushed, no PR, check green; chat opens the PR, merge is Eugene's release. **Brief 102 done** (report 121, 2026-12-13): `feat/list-cards` from `main` `adcc746` (PR #29, islands, live), pushed, no PR; list cards in the menagerie and the Dex pages (`CONFIG.cards.lists` on), schema 13, no save change; waiting on Eugene: report 121 E1-E2. **PR #27 is live** (clock guard and timing answers, briefs 079 and 081, merge `9b992f2`, 2026-12-11; schema 12); PR #28 (save transfer) merged to `main` `79a08e6`. **Rollback floor: PR #26** (`84453c6`, schema 12; fix forward). Stacked, not merged: `feat/address-move` (brief 085 done, report 106; review 086 safe, report 107; schema 12) and on top of it `feat/rotating-shop` (brief 087 done, report 108, pushed, no PR): the monster shop in the Shop tab (seeded 4-hour rotation of the 125 base species, 2 slots, 4,000 coins or 40 essence a copy, 5 a slot a rotation, schedule, ADR 0016), **save schema 13** (`shop: { r, bought }`); once live it is the new rollback floor. Feeding guard holds at 4,000. Review 088 done (report 109, 2026-12-11): safe to release after the address move, nothing Critical or High; two Mediums for the next build brief (the Shop tab rebuilds its copy pictures every tick; a clock moved more than the 24 h hold ahead lets one rotation's slot sell 10). On top of it `feat/cards` (brief 090 done, report 110, pushed, no PR; schema 13, no save change): showcase cards with a faux 3D tilt in the creature window, hatch reveal, Dex window (growth-stage cards) and shop copy preview, `CONFIG.cards.enabled` on; briefs 090 and 047 done. On top of it `feat/menus-3d` (brief 091 done, report 111, pushed, no PR; schema 13, no save change): one faux 3D depth system (`--depth-*`/`--light-*`, docs/design/faux-3d.md) on panels, windows, tab bar, currency bar, shop, Ring frame and press-down primary buttons, `CONFIG.ui.faux3d` on. On top of it `feat/islands` (brief 092 done, report 112, pushed, no PR; schema 13, no save change): the Habitats tab as faux 3D floating islands (`js/ui_islands.js`, swipe strip, 3/4 and 5/5 views kept outside the save, placeholder island art behind `islandArt()`), `CONFIG.ui.islands` on; briefs 092 and 033 done. Review 093 done (report 113, 2026-12-11): 090-092 safe to release in the planned order, nothing Critical or High; three Mediums for the next build brief (a tap after a finger swipe is swallowed on the island buttons; side islands release their pictures so each swipe redraws them; Dex rarity drawn unescaped, live already, fix before accounts). Next: chat opens the PRs; the address move releases first, then the shop, then cards, then menus, then islands; release is Eugene's call. Open briefs: 042. Waiting on Eugene: store and ads E1-E7 (report 092), report 106 E1-E2, report 107 E1-E3, report 108 E1-E2, report 109 E1-E4 (E4: the shop clock-guard test fails in the last 10 minutes of each 4-hour window; NOTES blocker), report 110 E1-E2, report 111 E1-E2, report 112 E1-E3, report 113 E1-E3. Keep this line up to date at the end of every run.

## Commands (run from the repo root)
| Task | Command |
|---|---|
| Dev server | `python3 -m http.server 8000` |
| Build the shipped game | `node tools/build-single.mjs` → `dist/` (page + picture files + `sw.js`; `--offline` for one file, brief 028) |
| Tests (needs the `playwright` package + Chromium) | `node tests/run.mjs` |
| Full check (bundle + tests; must pass before any commit) | `bash tools/check.sh` (if Playwright is installed globally, set `NODE_PATH` to that `node_modules`; its version must match the installed Chromium) |
| Deploy header check (release pre-flight: run against the preview before any release; must print `DEPLOY HEADERS: OK`) | `bash tools/check_deploy.sh https://deploy-preview-<PR>--<game-site>.netlify.app` (the game's Netlify site; after the address move, brief 085, the old `monster-fusion-0125bf` site serves only `dist-moved/`) (briefs 040, 044: the page, `sw.js` and `/assets/*` no-cache, a missing `/assets/` file's 404 not kept; warns if the deployed build id isn't the one in `dist/`). A save change is proved in the shipped bundle by `tools/check.sh` on test saves, never with a player's save on a preview; after the merge Eugene checks his own save on the live site |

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
- Any production rollback. **Never roll production back past PR #26** (merged 2026-12-10, `84453c6`, save schema 12; brief 079 records it): a build from before PR #26 meeting a v12 save must never be restored. Problems after PR #26 are fixed forward.
  - History (still true): never roll production back past PR #23 (merged 2026-12-09, `20381f5`, save schema 11; release report 086): a build from before PR #23 meeting a v11 save must never be restored.
  - History (still true): never roll production back past PR #21 (merged 2026-12-07, `d0263bc`, save schema 10): the PR #20 page meeting a v10 save shows players a fresh game with Cinder's tutorial and saving off (their v10 save is kept, review 067 E6). Problems after PR #21 are fixed forward.
  - History (still true): never roll production back to a deploy from before PR #20: that code backs a newer save up to the single `mft_save.backup` key and then saves a fresh game over it (ADR 0004).
- Any service worker kill-switch deploy (`node tools/build-single.mjs --kill-sw`, ADR 0012). It costs one production deploy.

## Where decisions live
- **Design decisions** are made in the "Monster Fusion" chat thread with Claude, then written into README.md. If the code and the README disagree, stop and ask rather than guess.
- **Art direction:** vinyl toy style. Thick dark-plum outline (#2A2238), flat or 2-tone shading. Art is generated in Grok from the "Monster Fusion art context" doc. Original IP only, so never imitate Pokémon, Digimon or Palworld.
- **Art is in:** creatures are 625 finished pictures listed in `js/art_creatures.js` (`tools/art/build_creature_art.py`, never hand-edit). The vinyl library in `assets/` becomes `js/art_assets.js` (`python3 tools/art/build_game_art.py`, never hand-edit): eggs, habitats, FX and icons, plus the old body parts only Cinder still uses. The procedural SVG in `art.js` is the fallback.
- **Local generation: MFT style v1 is FROZEN** (approved by Eugene 2026-12-02; the look of the first ComfyUI type-test run, `output/monster-fusion/type-test-ember/`). The style lives in `configs/mft_style_v1.json` + `workflows/mft_style_v1_api.json` (SDXL + IPAdapter style transfer, weight 0.5), with the 5 references in `assets/_reference/style_v1/`. Run it only through `tools/art/comfy_style_v1.py` (modes: `sprite` for single game figures, `concept` for multi-view sheets); it refuses to run if the config, workflow or any reference has changed.
  - **Overnight and unattended runs may change only seeds, elements and types.** Never change prompts, negatives, weights, sampler settings, model or references without Eugene's approval. An approved change becomes a new style version (`mft_style_v2`, ...); never edit v1 in place.
  - **Prompts come only from `_prompts/` files written in the chat** (brief 010, `_prompts/README.md`). Run them with `tools/art/comfy_style_v2.py --prompt-file`, which sends them verbatim. Code agents never write, reword or edit prompt files; if one looks wrong, report it.
- **Planned, not started:** hidden secret recipes (after the 125 base species are working). Art work follows the `mft-art-pipeline` skill.
