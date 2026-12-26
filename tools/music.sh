#!/bin/sh
# BGMを作り直して music/ に入れる（ffmpeg が必要）。使い方：sh tools/music.sh
set -e; cd "$(dirname "$0")/.."; D=$(mktemp -d)
for g in win home poker bomb market daifugo gomoku gravity; do (node tools/music.js "$D" $g && ffmpeg -v error -y -i "$D/$g.wav" -c:a libmp3lame -q:a 5 "music/$g.mp3") & done; wait
