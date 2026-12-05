# Report 007: Concept batch on the approved styles

Branch `art/mft-style-v1`. No game code, saves or `dist/` touched.

## Done
- **Approvals recorded** in the configs and NOTES: v1.2-G approved and frozen for Wyrm concept art only (game Wyrm art comes from the Grok master via the Grok pipeline); v1 scoped to Beast/Avian/Crawler/Construct; v1.1 still a candidate, not to be used.
- **Runner** `tools/art/comfy_concept_batch.py`: each type on its approved style, refuses unapproved types, reuses the frozen runner's functions (only seeds, elements, types vary). Skips and logs failures, resumes from the manifest (rerun after the batch: "250 already done, 0 to run").
- **Batch** `Claude outputs/mft-concepts-2026-12-02/`, sprite mode, seeds 1111, 2222 … 9999, 10101:
  - **250/250 made, 0 failed, 80.3 min** (19.3 s per image; estimate was ~80 min).
  - `<element>/<type>/` images + `manifest.json` per folder; batch `manifest.json`, `batch.log`, `summary.md`.
  - Sheets: `sheet_<element>.png` (5 types × 10 seeds) and `sheet_overview.png` (seed 1111, element × type), via `tools/art/concept_batch_sheets.py`.
- **Reproducibility check:** Wyrm Ember 1111 is pixel-identical to this morning's v1.2-G test image.

## First read of the sheets
- **Seed 7777 makes multi-figure sheets** for the v1 types (Beast, Avian, Crawler, Construct) in Ember and Frost even with the sprite negatives; Ember 5555 does too for some types. Wyrm (v1.2-G) stays a single figure at every seed. Those seeds are poor sprite seeds on v1.
- **Orange leaks across elements on v1** (known: all 5 v1 references are Ember): orange visors, beaks and trim on Frost, Tide, Grove.
- **v1.2-G Wyrms are orange/gold in every element**, with element colour only in the body and accents (Frost Wyrms are mostly gold-headed). Fine for concept art; this is why game Wyrms go through Grok.
- A few have small props or stray marks (Grove foliage, a tiny glyph in the corner of some 10101 images).

## Check
- `tools/check.sh` was blocked at first (Node.js not installed). With Eugene's OK: Node.js 26.14.0 LTS (winget), Playwright 1.65.2 (global) and its Chromium. **Check: OK, all green, bundle unchanged**, with Node on PATH and `NODE_PATH` = `npm root -g`. A Claude session started before the install needs a restart to see the new PATH.

## Other

- Git has no identity configured here; commits use the repo's earlier author (LUCID217 noreply) per command, global config untouched.

## Needs Eugene
- Look at the sheets; pick favourites by seed (every image regenerates from its manifest entry).
- Decide whether to drop seed 7777 (and maybe 5555) from future v1 sprite batches. Swapping seeds is allowed under the freeze.
- Merge when happy.
