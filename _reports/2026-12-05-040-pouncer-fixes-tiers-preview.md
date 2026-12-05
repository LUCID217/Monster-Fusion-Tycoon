# 040: Brief 026, Pouncer fixes, earlier teen art, hybrid colour swaps, preview deploy

**Date:** 2026-12-05 (run started on the evening of 12-04) · **Branch:** `claude/project-thread-nejp24` (not pushed, not deployed)

**Commits:**
- `56ad2cf` chat's prompt files
- `728aab5` runner
- `9a9e975` STAGE_TIERS + release guard
- `9506ed4` art
- plus this report

`tools/check.sh` was green before each commit.

## Summary for the morning
- **The GPU run finished: 16 minutes, 0 failed, 0 "all seeds failed" flags.** No prompt file was edited, and the refs came only from each file's `ipadapter` block (brief 025's strict check ran on every pass).
- **Teen art now arrives sooner:** tiers 1-3 are baby, 4-6 kid, 7 and up teen.
- **A preview needs one step from you:** push the branch and open a PR. The exact steps are below. I didn't push or touch Netlify.
- Everything new is still provisional. Nothing is approved, and brief 009 is still at 70.

## 1. Re-picks (r01 style pass on the saved design seed)

| code | new seed | what changed |
|---|---|---|
| `pouncer_tender_frost_teen` | 3333 | ragdoll, no neckerchief now |
| `pouncer_brute_frost_teen` | 3333 | smilodon with clear sabre teeth |
| `hybrid_avian_pouncer_tender` | 2222 | green wings show |
| `hybrid_avian_pouncer_trickster` | 2222 | wing-like ear tufts and wings |
| `hybrid_pouncer_beast_brute` | 2222 | big curved horns |
| `hybrid_pouncer_crawler_seer` | 2222 | **the separate bug is gone**; antennae on the cat |

Their colour swaps were redone.

## 2. Hybrid r02 rewrites (design, auto-pick, style, outline, swaps)

| code | pick | score |
|---|---|---|
| `hybrid_avian_pouncer_seer` | 8888 | 42.08 |
| `hybrid_pouncer_beast_guardian` | 8888 | 36.90 |
| `hybrid_pouncer_beast_tender` | 8888 | 38.73 |
| `hybrid_pouncer_beast_seer` | 3333 | 38.97 |
| `hybrid_pouncer_beast_trickster` | 2222 | 37.60 |
| `hybrid_pouncer_crawler_tender` | 8888 | 37.87 |
| `hybrid_pouncer_crawler_trickster` | 8888 | 37.91 |

- **The one-blob rule caught 1 seed out of 28:** crawler trickster 4444. It had the best score (38.22) but two separate blobs, so it was skipped and 8888 was picked.
- **One deviation from the brief:** the brief says "bigger than 2% **of the image**". I measure 2% **of the figure** (all its opaque pixels) instead. The bug in the old crawler seer is only 1.3% of the image but 7.9% of the figure, so the image measure would have missed exactly the case the rule is for. The constant is `BLOB_MIN` in `tools/art/brief_026.py`.
- **First read, for chat:**
  - The horned tender (a yak-like cat) and the owl-faced avian seer read well.
  - Beast seer and trickster still show **no horns**.
  - The crawler tender has ladybug spots but no real shell.
  - The guardian's armour reads as plating rather than a beast.

## 3. Colour swaps for every hybrid
- All **50 hybrids** now have Stone, Frost, Tide and Grove swaps, 200 in total:
  - 30 non-Pouncer hybrids made new (120 swaps)
  - 11 re-picked or rewritten hybrids redone
  - the other 9 Pouncer hybrids kept as they were
- Every hybrid child now draws its own pair image in its own element, so the stage-image fallback is no longer needed.
- Game art pack: **625 images** (70 approved, 555 provisional), 5.2 MB. **The game file is now 8.2 MB** (it was 6.6). If it loads slowly on the phones, `build_creature_art.py --size 128` cuts the images by about a quarter.

## 4. STAGE_TIERS
- `STAGE_TIERS` in `js/config.js` (its own constant, outside CONFIG): `babyMaxTier: 3, kidMaxTier: 6`. Change it there only.
- It only affects display; nothing saved depends on it.
- Tests check the values and tiers 1, 3, 4, 6, 7 and 12.

## 5. Preview deploy: needs you (I didn't push)
**What I found (read-only):**
- The Netlify site is `monster-fusion-0125bf` and has **deploy previews for pull requests** (PR 17 had one).
- `netlify.toml` publishes the committed `dist/` with no build step, so a preview is exactly this branch's game file.
- This branch isn't on GitHub yet.
- The Netlify connector's only deploy action has no draft/preview option and could replace production, so I didn't use it.

**Steps:**
1. In the repo folder, run `git push -u origin claude/project-thread-nejp24`.
2. On GitHub, open a pull request from `claude/project-thread-nejp24` into `main`. A **draft** PR is safest, and that's how it appears under "Create pull request ▾". Don't merge it.
3. After a minute or two, the Netlify bot comments on the PR with the link, something like `https://deploy-preview-18--monster-fusion-0125bf.netlify.app` (the number is the PR number). Open it on both phones.
4. Every later push to the branch updates the same preview link.

**Notes:**
- Production (`monster-fusion-0125bf.netlify.app`) doesn't change until the PR is merged.
- The new release guard makes `check.sh` fail on `main` while `ART_ALLOW_PROVISIONAL` is true, so set it to `false` first.
- If you'd rather not open a PR: in Netlify, go to Project configuration → Build & deploy → Continuous deployment → Branches and deploy contexts → Branch deploys → "Let me add individual branches" → add `claude/project-thread-nejp24`. Push, and the link becomes `https://claude-project-thread-nejp24--monster-fusion-0125bf.netlify.app`.

## How to reset a save
- **In the game:** ⚙️ (top right) → **Start over** → confirm. This wipes the save on that phone, in that browser, for that address only.
- **The preview link starts with a fresh save anyway.** Saves are kept per web address, so the preview, the live site and a local file each have their own save. Starting over on the preview doesn't touch the live game's save, and the other way round.
- **Without the menu:** clear the site's data in the phone's browser settings (Chrome: Settings → Site settings → All sites → the netlify.app address → Clear & reset; Safari: Settings → Safari → Advanced → Website Data).

## Release guard (part 5)
- `tools/release_guard.sh` runs first in `tools/check.sh`. It fails on `main` when `export const ART_ALLOW_PROVISIONAL = true;` is in `js/config.js`.
- A test runs it on four cases: on `main` it fails with the flag on and passes with it off; on a working branch it passes; and the test also fails if the config line ever changes shape, so the guard can't silently miss it.
- Netlify doesn't run `check.sh` (there's no build step), so this guards the merge, not the deploy itself.

## Sheets (`_final_art/_provisional/_REVIEW_SHEETS/`)
- `pouncer_fixes.png`: the re-picks (new styled, large, next to the old pick and both design seeds), then the r02 rewrites (all 4 seeds, pick outlined, failed seeds marked FAIL, 64px preview).
- `hybrid_colour_swaps.png`: all 50 hybrids × 5 elements. Also regenerated: `hybrid_pouncer_colour_swaps.png`.

## Files
- **Runner:** `tools/art/brief_026.py` and `run_026.cmd` (log: `output/monster-fusion/brief026/console.log`).
- **Game:** `js/config.js`, `js/art.js`, `js/art_creatures.js`, `tests/run.mjs`, `dist/`.
- **Guard:** `tools/check.sh`, `tools/release_guard.sh`.
- **Art:** `_final_art/_provisional/creatures/{pouncer,hybrid}/` (13 creatures) and `_final_art/_provisional/swaps/hybrid/` (164 swaps made or redone).

## Needs Eugene
- **Push the branch and open a draft PR** for the phone preview (steps above).
- **STAGE_TIERS:** is 1-3 / 4-6 / 7+ right after playing?
- **Bundle size** (8.2 MB): OK on the phones?
- **Chat:** review `pouncer_fixes.png`. Beast seer and trickster still lack horns, and the crawler tender lacks a shell.

## Addendum (2026-12-05 morning, Eugene's go-ahead)
- **Pushed** `claude/project-thread-nejp24` and opened **draft PR 19**, "Test build: new art + Pouncer (do not merge)": https://github.com/LUCID217/Monster-Fusion-Tycoon/pull/19. Not merged.
- **Re-picked** `hybrid_pouncer_beast_guardian` to r02 seed **4444**: style pass, outline, and its 4 colour swaps redone. Still provisional.
  - New runner mode: `brief_026.py repick <code> <seed> <revision>`.
  - Art pack rebuilt; `check.sh` green.
- **Preview link:** https://deploy-preview-19--monster-fusion-0125bf.netlify.app. It updates on every push to the branch.
