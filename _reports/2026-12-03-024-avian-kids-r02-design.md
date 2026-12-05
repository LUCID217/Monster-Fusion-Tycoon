# 024: Avian kids r02 design pass (baby as IP-Adapter reference)

**Branch:** `claude/project-thread-nejp24`. Not pushed.

## Context
Batch 2 r01 (img2img from the babies) was all rejected: the kids read as the babies again.

## Done
- Runner: an IP-Adapter ref may now be an approved image under `_final_art/` as well as a config reference. Config references keep their sha256 check; `_final_art` refs are hashed at run time. Every manifest now has `ipadapter_ref_details` (path, sha256, source). The r02 files' weight 0.35 and weight_type `linear` differ from the config, so they are set on node 27 and recorded under `ipadapter_overrides`. The raw PNGs' transparent pixels are white underneath, so ComfyUI sees them on white.
- Contact sheet: a design run whose ref is under `_final_art` starts its row with that final outlined image (the baby) for comparison.
- Ran the design pass for the five `avian_*_kid_r02.json` files with `--batch` (seeds 1111, 2222, 3333, 4444, 6666, 8888, 14px outline, raw kept). One sheet: `output/monster-fusion/brief009/batch2_avian_kids_r02.png`. No style passes run.

## Needs Eugene
- Pick a seed for each kid, or reject the row.

## Playbook
Nothing new.
