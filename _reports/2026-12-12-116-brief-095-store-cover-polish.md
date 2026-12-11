# Report 116: brief 095 (store cover polish), six covers

**Date:** 2026-12-12 · **Branch:** `art/store-cover` · **Production deploys:** 0 · **Run time:** about 15 minutes (ComfyUI about 2)

## Result
All 6 covers are made and laid out: `_reports/brief095/cover_sheet.jpg`, plus the 6 full-size `*_cover.jpg` (1600 × 1000). **The mouths opened this time, but no cover has three big grins with all three designs intact.** At 0.62 the animals mostly stay themselves and the grins are medium. At 0.72 the grins are big, but the parrot stops being a bird in all three. I would not ship any of the 6 as it is.

## What each cover shows
| Sheet no. | Seed, denoise | Red panda | Parrot | Snow leopard | Problems |
|---|---|---|---|---|---|
| 1 | 1111, 0.62 | open grin, worried brows | closed | open, medium | hole in the panda's chest (background shows through); muddled beak; green patches on the leopard |
| 2 | 2222, 0.62 | **closed smile** | **big, open beak** | open, medium | leopard's tail is detached; otherwise the cleanest designs |
| 3 | 3333, 0.62 | open grin, worried brows | open, medium | open, medium | the only cover at 0.62 with all three open; parrot's beak has become a snout; stray small green bird by the leopard |
| 4 | 1111, 0.72 | **big grin**, worried brows | big, but malformed | small | parrot is now a furry animal with a striped tail; stray branch and red drop by the leopard |
| 5 | 2222, 0.72 | small, arms up | **big grin** | open, medium | parrot is now a weasel-like animal with a collar; leopard looks like a lemur |
| 6 | 3333, 0.72 | **big grin** | **big grin** | lopsided smirk | the most "oh yeah!"; parrot is now a green bear or lion cub; panda's eyes are smudged |

## Done
- Ran `mft_cover_v5_r02.json` exactly as written: 6 images, no failures. ComfyUI answered on port 8188 (the config says 8189), so the run used `--api http://127.0.0.1:8188`; config untouched.
- Laid out the 6 outlined pictures with `compose_cover.py`, unchanged.
- Runs and manifest (not in git): `output/monster-fusion/brief009/mft_cover_v5_r02/`.
- Check: `bash tools/check.sh` → **`CHECK: OK`**, 178 tests in 614 s, all passed (5 release-only picture tests skipped, as normal).

## Blocked
Nothing.

## Needs Eugene
- **E1. Build the cover from the best monster of each picture instead of redrawing all three together?** Recommended: yes. For example the panda from 3 (or 6, with its eyes fixed), and the parrot and leopard from 2 (with its tail fixed). The three stand apart in every picture, so they can be cut out separately. Chat would write that brief.

## For chat (seen, not changed)
- The smudge under the final N of the wordmark (report 115) is still there on all 6.
- **Number clash:** `briefs/2026-12-11` also has a brief 095 (review of accounts). This one is the store cover polish.

## Playbook
- One prompt for three different animals blends their features as denoise rises (here, a mammal nose and fur on the parrot at 0.72). For strong expressions, redraw one creature per picture and combine them in the layout.

## Files changed
- `_reports/brief095/` (7 pictures), this report, `_briefs/095-store-cover-polish.md` (added, marked done), `_prompts/marketing/mft_cover_v5/mft_cover_v5_r02.json` (added, unedited), `NOTES.md`.
- Outside the Do list: `CLAUDE.md`, milestone line only (its own end-of-run rule).
- Other uncommitted files in the folder were left alone.
