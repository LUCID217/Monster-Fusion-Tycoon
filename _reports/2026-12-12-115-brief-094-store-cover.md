# Report 115: brief 094 (store cover), five versions

**Date:** 2026-12-12 · **Branch:** `art/store-cover` · **Production deploys:** 0 · **Run time:** about 17 minutes (ComfyUI about 4)

## Result
All 10 covers are made and laid out: `_reports/brief094/cover_sheet.jpg`, plus the 10 full-size `*_cover.jpg` (1600 × 1000). **The "oh yeah!" faces mostly did not happen.** The designs held, but only 3 of the 30 monsters clearly have an open mouth, and no cover has all three. I would not ship any of the 10 as the final cover.

## What each cover shows
| Sheet no. | Trio | Denoise | Open happy mouths | Notes |
|---|---|---|---|---|
| 1 | bears | 0.45 | none | small closed smiles |
| 2 | bears | 0.55 | none | same; Ember's brows look worried |
| 3 | wild cats | 0.45 | none | |
| 4 | wild cats | 0.55 | Grove only (small) | Grove serval has turned sandy, less green |
| 5 | birds | 0.45 | none clearly | parrot's beak slightly parted |
| 6 | birds | 0.55 | Grove only | parrot's beak open; rooster and penguin unchanged |
| 7 | bugs | 0.45 | none | the Ember ladybug is **frowning** |
| 8 | bugs | 0.55 | none | ladybug now smiles; snail has a small toothy grin |
| 9 | mixed | 0.45 | none | |
| 10 | mixed | 0.55 | Frost only | the snow leopard is the one face that matches the brief; Ember's brows look worried |

Likely cause: at 0.45 and 0.55 the image stays close to the starting picture, where every mouth is closed. 0.55 opened 3 mouths, 0.45 none. One seed only, so this is a pointer, not proof.

## Done
- Ran the five prompt files as one batch, exactly as written, seed 1111, no failures. ComfyUI answered on port 8188 (the config says 8189), so the run used `--api http://127.0.0.1:8188`; config untouched.
- Laid out the outlined pictures with `compose_cover.py`, unchanged.
- Runs and manifests (not in git): `output/monster-fusion/brief009/mft_cover_v*_r01/`.
- Check: `bash tools/check.sh` → **`CHECK: OK`**, 178 tests in 622 s, all passed (5 release-only picture tests skipped, as normal).

## Blocked
Nothing.

## Needs Eugene
- **E1. Do a second round for the faces?** Recommended: yes. Chat writes r02 prompt files. Options for chat: a higher denoise, or starting images that already have open mouths.
- **E2. Which trio should round two use?** Pick one or two from the sheet. Number 10 is the closest to the brief.

## For chat (seen, not changed)
- **Wordmark:** there is a dark red smudge under the final N of "Tycoon" in `mft_wordmark.png`, and the green border doesn't follow the plate's own corners at the left end. Both show on every cover at full size.
- **Sharpness:** the trio fills only a strip of the 1024 px square, so the layout enlarges it about 1.5 times and the line work looks a little soft.
- **Number clash:** `feat/accounts` also has a brief 094 (accounts and cloud saves) and a report 114. This report is therefore 115. Expect `NOTES.md` and `CLAUDE.md` milestone conflicts when the branches meet.

## Playbook
- To change an expression with img2img, start from a picture that already has roughly that expression; a prompt alone at 0.45-0.55 rarely moves a closed mouth.

## Files changed
- `_reports/brief094/` (11 pictures), this report, `_briefs/094-store-cover.md` (done), `NOTES.md`.
- Outside the Do list: `CLAUDE.md`, milestone line only (its own end-of-run rule).
- Local only, not committed: switching branches was blocked by older local copies of `.claude/settings.json` and briefs 079 and 080. The settings matched the branch and the briefs are marked done there. They are kept in `git stash` ("pre-094: superseded local copies"). Other uncommitted files in the folder were left alone.
