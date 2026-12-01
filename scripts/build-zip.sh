#!/usr/bin/env bash
# Build a ZIP that TRMNL can import (Private Plugins → "Import new"):
#
#   scripts/build-zip.sh nyt-top-stories    # → dist/nyt-top-stories.zip
#
# TRMNL wants a flat archive: settings.yml, an optional Serverless
# transform.{js,py,rb,php}, and the layout .liquid files, each under 100 KB.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
name="${1:-}"
if [ -z "$name" ] || [ ! -f "$root/plugins/$name/src/settings.yml" ]; then
  echo "usage: scripts/build-zip.sh <plugin>" >&2
  echo "plugins: $(ls "$root/plugins" | tr '\n' ' ')" >&2
  exit 1
fi

src="$root/plugins/$name/src"
files=()
for f in settings.yml transform.js transform.py transform.rb transform.php \
         full.liquid half_horizontal.liquid half_vertical.liquid quadrant.liquid shared.liquid; do
  if [ -f "$src/$f" ]; then files+=("$src/$f"); fi
done

too_big=$(find "${files[@]}" -size +100k)
if [ -n "$too_big" ]; then echo "over TRMNL's 100 KB limit: $too_big" >&2; exit 1; fi

mkdir -p "$root/dist"
out="$root/dist/$name.zip"
rm -f "$out"
zip -q -j "$out" "${files[@]}"
echo "$out"
for f in "${files[@]}"; do echo "  $(basename "$f")"; done
