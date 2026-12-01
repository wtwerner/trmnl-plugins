// Replay the picker over saved feeds: node scripts/replay-feeds.js feeds/*.xml
// (download some first with scripts/fetch-feeds.sh).
// Uses each feed's lastBuildDate as "now". Lines starting with ~ are analysis.
const fs = require("fs");
const { pick, parseFeed } = require("../src/transform.js");

for (const file of process.argv.slice(2)) {
  const xml = fs.readFileSync(file, "utf8");
  const built = Date.parse((xml.match(/<lastBuildDate>([^<]+)/) || [])[1]) || Date.now();
  const items = parseFeed(xml);
  const stories = pick(items, { now: built, debug: true, max: 99 });
  console.log(`\n=== ${file.split("/").pop()}  (${items.length} items, ${new Date(built).toISOString()})`);
  stories.forEach((s, i) => {
    console.log(`${i < 6 ? "*" : " "} [${s.section}${s.live ? " LIVE" : ""} ${s.age}] ${s.title}`);
    if (s.members.length > 1) s.members.forEach((m) => console.log(`        ${m}`));
  });
}
