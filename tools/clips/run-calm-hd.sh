#!/usr/bin/env bash
# Monster Fusion Tycoon calm-HD clips (Git Bash), filmed on the stepped clock. One command, no input needed:
#   bash tools/clips/run-calm-hd.sh [output folder name, default mft-calm-hd-sample] [moments, default hatch] [seed, default 52]
# Run it from a worktree of tools/clip-pipeline (or the main checkout). Films the live site, pushes nothing.
# Result: <main repo>/output/clips/<name>/ (the EN mp4s, sheet.jpg, _check/ stills at full size, summary.txt,
# verify.txt, run.log). One clip per moment given (hatch,fusion,dex,...): a sample first, never a batch.
# CLIP_REUSE=1 cuts the capture already in the worktree again (no filming).
# Needs ffmpeg, ffprobe and the playwright package (NODE_PATH) with its Chromium.
set -uo pipefail
WT="$(cd "$(dirname "$0")/../.." && pwd)"
MAIN="$(dirname "$(git -C "$WT" rev-parse --path-format=absolute --git-common-dir)")"
NAME="${1:-mft-calm-hd-sample}"; MOMENTS="${2:-hatch}"; SEED="${3:-52}"
COUNT=$(echo "$MOMENTS" | tr ',' '\n' | grep -c .)
OUT="$MAIN/output/clips/$NAME"
SRC="$WT/output/clips/calm-hd"
mkdir -p "$OUT/_check" "$SRC"
say() { echo "== $(date +%H:%M:%S) $*"; }
cd "$WT" || exit 1
export CLIP_PROFILE=calm-hd
# Licensed music stays on the laptop, in the main checkout (the repo is public): a worktree borrows it.
if [ -z "${CLIP_MUSIC_DIR:-}" ] && ! ls tools/clips | grep -qi '^music$'; then
  M="$(ls -d "$MAIN"/tools/clips/[Mm]usic 2>/dev/null | head -1)"
  [ -n "$M" ] && [ -f "$M/LICENCE.md" ] && export CLIP_MUSIC_DIR="$M"
fi

say "filming $MOMENTS (EN), seed $SEED, stepped clock, profile calm-hd"
node tools/clips/make.mjs --week calm-hd --count "$COUNT" --seed "$SEED" --moments "$MOMENTS" --tries "${CLIP_TRIES:-2}" ${CLIP_REUSE:+--reuse} 2>&1 | tee "$OUT/run.log"; MAKE=${PIPESTATUS[0]}
say "verify"
node tools/clips/verify.mjs --week calm-hd > "$OUT/verify-selfcheck.txt" 2>&1

say "copy to $OUT"
for d in "$SRC"/mft-calm-hd-*/; do
  id=$(basename "$d"); f="$d/${id}_EN.mp4"
  [ -f "$f" ] || continue
  cp -f "$f" "$OUT/"
  [ -f "$d/raw/cut.json" ] && cp -f "$d/raw/cut.json" "$OUT/_check/${id}_cut.json"
done
for f in sheet.jpg handoff.md manifest.json; do [ -f "$SRC/$f" ] && cp -f "$SRC/$f" "$OUT/"; done

say "stills (full size), numbers"
{
  echo "profile calm-hd · stepped clock · make exit $MAKE"
  for f in "$OUT"/mft-calm-hd-*_EN.mp4; do
    [ -f "$f" ] || continue; id=$(basename "$f" _EN.mp4); raw="$SRC/$id/raw"
    # three stills: an egg being tapped, the first reveal held, the last reveal held (times from the cut)
    node -e "const c=require(process.argv[1]);const h=c.holds;console.log([1.0,(h[0].a+h[0].b)/2,(h[h.length-1].a+h[h.length-1].b)/2].map(t=>t.toFixed(2)).join(' '))" "$raw/cut.json" | tr ' ' '\n' | while read -r t; do
      ffmpeg -hide_banner -loglevel error -y -ss "$t" -i "$f" -frames:v 1 "$OUT/_check/${id}_EN_${t}s.png"
    done
    echo "--- $id"
    echo "ffprobe: $(ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=codec_name,profile,width,height,pix_fmt,r_frame_rate,nb_read_frames:format=duration,size,bit_rate -of default=nw=1 "$f" | tr '\n' ' ')"
    node -e "const c=require(process.argv[1]);console.log('source: '+c.method+', '+c.frames.length+' lossless frames at '+c.frameSize.w+'x'+c.frameSize.h+', '+c.msPerFrame+' ms a frame to film ('+c.filmSec+' s in all), repeats in the whole capture: '+c.repeats)" "$raw/capture.json"
    node tools/clips/smooth.mjs "$f" --cut "$raw/cut.json" --capture "$raw/capture.json"
  done
  echo "--- verify.mjs (profile calm-hd)"
  cat "$OUT/verify-selfcheck.txt"
} > "$OUT/verify.txt" 2>&1
{
  echo "make exit: $MAKE · profile calm-hd · stepped clock, 60 fps · seed $SEED · moments $MOMENTS"
  echo "music: ${CLIP_MUSIC_DIR:-tools/clips/music (if any)}"
  node -e "const m=require(process.argv[1]);for(const c of m.clips)console.log(' ',c.id,c.durationSec+' s','music '+(c.music?c.music.letter+' = '+c.music.name:'none'),'capture',JSON.stringify(c.capture),'reveals',c.reveals.map(r=>r.name+' ('+r.rarity+')').join(' > '))" "$SRC/manifest.json" 2>/dev/null
  grep -E "SMOOTH CHECK|BELOW|play: worst|FAIL|SELF-CHECK|DROPPED|attempt" "$OUT/verify.txt" "$OUT/run.log" | cut -c1-400
} > "$OUT/summary.txt" 2>&1
cat "$OUT/summary.txt"
say "done"
