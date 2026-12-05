# NOTES: Monster Fusion Tycoon

The living state of the project. `README.md` is the design reference; this file is what the last run did and what's outstanding. Each run updates it.

## Next up
- Eugene's answers to the N7 interpretations (report 013), then an ADR line for each.
- Small art polish: Crawler and Construct accent streaks look faint (Grok redo, about 8¢).
- Sparring Ring element bonus ×1.3 is swingy; ×1.15 offered, Eugene undecided. Barcode-scanner monsters still wanted, needs its own brief.
- Hybrid classes (parked with the secret recipes). Ads idea discussed (rewarded ads for eggs/fusions, needs an ADR to relax the no-network rule), not started.
- **Brief 035 done (report 047, commit `2b69f63`, on `perf/art-delivery` / PR #20):** a save from a newer version switches saving off for the session (`mft_save` untouched, keeper told, "⚠️ Saving off"); an unreadable or unmigratable save goes to `mft_save.backup.<time>`, newest `CONFIG.save.maxBackups` (3) kept, and if that backup can't be written saving switches off too. GLOSSARY's "Save backup" row already matched, so it's unchanged. Eugene to review before PR #20 merges and say whether he wants a restore-from-backup button. Old single `mft_save.backup` keys from before are left alone.
- **Brief 028 follow-up (2026-12-05):** habitat cards stuttered on the preview because every income tick redrew their pictures. Fixed with art-node reuse (by creature id + art key), decode before swap and a decoded-image cache. Measured with `tools/measure_rerender.cjs`: 60 → 0 new art nodes and 25.7 → 0.4 ms decode time per 10 ticks. See the end of report 045. Waiting for Eugene to re-test on his phone.

## State (2026-12-04, branch claude/project-thread-nejp24, not pushed)
- Brief 017 done (report 031): 32 Beast creatures approved into `_final_art/creatures/beast/` (brief 009: 67 ticked). Re-picks `beast_trickster_ember_teen` (3333) and `beast_brute_grove_teen` (4444) are provisional, waiting for confirmation; the 4 Beast Trickster hybrids were rerun from the new kangaroo. Wombat r02 design seeds are waiting on a pick. Sheet: `_final_art/_provisional/_REVIEW_SHEETS/beast_fixes.png`.
- Review sheets now go straight into `_final_art/_provisional/_REVIEW_SHEETS/` (untracked, about 55 MB). ComfyUI Desktop is on port 8189 today.
- Brief 018 done (report 032): the 2 re-picks are approved (brief 009: 69 ticked). The wombat r02 is styled on seed 3333, provisional, waiting on approval (sheet `_REVIEW_SHEETS/beast_wombat_style.png`). The ComfyUI address now comes from `COMFY_URL` or `configs/mft_style_v2.json` `comfy_url` (8189). `_REVIEW_SHEETS/` is gitignored.
- Brief 019 done (report 033): the outline now trims thin bits (9px opening, on by default). It also blunts real horn, crest and tail tips on 20 of the 69 approved creatures (approved art not overwritten; sheet `_REVIEW_SHEETS/outline_trim_diff.png`), so the default needs a decision. The wombat has code-drawn mirrored whiskers, provisional (sheet `_REVIEW_SHEETS/beast_wombat_whiskers.png`). OpenCV isn't installed, so the inpaint is numpy/scipy.
- Brief 020 done (report 034): wombat approved, **Beast 35/35, brief 009 at 70**. The outline trim is off by default (`trim_px: 0`, zero diff to before brief 019); a prompt file can switch it on with `"outline": {"trim_px": 9}`. `output/monster-fusion/brief019/retrim/` still needs deleting by hand (blocked for the agent).
- Brief 021 done (report 035): 18 Wyrm approved (**brief 009 at 88**). 3 Wyrm re-picks are provisional. r02 design passes ran for the snake babies, perentie and frill-necked lizard (sheet `_REVIEW_SHEETS/wyrm_fixes.png`). The 10 other r02 snake files and 12 Wyrm-Ember hybrids wait for phase 2. Shared helpers: `tools/art/review_ops.py`.
- Brief 022 done (report 036): 2 more Wyrm approved (**brief 009 at 90**). The snake chain (babies, kids, teens) is styled and auto-picked with a CLIP leg check (no LEGS? flags; the check misses stubby chibi legs). Perentie styled; lace monitor r02 and frilled lizard r03 (no IP-Adapter) design passes done; 12 Wyrm hybrids rerun. All provisional. Sheet `_REVIEW_SHEETS/wyrm_phase2.png`.
- Brief 023 done except step 3 (report 037): **Wyrm replaced by Pouncer (cats).** All Wyrm work is archived (moved, not deleted) in `_archive/wyrm/`: the 20 approved finals, provisional creatures/hybrids/swaps, prompts, sheets and the brief 009 Part 3 text. Brief 009 Part 3 is now Pouncer (71-105, unticked), and the 20 Wyrm hybrids are renamed to `pouncer` codes with concepts pending in chat. **Brief 009 at 70.** Test run: 5 baby r01 + 25 species t01 design passes (4 seeds each, no picks). Sheets: `_REVIEW_SHEETS/pouncer_babies_test.png`, `pouncer_species_test.png`.
- **Game rename: option A done** (Eugene 2026-12-04, ADR 0010). The key stays `wyrm`; players see "Pouncer" 🐈. Brief 024 (report 038): placeholder cat names (Emberclaw, Pebblepaw, Frostwhisker, Tidepounce, Fernprowl) until the naming revamp; creatures already in saves keep their old stored names (migration needs sign-off). Wyrm hybrid prompts archived; art tools use `pouncer` in BODIES. Still open: the game draws snake art until Pouncer art is wired in.
- **Brief 025 done (report 039).**
  - **Pouncer art:** all 35 Pouncer creatures + 20 Pouncer hybrids are provisional (0 failed), and so are the colour swaps. The runner is `tools/art/brief_025.py` / `run_025.cmd`, and it uses only each prompt file's refs; `WYRM_*` constants are archive-only. Sheets: `_REVIEW_SHEETS/00_pouncer_overview.png`, `pouncer_*`, `hybrid_*pouncer*`.
  - **New art in the game:** one image per creature (`js/art_creatures.js`, built by `tools/art/build_creature_art.py`, inline, 160px). Stage comes from the tier (`CONFIG.art`: 1-4 baby, 5-9 kid, 10+ teen). Hybrids are read from the lineage ledger.
  - **Test build:** `ART_ALLOW_PROVISIONAL = true` + TEST ART badge. **Turn it off before a real release.** The dist is now 6.6 MB.
  - **Switch:** `BODY_ENABLED` in config; Pouncer is back on. Snake game art is archived in `_archive/wyrm/game_assets/`.
- **Brief 026 done (report 040).**
  - 6 re-picks (scarf gone, sabre teeth, wings, no stray bug) and 7 hybrid r02 rewrites (auto-pick skips seeds with more than one blob > 2% of the figure). All provisional. Sheet `_REVIEW_SHEETS/pouncer_fixes.png`.
  - Colour swaps for all 50 hybrids. Art pack 625 images; dist 8.2 MB.
  - `STAGE_TIERS` in config.js: 1-3 baby, 4-6 kid, 7+ teen (Eugene's final call pending).
  - `tools/release_guard.sh` (run by check.sh) fails on `main` while `ART_ALLOW_PROVISIONAL` is true.
  - 2026-12-05: branch pushed, draft PR 19 (do not merge), preview `https://deploy-preview-19--monster-fusion-0125bf.netlify.app`. Beast guardian hybrid re-picked to r02 seed 4444.
- **Brief 027 done (report 041): dev kit.** Open with `?dev=1` (remembered; `?dev=0` clears). It plays a separate dev save (`mft_dev_save`); the real save is never touched. Gallery (625 images with status), spawn (incl. hybrids), fusion tester + "run all pairs", resources, time, progress, save tools, toggles, 🐞 bug note. `DEV_KIT_BUILD` in config.js; the release guard fails on `main` while it is true. See `DEVKIT.md`.
- **Brief 029 done (report 042): Pouncer names everywhere.** The UI shows names through `displayName()` (creature.js), worked out at render time from config and the art's hybrid pair, so old-save Wyrm-era names show the current cat names (stored data unchanged, no schema bump). Hybrid families for all 10 pairs are in `HYBRID_FAMILY_NAMES` (Eugene 2026-12-05): Griffkit, Chimurr, Carapurr, Cogwhisker, Skyhoof, Cogwing, Chitterwing, Ironhide, Manticor, Boltbug; no element in the name, and the den preview names the family before fusing. Hybrid body lines read "Avian × Pouncer". Dev kit codes show `pouncer` (`shownCode()` in art.js). Three new tests (names follow the art for 875 codes, no Wyrm on screen, no visible wyrm in the bundle).
- **Brief 031 done (report 043): v1 art fixes**, all provisional. Re-picks: `crawler_trickster_frost_teen` r01 seed 4444, `hybrid_avian_beast_tender` r01 seed 4444 (winged cow; swaps redone). Rewrites r02 auto-picked: `crawler_guardian_grove_teen` seed 3333 (tortoise beetle), `crawler_brute_stone_teen` seed 3333 (rhinoceros beetle; the horn reads like antennae, check). New CLIP species check (beetle vs turtle/rhino) passed every seed (P(beetle) 0.96-1.00). Runner `tools/art/brief_031.py` / `run_031.cmd`. Sheet `_REVIEW_SHEETS/v1_fixes.png`.
- `crawler_brute_stone_teen` re-picked to r02 seed 4444 (Eugene, after 031's review).
- **Brief 032 done (report 044): v1.** Whole catalogue approved by Eugene on 2026-12-05: 135 creatures promoted to `_final_art/creatures/` plus 420 swaps to `_final_art/swaps/` (`tools/art/promote_v1.py`). Brief 009 is at 225/225, INDEX has 205 rows, gallery rebuilt. The art pack has 625 images, all approved, and none fall back. `ART_ALLOW_PROVISIONAL` and `DEV_KIT_BUILD` are both **false**, so the main guard passes. Dev-kit tests run on a test dev build (route-served config). Known issues for the markup pass: `_fixes/V1_KNOWN_ISSUES.md`. PR 19 is ready for review: Eugene merges, and a merge deploys. After merge, live saves use ⚙️ → Start over.
- **PR 19 merged** (v1 is live). Long-lived branch **`dev`** = main + `DEV_KIT_BUILD = true` (release guard only enforces main). Keep it rebased onto main; never merge it into main. Netlify branch deploys for `dev` need turning on in the Netlify UI (see report 045 chat).
- **Brief 028 done (report 045), branch `perf/art-delivery`, PR 20 (ready for review):** pictures ship as files (`assets/creatures/{256,128}/`, built by `build_creature_art.py`; manifest `js/art_creatures.js`), drawn only near the screen (`mountArt`, `CONFIG.artDelivery`), Dex uses 128px. `dist/sw.js` caches the game for offline play (template `tools/sw.template.js`). `--offline` builds the old single file into `dist-offline/` (ignored). Page 492 KiB (was 8.2 MB); first load 261 KB vs 4.96 MB; first creature 2.3 s vs 26.6 s on slow 4G. check.sh enforces 1 MB page / 60 KB picture budgets and a fully fresh `dist/`. ADR 0011. Measure with `tools/measure_delivery.cjs <url>`.
- Next: Eugene merges PR 20, then rebase `dev` onto main. Brief 030 (markup fix tool) runs on `dev`. `_final_art/_provisional/` can be deleted once Eugene OKs it. Chat noted earlier: beast seer/trickster have no horns, crawler tender has no shell.

## State (2026-12-02, branch art/mft-style-v1)
- **Numbering clash after merging main:** main already has brief 005 (class designs, done), brief 007 (review cleanup) and reports 006/007 dated 2026-11-28. This branch's `_briefs/005-kit-sync.md` (open), `_briefs/007-concept-batch.md` and reports `2026-12-02-006/007` reuse those numbers. Eugene to say whether to renumber them (next free: brief 009, report 015).
- **Tidy-up (evening):** the loose files on this branch are sorted. `.gitignore` added: `output/` (ComfyUI images, 47 MB, incl. the v1 provenance run `type-test-ember/`), the ComfyUI-Shared scratch scripts copied to the repo root (`comfy_client.py`, `batch_*.py`, `weight_test.py`, `make_contact_sheet.py`, `workflows/sdxl_*.json`; superseded by `tools/art/comfy_style_v1.py`) and `Anchor Art/fx_particles.zip`. Committed `Anchor Art/` (original Grok anchors), `DESIGN_THESIS.md` and brief 005 (kit sync, still **open**, not started). `tools/check.sh` all green.
- **Approvals (Eugene, 2026-12-02 afternoon), recorded in the configs' `approved` fields:**
  - **v1.2-G is APPROVED for Wyrm concept art only** (`configs/mft_style_v1_2_g.json`, now `frozen: true`). Game Wyrm art comes from the Grok master through the Grok pipeline, not ComfyUI.
  - **v1 stays the approved style for Beast, Avian, Crawler and Construct** (`approved.scope` added to `configs/mft_style_v1.json`; metadata only, so the `derived_from.config_sha256` in the candidate configs records v1 before this note).
  - **v1.1 is still a candidate. Don't use it.** The other candidates (Wyrm A–E, v1.2-E/F) stay unapproved.
- **Concept batch** runner: `tools/art/comfy_concept_batch.py` (each type on its approved style, fixed seeds 1111, 2222 … 9999, 10101, resumable, skips and logs failures). Sheets: `tools/art/concept_batch_sheets.py`.
  - **Batch `Claude outputs/mft-concepts-2026-12-02/` done:** sprite mode, 5 elements × 5 types × 10 seeds, **250/250, 0 failed, 80.3 min**. Per-element sheets `sheet_<element>.png`, `sheet_overview.png`, manifests, `summary.md`. Report 007. Wyrm Ember 1111 is pixel-identical to the earlier v1.2-G test, so the batch reproduces the frozen style.
  - First read: seed 7777 (and Ember 5555 for some types) makes multi-figure sheets on v1 despite the sprite negatives (Wyrm stays single); v1 still leaks Ember orange into other elements; v1.2-G Wyrms are orange/gold in every element. Waiting on Eugene to pick favourites and say whether to drop 7777 from future sprite seeds.
  - Node.js 26.14.0 LTS, Playwright 1.65.2 (global) and Chromium installed on this machine 2026-12-02 (Eugene's OK). `tools/check.sh` passes (all green, bundle unchanged) with Node on PATH and `NODE_PATH` = `npm root -g` (`AppData/Roaming/npm/node_modules`). A session started before the install won't see the new PATH until restarted.
- Local ComfyUI art: **MFT style v1 frozen** (`configs/mft_style_v1.json`, `workflows/mft_style_v1_api.json`, refs in `assets/_reference/style_v1/`, runner `tools/art/comfy_style_v1.py`). Unattended runs change only seeds, elements and types. Report 006.
- **Candidate, NOT approved: MFT style v1.1** (`configs/mft_style_v1_1.json`, `workflows/mft_style_v1_1_api.json`, refs in `assets/_reference/style_v1_1/`). Its only change from v1: the 5 style references are greyscale (Rec.709) copies of the v1 references, to stop Ember orange leaking into other elements. Run it with `--style v1_1`; the default is still v1. Test: Frost, sprite mode, seed 2222. Sheet: `Documents/Claude/Claude outputs/mft_style_v1_1_candidate_comparison.png`. Waiting on Eugene to approve or reject; until then v1 stays the only approved style, and unattended runs must not use v1.1.
- **Candidates, NOT approved: Wyrm-only Chinese dragon (lóng) on v1**, two variants: `configs/mft_style_v1_wyrm_a.json` (A, S-curve body) and `configs/mft_style_v1_wyrm_b.json` (B, body coiled in a compact spiral, head raised). Each differs from v1 only in `types.wyrm`: Eugene's new body wording plus the added Wyrm negatives. The other 4 types, references and workflow are v1's own files. Run them with `--style v1_wyrm_a|v1_wyrm_b`. Test: sprite mode, Ember + Frost, seeds 1111/2222/3333. Sheet: `Documents/Claude/Claude outputs/mft_wyrm_candidates_A_vs_B.png`. First read: neither variant gives a long serpentine body (both sit upright and compact, with big horns), A and B barely differ (the seed decides the pose), and no pearl or whiskers show. The v1 Wyrm negatives still contain `four legs`, which fights the new "four small short legs". Waiting on Eugene.
  - **Variant C** (`configs/mft_style_v1_wyrm_c.json`, `--style v1_wyrm_c`): A with `four legs` removed from the Wyrm negatives, nothing else changed. Same test. Sheet: `Documents/Claude/Claude outputs/mft_wyrm_candidate_C.png`. Result: nearly identical to A at every seed, so `four legs` was not the cause. The compact upright pose comes from the rest of the v1 prompt and the IPAdapter references outweighing the body wording. Not approved, not promoted.
  - **Variant D** (`configs/mft_style_v1_wyrm_d.json`, `--style v1_wyrm_d`): A with the body phrase moved to the front and weighted `(long sinuous serpentine body curved in an S-shape:1.3)`. Negatives as A. Same test. Sheet: `Documents/Claude/Claude outputs/mft_wyrm_candidate_D.png`. Result: a partial shift. Frost 1111 is the first true S-curve serpent (legs mostly gone); Ember 1111 and Frost 3333 get longer curling tails but still sit upright; the 2222 seeds barely change; Ember 3333 got rounder. Still no visible pearl. Not approved, not promoted.
  - **Variant E** (`configs/mft_style_v1_wyrm_e.json`, `--style v1_wyrm_e`): D with the body weight raised from 1.3 to 1.5, nothing else changed. Same test. Sheet: `Documents/Claude/Claude outputs/mft_wyrm_candidate_E.png`. Result: the best so far. Ember 1111 is now a clear sinuous S-curve serpent with a coiled tail, and Frost 1111 keeps D's serpent. Ember 2222 and Frost 2222 get long looping tails but still stand on four legs; the 3333 seeds are longer-bodied but upright. The vinyl style holds. No visible pearl or whiskers, and Frost still has orange on the face (v1 references). Not approved, not promoted.
- **Candidate, NOT approved: MFT style v1.2 (Wyrm master as reference)**, two variants. New approved Wyrm master from Grok: `assets/_reference/wyrm_master/wyrm_master_v1.jpg` (untouched original). `wyrm_master_v1_clean.png` beside it is the same image with the Grok watermark cropped off the bottom, padded back to square on white (copied to ComfyUI `input\` as `mft_ref_wyrm_master_v1_clean.png`). v1.2 is v1 for Beast/Avian/Crawler/Construct (the 5 v1 references); only the Wyrm changes: Eugene's body wording "chibi baby Chinese dragon, long serpentine body in an S-curve, standing on four short chubby legs, antler horns, long whiskers, flowing mane, flame tail tuft", Wyrm negatives as variant C (no `four legs`), and its own IP-Adapter reference batch (new `type_references` key in the config; the runner rebuilds node 27's image input for that type only, workflow file unchanged).
  - **E** (`configs/mft_style_v1_2_e.json`, `--style v1_2_e`): Wyrm reference = the cleaned master alone.
  - **F** (`configs/mft_style_v1_2_f.json`, `--style v1_2_f`): Wyrm reference = cleaned master + v1 Wyrm reference, averaged (shape from the master, gloss from v1).
  - Test: sprite mode, Ember + Frost, seeds 1111/2222/3333. Images: `Claude outputs/mft-comfy-2026-12-02/wyrm_v1_2_{e,f}_sprite/` (with manifests). Sheet (master | v1 Wyrm | E | F, plus a 64px row): `Documents/Claude/Claude outputs/mft_wyrm_v1_2_candidate_E_vs_F.png`, built by `tools/art/wyrm_v1_2_sheet.py`.
  - Result: neither copies the master's S-curve body. Style transfer carries the look (golden antlers, flame mane and tail tuft, purple back frills, warmer cuter faces), not the pose, so both give compact upright four-legged chibi dragons. E pulls the master's orange/gold palette into Frost (Frost reads orange-faced). F keeps more of v1's glossy vinyl finish and lets Frost stay pale lavender/ice, and reads cleaner at 64px. F is the better of the two; the shape still needs a different lever (e.g. IP-Adapter `composition`/`strong style and composition` weight type, or img2img/ControlNet from the master). Not approved, not promoted; v1 stays the only approved style.
  - **G** (`configs/mft_style_v1_2_g.json`, `--style v1_2_g`): F with the Wyrm's IP-Adapter in "strong style and composition" mode. This install's `IPAdapterAdvanced` has no such weight type; in ComfyUI_IPAdapter_plus it is `IPAdapterStyleComposition` with `expand_style` on, so for the Wyrm only the runner swaps node 27 for that node (new `type_ipadapter` config key). Style and composition images are both F's batch (master + v1 Wyrm ref); weight_style 0.5 (as F), weight_composition 1.0 (the node default; F has no equivalent). Same test. Images: `Claude outputs/mft-comfy-2026-12-02/wyrm_v1_2_g_sprite/`. Sheet (master | F | G, plus a 64px row): `Documents/Claude/Claude outputs/mft_wyrm_v1_2_candidate_F_vs_G.png`.
  - Result: a partial shift toward the master. G's Wyrms are slimmer, with long upright necks rising from the body, smaller swept horns, the master's flame tail tuft and a sinuous tail (clearest at Ember 3333, Frost 2222/3333). It still isn't the master's low horizontal S-curve body: they sit, and no whiskers. Colour is worse than F: the master's orange takes over the Frost heads (Frost 1111/3333), because the composition path pulls in more of the master. G is the closest to the master's shape so far; F is still the better Frost. Not approved, not promoted.

## State (2026-11-29, branch `feature/sparring-tutorial`, PR open)
- Brief 008 done: Cinder's Ring tour for non-gamers (first Ring visit + ⚙️ replay), fight holds while Cinder explains, plain-words matchup line. Save schema v9 (`battle.tour`). Report 014.

## State (2026-11-29, branch `chore/review-cleanup`, PR open)
- Brief 007 done: fresh-review N3 (balance numbers into CONFIG: trait effects, base stats/variants in new `CONFIG.creatures`, crowding start, exotic rarity, tick/offline/broke-toast timings, staff unlocks, daily targets, type tie weight), N4 (README + glossary match the code), N8 (4 new test groups). Pure refactor, same fingerprint before/after, save still v8. Report 013. N7 interpretations listed for Eugene in report 013.

## State (2026-11-29, Sparring Ring merged, PR #15)
- Brief 006 done: Sparring Ring (🥊 Ring tab). 1v1 auto-battles vs seeded rivals, tap specials, 20 moves (element + class), energy, element matchups, traits as ring passives, paid wins capped at 5/day, losing free, fighter earns nothing while it fights, moves on the creature detail view. Save schema v8. ADR 0009. Report 012.

## State (2026-11-28, branch `art/beast-class-designs`, PR open)
- Brief 005 done: 25 body × class designs replace the class gear; two-tone legendary/mythic fusions (accent = other parent's element, markings layer); save schema v7. Report 011.

## State (2026-11-28, branch `fix/tour-hatch`, PR open)
- Replay tour no longer strands an unhatched egg: hatch step shows whenever an egg waits; Cinder steps aside otherwise. Report 010.

## State (2026-11-28, branch `fix/tutorial-follow`, PR open)
- Tutorial: "Follow me →" on screen changes, auto-return to Cinder's screen, no double-tap zoom. Report 009.

## State (2026-11-28, branch `feature/cinder-tutorial`, PR open)
- Cinder's first-run tutorial, tap-to-hatch eggs, 500 starting coins + 800 farewell gift, save schema v6. Report 008.

## State (2026-11-28, branch `ui/build-habitat-visible`, PR open)
- Bottom of every tab was hidden behind the tab bar on phones (hid "Build a new habitat"). Fixed + build box moved above the reserve pen. Report 007.

## State (2026-11-28, branch `ui/reveal-flash`, PR open)
- Fusion reveal card no longer flashes every tick; pops 3 times then stays still (`CONFIG.ui`). Report 006.

## State (2026-11-28, branch `art/class-traits`, PR open)
- Worn head gear replaced by grown class traits (horns, crest, sprout, third eye, antennae) + greyscale props, all recoloured per element; Trickster has no prop. Report 004. Rebased on the bright theme. Waiting on Eugene's merge.

## State (2026-11-28, bright theme merged)
- Light candy-pastel UI theme replaced the dark one (report 005, PR #5).

## State (2026-11-28, merged and live)
- On `main` and live at https://monster-fusion-0125bf.netlify.app. Netlify is linked to this repo: every merge to `main` deploys `dist/` automatically (`netlify.toml`).
- Done today (briefs 002–004): mobile UI revamp, real vinyl-toy art (`assets/` → `js/art_assets.js`, ADR 0006), review fixes N1 (sell floor + mercy counts pending fusion, ADR 0008), N2 (rarity odds from `fusionOdds()`), N5 (imports view-only, ADR 0007), N6 (bad saves start fresh with timestamped backups; newer-version saves never overwritten).
- `tools/check.sh`: 23 test groups green.
- ETS site (`LUCID217/ets-site`) lists Monster Fusion as live with Play now.

## State (2026-11-27)
- 5/5/5 restructure done, save schema v5 with v4→v5 migration, lineage ledger, shop, objectives, share strings (MFT2, MFT1 legacy import).
- `node tests/run.mjs`: 9 groups green (smoke, fusion rules, migration, share strings, balance guards, static hard-rule scan, sealed fusion across reload, 60-fusion playtest, dist over file://).
- Agent kit added: `GLOSSARY.md`, `CODING_STANDARDS.md`, `REVIEW.md`, `docs/adr/`, `_briefs/`, `_reports/`, `tools/check.sh`, `.claude/settings.json`.

## Open questions
- Moved out of the Solar Surfer repo into `LUCID217/Monster-Fusion-Tycoon` on 28 Nov 2026, history kept. Open this repo's folder in Claude Code so `.claude/settings.json` applies.

## Review
- 2026-11-28, report 002 (`_reports/2026-11-28-002-ui-revamp.md`): mobile UI revamp (bottom nav, welcome, creatures-first habitats, A+B den, per-element 5×5 dex). UI only. Its element-egg note was wrong and is corrected in report 003.
- 2026-11-28, brief 001 (`_reports/2026-11-28-001-fresh-review.md`). Fixed: glossary identifiers (`cls`, Exotic = rare+, `generationOf()`), double save on the Save button, share.js/ui_den.js/ui_help.js now read CONFIG, stale comments. Added tests for legendary+ burdens, a static hard-rule scan and a sealed fusion across a reload. check.sh now fails on a stale committed bundle.
- Fixed 2026-11-28 (report 003, fresh-reviewed): N1, N2, N5, N6, plus the share-link-over-welcome bug the reviewer found. N3, N4 and N8 fixed 29 Nov (report 013). Still waiting on Eugene: N7 interpretations below.

## Interpretations
(Rules the README left unclear, and how the code reads them. Recorded by review 001; asked again in report 013, Eugene to confirm. README now documents the trait counts, same-element mutation and the full-tie flip as the code does them.)
- New creatures (eggs, radiant eggs, starters) are seeded by `freshSeed()` (Date.now ^ Math.random), so only fusion is sealed. The UI saves straight after each purchase.
- `baseMutationChance` (and the Trickster bonus) applies to every pairing, including same-element pairs. README only mentions mutation for overcomes pairs.
- Body type with rarity and tier fully tied: 50/50 coin flip.
- Seer egg luck counts only Seers placed in a habitat (not the reserve pen).
- Uncommon and rare creatures roll one boon (`CONFIG.traits.countsByRarity`); README says traits are epic+.
- Element-guaranteed eggs cost +50% (`CONFIG.shop.elementEggSurcharge`), confirmed by Eugene 28 Nov.
- Imports are view-only (no adopt), decided by Eugene 28 Nov.
- Two-tone: when the child's element mutated away from both parents, parent A's element is the accent (brief 005 only covered the matching case).

## Known bugs

## Process notes
- **Kit synced to playbook 2026-12-05** (brief 005, report 046). LF line endings via `.gitattributes`. `hook_check.sh` lets the agent stop on the second failure. `check.sh` says "Node not found" plainly. The Netlify-credits rule and Current milestone line are in `CLAUDE.md`. Reports have a Playbook heading. Reviews are report-only. `CODING_STANDARDS.md` gained the playbook section 6 rules. Older modules still alias `CONFIG` and use `?? 1` fallbacks (not fixed, `js/` was out of scope).
- 28 Nov broke "one task per session" (revamp, art, fixes and deploy in one session) and briefs were backfilled afterwards. Next time: write the brief in `_briefs/` before starting.
- For art changes, use the `mft-art-pipeline` skill and look at gear placement on all 25 body × class combos.
- Outlines: the shipped vinyl art maps its darkest tone to plum #2A2238 (`elementFilter()` in art.js); only the procedural fallback outlines in element dark tones. Gear sizes in `GEAR_LAYOUT` are a first pass.

## Ideas
- Sparring Ring follow-ups (not scheduled): team battles (2v2/3v3, "feeds" ally effects), a rival ladder, the barcode-scanner hatch (own brief).
- Barcode-scan creature hatching paired with NFC sticker collectibles (brand/affiliate play). Not scheduled.
- Hidden secret recipes after the 125 base species (shown as ??? dex slots).
- A reusable creature-spec skill: draft art-pipeline skill proposed 28 Nov; refine after speccing one creature together.

## State (2026-12-03, branch art/mft-style-v1): brief 009 started
- **Candidate, NOT approved: MFT style v2** (`configs/mft_style_v2.json`, monsters `configs/mft_style_v2_monsters.json` parsed from brief 009, runner `tools/art/comfy_style_v2.py --monster <code>`, sheet `tools/art/v2_contact_sheet.py`, run it with ComfyUI's venv python for PIL). v1's workflow, model, weight 0.5 and sampler; new: per-monster subject, multi-tone colour wording, one neutral pose, IP-Adapter ref = that body's v1 ref alone, painted-FX negatives.
- Test monster `avian_brute_baby`, Ember, seeds 1111-6666 + 8888/9999: `Claude outputs/mft-v2-2026-12-03/avian_brute_baby/` (sheet + manifest). 1111 and 5555 drew multi-figure sheets; 4444 came out mostly lilac. Waiting on Eugene to approve v2 and pick a seed. Checklist box 1 not ticked.
- ComfyUI Desktop was closed; started headless from its install (`ComfyUI/.venv/Scripts/python.exe -s ComfyUI/main.py` with the Desktop app's model-paths, input and output folders).

## State (2026-12-03, branch claude/project-thread-nejp24): brief 010 done
- **Prompts now come only from `_prompts/` files** written in the chat. Run: `python tools/art/comfy_style_v2.py --prompt-file _prompts/<body>/<code>/<code>_rNN.json` (refuses unless `status: ready`; text sent verbatim; output `output/monster-fusion/brief009/<code>_<rev>/`). `--monster` is deprecated. Sheet: `tools/art/v2_contact_sheet.py <run> [<run> ...] [--out]` with ComfyUI's venv Python (`%LOCALAPPDATA%/Comfy-Desktop/ComfyUI-Installs/ComfyUI/ComfyUI/.venv/Scripts/python.exe`).
- `avian_brute_baby_r03` ran (6 seeds); sheet with Eugene for review. Checklist box not ticked. Report 015.
- Brief 011 built: code outline (`tools/art/outline.py`, config `outline`, off until Eugene picks 10/14/18px from `output/monster-fusion/brief011/avian_brute_baby_r03/avian_brute_baby_r03_outline_compare.png`). With it on, run the runner with ComfyUI's venv Python. r04 and r05 ran (sheets in `output/monster-fusion/brief009/`), with Eugene for review. Report 016.
- 2026-12-03 decisions applied (lilac dropped, game-art style, code outline 14px on, seeds 1111-4444/6666/8888). r06 ran with the outline; sheets with Eugene. avian_brute_baby design = r05 seed 1111, not ticked. Report 017.
- Brief 012 done: img2img via an `img2img` block in prompt files (new workflow `workflows/mft_style_v2_img2img_api.json`, hash in config). r07 ran (r05 seed 1111 init, denoise 0.45/0.55/0.65); sheet with Eugene. Report 018.
- Brief 013: `_final_art/creatures/` (INDEX.md, gallery.png via `tools/art/build_final_gallery.py`); avian_brute_baby ticked. Runner has `--batch` and `--style-pass --pick`. v2 approved (two-pass). Batch 1 design sheet (guardian/tender/seer/trickster babies r01) with Eugene for picks. Report 019.
- Batch 1: style passes ran for tender 6666, seer 8888, trickster 2222 (sheet `output/monster-fusion/brief009/batch1_avian_babies_style.png`); guardian r01 rejected, r02 design pass ran. Waiting on Eugene to confirm the styles and pick guardian. Nothing in _final_art yet. Report 020.
- Batch 1: trickster baby final (in _final_art, ticked). Guardian baby/kid now hornbill; r03 design sheet with Eugene. Tender/seer restyled from their r01 picks (style_only r02, 0.70/0.75); sheet with Eugene. Report 021.
- Tender baby final (in _final_art, ticked). Seer r03 and guardian r03 (pick 2222) style passes at 0.70; sheet with Eugene. Hybrids 192/202/222 now hornbill. Report 022.
- All 5 Avian babies final. Batch 2 (Avian kids r01, img2img from each baby, 3 seeds x 0.55/0.65) ran; sheet `output/monster-fusion/brief009/batch2_avian_kids.png` with Eugene. Report 023.
- Batch 2 r01 kids rejected (read as babies). r02 design pass ran with each baby's final raw PNG as IP-Adapter ref (linear 0.35); sheet `output/monster-fusion/brief009/batch2_avian_kids_r02.png` with Eugene. Report 024.
- Avian kids r02 style passes ran on the picks; sheet `output/monster-fusion/brief009/batch2_avian_kids_r02_style.png` with Eugene. Known flaky test: tutorial walk-through (intermittent). Report 025.
- All 10 Avian babies and kids final. Runner: ipadapter.greyscale refs. Avian Brute teens r01 design pass; sheet `output/monster-fusion/brief009/teen1_avian_brute_teens.png` with Eugene. Brief 014 logged (flaky tutorial test, after the art session). Report 026.
- Avian Brute teens final (items 11-15 ticked; item 12 now lappet-faced vulture). Design passes for the Guardian/Tender/Seer/Trickster teens chained, sheets `output/monster-fusion/brief009/teen2_avian_<class>_teens.png`. Report 027.
- All 20 remaining Avian teen design passes ran (sheets teen2_avian_{guardian,tender,seer,trickster}_teens.png); waiting on Eugene's picks.
- Avian teens: 15 style passes (r01 picks) and 5 r02 re-rolls ran; sheets teen3_* with Eugene. Item 18 (guardian frost) goes to emperor penguin once picked. Report 028.
- Avian teen r02 re-roll style passes ran (sheet teen3_avian_teens_r02_style.png); item 18 now emperor penguin. Waiting on Eugene.
- Seer tide/grove and trickster grove teens final (ticked). Seer stone and guardian frost style redos (r03); sheet teen3_avian_teens_r03_style_redo.png with Eugene. The 15 r01 teen style results still await a decision. Report 029.
- Avian close-out: all 35 Avian creatures in _final_art, INDEX and gallery, ticked in brief 009. Next body: Beast (prompt files needed from the chat). Report 030.
- Brief 015 overnight chain launched 2026-12-03 ~20:25 (laptop time). The 170 prompt files are unzipped (zip removed). New: `tools/art/autopick.py` (hard checks + CLIP ViT-B-32 via transformers, weights in the HF cache), `tools/art/colour_swap.py`, `tools/art/overnight_015.py` (chain, resumable, one instance at a time), `tools/art/run_015.cmd` (start/resume). Log `output/monster-fusion/brief015/run.log`, state `state.json`, sheets `sheets/`. Provisional art in `_final_art/_provisional/` (not approved). Report `_reports/015-overnight.md` is written when the chain ends. The Wyrm master ref isn't in the v2 config: the runner hashes it and records it in each manifest.
