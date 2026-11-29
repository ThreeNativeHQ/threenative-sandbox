#!/usr/bin/env bash
# Before/after sheet from two capture-look.mjs folders: one row per pose, labels burned in large.
#   tools/look-sheet.sh <before-dir> <after-dir> <out.png> [before-label] [after-label]
set -euo pipefail
before=$1 after=$2 out=$3 bl=${4:-BEFORE} al=${5:-AFTER}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
rows=()
for pose in sea-sun-300m sea-away-120m sea-low-12m deck-45m fleet-1500m; do
  for side in before after; do
    dir=$before label=$bl
    [ "$side" = after ] && dir=$after label=$al
    magick "$dir/$pose.png" -resize 960x540 -gravity northwest -fill '#0008' -draw 'rectangle 0,0 520,64' \
      -fill white -pointsize 40 -annotate +14+10 "$label  $pose" "$tmp/$pose-$side.png"
  done
  magick "$tmp/$pose-before.png" "$tmp/$pose-after.png" +append "$tmp/row-$pose.png"
  rows+=("$tmp/row-$pose.png")
done
magick "${rows[@]}" -append "$out"
echo "$out"
