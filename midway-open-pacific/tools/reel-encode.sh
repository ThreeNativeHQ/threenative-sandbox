#!/usr/bin/env bash
# Cut a captioned 1080p60 MP4 from capture-reel.mjs frame folders.
#   tools/reel-encode.sh <cuts.tsv> <out.mp4>
# cuts.tsv: one line per shot — frame-dir <TAB> first <TAB> last <TAB> slow-motion factor <TAB> caption
set -euo pipefail
cuts=$1 out=$2 fps=${REEL_FPS:-60}
font=$(fc-match -f '%{file}' "DejaVu Sans:bold")
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
n=0
while IFS=$'\t' read -r dir first last slow caption; do
  [ -z "$dir" ] && continue
  n=$((n + 1))
  printf '%s' "$caption" > "$tmp/caption-$n.txt"
  count=$((last - first + 1))
  # -nostdin: ffmpeg otherwise eats the rest of the cut list from this loop's stdin.
  ffmpeg -nostdin -loglevel error -y -framerate "$fps" -start_number "$first" -i "$dir/%04d.jpg" \
    -vf "trim=end_frame=${count},setpts=PTS-STARTPTS,setpts=${slow}*PTS,fps=$fps,drawtext=fontfile=$font:textfile=$tmp/caption-$n.txt:fontsize=46:fontcolor=white:borderw=3:bordercolor=black@0.7:x=60:y=h-150:alpha='if(lt(t,2.5),1,max(0,1-(t-2.5)*2))',fade=t=in:st=0:d=0.2" \
    -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p "$tmp/clip-$(printf %02d $n).mp4"
done < "$cuts"
for f in "$tmp"/clip-*.mp4; do echo "file '$f'"; done > "$tmp/list.txt"
ffmpeg -nostdin -loglevel error -y -f concat -safe 0 -i "$tmp/list.txt" -c copy -movflags +faststart "$out"
echo "$out"
