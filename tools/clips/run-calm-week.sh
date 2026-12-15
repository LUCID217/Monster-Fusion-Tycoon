#!/usr/bin/env bash
# A planned calm-hd week (Git Bash): films, cuts, checks and copies it. One command:
#   bash tools/clips/run-calm-week.sh <week name> <plan.json> [jobs, default 5]
# Needs the keeper saves named in the plan beside it (keepers.mjs, scout.mjs), ffmpeg, ffprobe and NODE_PATH with
# playwright. CLIP_LANGS picks the languages (default EN,ES,PT-BR). CLIP_REUSE=1: cut the captures again, no filming.
# CLIP_RESUME=1: only the clips not finished yet. CLIP_SKIP_MAKE=1: only the checks, the stills and the copy. CLIP_ONLY=3,8: make only these clips again.
# Result: <main repo>/output/clips/<week>/: <id>/<id>_<LANG>.mp4, cover.jpg and strip.jpg, sheet.jpg, handoff.md,
# manifest.json, verify.txt, _check/ (full-size stills). The raw frames stay in the worktree. Pushes and posts nothing.
set -uo pipefail
WT="$(cd "$(dirname "$0")/../.." && pwd)"
MAIN="$(dirname "$(git -C "$WT" rev-parse --path-format=absolute --git-common-dir)")"
WEEK="$1"; PLAN="$2"; JOBS="${3:-5}"
OUT="$MAIN/output/clips/$WEEK"; SRC="$WT/output/clips/$WEEK"
cd "$WT" || exit 1
export CLIP_PROFILE=calm-hd CLIP_LANGS="${CLIP_LANGS:-EN,ES,PT-BR}"
[ -z "${CLIP_MUSIC_DIR:-}" ] && for m in "$MAIN"/tools/clips/[Mm]usic; do [ -f "$m/LICENCE.md" ] && export CLIP_MUSIC_DIR="$m"; done
if [ -z "${CLIP_SKIP_MAKE:-}" ]; then
  node tools/clips/make.mjs --week "$WEEK" --plan "$PLAN" --seed 1 --tries 3 --jobs "$JOBS" ${CLIP_REUSE:+--reuse} ${CLIP_RESUME:+--resume} ${CLIP_ONLY:+--only "$CLIP_ONLY"}
fi
mkdir -p "$OUT/_check"
{
  echo "week $WEEK · profile calm-hd · stepped clock · $CLIP_LANGS"
  for d in "$SRC"/mft-*/; do
    id=$(basename "$d"); [ -f "$d/raw/clip.json" ] || continue
    node tools/clips/smooth.mjs "$d/${id}_EN.mp4" --cut "$d/raw/cut.json" --capture "$d/raw/capture.json"
  done
  echo "--- verify.mjs (every master and language file)"
  node tools/clips/verify.mjs --week "$WEEK"
} > "$SRC/verify.txt" 2>&1
for d in "$SRC"/mft-*/; do
  id=$(basename "$d"); [ -f "$d/raw/clip.json" ] || continue
  mkdir -p "$OUT/$id"; cp -f "$d"/*_*.mp4 "$d/cover.jpg" "$d/strip.jpg" "$OUT/$id/"
  # One full-size still from the middle of every shot.
  node -e "const c=require(process.argv[1]);const g=[];for(const p of c.pieces){const l=g[g.length-1];if(l&&l.n===p.group)l.b=p.out1;else g.push({n:p.group,a:p.out0,b:p.out1})}console.log([0,...g.map(x=>(x.a+x.b)/2),c.total-0.5].map(t=>t.toFixed(2)).join('\n'))" "$d/raw/cut.json" | tr -d '\r' | while read -r t; do
    ffmpeg -nostdin -hide_banner -loglevel error -y -ss "$t" -i "$d/${id}_EN.mp4" -frames:v 1 -q:v 2 "$OUT/_check/${id}_EN_${t}s.jpg"
  done
done
cp -f "$SRC"/{sheet.jpg,handoff.md,manifest.json,verify.txt} "$OUT/"
grep -E "SMOOTH CHECK|BELOW|FAIL|SELF-CHECK" "$SRC/verify.txt" | cut -c1-300
