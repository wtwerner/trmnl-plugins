// Builds small RSS feeds shaped like NYT's HomePage feed, with invented stories,
// so the tests don't depend on (or redistribute) real NYT content.

const NOW = Date.parse("2026-01-15T18:00:00Z");

function hoursAgo(h) {
  return new Date(NOW - h * 3600e3).toUTCString();
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// story: { title, path, hours, summary?, tags?: [[kind, text], ...], host? }
function item({ title, path, hours = 1, summary = "Summary.", tags = [], host = "www.nytimes.com" }) {
  const categories = tags
    .map(([kind, text]) => `<category domain="http://www.nytimes.com/namespaces/keywords/${kind}">${esc(text)}</category>`)
    .join("\n      ");
  return `
    <item>
      <title>${esc(title)}</title>
      <link>https://${host}${path}</link>
      <description>${esc(summary)}</description>
      <pubDate>${hoursAgo(hours)}</pubDate>
      ${categories}
    </item>`;
}

function feed(stories) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>NYT &gt; Top Stories</title>
  <lastBuildDate>${new Date(NOW).toUTCString()}</lastBuildDate>
  ${stories.map(item).join("")}
</channel></rss>`;
}

module.exports = { NOW, feed };
