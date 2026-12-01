const test = require("node:test");
const assert = require("node:assert/strict");
const { run, pick, parseFeed, itemsFromInput } = require("../src/transform.js");
const { NOW, feed } = require("./fixture.js");

const titles = (stories) => stories.map((s) => s.title);
const pickFrom = (stories, opts = {}) => pick(parseFeed(feed(stories)), { now: NOW, ...opts });

const storm = [
  ["des", "Floods"], ["des", "Weather"], ["des", "Storms"],
  ["nyt_geo", "Riverton (Ore)"], ["nyt_geo", "Oregon"],
];

test("groups pieces about the same event under the lead news story", () => {
  const stories = pickFrom([
    { title: "Riverton Storm Forces Evacuations as Floodwaters Rise", path: "/2026/01/15/us/riverton-storm-flooding-evacuations.html", tags: storm, hours: 1 },
    { title: "Why Riverton Floods So Often", path: "/2026/01/15/climate/riverton-flooding-history.html", tags: storm, hours: 2 },
    { title: "Riverton Storm Closes Schools and Highways", path: "/2026/01/15/us/riverton-storm-schools-highways.html", tags: storm, hours: 3 },
    { title: "Senate Passes Rail Safety Bill", path: "/2026/01/15/us/politics/rail-safety-bill-senate.html", hours: 4 },
  ]);
  assert.deepEqual(titles(stories), [
    "Riverton Storm Forces Evacuations as Floodwaters Rise",
    "Senate Passes Rail Safety Bill",
  ]);
  assert.equal(stories[0].related, 2);
  assert.equal(stories[0].age, "1h"); // newest piece in the group
});

test("an analysis piece never leads, even when NYT ranks it first", () => {
  const stories = pickFrom([
    { title: "What the Riverton Storm Means for the West Coast", path: "/2026/01/15/us/riverton-storm-west-coast.html", tags: storm },
    { title: "Riverton Storm Forces Evacuations", path: "/2026/01/15/us/riverton-storm-evacuations.html", tags: storm },
  ]);
  assert.deepEqual(titles(stories), ["Riverton Storm Forces Evacuations"]);
});

test("drops analysis that has no news story to sit under", () => {
  const stories = pickFrom([
    { title: "Here's What the Budget Fight Is Really About", path: "/2026/01/15/us/politics/budget-fight.html" },
    { title: "Who Is the New Fed Chair?", path: "/2026/01/15/business/fed-chair-profile.html" },
    { title: "Key Moments From the Debate", path: "/2026/01/15/us/politics/debate-key-moments.html" },
    { title: "Court Blocks Port Expansion", path: "/2026/01/15/us/port-expansion-ruling.html" },
  ]);
  assert.deepEqual(titles(stories), ["Court Blocks Port Expansion"]);
});

test("does not merge different stories that share a recurring company and topic", () => {
  // Real-world case: a CEO scandal and a different company's IPO, both tagged
  // with the same chipmaker. Each story carries many tags of its own.
  const shared = [["nyt_org", "Zentrix Corporation"], ["des", "Artificial Intelligence"]];
  const stories = pickFrom([
    {
      title: "Zentrix Chief Faces Inquiry Over Export Deal",
      path: "/2026/01/15/business/zentrix-export-inquiry.html",
      tags: [...shared, ["des", "Export Controls"], ["des", "Espionage and Intelligence Services"],
        ["nyt_per", "Okafor, Lena"], ["nyt_geo", "China"], ["des", "Ethics and Official Misconduct"],
        ["nyt_org", "Commerce Department"]],
    },
    {
      title: "Startup Valued at $40 Billion in Public Offering Backed by Zentrix",
      path: "/2026/01/15/technology/startup-ipo-zentrix.html",
      tags: [...shared, ["des", "Initial Public Offerings"], ["des", "Venture Capital"],
        ["des", "Stocks and Bonds"], ["nyt_org", "Nasdaq Stock Market"], ["nyt_per", "Brandt, Theo"],
        ["des", "Start-ups"]],
    },
  ]);
  assert.equal(stories.length, 2);
});

test("skips non-news sections and other NYT sites", () => {
  const stories = pickFrom([
    { title: "The Case for a Four-Day Week", path: "/2026/01/15/opinion/four-day-week.html" },
    { title: "A Gallery Reopens", path: "/2026/01/15/arts/design/gallery-reopens.html" },
    { title: "Our Best Soup Recipes", path: "/article/soup-recipes", host: "cooking.nytimes.com" },
    { title: "Mayor Announces Transit Plan", path: "/2026/01/15/nyregion/transit-plan.html" },
  ]);
  assert.deepEqual(titles(stories), ["Mayor Announces Transit Plan"]);
  assert.equal(stories[0].section, "N.Y.");
});

test("drops stories older than 36 hours", () => {
  const stories = pickFrom([
    { title: "Old Story", path: "/2026/01/13/world/old-story.html", hours: 40 },
    { title: "New Story", path: "/2026/01/15/world/new-story.html", hours: 2 },
  ]);
  assert.deepEqual(titles(stories), ["New Story"]);
});

test("marks live coverage and labels politics", () => {
  const [live, politics] = pickFrom([
    { title: "Earthquake Strikes Coastal City", path: "/live/2026/01/15/world/earthquake-coast" },
    { title: "Governor Signs Budget", path: "/2026/01/15/us/politics/governor-budget.html" },
  ]);
  assert.equal(live.live, true);
  assert.equal(live.section, "World");
  assert.equal(politics.live, false);
  assert.equal(politics.section, "Politics");
});

test("caps the list at the requested size", () => {
  const words = ["Bridge", "Harbor", "Glacier", "Orchard", "Lantern", "Meadow", "Canyon", "Quarry", "Summit", "Tunnel"];
  const many = words.map((w) => ({ title: `${w} Opens`, path: `/2026/01/15/us/${w.toLowerCase()}.html` }));
  assert.equal(pickFrom(many).length, 6);
  assert.equal(pickFrom(many, { max: 3 }).length, 3);
});

test("parseFeed decodes entities, CDATA and smart quotes", () => {
  const xml = feed([{ title: "Smith & Jones Settle", path: "/2026/01/15/business/settle.html" }])
    .replace("<description>Summary.</description>", "<description><![CDATA[It’s <b>done</b> &amp; dusted]]></description>");
  const [item] = parseFeed(xml);
  assert.equal(item.title, "Smith & Jones Settle");
  assert.equal(item.summary, "It’s done & dusted");
});

test("itemsFromInput reads a feed TRMNL has already parsed", () => {
  const items = itemsFromInput({
    rss: { channel: { item: [
      { title: "Bridge Reopens", link: "https://www.nytimes.com/2026/01/15/us/bridge.html", description: "x", pubDate: new Date(NOW).toUTCString(), category: [{ domain: "http://www.nytimes.com/namespaces/keywords/des", __content__: "Bridges" }] },
    ] } },
  });
  assert.equal(items[0].title, "Bridge Reopens");
  assert.deepEqual(items[0].tags, [{ kind: "des", text: "Bridges" }]);
});

test("run reports an error instead of throwing when the feed is unreachable", async (t) => {
  t.mock.method(globalThis, "fetch", async () => { throw new Error("network down"); });
  const out = await run({ trmnl: { user: { time_zone_iana: "America/Denver" } } });
  assert.deepEqual(out.stories, []);
  assert.equal(out.error, "network down");
  assert.match(out.updated, /^\d{1,2}:\d{2} [AP]M$/);
});

test("run returns ranked stories from the fetched feed", async (t) => {
  const xml = feed([{ title: "Bridge Reopens", path: "/2026/01/15/us/bridge.html" }])
    .replace(/<pubDate>[^<]*/, `<pubDate>${new Date().toUTCString()}`); // run() uses the real clock
  t.mock.method(globalThis, "fetch", async () => new Response(xml));
  const out = await run({});
  assert.deepEqual(titles(out.stories), ["Bridge Reopens"]);
  assert.equal(out.error, null);
});
