# NYT Top Stories for TRMNL

A [TRMNL](https://trmnl.com) private plugin that shows the biggest New York Times stories, one line per news event.

The stock RSS plugin shows NYT's homepage feed as-is, which on a busy news day means the same storm three times, an explainer about it, and a cookie recipe. This plugin keeps the order NYT gives the homepage but:

- **merges coverage of the same event** and shows only the lead news story,
- **drops analysis and explainers** ("What X Means for Y", "Here's What Happened…", "Who Is…?", "What to Know", "Key Moments"),
- **drops non-news** (opinion, arts, style, cooking, games, Wirecutter and similar) and anything older than 36 hours,
- **marks live coverage** with `LIVE:`.

Everything runs on TRMNL in the plugin's Serverless tab, so there's no server to host and no API key.

## Install

You need private plugins enabled on your TRMNL account (the Developer add-on or a BYOD license).

1. From the repo root, build the ZIP: `scripts/build-zip.sh nyt-top-stories` (it lands in `dist/`).
2. In TRMNL, go to [Plugins → Private Plugin](https://trmnl.com/plugin_settings?keyname=private_plugin), click **Import new** and pick the ZIP. That sets up the polling URL, the 15-minute refresh, the Serverless script and all four layouts.
3. Check the preview, then add the plugin to a playlist or mashup. The import also adds it to your playlist on its own, so remove it there if you only want it in a mashup.

To set it up by hand instead: create a private plugin with **Strategy** Polling and **Polling URL** `https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml`. Paste [`src/transform.js`](src/transform.js) into the **Serverless** tab (Node), and paste each `src/*.liquid` file into the layout tab with the same name.

If the screen says "No stories right now" or shows an error, turn on **Debug Logs** for the plugin to see what the script ran into.

## What each layout shows

| Layout | Stories | Per story |
|---|---|---|
| Quadrant | up to 4 | headline (lead story larger) |
| Half vertical | up to 6 | headline, section and age |
| Half horizontal | up to 4 | one-line headline, section and age |
| Full | up to 6 | headline, summary, section and age |

Stories that don't fit are hidden whole rather than cut off mid-line.

## How it works

The Serverless script ([`src/transform.js`](src/transform.js)) runs on every refresh:

1. **Fetch** NYT's homepage RSS feed. If that fails, it falls back to the copy TRMNL just polled.
2. **Filter** out non-news sections, other NYT sites (Cooking, Games, Wirecutter) and stale items.
3. **Group** items about the same event. Two items count as the same story when:
   - their headlines and URLs share at least two distinctive words, or
   - they share one such word and most of their NYT topic tags, or
   - they share nearly all their topic tags.

   Words that turn up across unrelated stories ("Trump", "Supreme Court", "election") don't count, and neither do broad tags like "Politics and Government". Tags alone aren't enough because a company or person that's in the news for weeks gets tagged on every story about it, related or not.
4. **Pick** the highest-ranked item in each group that isn't analysis. Groups with nothing but analysis are dropped.
5. **Return** the top stories to the Liquid templates as `stories` (each with `title`, `summary`, `section`, `age`, `live` and `related`), plus `updated` (the refresh time in your TRMNL time zone) and `error`.

These are heuristics, so they'll sometimes merge two stories that should stay separate or miss a duplicate. They were tuned against a few weeks of real homepage feeds.

## Configuration

The settings are constants at the top of [`src/transform.js`](src/transform.js):

| Constant | Default | What it does |
|---|---|---|
| `MAX_STORIES` | 6 | Most stories returned (each layout shows what fits) |
| `MAX_AGE_HOURS` | 36 | Older items are dropped |
| `SKIP_SECTIONS` | opinion, arts, style, … | URL sections to leave out |
| `ANALYSIS_PATTERNS` | | Headline patterns treated as analysis |
| `COMMON_WORDS` | | Words that don't count as evidence two stories match |
| `GENERIC_TAGS` | | NYT tags too broad to count |

After editing, paste the file into the plugin's Serverless tab again. (Importing the ZIP again would create a second plugin rather than update this one.)

## Development

From the repo root, `npm test` runs these tests along with every other plugin's. They use small made-up feeds ([`test/fixture.js`](test/fixture.js)), so they don't depend on the news.

To see how a change to the grouping rules plays out on real feeds, download some and replay them (from this folder):

```sh
scripts/fetch-feeds.sh 20260105 20260112 20260119   # current feed + archived copies from the Wayback Machine
node scripts/replay-feeds.js feeds/*.xml
```

`*` marks the stories that would show. The indented lines under a story are the items grouped with it, and `~` marks items treated as analysis. The feeds land in `feeds/`, which is gitignored because they're NYT's content.

## Not affiliated

This is an unofficial project, not affiliated with or endorsed by The New York Times or TRMNL. It reads NYT's public RSS feed and shows headlines that link back to NYT's own coverage. Use of the feed is subject to [NYT's RSS terms](https://www.nytimes.com/rss).

## License

[MIT](../../LICENSE)
