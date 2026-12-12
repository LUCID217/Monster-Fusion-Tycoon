# 098: Clips: longer reveal holds, 3 eggs, clean overlays, music bed, varied hooks (re-cut W51)

**Status:** done (report 117, 2026-12-12)
**Written:** 2026-12-11 by Claude (chat), amended 2026-12-12 (steps 9 to 13). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Eugene, 11 Dec:** W51-03-hatch "is the better version but it's just a little bit quick but the beats are there". "Lets run it now the sooner this thesis is sorted out the sooner we can start pumping content."
**Eugene, 12 Dec (chat, marketing review):** chose a licensed music bed under every clip, with our sound effects kept on top; then "lets try all 3 musics": three shortlisted tracks, rotated across the week so they can be compared.

## Why it was amended (12 Dec, from Buffer and /stats)
- W50 MFT clips averaged **1 to 2 s watched** on Instagram (0.8 s on TikTok), against 5 to 7 s for the late-Nov Orbit Rush clips, which had music. Views per post fell from 107 to 7 over three days.
- W51 opens much better on hatch clips, but: 9 of 14 clips share the same hook line ("WHAT HATCHES FROM YOURS?"); the 5 fusion clips open on the "Fusion in progress" bar or the stat panel (small game text filling the screen); the Dex clip's frame 0 is blurred; and there is no music.
- From W51 on, each clip is posted **once per platform** (one language per slot), so the 14 clips need to look different from each other.

## What chat saw (frames of W51-03-hatch_EN)
- Each egg is tap, crack, crack, reveal. Every reveal holds about 0.6 s before the whip, and the creature is fully sharp for about 0.3 s of that. The tapping beats are fine; the reveal is what's too quick.
- The "NEW SPECIES!" / "UNCOMMON!" pop sits on top of the game's own "new species!" line under the name: two sets of text on one spot.
- The "PLAY FREE" pill covers the game's purple "Yay!" button, so it reads as two buttons.
- Epic creatures get "RARE!" (brief 087's open point).

## Do (on `tools/clip-pipeline`, all in the tool's config where possible)
1. **Hatch clips: 3 eggs, not 4.** Tap and crack beats keep their current pace.
2. **Reveal holds:** each reveal holds at least **1.0 s** of a sharp, settled creature before the next whip; the last (best) reveal holds about **1.3 s**, then the end card (1.5 s). Hatch clips land at about 9 s (still 7-10 s). Fusion clips: the same holds on each reveal; drop a reveal if needed to stay under 10 s. Dex clips unchanged.
3. **Pops:** place the rarity/new-species pop over the upper part of the glow ring, above the creature's name, never over the game's text under the name; or blur that line in the master. The pop box must not overlap any game text box (add to the self-check).
4. **Pill:** place the "PLAY FREE" pill so it never overlaps the game's own buttons (add their boxes to `boxes.json` and to the self-check), keeping it clear of the creature as now.
5. **Epic pop line:** add `pop.epic` to `tools/clips/strings.json` and use it for epic: EN `EPIC!`, ES `¡ÉPICO!`, PT-BR `ÉPICO!`, ID `EPIK!` (draft), FIL `EPIKO!` (draft). Legendary and above, if one ever appears: `LEGENDARY!` (EN only for now; flag the other languages as missing in the hand-off).
6. **Self-check additions:** every reveal holds ≥ 1.0 s sharp (≥ 1.2 s for the last); pop box overlaps no game text box; pill box overlaps no game button box. Keep every existing check.
7. **Re-make week 2026-W51** with the same capture if it still serves (re-capture only if 3-egg hatches need it): 14 clips × 5 languages, `handoff.md` with the beat lists and contact strips, `sheet.jpg`, `_upload/`. Move the earlier W51 cut to `output/clips/2026-W51/_replaced/` (don't delete).
8. **Raw frames:** after the self-check passes, delete the raw frame folders for W51 (keep masters and finals); say how much space it freed.

### Added 12 Dec (do these before step 7, so the re-make includes them)
9. **Music bed: three tracks, tested against each other** (Eugene, 12 Dec: "lets try all 3 musics"). Eugene puts three tracks from Pixabay Music in `tools/clips/music/`, named `a-<name>.mp3`, `b-<name>.mp3`, `c-<name>.mp3`, with one `LICENCE.md` beside them listing each track's page URL, author, licence name and date downloaded. Use only the tracks that are there; never download, search for or swap music. Mix under every clip:
   - starts at frame 0 (no silent opening), sits clearly under the sound effects (about 12 dB below the reveal sting; sound effects unchanged and still on their events);
   - not sped up or pitched with the 1.3x footage;
   - a short fade-in (0.1 s) and a fade-out over the end card.
   The music goes into the language files, not into `_master-no-text.mp4`, so the mix can change without a re-capture.
   **Assignment:** rotate the tracks across the week's clips in clip order (01 = a, 02 = b, 03 = c, 04 = a, ...), so each track gets about 5 clips and each moment type (hatch, fusion, Dex) hears more than one track where the count allows. All language files of one clip use that clip's track. Record the track letter in `manifest.json` and as a `music` column in `handoff.md`, so the weekly batch can compare watch time by track.
   **Listening test:** also write `output/clips/2026-W51/_music-test/` with the EN file of clip 01 and of the first fusion clip, each rendered with all three tracks (`<id>_EN_music-a.mp4`, `_music-b`, `_music-c`). These are for Eugene to listen to, never for posting.
   If fewer than three tracks (or no `LICENCE.md`) are there when you reach this step, rotate whatever tracks are present (or make the clips without music if none), and put "music: only N track(s) supplied" as the first Needs Eugene item. Don't block on it.
10. **Hook lines vary.** Replace the single hook per moment with a pool in `tools/clips/strings.json`, and give each clip in a week a line from its moment's pool, spread evenly and never the same line on two clips that sit next to each other in clip order. Lines (ID and FIL are drafts, flag them as before):

    | key | EN | ES | PT-BR | ID (draft) | FIL (draft) |
    |---|---|---|---|---|---|
    | hook.hatch.1 | WHAT HATCHES FROM YOURS? | (keep current) | (keep current) | (keep current) | (keep current) |
    | hook.hatch.2 | WAIT FOR THE LAST ONE | ESPERA AL ÚLTIMO | ESPERA O ÚLTIMO | TUNGGU YANG TERAKHIR | HINTAYIN ANG HULI |
    | hook.hatch.3 | GUESS WHAT'S INSIDE | ADIVINA QUÉ HAY DENTRO | ADIVINHA O QUE TEM DENTRO | TEBAK ISINYA APA | HULAAN MO ANG LAMAN |
    | hook.hatch.4 | 3 EGGS. WHICH IS CUTEST? | 3 HUEVOS. ¿CUÁL ES EL MÁS LINDO? | 3 OVOS. QUAL É O MAIS FOFO? | 3 TELUR. MANA YANG PALING LUCU? | 3 ITLOG. ALIN ANG PINAKA-CUTE? |
    | hook.fusion.1 | GUESS WHAT THESE TWO MAKE | (keep current) | (keep current) | (keep current) | (keep current) |
    | hook.fusion.2 | TWO IN. ONE NEW MONSTER OUT. | ENTRAN DOS. SALE UN MONSTRUO NUEVO. | ENTRAM DOIS. SAI UM MONSTRO NOVO. | MASUK DUA. KELUAR SATU MONSTER BARU. | DALAWA PASOK. ISANG BAGONG HALIMAW. |
    | hook.fusion.3 | WOULD YOU FUSE THESE? | ¿FUSIONARÍAS ESTOS DOS? | VOCÊ FUNDIRIA ESSES DOIS? | KAMU MAU GABUNGIN MEREKA? | IFU-FUSE MO BA SILA? |

    "3 EGGS" lines only on 3-egg clips. Each line must fit the existing hook box at the current font size in every language (add to the self-check); if one doesn't fit, use the next line in the pool and say so in the hand-off.
11. **Fusion clips open on the creatures, not the UI.** Frame 0 is the two parents, cropped and zoomed so the pair fills the frame (together at least 70% of the width), with the hook line. Cut the "Fusion in progress" bar and the stat panel (element / body / class / tier text) completely: no frame where that panel is on screen. Whip to the first reveal by 1.5 s. Keep the reveal holds from step 2.
12. **Dex clips:** frame 0 is a sharp, settled creature card (no blur or transition frame). The first card fills at least 55% of the width.
13. **Self-check additions:** frame 0 of every clip shows a sharp creature or egg at least 40% of the width (from `boxes.json`); no fusion frame contains the stat-panel box; each hook line fits its box; music present in every language file and matching its clip's track letter in the manifest (or the missing-tracks flag set). Keep every existing check.

## Done when
`make.mjs` ends with `SELF-CHECK: OK` on all 70 W51 files plus masters, the hand-off lists each clip's reveal hold times, hook key and music track letter, and `bash tools/check.sh` passes.

## Out of scope
Game code; downloading, searching for or choosing music (Eugene supplies the three tracks); voice-over; posting or scheduling; W50.

## Housekeeping
- Branch `tools/clip-pipeline` (it exists, pushed). Commit and push that branch only; no PR, no merge, no deploy.
- Report number: the next free number across **every branch on GitHub** (`git fetch --all` first; 104 to 106 are taken). Mark this brief done.
- Leave the folder on `art/construct-teens` at the end, as brief 087 did.
