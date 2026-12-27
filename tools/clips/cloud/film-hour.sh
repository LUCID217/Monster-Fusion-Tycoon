#!/usr/bin/env bash
# Monster Fusion Tycoon: film every wardrobe part once, on a rented Linux machine with an NVIDIA card. One command, no input:
#   git clone --depth 1 -b film/linux-gpu https://github.com/LUCID217/monster-fusion-tycoon /workspace/mft-film
#   nohup bash /workspace/mft-film/tools/clips/cloud/film-hour.sh > /workspace/film-hour.log 2>&1 &
# Does: install, prove the card, film 23 takes (six side by side), cut them into the clean parts and four finished stories, sound, check each part.
# Writes, in $FILM_ROOT (default /workspace/film-hour):
#   parts/          <part id>.mp4 (1080x1920, 60 a second, no words, no card), .wav (its game sounds), .json (its 100 ms check)
#   results.json    rewritten after every step      logs/   one log per take and part      parts.tar   parts and results together
#   FINISHED        written last, always (ok | partial | two-failures | no-nvidia | setup-failed | hard-stop)
# One try per take, no retries. After the second failed take nothing new starts. Stops itself at 50 minutes. It sends nothing anywhere,
# holds no secrets and does NOT delete the machine. Create the machine with NVIDIA_DRIVER_CAPABILITIES=all, 70 GB of disk and 12 or more
# processors: the processor sets the speed, not the card.
# Rehearsal without a card (never for a finished film):  film-hour.sh --software --only-takes kitten3,eggs --scale 0.5 --no-install
set -uo pipefail
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/film-hour.sh"; ARGS=("$@")
SOFT=0; MIN=50; INSTALL=1; SCALE=1; SIDE=6; EXT=(); TAKES="story-griffin,story-phoenix,story-dragon,story-pegasus,home,eggs,ring,grow,mythic,world,kitten3,griffin3,bookgap,kitten2,pegasus2,armour2,phoenix3,crystal3,pegasus3,armour3,griffin2,kitten1,bookturn"
while [ $# -gt 0 ]; do case "$1" in --software) SOFT=1;; --no-install) INSTALL=0;; --minutes) MIN="$2"; shift;; --only-takes) TAKES="$2"; shift;; --scale) SCALE="$2"; shift;; --side) SIDE="$2"; shift;; *) echo "unknown option $1"; exit 2;; esac; shift; done
if [ -z "${FILM_ROOT:-}" ]; then [ -d /workspace ] && FILM_ROOT=/workspace/film-hour || FILM_ROOT="$HOME/film-hour"; fi; export FILM_ROOT; R="$FILM_ROOT"
CLOUD="$(dirname "$SELF")"; REPO="$(cd "$CLOUD/../../.." && pwd)"; T="$R/tools"; W="$R/work"
if [ -z "${FILM_INNER:-}" ]; then
  rm -rf "$R/work" "$R/parts" "$R/logs" "$R/state" "$R/results.json" "$R/FINISHED" "$R/parts.tar"; mkdir -p "$W/takes" "$R/parts" "$R/logs" "$R/state"
  export FILM_T0; FILM_T0="$(date +%s)"
  FILM_INNER=1 timeout --signal=TERM --kill-after=20 "$((MIN * 60))" bash "$SELF" "${ARGS[@]}"; RC=$?
  pkill -TERM -f "^([^ ]*/)?(node|ffmpeg|python3) .*$R/(work|tools|state|parts)" 2>/dev/null
  case $RC in 0) S=ok;; 3) S=partial;; 4) S=two-failures;; 42) S=no-nvidia;; 5) S=setup-failed;; 124|137|143) S=hard-stop;; *) S="error-$RC";; esac
  python3 "$CLOUD/results.py" "$R" "$S" || true; tar cf "$R/parts.tar" -C "$R" parts results.json logs 2>/dev/null
  echo "$S $(date -u +%FT%TZ) after $((($(date +%s) - FILM_T0) / 60)) min" > "$R/FINISHED"; echo "== FINISHED: $(cat "$R/FINISHED")"; exit $RC
fi
GAME="$(cat "$CLOUD/GAME_COMMIT")"      # the release the takes were scripted on (23 Dec 2026)
PLAYWRIGHT=1.63.0; NPM=https://registry.npmjs.org
PINNED=(  # name | address | sha256 (the same pinned tools as the Orbit Rush hour)
 "node.whl|https://files.pythonhosted.org/packages/3e/c5/8befacf4190e03babbae54cb0809fb1a76e1600ec3967ab8ee9f8fc85b65/nodejs_wheel_binaries-22.20.0-py2.py3-none-manylinux_2_17_x86_64.manylinux2014_x86_64.whl|b5c500aa4dc046333ecb0a80f183e069e5c30ce637f1c1a37166b2c0b642dc21"
 "playwright.tgz|$NPM/playwright/-/playwright-$PLAYWRIGHT.tgz|195a5ee9bfed7c6e9c03965950e32e5e4dbedaa02e740e5a530eb4b87dae050c"
 "playwright-core.tgz|$NPM/playwright-core/-/playwright-core-$PLAYWRIGHT.tgz|208593d4e1bcd8f8fe5f869cad1cc332dc7f1d70dc1d58c102dc3ac36e30f26c"
)
say() { echo "== $(date -u +%H:%M:%S) +$((($(date +%s) - FILM_T0) / 60))m $*"; }
mark() { echo "$1 $(($(date +%s) - FILM_T0))" >> "$R/state/marks"; python3 "$CLOUD/results.py" "$R" running 2>/dev/null || true; }
setup_failed() { say "SETUP FAILED: $*"; echo "$*" > "$R/state/why"; exit 5; }
SUDO=""; [ "$(id -u)" = 0 ] || SUDO=sudo

# ── 1. install ──
mark install
FREE=$(df -BG --output=avail "$R" | tail -1 | tr -dc 0-9); NEED=50; [ $SOFT = 1 ] && NEED=8; say "free disk ${FREE} GB"; [ "$FREE" -ge $NEED ] || setup_failed "only ${FREE} GB free, need $NEED"
if [ $INSTALL = 1 ]; then
  export DEBIAN_FRONTEND=noninteractive; ASOUND=libasound2
  { timeout 240 $SUDO apt-get -o Acquire::Retries=3 update; [ -n "$(apt-cache policy libasound2t64 2>/dev/null | grep Candidate)" ] && ASOUND=libasound2t64
    timeout 420 $SUDO apt-get -o Acquire::Retries=3 install -y --no-install-recommends ca-certificates curl git unzip xz-utils ffmpeg python3 python3-pil python3-numpy fontconfig procps \
      fonts-noto-color-emoji fonts-dejavu-core libvulkan1 libegl1 libglx0 libgl1 libopengl0 libgles2 libglvnd0 libx11-6 libxext6 libx11-xcb1 libxcb1 \
      libnss3 libnspr4 libdbus-1-3 libatk1.0-0 libatk-bridge2.0-0 libatspi2.0-0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libxkbcommon0 libcairo2 libpango-1.0-0 $ASOUND
  } > "$R/logs/apt.log" 2>&1 || setup_failed "apt, see logs/apt.log"
  mkdir -p "$T/dl" "$T/node/bin" "$T/node_modules/playwright" "$T/node_modules/playwright-core"
  for line in "${PINNED[@]}"; do IFS='|' read -r n u h <<< "$line"
    [ -f "$T/dl/$n" ] && echo "$h  $T/dl/$n" | sha256sum -c --quiet 2>/dev/null && continue
    curl -fsSL --retry 3 --connect-timeout 20 --max-time 180 -o "$T/dl/$n" "$u" || setup_failed "download $n"; echo "$h  $T/dl/$n" | sha256sum -c --quiet || setup_failed "$n is not the pinned file"; done
  unzip -oqj "$T/dl/node.whl" nodejs_wheel/bin/node -d "$T/node/bin" && chmod +x "$T/node/bin/node" || setup_failed node
  tar xzf "$T/dl/playwright.tgz" -C "$T/node_modules/playwright" --strip-components=1 && tar xzf "$T/dl/playwright-core.tgz" -C "$T/node_modules/playwright-core" --strip-components=1 || setup_failed playwright
  export PATH="$T/node/bin:$PATH" NODE_PATH="$T/node_modules" PLAYWRIGHT_BROWSERS_PATH="$T/browsers"
  timeout 300 node "$T/node_modules/playwright/cli.js" install chromium-headless-shell > "$R/logs/browser.log" 2>&1 || setup_failed "browser download, see logs/browser.log"
fi
for c in git ffmpeg ffprobe python3 node; do command -v $c >/dev/null || setup_failed "$c is missing"; done
python3 -c 'import numpy,PIL' || setup_failed "python pictures"; node -e 'require("playwright")' || setup_failed "playwright is not on NODE_PATH"
say "game build $GAME"; mkdir -p "$W/www"
{ git -C "$REPO" cat-file -e "$GAME^{commit}" 2>/dev/null || git -C "$REPO" fetch -q --depth 1 origin "$GAME"; } && git -C "$REPO" archive "$GAME" index.html js css assets manifest.webmanifest | tar x -C "$W/www" && [ -f "$W/www/js/main.js" ] || setup_failed "game build"
CPUS=$(nproc); if [ -r /sys/fs/cgroup/cpu.max ]; then read -r q p < /sys/fs/cgroup/cpu.max; [ "$q" != max ] && CPUS=$((q / p)); elif [ -r /sys/fs/cgroup/cpu/cpu.cfs_quota_us ]; then q=$(cat /sys/fs/cgroup/cpu/cpu.cfs_quota_us); [ "$q" -gt 0 ] && CPUS=$((q / $(cat /sys/fs/cgroup/cpu/cpu.cfs_period_us))); fi; [ "$CPUS" -ge 1 ] || CPUS=1
K=$((CPUS / 2)); [ $K -gt "$SIDE" ] && K=$SIDE; [ $K -lt 1 ] && K=1
{ echo "node $(node -v)"; ffmpeg -version | head -1; . /etc/os-release; echo "$PRETTY_NAME"; echo "processors $CPUS (host $(nproc)), $K side by side"; echo "kit $(git -C "$REPO" rev-parse --short HEAD), game $GAME"; } | tee "$R/state/machine"

# ── 2. prove the card (the same steps that worked on the Orbit Rush hour) ──
mark prove; ICDS=()
nvidia_files() { mkdir -p "$T/icd"; ICDS=()
  for l in libGLX_nvidia.so.0 libEGL_nvidia.so.0; do ldconfig -p | grep -q "$l" || continue
    echo "{\"file_format_version\":\"1.0.0\",\"ICD\":{\"library_path\":\"$l\",\"api_version\":\"1.3.0\"}}" > "$T/icd/$l.json"; ICDS+=("$T/icd/$l.json"); done
  if ldconfig -p | grep -q libEGL_nvidia.so.0; then echo '{"file_format_version":"1.0.0","ICD":{"library_path":"libEGL_nvidia.so.0"}}' > "$T/icd/egl_nvidia.json"; export __EGL_VENDOR_LIBRARY_FILENAMES="$T/icd/egl_nvidia.json"; fi; }
prove() { node "$CLOUD/prove-gpu.mjs" "$R/state/gpu.json" "${ICDS[@]}" 2>&1 | tee -a "$R/logs/gpu.log"; return "${PIPESTATUS[0]}"; }
if [ $SOFT = 1 ]; then export CLIP_GPU=software; EXT=(--jpg); say "REHEARSAL: drawing on the processor"; prove || exit 42
else export CLIP_GPU=headless
  nvidia-smi > "$R/logs/nvidia-smi.log" 2>&1 || { echo "nvidia-smi does not run" > "$R/state/why"; exit 42; }
  V="$(nvidia-smi --query-gpu=driver_version --format=csv,noheader | head -1 | tr -d ' ')"; say "$(nvidia-smi --query-gpu=name,driver_version --format=csv,noheader | head -1)"; nvidia_files
  if ! prove; then say "graphics driver files missing, adding NVIDIA's own for $V"
    ( cd "$T/dl" && F="NVIDIA-Linux-x86_64-$V.run"; for d in XFree86/Linux-x86_64 tesla; do curl -fsSL --retry 2 --connect-timeout 15 --max-time 200 -o "$F" "https://us.download.nvidia.com/$d/$V/$F" && break; done
      sh "$F" --check && rm -rf nv && sh "$F" --extract-only --target nv && cd nv && for f in lib*.so."$V"; do [ -e "/usr/lib/x86_64-linux-gnu/$f" ] || $SUDO cp "$f" /usr/lib/x86_64-linux-gnu/; done
      cd /usr/lib/x86_64-linux-gnu && for l in GLX EGL; do $SUDO ln -sf "lib${l}_nvidia.so.$V" "lib${l}_nvidia.so.0"; done; $SUDO ldconfig ) > "$R/logs/driver.log" 2>&1
    nvidia_files; prove || { echo "the browser can't draw on the NVIDIA card, see state/gpu.json" > "$R/state/why"; exit 42; }; fi
  eval "$(node -e 'const p=require(process.argv[1]).pick;console.log(`export CLIP_ANGLE=${p.way}`);if(p.icd)console.log(`export VK_ICD_FILENAMES="${p.icd}" VK_DRIVER_FILES="${p.icd}"`)' "$R/state/gpu.json")"; fi

# ── 3. film, side by side; nothing new starts after two failures or in the last 8 minutes ──
mark film; IFS=, read -ra Q <<< "$TAKES"; LIMIT=420; [ $SOFT = 1 ] && LIMIT=1500; : > "$R/state/fails"
one() { local t="$1"; [ "$(wc -l < "$R/state/fails")" -ge 2 ] && { echo "$t not started, two failures" >> "$R/state/skipped"; return; }
  [ $((MIN * 60 - ($(date +%s) - FILM_T0))) -gt 480 ] || { echo "$t not started, out of time" >> "$R/state/skipped"; return; }
  timeout --kill-after=10 $LIMIT node "$CLOUD/film-take.mjs" --take "$t" --www "$W/www" --out "$W/takes/$t" --scale "$SCALE" ${EXT[@]+"${EXT[@]}"} > "$R/logs/take-$t.log" 2>&1; local rc=$?
  say "$(tail -1 "$R/logs/take-$t.log")"; [ $rc = 0 ] || echo "$t $rc" >> "$R/state/fails"; }
run() { local fn="$1" n="$2"; shift 2; local x; for x in "$@"; do while [ "$(jobs -rp | wc -l)" -ge "$n" ]; do wait -n 2>/dev/null; done; $fn "$x" & done; wait; }
run one $K "${Q[@]}"
grep -q ' 42$' "$R/state/fails" && { echo "a browser left the NVIDIA card" > "$R/state/why"; exit 42; }

# ── 4. cut the parts and their sound ──
mark cut; WIDTH=$(python3 -c "print(round(1080*$SCALE/2)*2)"); BAD=0
readarray -t IDS < <(node --input-type=module -e "import('$CLOUD/plan.mjs').then(m => { const t = '$TAKES'.split(','); for (const p of m.parts) if (!p.id.includes('store') && (p.segs.every(s => t.includes(s.take)))) console.log(p.id); })")
cut() { timeout 300 python3 "$CLOUD/build_part.py" --part "$1" --takes "$W/takes" --out "$R/parts" --width "$WIDTH" > "$R/logs/part-$1.log" 2>&1; local rc=$?; tail -1 "$R/logs/part-$1.log"; [ $rc = 0 ] || echo "$1 $rc" >> "$R/state/part-fails"; }
run cut $K "${IDS[@]}"
mark sound; timeout 300 node "$CLOUD/sound.mjs" --takes "$W/takes" --www "$W/www" --out "$R/parts" > "$R/logs/sound.log" 2>&1 || echo "sound failed" >> "$R/state/part-fails"; tail -1 "$R/logs/sound.log"
rm -rf "$W/takes"/*/shots; mark end
[ "$(wc -l < "$R/state/fails")" -ge 2 ] && { echo "two failures: $(tr '\n' ' ' < "$R/state/fails")" > "$R/state/why"; exit 4; }
[ ! -s "$R/state/fails" ] && [ ! -s "$R/state/part-fails" ] && [ ! -e "$R/state/skipped" ] && exit 0; exit 3
