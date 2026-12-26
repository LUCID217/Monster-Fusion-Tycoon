#!/usr/bin/env bash
# frames -> seq/ hard order by concat; $1 EN|clean
set -e; cd "$(dirname "$0")"
I=(); F=""; n=0; C=""
for s in P3:48:192 P2:36:150 P5:36:180; do IFS=: read k p z <<<"$s"
 I+=(-framerate 60 -i takes/$k/a/%04d.png -framerate 60 -i takes/$k/b/%04d.png -framerate 60 -start_number $p -i takes/$k/z/%04d.png)
 F+="[$n:v]scale=1080:960:flags=lanczos,format=rgb24[a$n];[$((n+1)):v]scale=1080:960:flags=lanczos,format=rgb24[b$n];[a$n][b$n]vstack[s$n];[s$n][9:v]overlay=format=rgb:shortest=0:eof_action=repeat,format=rgb24,setsar=1[p$n];[$((n+2)):v]format=rgb24,setsar=1[h$n];"; C+="[p$n][h$n]"; n=$((n+3)); done
I+=(-i overlay/plus.png -framerate 60 -i overlay/cta/%04d.png -f s16le -ar 48000 -ac 2 -i mix.raw)
F+="[10:v]format=rgb24,setsar=1[e];$C[e]concat=n=7:v=1:a=0[v]"; M="[v]"
if [ "$1" = EN ]; then I+=(-loop 1 -t 1.6 -framerate 60 -i overlay/hook.png); F+=";[12:v]format=rgba,fade=t=out:st=1.35:d=0.25:alpha=1[hk];[v][hk]overlay=eof_action=pass:format=rgb[o]"; M="[o]"; fi
ffmpeg -v error -y "${I[@]}" -filter_complex "$F" -map "$M" -map 11:a -r 60 -c:v libx264 -preset medium -crf 15 -pix_fmt yuv420p -profile:v high -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 192k -movflags +faststart mft-fusion-02_$1.mp4
