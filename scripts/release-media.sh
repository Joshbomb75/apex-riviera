#!/usr/bin/env bash
# Render native game sources. All media is optional for offline play.
set -euo pipefail
mkdir -p dist/extras
export CHROME="${CHROME:-$(command -v google-chrome || command -v chromium)}"
case "${1:-}" in
  music)
    node scripts/export-music.mjs dist/wav 5 6 7 8
    for track in dist/wav/*.wav; do
      name=$(basename "$track" .wav)
      title=${name#*-}
      ffmpeg -nostdin -loglevel error -y -i "$track" -c:a libmp3lame -b:a 320k \
        -metadata "title=${title//-/ }" -metadata "artist=APEX Riviera" \
        -metadata "album=APEX Riviera - Engineering and Atmosphere" \
        -metadata "track=${name%%-*}" "dist/extras/$name.mp3"
      ffmpeg -nostdin -loglevel error -xerror -i "dist/extras/$name.mp3" -f null -
    done
    ;;
  photos)
    export WIDTH=1440 PROFILE=8
    shots=$(mktemp -d)
    trap 'rm -rf -- "$shots"' EXIT
    SHOTS="$shots" DRY_ONLY=1 node tests/render.mjs
    cp "$shots/apex04-sunny.jpg" dist/extras/Cockpit.jpg
    cp "$shots/apex04-sunbend.jpg" dist/extras/Turn-in.jpg
    MATCH='^(cockpit|burn)$' SHOTS=dist/space node tests/orbit-views.mjs
    cp dist/space/cockpit.jpg dist/extras/Earthrise.jpg
    cp dist/space/burn.jpg dist/extras/Thrusters.jpg
    MATCH='^(cockpit|side)$' SHOTS=dist/polar node tests/dive-views.mjs
    cp dist/polar/cockpit.jpg dist/extras/Borealis.jpg
    cp dist/polar/side.jpg dist/extras/Canopy.jpg
    for shot in dist/extras/*.jpg; do
      ffmpeg -nostdin -v error -xerror -i "$shot" -f null -
    done
    ;;
  *) echo 'Specify music or photos' >&2; exit 2;;
esac
