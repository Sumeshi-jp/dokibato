#!/bin/sh
# 自作の曲（勝利曲と、大人数のゲームの2曲）を作り直して music/ に入れる。ほかのBGMはCC0の曲なので、ここでは作らない（ffmpeg が必要）。使い方：sh tools/music.sh
set -e; cd "$(dirname "$0")/.."; D=$(mktemp -d)
for g in win; do (node tools/music.js "$D" $g && ffmpeg -v error -y -i "$D/$g.wav" -c:a libmp3lame -q:a 5 "music/$g.mp3") & done; wait
# 話すゲームの曲は、声のじゃまをしないよう、ほかの曲（-20 LUFS）より小さい -24 LUFS にそろえる
for g in secret wolf; do (node tools/music.js "$D" $g; V=$(ffmpeg -hide_banner -i "$D/$g.wav" -af ebur128 -f null - 2>&1 | awk '/I:/{v=$2} END{print -24-v}'); ffmpeg -v error -y -i "$D/$g.wav" -af "volume=${V}dB" -ac 1 -c:a libmp3lame -q:a 5 "music/$g.mp3") & done; wait
