Title: Freeze MFT style v1 for local ComfyUI art, plus the 250-image concept batch

## What changed
- **MFT style v1 frozen** for local ComfyUI generation: `configs/mft_style_v1.json`, `workflows/mft_style_v1_api.json` and the 5 references in `assets/_reference/style_v1/`. Run it only through `tools/art/comfy_style_v1.py`, which refuses to run if any frozen file's hash has changed. `CLAUDE.md` records the freeze rules.
- **Approvals recorded** (Eugene, 2026-12-02): v1 for Beast, Avian, Crawler and Construct, and v1.2-G for Wyrm concept art only. The v1.1, Wyrm A–E and v1.2-E/F candidates are committed but not approved.
- **Concept batch**: a resumable runner (`tools/art/comfy_concept_batch.py`) plus contact sheets. 250/250 images, 0 failures (report 007).
- **Housekeeping**:
  - `.gitignore` for ComfyUI `output/`, the shared-workspace scratch scripts and the FX zip.
  - Committed `Anchor Art/`, `DESIGN_THESIS.md` and brief 005 (still open).

## Why
Art generation needs a reproducible, locked style before any unattended runs, and the batch shows what the approved styles produce.

## For the reviewer
- No changes to `js/`, `css/`, `dist/`, the save schema or `netlify.toml`. Game behaviour and the bundle are unchanged.
- `bash tools/check.sh` is all green.
- Merging to `main` triggers a Netlify production deploy, even though `dist/` is unchanged.
- Still open: picking favourites from the batch, and whether to drop seed 7777 from future sprite runs (it produces multi-figure sheets).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
