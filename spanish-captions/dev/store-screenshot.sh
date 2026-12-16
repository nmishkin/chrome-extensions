#!/bin/bash
# Makes a 1280x800 Chrome Web Store screenshot: a headline over a frame of
# the player with the popup open.
#
#   dev/store-screenshot.sh <player-frame.png> <out.png> ["headline"]
#
# Take the player frame yourself (e.g. a screenshot of just the video player
# with a word's popup showing), on a video you're happy to feature publicly.
# Needs ImageMagick (brew install imagemagick).
set -euo pipefail
in=$1 out=$2
headline=${3:-Click a word in Spanish captions to see it in English}
magick -size 1280x800 xc:'#F2F4F9' \
  \( "$in" -resize 1160x652 \) -gravity north -geometry +0+112 -composite \
  -font /System/Library/Fonts/Helvetica.ttc -fill '#172038' -pointsize 40 \
  -gravity north -annotate +0+28 "$headline" \
  -depth 8 "$out"
