#!/bin/bash
# usage: sheet.sh dir out.png cols  -> kontakt varag'i
d=$1; out=$2; cols=${3:-3}; n=$(ls $d/f*.png | wc -l); rows=$(( (n + cols - 1) / cols ))
/Users/zzz/Desktop/BMG-promo/bin/ffmpeg -y -loglevel error -pattern_type glob -i "$d/f*.png" -vf "scale=800:-1,tile=${cols}x${rows}" -frames:v 1 $out
