#!/usr/bin/env bash
# run.sh scene run [stills]   (NODE_PATH = a node_modules with playwright)
cd "$(dirname "$0")"; timeout 170 node scout.mjs $1 $2 $3 > $1-$2.log 2>&1; echo "$1-$2 $(grep -o '"errors.*\|ERROR.*' $1-$2.log | head -c 400)"
