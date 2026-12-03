#!/bin/sh
# Run from the checkout root. The bell-tower reel is supplied by its own producer.
set -eu
C=tools/social/instagram/campaigns/1.5.0
OUT=output/instagram/1.5.0
MEM=src/jocs/games/memory/music.mp3
A=${LANE_AUDIO:-$OUT/audio}
mkdir -p "$OUT/clips2" "$OUT/seleccio"
film() { node "$C/capture.mjs" film "$C/clips/$1.mjs"; }
if [ "${1:-}" = --mux ]; then
  shift
else
  if [ "${1:-}" != --no-film ]; then
    MEMORY_LEVEL=1 MEMORY_NAME=m-window MEMORY_H=822 MEMORY_PAD='12vh 21vw' MEMORY_SECONDS=14 film memory-level
    MEMORY_LEVEL=1 MEMORY_NAME=m-bestiari MEMORY_SECONDS=17 film memory-level
    MEMORY_LEVEL=6 MEMORY_NAME=m-seguici MEMORY_SECONDS=17 MEMORY_PAD='30vh 3vw 10vh' film memory-level
    MEMORY_LEVEL=7 MEMORY_NAME=m-barreja MEMORY_SECONDS=19 MEMORY_PACE=.7 MEMORY_PAD='26vh 3vw 8vh' film memory-level
    MEMORY_SECONDS=6 MEMORY_PACE=.8 MEMORY_PAD='26vh 3vw 8vh' node "$C/capture.mjs" montage 3 2 5 4 0
    LANE_NAME=lane-nit LANE_M0=1000 LANE_SECONDS=20 film lane-run
    LANE_NAME=lane-current LANE_M0=800 LANE_SECONDS=42 film lane-run
    node "$C/capture.mjs" audio
  fi
  python3 tools/social/instagram/build.py --campaign 1.5.0
  node "$C/capture.mjs" export 6 1 2 3 4 5 7 8 9
  set --
fi

mux() {
  name=$1
  audio=$2
  start=$3
  duration=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT/$name.mp4")
  fade=$(awk -v d="$duration" 'BEGIN {print d-1}')
  ffmpeg -v error -y -i "$OUT/$name.mp4" -ss "$start" -i "$audio" -map 0:v -map 1:a -c:v copy \
    -af "loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=out:st=$fade:d=1" -ar 48000 -c:a aac -b:a 192k \
    -t "$duration" -movflags +faststart "$OUT/seleccio/$name.mp4"
}
if [ "$#" = 0 ]; then
  ffmpeg -v error -y -i "$OUT/lane-campanar.mp4" -map 0:v -map 0:a -c copy -movflags +faststart "$OUT/seleccio/lane-campanar.mp4"
  set -- memory-anunci-b memory-story-2 memory-story-3 memory-reel-1 memory-reel-2 \
         lane-anunci-nit lane-story-2 lane-story-3 lane-reel-1
fi
for name do
  case "$name" in
    memory-anunci-b|memory-reel-1) mux "$name" "$MEM" 0 ;;
    memory-story-2|memory-reel-2) mux "$name" "$MEM" 26 ;;
    memory-story-3) mux "$name" "$MEM" 52 ;;
    lane-anunci-nit) mux "$name" "$A/aligot.flac" 7.3 ;;
    lane-story-2) mux "$name" "$A/bequetero.flac" 19.3 ;;
    lane-story-3) mux "$name" "$A/aligot.flac" 35.8 ;;
    lane-reel-1) mux "$name" "$A/bequetero.flac" 40 ;;
    *) echo "Unknown piece: $name" >&2; exit 1 ;;
  esac
done
