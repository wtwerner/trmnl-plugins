#!/usr/bin/env bash
# Download copies of NYT's homepage feed into feeds/ (gitignored) for
# scripts/replay-feeds.js: the current feed, plus archived copies from the
# Wayback Machine for each date given (YYYYMMDD).
#
#   scripts/fetch-feeds.sh 20260105 20260112 20260119
#
# The feeds are NYT content, so keep them local; don't commit them.
set -euo pipefail

FEED="rss.nytimes.com/services/xml/rss/nyt/HomePage.xml"
OUT="$(cd "$(dirname "$0")/.." && pwd)/feeds"
mkdir -p "$OUT"

save() { # url, file
  curl -sSL -m 30 --compressed -o "$2.tmp" "$1"
  if file "$2.tmp" | grep -q gzip; then gunzip -c "$2.tmp" > "$2"; rm "$2.tmp"; else mv "$2.tmp" "$2"; fi
  echo "$(basename "$2"): $(grep -c '<item>' "$2" || true) items"
}

save "https://$FEED" "$OUT/live-$(date -u +%Y%m%d%H%M%S).xml"

for day in "$@"; do
  ts=$(curl -sS -m 20 "https://archive.org/wayback/available?url=$FEED&timestamp=${day}18" |
    grep -o '"timestamp": *"[0-9]*"' | head -1 | grep -o '[0-9]\{14\}' || true)
  if [ -z "$ts" ]; then echo "$day: no archived copy"; continue; fi
  save "https://web.archive.org/web/${ts}id_/https://$FEED" "$OUT/snap-$ts.xml"
done
