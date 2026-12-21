const test = require("node:test");
const assert = require("node:assert/strict");
const { oxygen, verdict, audit, sensorDate } = require("../web/modules/assessment.js");
const { comparison } = require("../web/modules/citizen.js");
const { records, groups } = require("../web/modules/progress.js");
const postToInbox = require("../web/modules/inbox.js");
const readings = require("../web/data/readings.json");
const gaps = require("../data/curated/gaps.json");
const sensors = require("../web/data/automatic_readings.json");

test("preserves reported oxygen, low numeric readings and detection limits", () => {
  for (const r of readings) {
    const { badge, detail } = verdict(r);
    assert.doesNotMatch(badge, /dead|0 oxygen|within bathing limit/i);
    if (r.flags?.do === "NIL") assert.equal(oxygen(r), "NIL");
    else if (r.flags?.do === "BDL") assert.match(detail, /below detection limit/i);
    else if (r.do != null) assert.ok(detail.includes(r.do + " mg/L"));
  }
  assert.equal(oxygen({ do: 0.4 }), "0.4 mg/L");
  assert.equal(oxygen({ do: 0.3, flags: { do: "BDL" } }), "<0.3 mg/L");
  assert.equal(oxygen({ flags: { do: "BDL" } }), "Below detection");
});

test("assesses all four indicators and avoids reassuring verdicts on missing data", () => {
  const clean = { bod: 3, do: 5, fc: 2500, ph: 6.5 };
  assert.equal(verdict(clean).cls, "ok");
  for (const change of [{ ph: 8.6 }, { do: 4.9 }, { fc: 2501 }, { bod: 3.1 }, { ph: null }, { verification: "needs-review" }]) {
    assert.notEqual(verdict({ ...clean, ...change }).cls, "ok");
  }
  const palla = readings.find(r => r.station_id === "palla" && r.month === "2026-03");
  assert.match(verdict(palla).badge, /Low oxygen.*High bacteria/);
  assert.equal(verdict(null).cls, "ph");
});

test("counts units independently of report pages and excludes unsampled sites", () => {
  const a = audit(gaps);
  assert.equal(a.units, gaps.stps.length);
  assert.equal(a.sampled + a.rehab, a.units);
  assert.ok(gaps.drains.filter(d => d.status === "no_flow").every(d => d.compliant === null));
  if (gaps.report_month === "2026-09") {
    assert.deepEqual([a.units, a.sampled, a.failed, a.rehab], [21, 19, 7, 2]);
    assert.deepEqual([a.drains_total, a.drains_no_flow, a.drains_exceeding_bod], [22, 7, 15]);
  }
});

test("each drain has one published project record with page references", () => {
  assert.deepEqual(require("../web/data/gaps.json"), gaps);
  const report = gaps.progress;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/;
  assert.ok(report.source_title);
  for (const source of [report, report.previous_owner_report]) {
    assert.match(source.report_month, month);
    assert.match(source.source_url, /^https:\/\/.+\.pdf$/);
  }
  assert.ok(report.previous_owner_report.report_month < report.report_month);
  const known = new Set(gaps.drains.map(d => d.id));
  assert.equal(known.size, gaps.drains.length);
  const seen = new Set();
  for (const project of report.projects) {
    assert.ok(project.status && project.text && project.question);
    assert.ok(project.owner === null || project.owner?.trim());
    assert.ok(Object.hasOwn(groups, project.group) && project.group !== "missing");
    assert.ok(project.drains.length && project.pages.length);
    for (const page of project.pages) {
      assert.ok(Number.isInteger(page) && page > 0);
      if (report.report_month === "2026-08") assert.ok([4, 23, 24, 25, 26, 27].includes(page));
    }
    if (project.related) assert.ok(known.has(project.related) && !project.drains.includes(project.related));
    for (const target of project.targets || []) {
      assert.match(target.month, month);
      assert.ok(target.work);
      if (target.tentative != null) assert.equal(typeof target.tentative, "boolean");
    }
    for (const id of project.drains) {
      assert.ok(known.has(id) && !seen.has(id), id);
      seen.add(id);
    }
  }
  assert.deepEqual(seen, known);
});

test("August snapshot keeps prior owners and uncertain assignments separate", () => {
  if (gaps.progress.report_month !== "2026-08") return;
  const rows = records(gaps);
  const previous = rows.filter(r => r.project.previous_owner_page);
  assert.equal(rows.filter(r => r.project.owner && !r.project.previous_owner_page).length, 17);
  assert.deepEqual(Object.fromEntries(previous.map(r => [r.drain.id, r.project.previous_owner_page])),
    { sen_nursing_home_drain: 23, jaitpur_drain: 24, shahdara_drain: 26 });
  assert.deepEqual(rows.filter(r => !r.project.owner).map(r => r.drain.id), ["drain_no_12a", "rme_rd_180"]);
  assert.equal(rows.find(r => r.drain.id === "shahdara_drain").project.targets[0].tentative, true);
  assert.deepEqual(Object.keys(groups).map(key => rows.filter(r => r.group === key).length), [11, 2, 5, 2, 2, 0]);
  if (gaps.sampling_date === "2026-09-07") {
    assert.deepEqual(rows.filter(r => r.review).map(r => r.drain.id).sort(),
      ["barapulla_drain", "drain_no_14", "maharani_bagh_drain", "sonia_vihar_drain"]);
    assert.equal(rows.filter(r => r.group === "tapped" && r.drain.status === "no_flow").length, 7);
  }
});

test("follow-up requires a tapped drain, observed flow and BOD strictly above the limit", () => {
  const drain = { id: "sample", status: "flowing", bod: 31 };
  const sample = (change, group = "tapped") => records({
    drains: [{ ...drain, ...change }], standards: { drain_bod_mg_l: 30 },
    progress: group ? { projects: [{ drains: ["sample"], group }] } : undefined,
  })[0];
  assert.ok(sample({}).review);
  assert.equal(sample({ bod: 30 }).review, false);
  assert.equal(sample({ bod: null }).sampled, false);
  assert.equal(sample({ status: "no_flow" }).above, false);
  assert.equal(sample({}, "partial").review, false);
  assert.equal(sample({}, "unknown").group, "missing");
  assert.equal(sample({}, null).group, "missing");
});

test("citizen comparisons use the selected benchmark and never infer missing readings", () => {
  assert.equal(comparison(2, 3).label, "Within limit");
  assert.equal(comparison(3, 3).label, "Within limit");
  assert.equal(comparison(30, 3).label, "10× limit");
  assert.equal(comparison(30, 30, "drain").label, "Within limit");
  assert.equal(comparison(18, 3).label, "6× limit");
  assert.match(comparison(125, 30, "drain").sentence, /4\.2 times the drain limit/);
  assert.equal(comparison(3.01, 3).label, "Above limit");
  for (const value of [null, undefined, NaN, "NIL"]) {
    assert.equal(comparison(value, 3).label, "No sample");
  }
  assert.equal(comparison(30, 0).label, "No sample");
});

test("sensor snapshots use the most recent measurement, independent of the build date", () => {
  assert.equal(sensorDate([]), null);
  assert.equal(sensorDate([{ ts: "missing" }]), null);
  assert.equal(sensorDate(sensors), sensors.map(r => r.ts).sort().at(-1).slice(0, 10));
});

test("only a matching successful inbox receipt confirms delivery", async t => {
  const payload = { id: "sub-test" };
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, id: payload.id }));
  assert.equal(await postToInbox("/inbox", payload), payload.id);
  for (const response of [
    new Response(""), new Response("<html>sign in</html>"), new Response(null, { status: 503 }),
    Response.json({ ok: false, id: payload.id }), Response.json({ ok: true }),
    Response.json({ ok: true, id: "other" }),
  ]) {
    mock.mock.mockImplementation(async () => response);
    await assert.rejects(postToInbox("/inbox", payload));
  }
});

const cards = require("../web/modules/cards.js");
const story = require("../web/modules/story.js");
const stations = require("../web/data/stations.json");
const publicGaps = require("../web/data/gaps.json");

test("sharing distinguishes a single BOD benchmark from overall water quality", () => {
  const drain = publicGaps.drains.find(d => d.status === "flowing");
  const drainInfo = (status, bod) => cards.describe(cards.drain({ ...drain, status, bod }, publicGaps), "en");
  const drainResult = drainInfo("flowing", 30);
  assert.equal(drainResult.headline, "Within limit");
  assert.equal(drainResult.pageSlug, "en/drain-" + drain.id);
  assert.ok(drainResult.slug.endsWith(publicGaps.sampling_date));
  assert.equal(drainInfo("flowing", 30.1).headline, "Above limit");
  assert.equal(drainInfo("flowing", 125).headline, "4.2×");
  assert.equal(drainInfo("no_flow", 0).headline, "No flow");
  assert.equal(drainInfo("flowing", null).headline, "No reading");
  const site = stations.find(s => s.id === "isbt");
  const row = readings.find(r => r.station_id === site.id && r.month === "2026-09");
  const info = cards.describe(cards.station(site, row), "en");
  assert.equal(info.headline, "10×");
  assert.match(info.summary, /River benchmark 3 mg\/L/);
  assert.equal(cards.station(site, { ...row, verification: "needs-review" }), null);
  assert.equal(cards.station(site, { ...row, station_id: "palla" }), null);
  assert.equal(cards.station(site, { ...row, flags: { bod: "BDL" } }).bod, null);
});

test("English and Hindi previews cover the public records and use distinct URLs", () => {
  const seen = new Set();
  const items = publicGaps.drains.map(d => cards.drain(d, publicGaps));
  for (const r of readings) {
    const item = cards.station(stations.find(s => s.id === r.station_id), r);
    if (item) items.push(item);
  }
  for (const item of items) {
    for (const lang of ["en", "hi"]) {
      const info = cards.describe(item, lang);
      assert.match(info.url, /^https?:\/\//);
      assert.ok(info.summary.includes(info.date));
      if (lang === "hi") assert.match(info.title, /[\u0900-\u097F]/);
      assert.ok(!seen.has(info.slug));
      seen.add(info.slug);
      const params = new URLSearchParams(info.hash.slice(1));
      assert.equal(params.get(item.type), item.id);
      if (item.type === "station") assert.equal(params.get("month"), item.date);
      assert.equal(params.get("lang"), lang);
    }
  }
});

test("chapter cards use the exact month, captions and location in the link", () => {
  for (const lang of ["en", "hi"]) {
    for (let i = 0; i < story.count; i++) {
      const info = cards.describe(cards.chapter(i, "2026-06", readings), lang);
      assert.equal(info.title, story.caption(i, lang).title);
      assert.equal(info.detail, story.caption(i, lang).text);
      assert.equal(info.hash, "#chapter=" + (i + 1) + "&month=2026-06&lang=" + lang);
      if (i === 2) {
        assert.match(info.reading, /54 mg\/L/);
        assert.match(info.reading, /3 mg\/L/);
        assert.match(info.url, /^https:/);
      }
    }
  }
  const info = cards.describe(cards.chapter(2, "2026-06", []), "en");
  assert.match(info.reading, /No BOD reading/);
  const base = "https://example.org/atlas/";
  assert.equal(cards.urls(info, base + "?note=private#unrelated", base).href, base + "share/en/chapter-3-2026-06.html");
  for (const host of ["localhost", "127.0.0.1", "192.168.1.1", "[::1]"]) {
    const page = "http://" + host + ":8000/";
    assert.deepEqual(cards.urls(info, page + "?note=private", base), { href: page + "index.html" + info.hash, local: true });
  }
});

test("speech is opt-in, cancels cleanly and falls back when a language is unavailable", () => {
  let spoken, unavailable = 0, cancels = 0;
  const synth = {
    getVoices: () => [{ lang: "hi-IN", localService: true }],
    speak: line => { spoken = line; },
    cancel: () => { cancels++; },
  };
  globalThis.speechSynthesis = synth;
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  const voice = story.narrator(() => unavailable++);
  try {
    assert.equal(voice.busy(), false);
    voice.speak("यमुना", "hi");
    assert.equal(spoken.lang, "hi-IN");
    assert.equal(spoken.text, "यमुना");
    assert.ok(voice.busy());
    const stale = spoken.onend;
    voice.speak("नदी", "hi");
    stale();
    assert.equal(cancels, 1);
    assert.ok(voice.busy());
    spoken.onend();
    assert.equal(voice.busy(), false);
    voice.speak("Yamuna", "en");
    assert.equal(unavailable, 1);
    assert.equal(voice.busy(), false);
  } finally {
    voice.stop();
    delete globalThis.speechSynthesis;
    delete globalThis.SpeechSynthesisUtterance;
  }
});

require("../web/audio/tour/manifest.js");
const playback = require("../web/modules/playback.js");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

test("all tour captions match the shipped recordings and chapter clocks", () => {
  for (const lang of ["en", "hi"]) {
    let ms = 0;
    for (let i = 0; i < story.count; i++) {
      const item = playback.track(i, lang);
      assert.ok(item, "regenerate missing or stale recording " + lang + " " + (i + 1));
      assert.equal(item.line, story.line(i, lang));
      const data = fs.readFileSync(path.join(__dirname, "../web", item.url.split("?")[0]));
      assert.equal(createHash("sha256").update(data).digest("hex").slice(0, 12), item.version);
      assert.ok(data.length > 10000);
      assert.ok(item.ms > 2000 && playback.duration(i, lang) >= item.ms);
      ms += playback.duration(i, lang);
    }
    assert.ok(ms >= 59999 && ms < 66000);
  }
});

test("only an explicit request plays a clip, and a paused clip resumes in place", () => {
  let audio;
  const before = globalThis.Audio;
  globalThis.Audio = class {
    constructor() { audio = this; }
    play() { this.playing = true; return Promise.resolve(); }
    pause() { this.playing = false; }
  };
  const notices = [];
  const player = playback.create(s => notices.push(s));
  try {
    player.start(0, "en", false, true);
    assert.ok(!audio.playing);
    assert.ok(!audio.src);
    player.start(0, "en", true, false);
    assert.equal(audio.playing, false);
    player.resume();
    assert.equal(audio.playing, true);
    audio.currentTime = 3;
    const stale = audio.onended;
    player.pause();
    const fraction = 3000 / playback.duration(0, "en");
    assert.equal(player.progress(), fraction);
    player.resume();
    assert.equal(audio.currentTime, 3);
    player.start(2, "hi", true, true);
    stale();
    assert.equal(audio.playing, true);
    assert.match(audio.src, /hi-3\.mp3/);
    audio.currentTime = 2;
    player.silence();
    assert.equal(audio.playing, false);
    assert.ok(player.progress() >= 2000 / playback.duration(2, "hi"));
    player.start(3, "hi", true, true);
    audio.onerror();
    assert.deepEqual(notices.slice(-2), ["device", "silent"]);
    assert.equal(audio.playing, false);
  } finally {
    player.stop();
    if (before) globalThis.Audio = before;
    else delete globalThis.Audio;
  }
});
