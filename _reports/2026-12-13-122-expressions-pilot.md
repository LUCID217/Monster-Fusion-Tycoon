# Report 122: expressions and actions pilot (brief 103)

Creatures' current pictures changed: no

Branch `art/expressions-pilot`. Production deploys: 0. `--apply` was never run. sha256 of all 2,438 creature and swap pictures is the same before and after.

## Result
**The method doesn't work for this yet.** Every request ran, but the repaint redraws the beak and feathers and keeps the mood. Looking at all 120 pilot pictures:
- **Blink:** 0 of 20 have closed eyes.
- **Sleepy:** 0 of 20 have drooping eyelids.
- **Wings up:** 0 of 20 are raised above the back. The brute baby's spread a little at the sides.
- **Faces:** 3 of 20 creature and face pairs have a seed that reads as asked (below). The rest are weak.
- The same seed gives nearly the same face for all four expressions. I checked ComfyUI's job history for the owl: the right words and strengths arrived, so this isn't a wiring fault.

## Done
- 31 of 31 requests, 4 seeds each (124 pictures), 0 failures. Every markup lined up (confidence 0.89 to 0.98; the limit is 0.8).
- No path or file name changes were needed: the tool found all six source pictures and prompt files.
- Masks, sheets, GIFs, faces strips and the pelican sheet (paths below).

## Skipped
None.

## Found on the way
- **F1. The branch was missing a file the tool needs:** `workflows/mft_style_v2_inpaint_api.json`. I copied it unchanged from `origin/dev` (it matches the sha256 pinned in the tool) and committed it here.
- **F2. The tool reads the birds' own red-orange as marker strokes.** All 30 pilot masks also cover bits of feet, beak, belly or wing outside the drawn circles (guardian kid blink: 226,000 px instead of 60,000). The pelican's mask is clean. I didn't change the tool or the markups. The brief's sheets and GIFs show the tool's output as made; I added a second set, `_circleonly`, from the same generations with the original kept outside the drawn circle. The body holds still there, so judge the loops on that set. The faces strips use it too.
- **F3. ComfyUI is on port 8188;** `configs/mft_style_v2.json` says 8189. I set `COMFY_URL` for the run and left the config alone.

## Sheets (all in `_final_art/_provisional/_REVIEW_SHEETS/`, not committed)
- `pilot_103_avian_brute_baby.png`
- `pilot_103_avian_guardian_kid.png`
- `pilot_103_avian_tender_baby.png`
- `pilot_103_avian_seer_kid.png`
- `pilot_103_avian_trickster_ember_teen.png`
- Pelican: `pilot_103_fix_avian_guardian_tide_teen.png`. Masks: `pilot_103_masks.png`.
- Per creature: `pilot_103_<code>_faces.png`, `_wingflap.gif`, `_blink.gif`, and `_circleonly.png`, `_circleonly_wingflap.gif`, `_circleonly_blink.gif`.

## My picks (Claude's, not Eugene's)
"Weak" means the least bad seed; it doesn't read as the expression.

| Creature | Happy | Mischievous | Sleepy | Fierce | Wings up | Blink |
|---|---|---|---|---|---|---|
| brute baby | **3333** | 2222 weak | 2222 weak | 4444 weak | 2222 weak (spread, not raised) | none good |
| guardian kid | 4444 weak | 4444 weak | 2222 weak | 8888 weak | none good | none good |
| tender baby | **8888** | 2222 weak | 4444 weak | 2222 weak | none good (the leaf wing is lost) | none good |
| seer kid | 2222 weak | 8888 weak | 2222 weak | 8888 weak | none good | none good |
| trickster ember teen | 2222 weak | **4444** | 8888 weak | 4444 weak | none good | none good |

**Pelican neck fix: 2222.** The plate becomes soft feathers and no longer reads as a second beak. 3333 and 4444 still have a plate shape; 8888 keeps the teal plate and adds a pink patch.

## Needs Eugene
- **E1.** Pelican: apply seed 2222? (yes / another seed / none good)
- **E2.** Brute baby: happy 3333, the other five frames none good? (yes / your seeds)
- **E3.** Guardian kid: none good for all six? (yes / your seeds)
- **E4.** Tender baby: happy 8888, the other five none good? (yes / your seeds)
- **E5.** Seer kid: none good for all six? (yes / your seeds)
- **E6.** Trickster teen: mischievous 4444, the other five none good? (yes / your seeds)
- **E7.** Hold the rollout to other creatures until a second small test closes an eye and lifts a wing? I recommend yes. Ideas for chat to brief, none tested: sketch the closed lid or raised wing onto the source picture first so the repaint starts from the right shape; or a purpose-made inpainting model. Fix F2 in the same brief.

## Check
`bash tools/check.sh`: OK, 178 tests, all green. No tracked game file changed (the rebuilt bundle is identical).

## Playbook
- Pilot one creature and look at it before running the whole set: the first bird already showed the result, about 10 minutes in.
- A circle-to-repaint tool should look for the marker colour by comparing with the clean picture, or use a colour the art never has.
- When a tool is copied to another branch, copy the files it pins too, and do a dry run and one real run there.

## Run time
About 65 minutes, 09:40 to 10:45 on 13 Dec (pictures 53 minutes, check 11 minutes). Inside the 120-minute box.
