/* Run against a staging copy of web. No browser, network or server required. */
const fs = require("node:fs");
const path = require("node:path");
const cards = require("../web/modules/cards.js");
const story = require("../web/modules/story.js");
const { createCanvas, loadImage } = require("@napi-rs/canvas");

const dest = process.argv[2];
if (!dest || !process.argv[3]) throw Error("Usage: node scripts/build-previews.cjs STAGING_DIRECTORY PUBLIC_BASE_URL");
const web = path.resolve(__dirname, "../web");
const output = path.resolve(dest);
if (output === web || output.startsWith(web + path.sep)) throw Error("Choose a staging folder outside web");
const base = new URL(process.argv[3].replace(/\/+$/, "") + "/");
if (!["https:", "http:"].includes(base.protocol) || base.search || base.hash || base.username || base.password) {
  throw Error("Expected an HTTP(S) base URL without credentials, query or fragment");
}
const read = file => JSON.parse(fs.readFileSync(path.join(web, "data", file), "utf8"));
const gaps = read("gaps.json");
// Validate dated role links before deploying the atlas.
require("../web/modules/responsibility.js").build(gaps);
const readings = read("readings.json");
const stations = new Map(read("stations.json").map(s => [s.id, s]));
const unique = new Map();
for (const row of readings) {
  const item = cards.station(stations.get(row.station_id), row);
  if (!item) continue;
  const key = item.id + "/" + item.date;
  if (unique.has(key)) throw Error("Multiple usable readings for " + key);
  unique.set(key, item);
}
const items = [...gaps.drains.map(d => cards.drain(d, gaps)), ...unique.values()];
for (const month of new Set([...unique.values()].map(item => item.date))) {
  for (let i = 0; i < story.count; i++) items.push(cards.chapter(i, month, readings));
}
const esc = value => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
function preview(info) {
  const file = new URL("share/" + info.slug, base).href;
  const page = new URL("share/" + info.pageSlug, base).href;
  const target = new URL("index.html" + info.hash, base).href;
  const name = info.title + " · Naditantra";
  return `<!doctype html>
<html lang="${info.lang}"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(name)}</title>
<link rel="icon" href="../../favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" href="../../favicon.svg?v=naditantra" type="image/svg+xml">
<meta name="description" content="${esc(info.summary)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Naditantra">
<meta property="og:locale" content="${info.lang === "hi" ? "hi_IN" : "en_IN"}">
<meta property="og:url" content="${esc(page)}.html">
<meta property="og:title" content="${esc(name)}">
<meta property="og:description" content="${esc(info.summary)}">
<meta property="og:image" content="${esc(file)}.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(info.title + " · " + info.summary)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(file)}.png">
</head><body>
<a id="atlas" href="${esc(target)}">${esc(info.action)} · ${esc(info.title)}</a>
<p>${esc(info.summary)}</p>
<script>location.replace(document.getElementById("atlas").href)</script>
</body></html>`;
}

fs.mkdirSync(output, { recursive: true });
if (fs.readdirSync(output).length) throw Error("Choose an empty staging directory");
fs.cpSync(web, output, { recursive: true });
const index = path.join(output, "index.html");
fs.writeFileSync(index, fs.readFileSync(index, "utf8").replace("</head>",
  '<meta name="naditantra-share-base" content="' + esc(base.href) + '">\n</head>'));
async function buildCards() {
  const logo = await loadImage(path.join(web, "naditantra.svg"));
  const canvas = createCanvas(1200, 630);
  for (const lang of ["en", "hi"]) {
    fs.mkdirSync(path.join(output, "share", lang), { recursive: true });
    for (const item of items) {
      const info = cards.describe(item, lang);
      if (!/^(en|hi)\/[a-z0-9_-]+$/.test(info.slug)) throw Error("Invalid preview slug");
      const file = path.join(output, "share", info.slug);
      fs.writeFileSync(path.join(output, "share", info.pageSlug + ".html"), preview(info), { flag: "wx" });
      fs.writeFileSync(file + ".png", cards.draw(canvas, info, logo).toBuffer("image/png"));
    }
  }
  console.log("Built " + items.length * 2 + " previews for " + base.href);
}
buildCards().catch(error => { console.error(error); process.exitCode = 1; });
