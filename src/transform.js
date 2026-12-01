// NYT Top Stories for TRMNL: the biggest news stories, one line per story.
// Lives in the plugin's Serverless tab (Node 20); trmnlp runs it as src/transform.js.
//
// Ranking comes from NYT's own homepage order (the HomePage RSS feed is
// ordered by prominence). On top of that it:
//   - groups stories about the same event (shared distinctive words in the
//     headline and URL, backed up by NYT's topic tags) and keeps only the lead
//     news story,
//   - drops analysis and explainer pieces ("What X Means for Y", "Here's…"),
//   - drops non-news sections (opinion, arts, cooking, style, …) and old items.

const FEED = "https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml";
const MAX_STORIES = 6;
const MAX_AGE_HOURS = 36;
const FALLBACK_TZ = "America/New_York"; // used when TRMNL sends no user time zone

const SKIP_SECTIONS = new Set([
  "opinion", "arts", "style", "fashion", "dining", "food", "travel", "books",
  "magazine", "t-magazine", "well", "realestate", "crosswords", "games",
  "podcasts", "briefing", "theater", "movies", "television", "upshot",
  "learning", "smarter-living", "video", "wirecutter", "puzzles",
]);

const SECTION_LABELS = {
  us: "U.S.", politics: "Politics", world: "World", business: "Business",
  nyregion: "N.Y.", weather: "Weather", climate: "Climate", science: "Science",
  health: "Health", technology: "Tech", sports: "Sports", athletic: "Sports",
  obituaries: "Obituary", education: "Education",
};

// Titles that read as analysis, explainers or follow-ups rather than news.
const ANALYSIS_PATTERNS = [
  /^(what|why|how|who|where)\b/i,
  /\bhere[’']s\b/i,
  /\bmeans? for\b|\bwhat (it|this|that) means\b/i,
  /\?\s*$/,
  /\b(takeaways|explained|analysis|what to know|what we know|key moments)\b/i,
];

// Tags so broad they say nothing about which event a story is about.
const GENERIC_TAGS = new Set([
  "united states politics and government", "politics and government",
  "united states international relations", "international relations",
  "united states", "trump, donald j", "news and news media",
  "united states economy", "economic conditions and trends",
]);
const TAG_WEIGHT = { des: 1, nyt_per: 1.5, nyt_org: 1.5, nyt_ttl: 1.5, nyt_geo: 0.5 };

// Words that show up across unrelated stories, so sharing them proves nothing.
// Compared on their first 5 letters, like everything else in wordStems().
const COMMON_WORDS = new Set(
  ("the and for with from that this what when where who why how its into over " +
   "after about amid says said will more than are was were has have had not " +
   "but you your our their his her they them out off now could would just " +
   "live updates news latest today week year trump white house democrats " +
   "republicans senate congress president administration federal state states " +
   "officials supreme court city york new americans american people midterm " +
   "midterms election elections vote voters")
    .split(" ").map((w) => w.slice(0, 5))
);

// ---------- parsing ----------

function decode(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function tagText(block, tag) {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`));
  return m ? decode(m[1]) : "";
}

function parseFeed(xml) {
  return xml.split(/<item[\s>]/).slice(1).map((chunk) => {
    const block = chunk.split("</item>")[0];
    const tags = [];
    const re = /<category(?:\s+domain="([^"]*)")?[^>]*>([\s\S]*?)<\/category>/g;
    let m;
    while ((m = re.exec(block))) {
      tags.push({ kind: (m[1] || "").split("/").pop(), text: decode(m[2]) });
    }
    return {
      title: tagText(block, "title"),
      link: tagText(block, "link"),
      summary: tagText(block, "description"),
      published: Date.parse(tagText(block, "pubDate")) || null,
      tags,
    };
  });
}

// Fallback for when TRMNL has already turned the polled XML into a hash.
function itemsFromInput(input) {
  const raw = input && input.rss && input.rss.channel && input.rss.channel.item;
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const text = (v) => (v == null ? "" : typeof v === "object" ? String(v.__content__ || v["#text"] || "") : String(v));
  return list.map((it) => ({
    title: decode(text(it.title)),
    link: text(it.link).trim(),
    summary: decode(text(it.description)),
    published: Date.parse(text(it.pubDate)) || null,
    tags: [].concat(it.category || []).map((c) => ({
      kind: typeof c === "object" ? String(c.domain || "").split("/").pop() : "",
      text: decode(text(c)),
    })),
  }));
}

// ---------- classification ----------

function urlInfo(link) {
  let url;
  try { url = new URL(link); } catch { return null; }
  if (url.hostname !== "www.nytimes.com") return null; // cooking, games, wirecutter…
  const parts = url.pathname.split("/").filter(Boolean);
  const live = parts[0] === "live";
  if (live || parts[0] === "interactive") parts.shift();
  while (parts.length && /^\d+$/.test(parts[0])) parts.shift(); // date
  const section = parts[0] || "";
  const sub = parts.length > 2 ? parts[1] : "";
  const slug = (parts[parts.length - 1] || "").replace(/\.html$/, "");
  return { section, sub, slug, live };
}

function isAnalysis(item) {
  if (ANALYSIS_PATTERNS.some((re) => re.test(item.title))) return true;
  return item.tags.some((t) => /^content type:/i.test(t.text) || /news analysis/i.test(t.text));
}

function sectionLabel(info) {
  if (info.section === "us" && info.sub === "politics") return "Politics";
  return SECTION_LABELS[info.section] || info.section.replace(/^\w/, (c) => c.toUpperCase());
}

// ---------- same-story grouping ----------
// Two items are the same story when they share distinctive words in the
// headline/URL, backed up by NYT's topic tags. Tuned on saved homepage feeds
// (see test/snapshots.js): tags alone over-group recurring names like a
// company or "Midterm Elections", words alone miss "What to Know" companions.

function wordStems(item) {
  const text = `${item.title} ${item.info.slug.replace(/-/g, " ")}`.toLowerCase();
  const stems = new Set();
  for (let w of text.replace(/[’']s\b/g, "").split(/[^a-z0-9.]+/)) {
    w = w.replace(/\./g, "");
    if (w.length > 3 && !/^\d+$/.test(w)) {
      const stem = w.slice(0, 5);
      if (!COMMON_WORDS.has(stem)) stems.add(stem);
    }
  }
  return stems;
}

function tagWeights(item) {
  const tags = new Map();
  for (const t of item.tags) {
    const key = t.text.toLowerCase();
    if (t.text && !GENERIC_TAGS.has(key) && t.kind in TAG_WEIGHT) tags.set(key, TAG_WEIGHT[t.kind]);
  }
  return tags;
}

function features(item) {
  const tags = tagWeights(item);
  let total = 0;
  for (const w of tags.values()) total += w;
  return { words: wordStems(item), tags, total };
}

function sameStory(a, b) {
  let sharedWords = 0;
  for (const w of a.words) if (b.words.has(w)) sharedWords++;
  let shared = 0;
  for (const [key, w] of a.tags) if (b.tags.has(key)) shared += Math.min(w, b.tags.get(key));
  const overlap = shared / (Math.min(a.total, b.total) || 1);
  return sharedWords >= 2 || (sharedWords >= 1 && overlap >= 0.55) || (overlap >= 0.65 && shared >= 4);
}

function group(items) {
  const clusters = [];
  for (const item of items) {
    const home = clusters.find((c) => c.members.some((m) => sameStory(item.f, m.f)));
    if (home) home.members.push(item);
    else clusters.push({ members: [item] });
  }
  return clusters;
}

// ---------- output ----------

function age(ms, now) {
  const mins = Math.max(0, Math.round((now - ms) / 60000));
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  return hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

function pick(items, { now = Date.now(), max = MAX_STORIES, debug = false } = {}) {
  const candidates = items
    .map((item, rank) => ({ ...item, rank, info: urlInfo(item.link) }))
    .filter((it) => it.info && it.title && !SKIP_SECTIONS.has(it.info.section))
    .filter((it) => !it.published || now - it.published < MAX_AGE_HOURS * 3600e3)
    .map((it) => ({ ...it, analysis: isAnalysis(it), f: null }));
  candidates.forEach((it) => { it.f = features(it); });

  const clusters = group(candidates);
  const stories = [];
  for (const c of clusters) {
    const lead = c.members.find((m) => !m.analysis);
    if (!lead) continue; // only analysis about this story: skip it
    const newest = Math.max(...c.members.map((m) => m.published || 0));
    stories.push({
      title: lead.title,
      summary: lead.summary,
      section: sectionLabel(lead.info),
      live: c.members.some((m) => m.info.live),
      age: newest ? age(newest, now) : "",
      related: c.members.length - 1,
      ...(debug ? { members: c.members.map((m) => `${m.analysis ? "~" : " "}${m.rank} ${m.title}`) } : {}),
    });
    if (stories.length >= max) break;
  }
  return stories;
}

function clockTime(now, tz) {
  try {
    return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: FALLBACK_TZ }).format(now);
  }
}

async function run(input) {
  const now = Date.now();
  const tz = (input && input.trmnl && input.trmnl.user && input.trmnl.user.time_zone_iana) || FALLBACK_TZ;
  let items = [];
  let error = null;
  // TRMNL gives the script 5 seconds; leave time to fall back to the polled copy.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3500);
  try {
    const res = await fetch(FEED, { signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0 (TRMNL plugin)" } });
    if (!res.ok) throw new Error(`NYT feed returned ${res.status}`);
    items = parseFeed(await res.text());
  } catch (e) {
    error = String((e && e.message) || e);
  } finally {
    clearTimeout(timer);
  }
  if (!items.length) items = itemsFromInput(input); // the polled copy, if TRMNL parsed it
  const stories = pick(items, { now });
  return {
    stories,
    updated: clockTime(now, tz),
    error: stories.length ? null : error || "No stories in the NYT feed",
  };
}

if (typeof module !== "undefined") module.exports = { run, pick, parseFeed, itemsFromInput };
