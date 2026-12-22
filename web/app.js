/* Naditantra // 3D Yamuna Evidence Atlas. Zero-build static viewer reading ./data/*.json & *.geojson. */
(function () {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  function fill(root, ...kids) {
    root.replaceChildren(...kids.flat(2).filter((k) => k != null && k !== false));
    if (root && root.closest && root.closest("#context-drawer")) {
      decorateExpandableFrames(root);
    }
  }
  function progSection(id, title, subtitle, badge, bodyKids, { open = false, tone = "" } = {}) {
    const isOpen = st.openSections.has(id) || open;
    if (isOpen) st.openSections.add(id);
    const det = h("details", {
      class: "prog-sec" + (tone ? " " + tone : ""),
      "data-prog-id": id,
      open: isOpen,
    },
      h("summary", { class: "prog-sum" },
        h("span", { class: "prog-caret", "aria-hidden": "true", text: "▸" }),
        h("span", { class: "prog-sum-txt" },
          h("strong", { text: title }),
          subtitle ? h("small", { text: subtitle }) : null),
        badge ? h("span", { class: "tag", text: badge }) : null),
      h("div", { class: "prog-body" }, bodyKids));
    det.addEventListener("toggle", () => {
      if (det.open) st.openSections.add(id);
      else st.openSections.delete(id);
    });
    return det;
  }
  const svgNS = "http://www.w3.org/2000/svg";
  function s(tag, attrs, text) {
    const el = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    if (text != null) el.textContent = text;
    return el;
  }
  const load = (n, options) => fetch("data/" + n, options).then((r) => { if (!r.ok) throw new Error(n + " " + r.status); return r.json(); });
  const loadOpt = (n, fallback, options) => load(n, options).catch(() => fallback);

  const assessment = window.NADITANTRA_ASSESSMENT;
  const STD = { ...assessment.limits, nh4n: 1.0, orbWarn: 204.5, orbDanger: 205.33 };
  const RANK = { human: 4, "two-reads": 3, "parsed-ok": 2, "single-read": 1, "needs-review": 0 };
  const VERIF = {
    human: ["CHECKED", "ok"], "two-reads": ["2-READ", "ok"],
    "parsed-ok": ["PARSED", "ok"], "single-read": ["1-READ", "rev"],
    "needs-review": ["REVIEW", "rev"],
  };
  const STATION_STRUCT = { wazirabad: "wazirabad_barrage", okhla_barrage: "okhla_barrage_struct" };
  const MARKER_SKIP = new Set(["wazirabad_barrage", "okhla_barrage_struct"]);
  const RIVER_ORDER = ["palla", "wazirabad", "isbt", "ito", "nizamuddin", "okhla_barrage", "asgarpur"];
  const COLORS = ["#5a6970", "#4fd8ff", "#ffb547", "#ff7a3d", "#ff3b3b"];
  const STP_CAPACITY_MLD = {
    stp_okhla: 564, stp_kondli: 410, stp_rithala: 364, stp_coronation_pillar: 318, stp_yamuna_vihar: 227,
    stp_keshopur: 55, stp_chilla: 41, stp_vasant_kunj: 24, stp_mehrauli: 23, stp_ghitorni: 23, stp_molar_band: 3,
  };

  const METRICS = {
    bod: {
      label: "BOD", unit: "MG/L", limit: 3, limitText: "≤ 3 MG/L BATHING NORM",
      cls: (v) => (v == null ? 0 : v <= 3 ? 1 : v <= 10 ? 2 : v <= 30 ? 3 : 4),
      short: (v) => fmt(v),
      height: (v) => (v == null ? 24 : Math.min(520, Math.max(26, v * 8.2))),
      limitHeight: 28,
      legend: [["c1", "≤ 3 · BATHING NORM"], ["c2", "3 – 10 · STRESSED"], ["c3", "10 – 30 · SEVERE"], ["c4", "> 30 · CRITICAL"], ["c0", "NO VALUE"]],
    },
    do: {
      label: "DISSOLVED O₂", unit: "MG/L", limit: 5, limitText: "≥ 5 MG/L BATHING NORM",
      cls: (v, flag) => {
        if (flag === "NIL" || flag === "BDL") return 4;
        if (v == null) return 0;
        return v >= 5 ? 1 : v >= 3 ? 2 : v >= 1 ? 3 : 4;
      },
      short: (v, flag) => fmt(v, flag),
      height: (v, flag) => (flag === "NIL" || flag === "BDL" ? 22 : v == null ? 20 : Math.min(440, Math.max(22, v * 46))),
      limitHeight: 5 * 46,
      legend: [["c1", "≥ 5 · HEALTHY"], ["c2", "3 – 5 · LOW"], ["c3", "1 – 3 · HYPOXIC"], ["c4", "< 1 / NIL · VERY LOW"], ["c0", "NO VALUE"]],
    },
    fc: {
      label: "FAECAL COLIFORM", unit: "MPN/100ML", limit: 2500, limitText: "≤ 2,500 MAX PERMISSIBLE",
      cls: (v) => (v == null ? 0 : v <= 2500 ? 1 : v <= 25000 ? 2 : v <= 200000 ? 3 : 4),
      short: (v) => (v == null ? "–" : v >= 1e6 ? (v / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : v >= 1000 ? Math.round(v / 1000) + "K" : String(Math.round(v))),
      height: (v) => (v == null ? 24 : Math.min(520, Math.max(28, (Math.log10(Math.max(100, v)) - 2) * 102))),
      limitHeight: (Math.log10(2500) - 2) * 102,
      legend: [["c1", "≤ 2.5K · PERMISSIBLE"], ["c2", "2.5K – 25K"], ["c3", "25K – 200K"], ["c4", "> 200K · EXTREME"], ["c0", "NO VALUE"]],
    },
    nh4n: {
      label: "AMMONIA NH₄-N", unit: "MG/L", limit: 1.0, limitText: "1.0 MG/L WTP STRESS",
      cls: (v) => (v == null ? 0 : v <= 0.5 ? 1 : v <= 1.2 ? 2 : v <= 3.0 ? 3 : 4),
      short: (v) => (v == null ? "–" : v.toFixed(1)),
      height: (v) => (v == null ? 24 : Math.min(500, Math.max(26, v * 110))),
      limitHeight: 1.0 * 110,
      legend: [["c1", "≤ 0.5 · LOW"], ["c2", "0.5 – 1.2 · WATCH"], ["c3", "1.2 – 3.0 · HIGH"], ["c4", "> 3.0 · WTP RISK"], ["c0", "NO VALUE"]],
    },
  };

  const SECONDARY_STATIONS = new Set(["agra_canal_madanpur", "hindon_cut"]);
  const CLOSE_ONLY_STATIONS = new Set(["agra_canal_madanpur"]);
  const LEFT_LABEL_STATIONS = new Set(["nizamuddin", "asgarpur", "okhla_barrage"]);
  const BASIN_BOUNDS = [75.8, 24.8, 82.8, 31.6];
  const HIMALAYA_BOUNDS = [76.2, 28.95, 79.4, 31.6];
  const ESRI_TILES = ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"];
  const S2_TILES = ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg"];
  const TERRARIUM_TILES = ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"];
  const OFM_VECTOR_URL = "https://tiles.openfreemap.org/planet";
  const OFM_GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";

  const st = {
    stations: [], readings: [], structures: null, profile: null, sources: [], meta: {}, flow: [],
    auto: {}, autoReadings: [], layers: [], scenesDoc: null, chipsDoc: null, waybackDoc: null, visualEvidence: null, ritualWaste: null, hotspots: [], riverGeo: null, gaps: null,
    map: null, mapLoaded: false, dataLoaded: false, vectorLoaded: false, terrainActive: false,
    stationMarkers: {}, structMarkers: [],
    selected: null, metric: "bod", month: "latest", basemap: "esri",
    is3d: true, orbitOn: false, cleanMode: false, gapsMode: false, pollutedView: "overview",
    citizenMode: "health", seasonMonth: "2026-09", seasonHotspot: "okhla_kalindi_kunj", seasonDrape: true,
    overlays: { live: true, drains: true, stps: true, structures: true, pillars: true, flow: !window.matchMedia("(prefers-reduced-motion: reduce)").matches, buildings: true, blindspot: false, gapDrains: false, ritualSites: false },
    structFilter: "all", gapDrainFilter: "all", highlightGapId: null, openSections: new Set(),
    drawerSize: "normal", drawerPx: 448, expandedFrameKey: null,
    sat: { on: false, opacity: 0.85 },
    story: { active: false, playing: false, index: 0, finished: false, raf: 0, chapters: [] },
    flowAnim: { raf: 0, paths: [], particles: [], lastTs: 0 },
    orbitRaf: 0, orbitLastTs: 0, timePlayTimer: 0,
  };
  let optical = null;
  let wayback = null;
  let evidence = null;
  let ritual = null;

  const monthLabel = (m) => {
    if (!m) return "NO DATE";
    const [y, mo] = m.split("-").map(Number);
    return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  };
  const dayLabel = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const fmt = (v, flag) => {
    if (flag === "NIL") return "NIL";
    if (flag === "BDL" && v == null) return "BDL";
    if (v == null) return "–";
    const pre = flag === "BDL" || flag === "lt" ? "<" : flag === "gt" ? ">" : "";
    const suf = flag === "star" ? "*" : "";
    return pre + (v >= 1000 ? Math.round(v).toLocaleString("en-US") : String(v)) + suf;
  };

  function readingsFor(id) {
    return st.readings
      .filter((r) => r.station_id === id)
      .sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : (RANK[b.verification] || 0) - (RANK[a.verification] || 0)));
  }
  function activeReading(id) {
    const usable = readingsFor(id).filter((r) => r.verification !== "needs-review");
    if (!usable.length) return null;
    return st.month === "latest" ? usable[0] : (usable.find((r) => r.month === st.month) || null);
  }
  function allMonths() {
    const set = new Set();
    for (const r of st.readings) if (r.verification !== "needs-review" && r.month) set.add(r.month);
    return [...set].sort().reverse();
  }
  function liveSensorGroups() {
    const map = {};
    for (const r of st.autoReadings || []) {
      const g = map[r.station_id] || (map[r.station_id] = {
        station_id: r.station_id, station_no: r.station_no, station_name: r.station_name,
        lat: r.lat, lon: r.lon, ts: r.ts, source_url: r.source_url, params: {},
      });
      if (r.ts && (!g.ts || r.ts > g.ts)) {
        g.ts = r.ts;
        g.params = {};
      }
      if (r.ts === g.ts) g.params[r.param] = { value: r.value, unit: r.unit };
    }
    return Object.values(map);
  }
  function latestSceneThumb() {
    const scenes = (st.scenesDoc && Array.isArray(st.scenesDoc.scenes)) ? st.scenesDoc.scenes : [];
    const withThumb = scenes.filter((x) => x.thumbnail).sort((a, b) => ((a.datetime || "") < (b.datetime || "") ? 1 : -1));
    return withThumb[0] || null;
  }

  /* ---------- geometry helpers for 3D pillars, rings & STP prisms ---------- */
  function polyRing(lon, lat, radiusM, sides, reverse) {
    const dLat = radiusM / 111320;
    const dLon = radiusM / (111320 * Math.cos((lat * Math.PI) / 180));
    const pts = [];
    for (let i = 0; i <= sides; i++) {
      const ang = (i / sides) * Math.PI * 2 * (reverse ? -1 : 1);
      pts.push([lon + Math.cos(ang) * dLon, lat + Math.sin(ang) * dLat]);
    }
    return pts;
  }
  function buildPillarsGeoJSON() {
    const M = METRICS[st.metric];
    const pillars = [];
    const rings = [];
    for (const stn of st.stations) {
      if (stn.lat == null) continue;
      const r = activeReading(stn.id);
      const val = r ? r[st.metric] : null;
      const flag = r && r.flags ? r.flags[st.metric] : null;
      if (val == null && !flag) continue;
      const clsIdx = M.cls(val, flag);
      const col = COLORS[clsIdx];
      const hgt = M.height(val, flag);
      const rad = SECONDARY_STATIONS.has(stn.id) ? 85 : 135;
      pillars.push({
        type: "Feature",
        properties: { id: stn.id, name: stn.name, color: col, height: hgt, base: 0 },
        geometry: { type: "Polygon", coordinates: [polyRing(stn.lon, stn.lat, rad, 8, false)] },
      });
      if (!SECONDARY_STATIONS.has(stn.id)) {
        const lh = Math.max(18, M.limitHeight);
        rings.push({
          type: "Feature",
          properties: { id: stn.id, height: lh + 7, base: Math.max(0, lh - 7) },
          geometry: {
            type: "Polygon",
            coordinates: [
              polyRing(stn.lon, stn.lat, rad * 1.46, 10, false),
              polyRing(stn.lon, stn.lat, rad * 1.24, 10, true),
            ],
          },
        });
      }
    }
    return {
      pillars: { type: "FeatureCollection", features: pillars },
      rings: { type: "FeatureCollection", features: rings },
    };
  }
  function stpComplianceSummary() {
    const agg = {};
    for (const row of (st.gaps && st.gaps.stps) || []) {
      if (!row.structure_id) continue;
      const a = agg[row.structure_id] || (agg[row.structure_id] = { passCap: 0, failCap: 0, passCnt: 0, failCnt: 0 });
      if (row.compliant === true) { a.passCnt++; a.passCap += row.capacity_mgd || 0; }
      else if (row.compliant === false) { a.failCnt++; a.failCap += row.capacity_mgd || 0; }
    }
    return agg;
  }
  function buildStpGeoJSON() {
    const feats = [];
    const comp = stpComplianceSummary();
    for (const x of (st.structures && st.structures.structures) || []) {
      if (x.type !== "stp" || x.lat == null) continue;
      const mld = STP_CAPACITY_MLD[x.id] || 220;
      let color = "#38e8b0";
      if (st.gapsMode && comp[x.id]) {
        const a = comp[x.id];
        if (!a.passCnt && !a.failCnt) color = COLORS[0];
        else if (a.failCnt === 0) color = "#52ffc8";
        else if (a.passCnt === 0 || a.failCap > a.passCap) color = "#ff3b3b";
        else color = "#ffb547";
      }
      feats.push({
        type: "Feature",
        properties: { id: x.id, name: x.name, height: Math.round(52 + mld * 0.16), base: 0, color },
        geometry: { type: "Polygon", coordinates: [polyRing(x.lon, x.lat, 145, 4, false)] },
      });
    }
    return { type: "FeatureCollection", features: feats };
  }
  function buildGapDrainsGeoJSON() {
    const feats = [];
    for (const d of (st.gaps && st.gaps.drains) || []) {
      if (d.lat == null || d.lon == null) continue;
      const isNoFlow = d.status === "no_flow";
      const bod = d.bod || 0;
      const color = isNoFlow ? COLORS[0]
        : bod > 90 ? "#ff3b3b"
        : bod > 60 ? "#ff7a3d"
        : bod > 30 ? "#ffb547"
        : "#4fd8ff";
      const height = isNoFlow ? 18 : Math.min(480, Math.max(36, bod * 3.4));
      const rad = isNoFlow ? 85 : 95;
      feats.push({
        type: "Feature",
        properties: {
          id: d.id, name: d.name, bank: d.bank, status: d.status,
          bod: d.bod ?? "", cod: d.cod ?? "", tss: d.tss ?? "",
          color, height, base: 0,
        },
        geometry: { type: "Polygon", coordinates: [polyRing(d.lon, d.lat, rad, 8, false)] },
      });
    }
    return { type: "FeatureCollection", features: feats };
  }
  function updateStpColors() {
    if (st.map && st.map.getSource("stp-3d")) {
      st.map.getSource("stp-3d").setData(buildStpGeoJSON());
    }
  }
  function buildBlindspotGeoJSON() {
    return {
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        properties: { label: "DELHI 22 KM · MONTHLY LAB COVERAGE" },
        geometry: {
          type: "Polygon",
          coordinates: [[
            [77.185, 28.732], [77.278, 28.732], [77.358, 28.532], [77.265, 28.522], [77.185, 28.732],
          ]],
        },
      }],
    };
  }

  /* ---------- animated fluid current ribbons along real OSM river & drains ---------- */
  function prepareFlowPaths(geo) {
    const paths = [];
    const njOutfall = [77.23214, 28.70689];
    const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

    for (const f of geo.features || []) {
      if (!f.geometry || f.geometry.type !== "LineString") continue;
      const p = f.properties || {};
      const isHindon = p.kind === "canal" && p.drain === "hindon_cut";
      if (p.kind !== "river" && p.kind !== "drain" && !isHindon) continue;
      let coords = f.geometry.coordinates.slice();
      if (coords.length < 2) continue;

      if (p.flow_dir !== "forward") {
        if (p.kind === "river") {
          if (coords[0][1] < coords[coords.length - 1][1]) coords.reverse();
        } else if (p.drain === "najafgarh") {
          if (dist2(coords[0], njOutfall) < dist2(coords[coords.length - 1], njOutfall)) coords.reverse();
        } else if (p.drain === "barapulla") {
          if (coords[0][0] > coords[coords.length - 1][0]) coords.reverse();
        }
      }

      const cum = [0];
      let total = 0;
      for (let i = 1; i < coords.length; i++) {
        const dx = (coords[i][0] - coords[i - 1][0]) * Math.cos(((coords[i][1] + coords[i - 1][1]) * Math.PI) / 360);
        const dy = coords[i][1] - coords[i - 1][1];
        total += Math.hypot(dx, dy);
        cum.push(total);
      }
      if (total < 0.004) continue;

      const role = p.drain === "stp_outfall" ? "stp"
        : isHindon ? "canal"
        : p.kind === "drain" ? "drain"
        : (p.part === "upper" ? "clean" : "polluted");
      paths.push({ coords, cum, total, role });
    }

    const particles = [];
    for (const path of paths) {
      const density = path.role === "stp" ? 50 : path.role === "drain" ? 28 : path.role === "polluted" ? 28 : path.role === "canal" ? 20 : 14;
      const count = Math.max(1, Math.min(7, Math.round(path.total * density)));
      // Calm, legible hydrological flow speeds (~5x slower than raw particles; polluted Delhi stretch flows visibly sluggishly)
      const speed = path.role === "clean" ? 0.0085
        : path.role === "drain" ? 0.0072
        : path.role === "stp" ? 0.0068
        : path.role === "canal" ? 0.0058
        : 0.0048;
      const streakDist = path.role === "stp" ? 0.006 : path.role === "drain" ? 0.012 : 0.017;
      const len = Math.min(0.28, Math.max(0.07, streakDist / Math.max(0.025, path.total)));
      const color = path.role === "clean" ? "#4fd8ff"
        : path.role === "stp" ? "#52ffc8"
        : path.role === "canal" ? "#77c7cf"
        : path.role === "drain" ? "#e06bff"
        : "#ff5555";
      const coreColor = path.role === "clean" ? "#c8f6ff"
        : path.role === "stp" ? "#c2ffec"
        : path.role === "canal" ? "#c9f0f4"
        : path.role === "drain" ? "#f5c7ff"
        : "#ffb8b8";
      const span = 1 + len;
      for (let i = 0; i < count; i++) {
        particles.push({
          path,
          t: (i / count) * span,
          len,
          span,
          speed: speed / Math.max(0.05, path.total),
          color,
          coreColor,
          role: path.role,
        });
      }
    }
    st.flowAnim.paths = paths;
    st.flowAnim.particles = particles;
  }

  function pointAlong(path, t) {
    const clamped = Math.max(0, Math.min(1, t));
    const target = clamped * path.total;
    const cum = path.cum;
    let lo = 0, hi = cum.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= target) lo = mid; else hi = mid;
    }
    const segLen = cum[hi] - cum[lo] || 1e-9;
    const f = (target - cum[lo]) / segLen;
    const a = path.coords[lo], b = path.coords[hi];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }

  function sliceAlong(path, t0, t1) {
    const s = Math.max(0, t0);
    const e = Math.min(1, t1);
    if (e - s < 0.002) return null;
    const d0 = s * path.total;
    const d1 = e * path.total;
    const pts = [pointAlong(path, s)];
    const cum = path.cum;
    for (let i = 1; i < cum.length - 1; i++) {
      if (cum[i] > d0 && cum[i] < d1) pts.push(path.coords[i]);
    }
    pts.push(pointAlong(path, e));
    return pts;
  }

  function startFlowAnimation() {
    if (st.flowAnim.raf) cancelAnimationFrame(st.flowAnim.raf);
    const step = (ts) => {
      st.flowAnim.raf = requestAnimationFrame(step);
      if (document.hidden || !st.map || !st.overlays.flow) return;
      const src = st.map.getSource("flow-particles");
      if (!src) return;
      if (!st.flowAnim.lastTs) st.flowAnim.lastTs = ts;
      const dt = ts - st.flowAnim.lastTs;
      if (dt < 28) return;
      st.flowAnim.lastTs = ts;
      const dtSec = Math.min(0.1, dt / 1000);
      const features = [];
      for (const p of st.flowAnim.particles) {
        p.t = (p.t + p.speed * dtSec) % p.span;
        const coords = sliceAlong(p.path, p.t - p.len, p.t);
        if (!coords) continue;
        const fadeIn = Math.min(1, p.t / Math.max(0.08, p.len));
        const fadeOut = Math.min(1, (p.span - p.t) / Math.max(0.1, p.len));
        const alpha = Number((fadeIn * fadeOut).toFixed(3));
        if (alpha <= 0.02) continue;
        features.push({
          type: "Feature",
          properties: { color: p.color, coreColor: p.coreColor, alpha, role: p.role },
          geometry: { type: "LineString", coordinates: coords },
        });
      }
      src.setData({ type: "FeatureCollection", features });
    };
    st.flowAnim.raf = requestAnimationFrame(step);
  }

  /* ---------- plain-language citizen verdicts, freshness & hero KPIs ---------- */
  const citizenVerdict = assessment.verdict;

  function readingForMonth(id, month) {
    const usable = readingsFor(id).filter((r) => r.verification !== "needs-review");
    return usable.find((r) => r.month === month) || null;
  }

  const citizen = window.NADITANTRA_CITIZEN;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  function renderHeroCard() {
    const month = st.month === "latest" ? st.meta.latest_usable_month : st.month;
    const label = month ? monthLabel(month) : "No verified month";
    $("#hero-period").textContent = label;
    const sites = [["palla", "Palla"], ["isbt", "ISBT"], ["asgarpur", "Asgarpur"]];
    fill($("#hero-kpi"), sites.map(([id, name]) => {
      const row = readingForMonth(id, month);
      const value = row?.bod;
      const result = citizen.comparison(value, STD.bod);
      const description = result.tone ? citizen.copy.compare(name, fmt(value), STD.bod) : name + " · " + result.label;
      return h("button", {
        type: "button", class: "hkpi " + (result.tone || ""), title: "View " + name + " station",
        "aria-label": description + " · " + label + " · See station details",
        onclick: () => select(id, true),
      }, h("small", { text: name }), h("b", { text: result.label }),
      h("span", { text: result.tone ? fmt(value) + " mg/L" : "—" }));
    }));
  }

  function sensorStamp(groups) {
    const date = assessment.sensorDate(groups);
    return date ? dayLabel(date) : "date unavailable";
  }

  function renderTelemetry() {
    const m = st.meta.latest_usable_month;
    const liveGroups = liveSensorGroups();
    const fresh = $("#fresh");
    if (fresh) {
      const lab = m ? monthLabel(m) : "unavailable";
      const sensors = liveGroups.length ? "CPCB snapshot · " + sensorStamp(liveGroups) : "CPCB snapshot unavailable";
      fresh.textContent = "Delhi labs · " + lab + "  /  " + sensors;
    }
    const cl = $("#cnt-live"); if (cl) cl.textContent = String(liveGroups.length);
    const cs = $("#cnt-stp"); if (cs) cs.textContent = String(st.structures.structures.filter((x) => x.type === "stp").length);
    const ct = $("#cnt-struct"); if (ct) ct.textContent = String(st.structures.structures.filter((x) => x.type === "barrage" || x.type === "cluster").length);

    const tstrip = $("#telemetry-strip");
    if (tstrip) {
      const scCount = (st.scenesDoc && st.scenesDoc.scenes && st.scenesDoc.scenes.length) || 0;
      const row = (k, v, cls) => h("div", { class: "trow" }, h("span", { text: k }), h("i"), h("b", { class: cls || "", text: v }));
      fill(tstrip,
        row("LAB READINGS", (st.meta.readings || 0) + " (" + (m ? monthLabel(m).toUpperCase() : "–") + ")", "warn-t"),
        row("CPCB SNAPSHOT", sensorStamp(liveGroups), "sig"),
        row("FLOOD BULLETINS", (st.meta.flow_bulletins || 0) + " DAYS", ""),
        row("S2 LOW-CLOUD", scCount + " PASSES", ""));
    }
    renderHeroCard();
  }

  function renderLegend() {
    const M = METRICS[st.metric];
    const el = $("#legend");
    if (!el) return;
    fill(el,
      h("b", { text: M.label + " · " + M.unit }),
      M.legend.map(([cls, txt]) => h("span", null, h("i", { class: "sw " + cls }), txt)),
      h("span", { style: "margin-top:4px;padding-top:4px;border-top:1px solid var(--line-dim)" }, h("i", { class: "sw ln", style: "background:#00f6ff" }), "CYAN RING = METRIC THRESHOLD"),
      h("span", null, h("i", { class: "sw ln", style: "background:#ff3b3b" }), "DELHI 22 KM CRITICAL"),
      h("span", null, h("i", { class: "sw ln", style: "background:var(--drain)" }), "TRUNK DRAINS (WEST & EAST)"),
      h("span", null, h("i", { class: "sw ln", style: "background:var(--stp)" }), "STP OUTFALL CHANNELS"),
      h("small", { text: "ANIMATED FLOW = DIRECTIONAL MODEL · PILLARS = LAB DATA" }));
  }

  /* ---------- map ---------- */
  function fallbackRiverLines() {
    const by = Object.fromEntries(st.stations.map((x) => [x.id, x]));
    const hk = st.structures.structures.find((x) => x.id === "hathnikund");
    const pt = (o) => [o.lon, o.lat];
    const delhi = ["palla", "wazirabad", "isbt", "ito", "nizamuddin", "okhla_barrage", "asgarpur"].map((k) => by[k]).filter((o) => o && o.lat != null).map(pt);
    return {
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { kind: "river", part: "upper" }, geometry: { type: "LineString", coordinates: [pt(hk), delhi[0]] } },
        { type: "Feature", properties: { kind: "river", part: "delhi" }, geometry: { type: "LineString", coordinates: delhi } },
      ],
    };
  }

  function makeMarker(cls, lngLat, text, label, title, onClick, bg, labelLeft) {
    const el = h("button", { class: "mk " + cls, type: "button", title, "aria-label": title, onclick: onClick },
      h("span", { text }), label ? h("span", { class: "mlabel" + (labelLeft ? " left" : ""), text: label }) : null);
    if (bg) el.style.background = bg;
    el.style.padding = "0";
    return new maplibregl.Marker({ element: el }).setLngLat(lngLat).addTo(st.map);
  }

  function ensureS2Source() {
    const map = st.map;
    if (!map || !st.mapLoaded || map.getSource("s2-base")) return;
    const before = map.getLayer("dark-water") ? "dark-water" : (map.getLayer("blindspot-fill") ? "blindspot-fill" : undefined);
    map.addSource("s2-base", { type: "raster", tiles: S2_TILES, tileSize: 256, maxzoom: 14, bounds: BASIN_BOUNDS });
    map.addLayer({ id: "s2-base", type: "raster", source: "s2-base", paint: { "raster-opacity": 0.94, "raster-contrast": 0.08 }, layout: { visibility: st.basemap === "s2" ? "visible" : "none" } }, before);
  }

  function ensureVectorLayers() {
    const map = st.map;
    if (!map || !st.mapLoaded || st.vectorLoaded) return;
    st.vectorLoaded = true;
    try {
      map.addSource("openmaptiles", { type: "vector", url: OFM_VECTOR_URL });
      const darkVis = st.basemap === "dark" ? "visible" : "none";
      const beforeData = map.getLayer("blindspot-fill") ? "blindspot-fill" : undefined;

      // Dark vector layers (only visible when DARK basemap is selected)
      map.addLayer({ id: "dark-water", type: "fill", source: "openmaptiles", "source-layer": "water", layout: { visibility: darkVis }, paint: { "fill-color": "#071521" } }, beforeData);
      map.addLayer({ id: "dark-roads", type: "line", source: "openmaptiles", "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary"]]],
        layout: { visibility: darkVis },
        paint: { "line-color": "#1e3040", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.6, 13, 2.0] } }, beforeData);
      map.addLayer({ id: "dark-boundary", type: "line", source: "openmaptiles", "source-layer": "boundary",
        filter: ["<=", ["get", "admin_level"], 4],
        layout: { visibility: darkVis },
        paint: { "line-color": "rgba(255,255,255,0.18)", "line-dasharray": [4, 3], "line-width": 1 } }, beforeData);

      // 3D Delhi Cityscape (starts at z12.0 so initial Delhi overview paints fast and buildings rise cleanly on swoop-in)
      map.addLayer({
        id: "3d-buildings",
        source: "openmaptiles",
        "source-layer": "building",
        type: "fill-extrusion",
        minzoom: 12.0,
        layout: { visibility: st.is3d && st.overlays.buildings ? "visible" : "none" },
        paint: {
          "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 14], 0, "#293d50", 16, "#466480", 48, "#7298ba"],
          "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 12.0, 0, 12.8, ["*", ["max", ["coalesce", ["get", "render_height"], 14], 12], 1.35]],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": st.basemap === "dark" ? 0.88 : st.basemap === "void" ? 0.42 : 0.72,
          "fill-extrusion-vertical-gradient": true,
        },
      }, beforeData);

      // Crisp city/neighbourhood/road labels floating above river & pillars
      map.addLayer({
        id: "place-labels",
        type: "symbol",
        source: "openmaptiles",
        "source-layer": "place",
        minzoom: 7,
        filter: ["in", ["get", "class"], ["literal", ["city", "town", "suburb", "neighbourhood"]]],
        layout: {
          "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 7, 10, 12, 12.5],
          "text-transform": "uppercase",
          "text-letter-spacing": 0.08,
        },
        paint: {
          "text-color": "rgba(235,244,248,0.82)",
          "text-halo-color": "rgba(0,0,0,0.85)",
          "text-halo-width": 1.4,
        },
      });
    } catch (_) {}
  }

  function syncTerrainForViewport(forceExag, targetLat) {
    const map = st.map;
    if (!map || !st.mapLoaded) return;
    const lat = targetLat != null ? targetLat : map.getCenter().lat;
    const needTerrain = st.is3d && (lat > 29.02 || (targetLat == null && map.getZoom() < 8.8) || forceExag != null);
    if (needTerrain) {
      try {
        if (!map.getSource("terrain-dem")) {
          map.addSource("terrain-dem", {
            type: "raster-dem",
            tiles: TERRARIUM_TILES,
            tileSize: 256,
            maxzoom: 13,
            encoding: "terrarium",
            bounds: HIMALAYA_BOUNDS,
          });
        }
        const exag = forceExag != null ? forceExag : 1.5;
        if (!st.terrainActive || forceExag != null) {
          map.setTerrain({ source: "terrain-dem", exaggeration: exag });
          st.terrainActive = true;
        }
      } catch (_) {}
    } else if (st.terrainActive) {
      try { map.setTerrain(null); } catch (_) {}
      st.terrainActive = false;
    }
  }

  function applyBasemap() {
    const map = st.map;
    if (!map || !st.mapLoaded) return;
    if (st.basemap === "s2") ensureS2Source();
    if (st.basemap === "dark") ensureVectorLayers();
    setLayerVis("esri-sat", st.basemap === "esri");
    setLayerVis("s2-base", st.basemap === "s2");
    setLayerVis("dark-water", st.basemap === "dark");
    setLayerVis("dark-roads", st.basemap === "dark");
    setLayerVis("dark-boundary", st.basemap === "dark");
    if (map.getLayer("3d-buildings")) {
      map.setPaintProperty("3d-buildings", "fill-extrusion-opacity", st.basemap === "dark" ? 0.88 : st.basemap === "void" ? 0.42 : 0.72);
    }
  }

  function apply3DMode(animate = true) {
    const map = st.map;
    const btn = $("#btn-3d");
    if (btn) { btn.classList.toggle("active", st.is3d); btn.setAttribute("aria-pressed", String(st.is3d)); }
    if (!map) return;
    syncTerrainForViewport();
    syncOverlayVisibility();
    if (animate) {
      map.easeTo({ pitch: st.is3d ? 50 : 0, bearing: st.is3d ? -16 : 0, duration: 700 });
    }
  }

  function updatePillarsSource() {
    const map = st.map;
    if (!map || !map.getSource("pillars-3d")) return;
    const built = buildPillarsGeoJSON();
    map.getSource("pillars-3d").setData(built.pillars);
    if (map.getSource("pillars-rings")) map.getSource("pillars-rings").setData(built.rings);
  }

  function mapPadding() {
    const box = $("#map");
    const w = (box && box.clientWidth) || window.innerWidth;
    const hgt = (box && box.clientHeight) || window.innerHeight;
    const desk = window.innerWidth >= 960;
    const drawerOpen = desk && !document.body.classList.contains("drawer-closed") && !st.cleanMode;
    const railOpen = desk && !$("#left-rail").classList.contains("collapsed") && !st.cleanMode;
    const heroOpen = desk && !$("#hero-card").hidden && !st.cleanMode && !st.story.active;
    let left = railOpen
      ? ($("#left-rail").classList.contains("rail-expanded") ? 340 : 236)
      : (heroOpen ? Math.min(Math.round(w * 0.36), 376) : 36);
    let right = drawerOpen ? Math.min(Math.round(w * 0.65), (st.drawerPx || 448) + 20) : 36;
    const maxHoriz = Math.floor(w * 0.68);
    if (left + right > maxHoriz) {
      const scale = maxHoriz / (left + right);
      left = Math.floor(left * scale);
      right = Math.floor(right * scale);
    }
    const sheet = !desk && !document.body.classList.contains("drawer-closed") && !st.cleanMode;
    const bottom = sheet ? Math.min($("#context-drawer").offsetHeight, Math.floor(hgt * 0.66))
      : st.story.active ? Math.min($("#story-dock").offsetHeight + 10, Math.floor(hgt * 0.69))
      : !desk && !$("#hero-card").hidden ? Math.min($("#hero-card").offsetHeight, Math.floor(hgt * 0.55))
      : Math.min(72, Math.floor(hgt * 0.14));
    return { top: Math.min(34, Math.floor(hgt * 0.08)), left, right, bottom };
  }

  function initMap() {
    const box = $("#map");
    // Lean inline style: starts streaming Esri Hi-Res Satellite immediately at t=0ms with zero external style waterfall!
    const fastStyle = {
      version: 8,
      glyphs: OFM_GLYPHS,
      sources: {
        "esri-sat": {
          type: "raster",
          tiles: ESRI_TILES,
          tileSize: 256,
          maxzoom: 17,
          bounds: BASIN_BOUNDS,
        },
      },
      layers: [
        { id: "void-base", type: "background", paint: { "background-color": "#020508" } },
        { id: "esri-sat", type: "raster", source: "esri-sat", paint: { "raster-opacity": 0.94, "raster-contrast": 0.06, "raster-saturation": 0.04 } },
      ],
    };

    try {
      st.map = new maplibregl.Map({
        container: box,
        style: fastStyle,
        center: [77.268, 28.628],
        zoom: 11.5,
        pitch: 50,
        bearing: -16,
        minZoom: 4.8,
        maxZoom: 17,
        maxPitch: 72,
        fadeDuration: 120,
        maxTileCacheSize: 64,
        attributionControl: false,
        cooperativeGestures: window.innerWidth < 960,
        canvasContextAttributes: { antialias: true },
      });
    } catch (e) {
      $("#map-unavailable").hidden = false;
      document.body.classList.add("list-only");
      return;
    }
    st.map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), "top-right");

    const coordEl = $("#cursor-coords");
    const fmtCoord = (lat, lon, z, p) =>
      "LAT " + Math.abs(lat).toFixed(4) + "° " + (lat >= 0 ? "N" : "S") + " · LON " +
      Math.abs(lon).toFixed(4) + "° " + (lon >= 0 ? "E" : "W") + " · Z " + z.toFixed(1) + " · P " + Math.round(p) + "°";
    st.map.on("mousemove", (e) => { if (coordEl) coordEl.textContent = fmtCoord(e.lngLat.lat, e.lngLat.lng, st.map.getZoom(), st.map.getPitch()); });
    st.map.on("move", () => {
      const c = st.map.getCenter();
      if (coordEl) coordEl.textContent = fmtCoord(c.lat, c.lng, st.map.getZoom(), st.map.getPitch());
    });
    st.map.on("moveend", () => {
      if (!st.story.active) syncTerrainForViewport();
      if (st.map.getZoom() >= 12.0 && !st.vectorLoaded) ensureVectorLayers();
    });
    ["mousedown", "touchstart", "wheel"].forEach((ev) => st.map.on(ev, () => { if (st.orbitOn) stopOrbit(); }));

    st.map.on("load", () => {
      const map = st.map;
      st.mapLoaded = true;

      try {
        if (typeof map.setSky === "function") {
          map.setSky({
            "sky-color": "#091522",
            "sky-horizon-blend": 0.6,
            "horizon-color": "#1a3047",
            "horizon-fog-blend": 0.55,
            "fog-color": "#060e16",
            "fog-ground-blend": 0.45,
          });
        }
      } catch (_) {}

      const zoomClass = () => {
        const z = map.getZoom();
        box.classList.toggle("far", z < 9.2);
        box.classList.toggle("close", z >= 12.6);
      };
      map.on("zoom", zoomClass); zoomClass();

      // Defer 3D buildings & OSM labels until right after first satellite paint finishes!
      map.once("idle", () => { ensureVectorLayers(); });

      hydrateMapData();
    });

    st.map.on("error", (e) => {
      if (e && e.sourceId === "sat") satStatus("NASA GIBS tiles unavailable for this date. Try an earlier pass.", true);
      if (e && e.sourceId === "wayback-sat" && wayback) wayback.setStatus("Esri Wayback tiles unavailable right now. Try another release.", true);
    });
  }

  function hydrateMapData() {
    if (!st.mapLoaded || !st.dataLoaded || !st.map) return;
    const map = st.map;
    if (map.getSource("river")) return;
    const beforeLabels = map.getLayer("place-labels") ? "place-labels" : undefined;

    // 22 km Monitoring Blind Spot Zone
    map.addSource("blindspot", { type: "geojson", data: buildBlindspotGeoJSON() });
    map.addLayer({
      id: "blindspot-fill", type: "fill", source: "blindspot",
      layout: { visibility: "none" },
      paint: { "fill-color": "#ff3b3b", "fill-opacity": 0.14 },
    }, beforeLabels);
    map.addLayer({
      id: "blindspot-line", type: "line", source: "blindspot",
      layout: { visibility: "none" },
      paint: { "line-color": "#ff5a5a", "line-width": 2.2, "line-dasharray": [4, 3], "line-opacity": 0.9 },
    }, beforeLabels);

    // River, Canals, Major Drains & STP Outfalls
    const geo = st.riverGeo || fallbackRiverLines();
    map.addSource("river", { type: "geojson", data: geo });
    map.addLayer({ id: "river-upper-glow", type: "line", source: "river",
      filter: ["all", ["==", ["get", "kind"], "river"], ["==", ["get", "part"], "upper"]],
      paint: { "line-color": "#4fd8ff", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 4.5, 12, 12], "line-blur": 4, "line-opacity": 0.34 } }, beforeLabels);
    map.addLayer({ id: "river-upper", type: "line", source: "river",
      filter: ["all", ["==", ["get", "kind"], "river"], ["==", ["get", "part"], "upper"]],
      paint: { "line-color": "#4fd8ff", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 2.0, 12, 4.2], "line-opacity": 0.95 } }, beforeLabels);
    map.addLayer({ id: "river-delhi-glow", type: "line", source: "river",
      filter: ["all", ["==", ["get", "kind"], "river"], ["==", ["get", "part"], "delhi"]],
      paint: { "line-color": "#ff3b3b", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 7, 12, 18], "line-blur": 6, "line-opacity": 0.52 } }, beforeLabels);
    map.addLayer({ id: "river-delhi", type: "line", source: "river",
      filter: ["all", ["==", ["get", "kind"], "river"], ["==", ["get", "part"], "delhi"]],
      paint: { "line-color": "#ff4b4b", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 2.6, 12, 4.8] } }, beforeLabels);
    map.addLayer({ id: "river-downstream", type: "line", source: "river",
      filter: ["all", ["==", ["get", "kind"], "river"], ["==", ["get", "part"], "downstream"]],
      paint: { "line-color": "#d9433d", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 2.0, 12, 3.8], "line-opacity": 0.9 } }, beforeLabels);
    map.addLayer({ id: "canals", type: "line", source: "river",
      filter: ["==", ["get", "kind"], "canal"],
      paint: { "line-color": "#4fa0a8", "line-width": 1.8, "line-dasharray": [4, 2], "line-opacity": 0.8 } }, beforeLabels);
    map.addLayer({ id: "drains-glow", type: "line", source: "river",
      filter: ["all", ["==", ["get", "kind"], "drain"], ["!=", ["get", "drain"], "stp_outfall"]],
      paint: { "line-color": "#d96bff", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 5, 13, 12], "line-blur": 4, "line-opacity": 0.3 } }, beforeLabels);
    map.addLayer({ id: "drains", type: "line", source: "river",
      filter: ["all", ["==", ["get", "kind"], "drain"], ["!=", ["get", "drain"], "stp_outfall"]],
      paint: { "line-color": "#e580ff", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.8, 13, 3.2], "line-dasharray": [3, 2], "line-opacity": 0.72 } }, beforeLabels);
    map.addLayer({ id: "stp-outfalls-glow", type: "line", source: "river",
      filter: ["all", ["==", ["get", "kind"], "drain"], ["==", ["get", "drain"], "stp_outfall"]],
      paint: { "line-color": "#52ffc8", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 4.5, 13, 11], "line-blur": 4, "line-opacity": 0.32 } }, beforeLabels);
    map.addLayer({ id: "stp-outfalls", type: "line", source: "river",
      filter: ["all", ["==", ["get", "kind"], "drain"], ["==", ["get", "drain"], "stp_outfall"]],
      paint: { "line-color": "#52ffc8", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.8, 13, 3.0], "line-opacity": 0.78 } }, beforeLabels);

    // Animated Fluid Current Ribbons (slow, luminous water streaks curving along real OSM paths)
    prepareFlowPaths(geo);
    map.addSource("flow-particles", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({
      id: "flow-particles-glow", type: "line", source: "flow-particles",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-width": ["interpolate", ["linear"], ["zoom"], 7, 5.5, 13, 12],
        "line-color": ["get", "color"],
        "line-blur": 3.5,
        "line-opacity": ["*", ["get", "alpha"], 0.38],
      },
    }, beforeLabels);
    map.addLayer({
      id: "flow-particles-core", type: "line", source: "flow-particles",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-width": ["interpolate", ["linear"], ["zoom"], 7, 1.6, 13, 3.0],
        "line-color": ["get", "coreColor"],
        "line-opacity": ["*", ["get", "alpha"], 0.88],
      },
    }, beforeLabels);

    // 3D STP Infrastructure Prisms (emerald by default; green/amber/crimson in GAPS LENS)
    map.addSource("stp-3d", { type: "geojson", data: buildStpGeoJSON() });
    map.addLayer({
      id: "stp-3d", type: "fill-extrusion", source: "stp-3d",
      paint: {
        "fill-extrusion-color": ["coalesce", ["get", "color"], "#38e8b0"],
        "fill-extrusion-height": ["get", "height"],
        "fill-extrusion-base": ["get", "base"],
        "fill-extrusion-opacity": 0.78,
        "fill-extrusion-vertical-gradient": true,
      },
    }, beforeLabels);

    // 3D 22 DPCC Monitored Drains (Sep 2026 — extruded by BOD or flat emerald NO FLOW pad)
    map.addSource("gaps-drains-3d", { type: "geojson", data: buildGapDrainsGeoJSON() });
    map.addLayer({
      id: "gaps-drains-3d", type: "fill-extrusion", source: "gaps-drains-3d",
      layout: { visibility: st.overlays.gapDrains ? "visible" : "none" },
      paint: {
        "fill-extrusion-color": ["get", "color"],
        "fill-extrusion-height": ["get", "height"],
        "fill-extrusion-base": ["get", "base"],
        "fill-extrusion-opacity": 0.88,
        "fill-extrusion-vertical-gradient": true,
      },
    }, beforeLabels);

    // 3D Pollution Pillars + Floating Cyan Safe-Norm Collars
    const built = buildPillarsGeoJSON();
    map.addSource("pillars-3d", { type: "geojson", data: built.pillars });
    map.addSource("pillars-rings", { type: "geojson", data: built.rings });
    map.addLayer({
      id: "pillars-3d", type: "fill-extrusion", source: "pillars-3d",
      paint: {
        "fill-extrusion-color": ["get", "color"],
        "fill-extrusion-height": ["get", "height"],
        "fill-extrusion-base": ["get", "base"],
        "fill-extrusion-opacity": 0.84,
        "fill-extrusion-vertical-gradient": true,
      },
    }, beforeLabels);
    map.addLayer({
      id: "pillars-rings", type: "fill-extrusion", source: "pillars-rings",
      paint: {
        "fill-extrusion-color": "#00f6ff",
        "fill-extrusion-height": ["get", "height"],
        "fill-extrusion-base": ["get", "base"],
        "fill-extrusion-opacity": 0.82,
      },
    }, beforeLabels);

    map.on("click", "pillars-3d", (e) => {
      const f = e.features && e.features[0];
      if (f && f.properties && f.properties.id) select(f.properties.id, true);
    });
    map.on("mouseenter", "pillars-3d", () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", "pillars-3d", () => { map.getCanvas().style.cursor = ""; });

    const tip = document.body.appendChild(h("div", { id: "gap-tip", class: "gap-tip", hidden: true }));
    map.on("click", "gaps-drains-3d", (e) => {
      const f = e.features && e.features[0];
      if (f && f.properties && f.properties.id) focusGapDrain(f.properties.id, true);
    });
    map.on("mousemove", "gaps-drains-3d", (e) => {
      const f = e.features && e.features[0];
      if (!f || !f.properties) return;
      map.getCanvas().style.cursor = "pointer";
      const p = f.properties;
      const msg = p.status === "no_flow"
        ? p.name + " (" + String(p.bank).toUpperCase() + ") · NO FLOW AT SAMPLING"
        : p.name + " (" + String(p.bank).toUpperCase() + ") · BOD " + p.bod + " MG/L · COD " + p.cod + " · TSS " + p.tss;
      tip.textContent = msg;
      tip.style.left = Math.min(window.innerWidth - 260, e.originalEvent.clientX + 12) + "px";
      tip.style.top = Math.max(54, e.originalEvent.clientY - 34) + "px";
      tip.hidden = false;
    });
    map.on("mouseleave", "gaps-drains-3d", () => {
      map.getCanvas().style.cursor = "";
      tip.hidden = true;
    });

    applyBasemap();
    rebuildMarkers();
    syncOverlayVisibility();
    startFlowAnimation();

    if (st.gapsMode && st.pollutedView === "sewage" && st.highlightGapId) {
      focusGapDrain(st.highlightGapId, false);
    } else if (!st.initialViewOpened && !handleInitialHash()) {
      fitDelhi(false);
    }
    if (st.sat.pending) applySatellite();
    if (optical && optical.isPending()) optical.applyChipLayer();
    if (wayback && wayback.isPending()) wayback.applyWaybackLayer();
  }

  function rebuildMarkers() {
    if (!st.map) return;
    Object.values(st.stationMarkers).forEach((m) => m.remove());
    st.stationMarkers = {};
    st.structMarkers.forEach((o) => o.marker.remove());
    st.structMarkers = [];

    const M = METRICS[st.metric];
    for (const stn of st.stations) {
      if (stn.lat == null) continue;
      const r = activeReading(stn.id);
      const val = r ? r[st.metric] : null;
      const flag = r && r.flags ? r.flags[st.metric] : null;
      const clsIdx = M.cls(val, flag);
      const cls = (stn.approx ? "approx " : "") + (SECONDARY_STATIONS.has(stn.id) ? "secondary " : "") + (CLOSE_ONLY_STATIONS.has(stn.id) ? "close-only " : "") + (st.selected === stn.id ? "selmk" : "");
      const ttl = stn.name + " · " + M.label + " " + (r ? fmt(val, flag) + " " + M.unit + " (" + monthLabel(r.month) + ")" : "no reading");
      const datedName = r && st.month === "latest" && r.month < st.meta.latest_usable_month
        ? stn.name + " · " + monthLabel(r.month) : stn.name;
      const mk = makeMarker(cls, [stn.lon, stn.lat], M.short(val, flag), datedName, ttl, () => select(stn.id, true), COLORS[clsIdx], LEFT_LABEL_STATIONS.has(stn.id));
      st.stationMarkers[stn.id] = mk;
    }

    for (const x of st.structures.structures) {
      if (MARKER_SKIP.has(x.id) || x.lat == null) continue;
      let cls = "sq", txt = "", group = "structures";
      if (x.type === "cluster") { cls = "cl"; group = "structures"; }
      else if (x.type === "drain") { cls = "dr"; txt = "D"; group = "drains"; }
      else if (x.type === "stp") { cls = "stp"; txt = "S"; group = "stps"; }
      const mk = makeMarker(cls, [x.lon, x.lat], txt, x.name.replace(/\s*\([^)]*\)/, ""),
        x.name + (x.approx ? " (approx)" : ""), () => showStructure(x.id), null, false);
      st.structMarkers.push({ group, marker: mk });
    }

    for (const g of liveSensorGroups()) {
      if (g.lat == null || g.lon == null) continue;
      const bod = g.params.bod ? g.params.bod.value : null;
      const doVal = g.params.do ? g.params.do.value : null;
      const badge = g.station_no + (bod != null ? " · " + bod.toFixed(1) : " CPCB");
      const ttl = "CPCB snapshot · " + sensorStamp([g]) + " (" + g.station_no + "): " + g.station_name + " · BOD " + (bod ?? "–") + " mg/L, DO " + (doVal ?? "–") + " mg/L";
      const mk = makeMarker("live", [g.lon, g.lat], bod != null ? String(Math.round(bod)) : "●", badge, ttl, () => {
        openDrawer();
        setTab("sources");
        const el = document.getElementById("live-sensors");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, null, false);
      st.structMarkers.push({ group: "live", marker: mk });
    }

    const rSites = ritual ? ritual.allSites() : [];
    const cntRit = $("#cnt-ritual");
    if (cntRit) cntRit.textContent = String(rSites.length);
    for (const site of rSites) {
      if (site.lat == null || site.lon == null) continue;
      const badge = site.kind === "ghat" ? "G" : "B";
      const ttl = site.name + " · " + (site.kind === "ghat" ? "Festival ghat & ritual waste" : "Bridge dumping & traffic bottleneck");
      const mk = makeMarker("rit", [site.lon, site.lat], badge, site.short_name || site.name, ttl, () => {
        if (ritual) ritual.focusSite(site.id, true);
      }, null, false);
      st.structMarkers.push({ group: "ritualSites", marker: mk });
    }
    updatePillarsSource();
    syncOverlayVisibility();
  }

  function setLayerVis(id, on) {
    if (st.map && st.map.getLayer(id)) st.map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  }

  function syncOverlayVisibility() {
    setLayerVis("drains", st.overlays.drains);
    setLayerVis("drains-glow", st.overlays.drains);
    setLayerVis("stp-outfalls", st.overlays.stps || st.overlays.drains);
    setLayerVis("stp-outfalls-glow", st.overlays.stps || st.overlays.drains);
    setLayerVis("pillars-3d", st.is3d && st.overlays.pillars);
    setLayerVis("pillars-rings", st.is3d && st.overlays.pillars);
    setLayerVis("gaps-drains-3d", st.is3d && st.overlays.gapDrains);
    setLayerVis("stp-3d", st.is3d && st.overlays.stps);
    setLayerVis("3d-buildings", st.is3d && st.overlays.buildings);
    setLayerVis("flow-particles-glow", st.overlays.flow);
    setLayerVis("flow-particles-core", st.overlays.flow);
    setLayerVis("blindspot-fill", st.overlays.blindspot);
    setLayerVis("blindspot-line", st.overlays.blindspot);

    for (const item of st.structMarkers) {
      item.marker.getElement().style.display = st.overlays[item.group] ? "" : "none";
    }
    document.querySelectorAll(".lchip[data-layer]").forEach((b) => {
      const k = b.dataset.layer;
      if (k in st.overlays) b.setAttribute("aria-pressed", String(!!st.overlays[k]));
    });
  }

  function setCamActive(id) {
    ["zoom-delhi", "zoom-upper", "zoom-basin"].forEach((k) => {
      const b = $("#" + k);
      if (b) b.classList.toggle("active", k === id);
    });
  }
  function fitDelhi(animate = true) {
    if (!st.map) return;
    stopOrbit();
    setCamActive("zoom-delhi");
    if (st.is3d) {
      const opts = { center: [77.268, 28.628], zoom: 11.5, pitch: 50, bearing: -16, padding: mapPadding() };
      animate ? st.map.flyTo({ ...opts, duration: 1100 }) : st.map.jumpTo(opts);
    } else {
      st.map.fitBounds([[77.12, 28.45], [77.42, 28.83]], { padding: mapPadding(), animate: !!animate, maxZoom: 11.4 });
    }
    syncTerrainForViewport();
  }
  function fitUpper(animate = true) {
    if (!st.map) return;
    stopOrbit();
    setCamActive("zoom-upper");
    syncTerrainForViewport(1.65);
    if (st.is3d) {
      const opts = { center: [77.26, 29.45], zoom: 8.4, pitch: 52, bearing: 12, padding: mapPadding() };
      animate ? st.map.flyTo({ ...opts, duration: 1200 }) : st.map.jumpTo(opts);
    } else {
      st.map.fitBounds([[76.90, 28.42], [77.65, 30.36]], { padding: mapPadding(), animate: !!animate, maxZoom: 9.2 });
    }
  }
  function fitFullBasin(animate = true) {
    if (!st.map) return;
    stopOrbit();
    setCamActive("zoom-basin");
    syncTerrainForViewport(1.5);
    if (st.is3d) {
      const opts = { center: [78.65, 27.55], zoom: 6.3, pitch: 40, bearing: 8, padding: mapPadding() };
      animate ? st.map.flyTo({ ...opts, duration: 1300 }) : st.map.jumpTo(opts);
    } else {
      st.map.fitBounds([[76.90, 25.30], [82.00, 30.38]], { padding: mapPadding(), animate: !!animate, maxZoom: 7.4 });
    }
  }

  /* ---------- 3D Orbit & Clean Recording Mode ---------- */
  function startOrbit() {
    if (!st.map) return;
    st.orbitOn = true;
    const btn = $("#btn-orbit");
    if (btn) { btn.classList.add("active"); btn.setAttribute("aria-pressed", "true"); }
    if (st.map.getPitch() < 35) st.map.easeTo({ pitch: 58, duration: 600 });
    st.orbitLastTs = 0;
    const tick = (ts) => {
      if (!st.orbitOn || !st.map) return;
      if (!st.orbitLastTs) st.orbitLastTs = ts;
      const dt = Math.min(0.08, (ts - st.orbitLastTs) / 1000);
      st.orbitLastTs = ts;
      st.map.rotateTo((st.map.getBearing() + dt * 7.5) % 360, { duration: 0 });
      st.orbitRaf = requestAnimationFrame(tick);
    };
    st.orbitRaf = requestAnimationFrame(tick);
  }
  function stopOrbit() {
    st.orbitOn = false;
    if (st.orbitRaf) { cancelAnimationFrame(st.orbitRaf); st.orbitRaf = 0; }
    const btn = $("#btn-orbit");
    if (btn) { btn.classList.remove("active"); btn.setAttribute("aria-pressed", "false"); }
  }
  function setCleanMode(on) {
    st.cleanMode = !!on;
    document.body.classList.toggle("clean-mode", st.cleanMode);
    const btn = $("#btn-clean");
    if (btn) { btn.classList.toggle("active", st.cleanMode); btn.setAttribute("aria-pressed", String(st.cleanMode)); }
    const ex = $("#exit-clean");
    if (ex) ex.hidden = !st.cleanMode;
    if (st.map) setTimeout(() => st.map.resize(), 60);
  }

  /* ---------- 7-Chapter Cinematic Story Flight Engine ---------- */
  const story = window.NADITANTRA_STORY;
  const cards = window.NADITANTRA_CARDS;
  let storyLang = "en", voiceEnabled = false;
  const tourMonth = () => st.month === "latest" ? st.meta.latest_usable_month : st.month;
  const playback = window.NADITANTRA_PLAYBACK;
  const water = playback.river();
  let riverEnabled = false;
  const player = playback.create(status => {
    const hi = storyLang === "hi";
    if (status === "silent") voiceEnabled = false;
    $("#voice-status").textContent = status === "silent"
      ? (hi ? "आवाज़ उपलब्ध नहीं। आप कहानी पढ़ सकते हैं।" : "Audio unavailable. The captions will continue.")
      : status === "device" ? (hi ? "डिवाइस की आवाज़" : "Using a device voice") : "";
    updatePlayback();
  });
  function updatePlayback() {
    const hi = storyLang === "hi";
    $("#story-voice").setAttribute("aria-pressed", String(voiceEnabled));
    $("#story-voice").textContent = hi ? "AI आवाज़" : "AI voice";
    $("#story-river").setAttribute("aria-pressed", String(riverEnabled));
    $("#story-river").textContent = hi ? "नदी की ध्वनि" : "River sound";
    $("#story-play").textContent = st.story.finished ? (hi ? "फिर चलाएँ" : "Replay")
      : st.story.playing ? (hi ? "रोकें" : "Pause") : (hi ? "चलाएँ" : "Play");
  }
  function flyChapter(ch, progress = 0) {
    if (!st.map) return;
    const duration = playback.duration(st.story.index, storyLang);
    const remaining = Math.max(0, 0.52 - progress) * duration;
    if (progress && !remaining) return;
    st.map.flyTo({ ...ch.camera, padding: mapPadding(),
      duration: reducedMotion.matches || !st.story.playing ? 0 : Math.round(remaining) });
  }
  function setStoryLanguage(lang) {
    storyLang = lang === "hi" ? "hi" : "en";
    const hi = storyLang === "hi";
    const language = $("#story-language");
    language.value = $("#story-language-live").value = storyLang;
    language.textContent = hi ? "English" : "हिन्दी";
    language.lang = hi ? "en" : "hi";
    language.setAttribute("aria-label", hi ? "Switch tour to English" : "हिन्दी में कहानी");
    $("#hero-fly span").lang = $("#story-dock").lang = storyLang;
    $("#hero-fly span").textContent = hi ? "कहानी सुनें · 60 सेकंड" : "Listen · 60s river tour";
    $("#story-share").textContent = hi ? "साझा करें" : "Share";
    $("#story-prev").title = hi ? "पिछला अध्याय" : "Previous chapter";
    $("#story-next").title = hi ? "अगला अध्याय" : "Next chapter";
    $("#story-exit").title = hi ? "कहानी बंद करें" : "Exit tour";
    for (const id of ["#story-prev", "#story-next", "#story-exit"]) $(id).setAttribute("aria-label", $(id).title);
    $("#story-dots").setAttribute("aria-label", hi ? "कहानी के अध्याय" : "Story chapters");
    $("#voice-status").textContent = "";
    refreshStory();
  }

  function refreshStory() {
    if (!st.story.active) return;
    st.story.chapters = buildStoryChapters();
    goStoryChapter(st.story.index, st.story.playing);
  }

  function buildStoryChapters() {
    const hi = storyLang === "hi";
    const storyMonth = tourMonth();
    const bodColor = row => {
      if (!Number.isFinite(row?.bod) || row.flags?.bod) return "";
      return row.bod > STD.bod ? "crit" : "sig";
    };
    const oxygenReading = row => {
      const reading = assessment.oxygen(row);
      if (!hi) return "Oxygen " + reading;
      return "ऑक्सीजन " + ({ "Unavailable": "उपलब्ध नहीं", "Below detection": "जाँच की सीमा से कम" }[reading] || reading);
    };
    const [palla, waz, isbt, okhla, asg] = ["palla", "wazirabad", "isbt", "okhla_barrage", "asgarpur"]
      .map(id => readingForMonth(id, storyMonth));
    const liveGroups = liveSensorGroups();
    const thumb = latestSceneThumb();
    const okhlaChip = optical ? optical.bestChipForHotspot("okhla_kalindi_kunj") : null;
    const okhlaStruct = st.structures.structures.find((x) => x.id === "okhla_barrage_struct");
    const njStruct = st.structures.structures.find((x) => x.id === "najafgarh_outfall");
    const mStr = cards.dateLabel(storyMonth, storyLang);

    return [
      {
        camera: { center: [77.584, 30.314], zoom: 10.6, pitch: 65, bearing: 26 },
        terrainExag: 1.85,
        metric: "bod",
        blindspot: false,
        metrics: [
          { text: (hi ? "कुल लंबाई 1,376 किमी" : "1,376 KM TOTAL LENGTH"), cls: "sig" },
          { text: (hi ? "हिमालयी क्षेत्र 0–172 किमी" : "0–172 KM HIMALAYAN REACH"), cls: "" },
        ],
        source: { title: "CWC / DDA Basin Profile", url: "https://cwc.gov.in/en/ybo/about_basin" },
        evidence: null,
      },
      {
        camera: { center: [77.232, 28.714], zoom: 13.5, pitch: 64, bearing: 164 },
        terrainExag: 1.3,
        metric: "bod",
        blindspot: false,
        metrics: [
          { text: (hi ? "पल्ला BOD " : "PALLA BOD ") + (palla ? fmt(palla.bod) + " mg/L" : "–"), cls: bodColor(palla) },
          { text: (hi ? "वज़ीराबाद BOD " : "WAZIRABAD BOD ") + (waz ? fmt(waz.bod) + " mg/L" : "–"), cls: bodColor(waz) },
          { text: (hi ? "स्नान का मानक ≤ 3 mg/L" : "BATHING NORM ≤ 3 MG/L"), cls: "" },
        ],
        source: { title: "CSE Agenda + DPCC " + mStr, url: "https://www.cseindia.org/content/downloadreports/12691" },
        evidence: null,
      },
      {
        camera: { center: [77.234, 28.690], zoom: 13.2, pitch: 65, bearing: 150 },
        terrainExag: 1.3,
        metric: "bod",
        blindspot: false,
        metrics: [
          { text: (hi ? "आईएसबीटी BOD " : "ISBT BOD ") + (isbt ? fmt(isbt.bod) + " mg/L" : "–"), cls: bodColor(isbt) },
          { text: oxygenReading(isbt), cls: "" },
          { text: mStr, cls: "warn" },
        ],
        source: { title: "CSE Load Study & CPCB CEPI", url: njStruct && njStruct.facts[0] ? njStruct.facts[0].url : "https://cpcb.nic.in/" },
        evidence: {
          title: "NAJAFGARH BASIN · CEPI 79.54",
          body: "Classed by CPCB as a Critically Polluted Area (Wazirpur, Naraina, Anand Parbat, Okhla). Animated magenta flow marks drain entry.",
          url: "https://cpcb.nic.in/industrial_pollution/New_Action_Plans/CEPI_Action%20Plan_Delhi.pdf",
          linkText: "READ CPCB CEPI PLAN →",
        },
      },
      {
        camera: { center: [77.258, 28.626], zoom: 13.4, pitch: 62, bearing: 142 },
        terrainExag: 1.3,
        metric: "bod",
        blindspot: false,
        ritualSites: true,
        metrics: [
          { text: (hi ? "दिल्ली के 7 पुल और घाट" : "7 DELHI BRIDGES & GHATS"), cls: "sig" },
        ],
        source: { title: "DPCC Sec 33A Directions (CPCB 2020)", url: "https://dpcc.delhi.gov.in/sites/default/files/DPCC/important-news/ganeshotsav_and_durga_pooja.pdf" },
        evidence: {
          title: "GOVERNANCE GAP & RITUAL-FIRST DESIGN",
          body: "Statutory bans and static roadside drop boxes have seen only partial compliance — wire mesh is often cut and metal bins carry a dustbin stigma. Durable change requires consistent enforcement paired with dignified, off-bridge flowing-water collection.",
          url: "https://cpcb.nic.in/openpdffile.php?id=TGF0ZXN0RmlsZS8yOTVfMTU4OTI3Mzk4Nl9tZWRpYXBob3RvMjI0MzY1LnBkZg",
          linkText: "READ CPCB 2020 GUIDELINES →",
        },
      },
      {
        camera: { center: [77.305, 28.548], zoom: 13.7, pitch: 65, bearing: 122 },
        terrainExag: 1.3,
        metric: "bod",
        blindspot: false,
        metrics: [
          { text: (hi ? "ओखला BOD " : "OKHLA BOD ") + (okhla ? fmt(okhla.bod) + " mg/L" : "–"), cls: bodColor(okhla) },
          { text: oxygenReading(okhla), cls: "" },
          { text: mStr, cls: "warn" },
        ],
        source: { title: "Rajya Sabha / CPCB Froth Reply", url: okhlaStruct && okhlaStruct.facts[0] ? okhlaStruct.facts[0].url : "https://theprint.in/" },
        evidence: {
          title: okhlaChip ? "10 M SENTINEL-2 // " + dayLabel(okhlaChip.date).toUpperCase() : "GEOLOCATED EVIDENCE // KALINDI KUNJ",
          img: okhlaChip ? okhlaChip.url : (thumb ? thumb.thumbnail : null),
          body: okhlaChip
            ? "10 m Sentinel-2 L2A pass (" + okhlaChip.local_cloud_pct.toFixed(1) + "% local cloud) over Okhla Barrage & Shahdara Drain outfall. CPCB monitored froth 2022–2024; barrage fall agitates detergent surfactants."
            : "CPCB monitored froth 2022–2024; Rajya Sabha reply confirms sudden barrage fall agitates detergent surfactants.",
          url: okhla && okhla.source_url ? okhla.source_url : "https://dpcc.delhi.gov.in/",
          linkText: "OPEN DPCC " + mStr.toUpperCase() + " PDF →",
        },
      },
      {
        camera: { center: [77.38, 28.54], zoom: 9.0, pitch: 48, bearing: -8 },
        terrainExag: 1.4,
        metric: "bod",
        blindspot: true,
        metrics: [
          { text: liveGroups.length + (hi ? " CPCB सेंसर" : " CPCB BASIN PROBES"), cls: "sig" },
          { text: (hi ? "सेंसर की तारीख · " : "Sensor date · ") + sensorStamp(liveGroups), cls: "crit" },
          { text: (hi ? "दिल्ली की जाँच · " : "Delhi lab · ") + mStr, cls: "warn" },
        ],
        source: { title: "CPCB RTWQMS Public Feed", url: "https://rtwqmsdb1.cpcb.gov.in/" },
        evidence: null,
      },
      {
        camera: { center: [77.3928, 28.4666], zoom: 10.4, pitch: 42, bearing: 10 },
        terrainExag: 1.5,
        metric: "bod",
        blindspot: true,
        metrics: [
          { text: (hi ? "असगरपुर BOD " : "Asgarpur BOD ") + (asg?.bod != null ? fmt(asg.bod) + " mg/L" : "–") + " · " + mStr, cls: bodColor(asg) },
          { text: (hi ? "नदी का BOD मानक ≤ " : "River BOD benchmark ≤ ") + STD.bod + " mg/L", cls: "warn" },
        ],
        source: { title: (hi ? "नाला चुनें और अपना अनुभव बताएँ" : "Choose a drain and share what you saw"), url: null, action: () => { exitStory(); showProgress(); } },
        evidence: null,
      },
    ].map((ch, index) => ({ ...ch, ...story.caption(index, storyLang) }));
  }

  function renderStoryDots() {
    const root = $("#story-dots");
    if (!root) return;
    fill(root, st.story.chapters.map((ch, idx) => h("button", {
      type: "button", role: "tab",
      "aria-selected": String(idx === st.story.index),
      text: ch.shortLabel,
      onclick: () => goStoryChapter(idx, st.story.playing),
    })));
  }

  function goStoryChapter(idx, keepPlaying) {
    const chs = st.story.chapters;
    if (!chs.length) return;
    idx = (idx + chs.length) % chs.length;
    st.story.finished = false;
    $("#story-progress-fill").style.width = "0%";
    $("#story-dock").scrollTop = 0;
    st.story.index = idx;
    if (typeof keepPlaying === "boolean") st.story.playing = keepPlaying;

    const ch = chs[idx];
    $("#story-num").textContent = String(idx + 1).padStart(2, "0") + " / " + String(chs.length).padStart(2, "0");
    $("#story-kicker").textContent = ch.kicker;
    $("#story-title").textContent = ch.title;
    $("#story-text").textContent = ch.text;

    const mRoot = $("#story-metrics");
    const srcEl = ch.source ? (ch.source.action
      ? h("button", { type: "button", class: "hud-btn primary story-action", text: ch.source.title + " →", onclick: ch.source.action })
      : h("a", { class: "story-src", href: ch.source.url, target: "_blank", rel: "noopener", text: (storyLang === "hi" ? "स्रोत · " : "Source · ") + ch.source.title + " ↗" })) : null;
    fill(mRoot, ch.metrics.map((m) => h("span", { class: "smetric " + (m.cls || ""), text: m.text })), srcEl);

    const evBox = $("#story-evidence");
    if (ch.evidence) {
      evBox.hidden = false;
      const details = h("details", { class: "story-proof" },
        h("summary", { text: storyLang === "hi" ? "प्रमाण देखें (अंग्रेज़ी में)" : "See evidence" }),
        ch.evidence.img ? h("img", { src: ch.evidence.img, alt: ch.evidence.title, loading: "lazy" }) : null,
        h("b", { text: ch.evidence.title }),
        h("div", { text: ch.evidence.body }),
        ch.evidence.url ? h("a", { href: ch.evidence.url, target: "_blank", rel: "noopener", text: ch.evidence.linkText || "OPEN SOURCE →" }) : null);
      details.addEventListener("toggle", () => {
        if (details.open && st.story.playing) $("#story-play").click();
      });
      fill(evBox, details);
    } else {
      evBox.hidden = true;
    }

    updatePlayback();
    renderStoryDots();

    // Sync 3D visual state for this chapter
    if (!st.is3d) { st.is3d = true; apply3DMode(false); }
    st.overlays.blindspot = !!ch.blindspot;
    st.overlays.ritualSites = !!ch.ritualSites;
    st.overlays.pillars = true;
    st.overlays.flow = !reducedMotion.matches;
    if (ch.metric && st.metric !== ch.metric) {
      st.metric = ch.metric;
      document.querySelectorAll("#metric-pills button").forEach((x) => x.classList.toggle("active", x.dataset.metric === st.metric));
      renderLegend(); rebuildMarkers(); renderStations();
    } else {
      syncOverlayVisibility();
    }

    if (st.map) {
      stopOrbit();
      if (ch.camera.zoom >= 12.0 && !st.vectorLoaded) ensureVectorLayers();
      syncTerrainForViewport(ch.camera.center[1] > 29.0 ? (ch.terrainExag || 1.8) : null, ch.camera.center[1]);
      flyChapter(ch);
    }
    const info = cards.describe(cards.chapter(idx, tourMonth(), st.readings), storyLang);
    try { history.replaceState(null, "", info.hash); } catch (_) {}
    player.start(idx, storyLang, voiceEnabled, st.story.playing);
    water.play(riverEnabled && st.story.playing);
  }

  function tickStory() {
    if (!st.story.active) return;
    st.story.raf = requestAnimationFrame(tickStory);
    const bar = $("#story-progress-fill");
    if (!st.story.playing) return;
    const pct = player.progress();
    if (bar) bar.style.width = (pct * 100).toFixed(1) + "%";
    if (pct >= 1) {
      if (st.story.index < st.story.chapters.length - 1) {
        goStoryChapter(st.story.index + 1, true);
      } else {
        st.story.playing = false;
        st.story.finished = true;
        water.close();
        updatePlayback();
        if (bar) bar.style.width = "100%";
      }
    }
  }

  function startStory(startIndex = 0, withVoice = false) {
    voiceEnabled = withVoice;
    // Some browsers populate the voice list asynchronously after the first lookup.
    try { window.speechSynthesis?.getVoices(); } catch { /* Captions still work. */ }
    if (st.gapsMode) setGapsMode(false, false);
    $("#left-rail").classList.add("collapsed");
    citizen.active("health");
    const sd = $("#season-dock"); if (sd) sd.hidden = true;
    document.body.classList.remove("season-active");
    if (optical) optical.clearChipLayer();
    st.story.chapters = buildStoryChapters();
    st.story.active = true;
    st.story.playing = !reducedMotion.matches;
    $("#tools-popover").hidden = true;
    $("#btn-tools").setAttribute("aria-expanded", "false");
    closeDrawer();
    document.body.classList.add("story-active");
    $("#story-dock").hidden = false;
    $("#btn-story").classList.add("active");
    $("#btn-story").textContent = "■ Exit Tour";
    goStoryChapter(startIndex, st.story.playing);
    $("#story-play").focus({ preventScroll: true });
    if (st.story.raf) cancelAnimationFrame(st.story.raf);
    st.story.raf = requestAnimationFrame(tickStory);
  }

  function exitStory() {
    player.stop();
    water.close();
    riverEnabled = false;
    voiceEnabled = false;
    if (st.map) st.map.stop();
    $("#voice-status").textContent = "";
    st.story.active = false;
    st.story.playing = false;
    if (st.story.raf) { cancelAnimationFrame(st.story.raf); st.story.raf = 0; }
    document.body.classList.remove("story-active");
    $("#story-dock").hidden = true;
    $("#btn-story").classList.remove("active");
    $("#btn-story").textContent = "Watch the river story";
    st.overlays.blindspot = false;
    st.overlays.ritualSites = false;
    syncOverlayVisibility();
    syncTerrainForViewport();
    try { if (location.hash.startsWith("#chapter=")) history.replaceState(null, "", location.pathname + location.search); } catch (_) {}
  }

  function setSheetFull(full) {
    $("#context-drawer").classList.toggle("drawer-mobile-full", full);
    const label = full ? "Show map above data" : "Expand data panel";
    $("#sheet-grip").setAttribute("aria-expanded", String(full));
    $("#sheet-grip").setAttribute("aria-label", label);
    $("#drawer-expand").setAttribute("aria-label", label);
    $("#drawer-expand").textContent = full ? "⤡" : "⤢";
    $("#drawer-expand").classList.toggle("active", full);
  }

  function openDrawer() {
    if (st.story.active) exitStory();
    document.body.classList.remove("season-active");
    $("#season-dock").hidden = true;
    if (st.cleanMode) setCleanMode(false);
    $("#hero-card").hidden = true;
    $("#context-drawer").classList.remove("collapsed");
    document.body.classList.remove("drawer-closed");
    const btn = $("#toggle-drawer");
    if (btn) { btn.setAttribute("aria-expanded", "true"); btn.setAttribute("aria-label", "Close data panel"); }
    if (window.innerWidth < 960) {
      $("#left-rail").classList.add("collapsed");
      $("#toggle-rail").setAttribute("aria-expanded", "false");
    }
    if (window.innerWidth < 960 && document.body.classList.contains("list-only")) setSheetFull(true);
  }
  function closeDrawer() {
    closeExpandedFrame();
    $("#context-drawer").classList.add("collapsed");
    if (window.innerWidth < 960) setSheetFull(false);
    if (location.hash.startsWith("#drain=")) clearViewHash();
    citizen.active("health");
    document.body.classList.add("drawer-closed");
    const btn = $("#toggle-drawer");
    if (btn) { btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-label", "Data and sources"); }
    if (st.syncFloatingLayout) st.syncFloatingLayout();
  }

  /* ---------- stations tab + longitudinal cliff SVG ---------- */
  function cliffChart() {
    const M = METRICS[st.metric];
    const pts = RIVER_ORDER.map((id) => {
      const stn = st.stations.find((x) => x.id === id);
      const r = activeReading(id);
      const v = r ? r[st.metric] : null;
      const fl = r && r.flags ? r.flags[st.metric] : null;
      const numVal = fl === "NIL" || fl === "BDL" ? null : v;
      return { id, name: stn ? stn.name.replace(" Bridge", "").replace(" Barrage", "") : id, v, fl, numVal };
    });
    if (!pts.some((p) => p.numVal != null || p.fl)) return h("p", { class: "note", text: "No " + M.label + " data for this period." });

    const W = 540, H = 156, X0 = 34, X1 = W - 40, Y0 = 22, Y1 = 122;
    const isLog = st.metric === "fc";
    const vals = pts.map((p) => p.numVal).filter((v) => v != null);
    const maxV = isLog ? Math.max(1e6, ...vals) : Math.max(M.limit * 2, ...vals) * 1.14;
    const sy = (val) => {
      if (isLog) {
        const lv = Math.log10(Math.max(100, val));
        const lmax = Math.log10(Math.max(10000, maxV));
        return Y1 - ((lv - 2) / Math.max(1, lmax - 2)) * (Y1 - Y0);
      }
      return Y1 - (Math.max(0, val) / maxV) * (Y1 - Y0);
    };
    const sx = (i) => X0 + (i / (pts.length - 1)) * (X1 - X0);

    const svg = s("svg", { viewBox: "0 0 " + W + " " + H, width: "100%", role: "img", "aria-label": M.label + " from Palla to Asgarpur" });
    svg.append(s("line", { x1: X0, x2: X1, y1: Y1, y2: Y1, stroke: "rgba(255,255,255,0.16)", "stroke-width": 1 }));
    const limY = sy(M.limit);
    svg.append(s("line", { x1: X0, x2: X1, y1: limY, y2: limY, stroke: "#00f6ff", "stroke-dasharray": "4 3", "stroke-width": 1, opacity: "0.75" }));
    svg.append(s("text", { x: X1, y: Math.max(11, limY - 4), "text-anchor": "end", style: "fill:#00f6ff;font-size:8.5px" }, M.limitText));

    const njX = (sx(1) + sx(2)) / 2;
    svg.append(s("line", { x1: njX, x2: njX, y1: Y0, y2: Y1, stroke: "#d96bff", "stroke-dasharray": "3 3", "stroke-width": 1.1 }));
    svg.append(s("text", { x: njX - 5, y: Y0 + 6, "text-anchor": "end", style: "fill:#d96bff;font-size:8.5px" }, "NAJAFGARH DRAIN"));

    let d = "";
    pts.forEach((p, i) => {
      if (p.numVal == null) return;
      d += (pts[i - 1]?.numVal != null ? " L" : "M") + sx(i).toFixed(1) + " " + sy(p.numVal).toFixed(1);
    });
    if (d) svg.append(s("path", { d, fill: "none", stroke: "rgba(255,255,255,0.55)", "stroke-width": 1.8 }));

    pts.forEach((p, i) => {
      const cx = sx(i);
      svg.append(s("text", { x: cx, y: H - 12, "text-anchor": "middle", class: st.selected === p.id ? "strong" : "", style: "font-size:8.5px" }, p.name.toUpperCase()));
      if (p.numVal == null) {
        if (p.fl) svg.append(s("text", { x: cx, y: Y1 - 10, "text-anchor": "middle", style: "fill:#ff8787;font-size:10px" }, fmt(p.v, p.fl)));
        svg.append(s("rect", { x: cx - 2.5, y: Y1 - 5, width: 5, height: 5, fill: "#38464c" }));
        return;
      }
      const cy = sy(p.numVal);
      const col = COLORS[M.cls(p.v, p.fl)];
      svg.append(s("circle", { cx, cy, r: st.selected === p.id ? 5.5 : 4.2, fill: col, stroke: "#000", "stroke-width": 1.5 }));
      svg.append(s("text", { x: cx, y: Math.max(10, cy - 8), "text-anchor": "middle", class: "mono strong", style: "font-size:9.5px" }, M.short(p.v, p.fl)));
    });

    return h("div", { class: "chartbox" },
      h("div", { class: "chhead" },
        h("b", { text: "LONGITUDINAL PROFILE // " + M.label + (isLog ? " (LOG)" : "") }),
        h("span", { class: "note mono", text: st.month === "latest" ? "LATEST VERIFIED" : monthLabel(st.month).toUpperCase() })),
      svg);
  }

  function renderStations() {
    const root = $("#tab-stations");
    const M = METRICS[st.metric];
    fill(root,
      h("h2", { text: "Monitoring Stations" }),
      h("p", { class: "lede", text: M.label + " (" + M.unit + "). " +
        (st.metric === "do" ? "Higher pillars mean more oxygen." : "Higher pillars mean more pollution on this measure.") +
        " Select a station for test results and sources." }),
      cliffChart(),
      h("div", { class: "cards" }, st.stations.map((stn) => {
        const r = activeReading(stn.id);
        const val = r ? r[st.metric] : null;
        const fl = r && r.flags ? r.flags[st.metric] : null;
        const ver = r ? (VERIF[r.verification] || [r.verification, "rev"]) : null;
        const cv = citizenVerdict(r);
        return h("button", {
          type: "button", class: "card" + (st.selected === stn.id ? " sel" : ""), "data-id": stn.id,
          onclick: () => select(stn.id, true),
        },
        h("div", { class: "nm" },
          h("b", { text: stn.name }),
          h("span", { class: "big", style: "color:" + COLORS[M.cls(val, fl)], text: r ? M.short(val, fl) : "–" },
            h("span", { class: "unit", text: " " + M.unit }))),
        h("div", { class: "verdict-line " + cv.cls, text: cv.badge }),
        h("div", { class: "note mono", style: "margin-top:2px", text: r ? (st.month === "latest" && r.month < st.meta.latest_usable_month ? "Older sample · " : "") + monthLabel(r.month) : "No sample" }),
        h("div", { class: "minirow" },
          ver ? h("span", { class: "tag " + ver[1], text: ver[0] }) : null,
          r && (r.do != null || (r.flags && r.flags.do)) ? h("span", { class: "tag", text: "O₂ " + fmt(r.do, r.flags && r.flags.do) }) : null,
          r && r.nh4n != null ? h("span", { class: "tag", text: "NH₄ " + r.nh4n }) : null));
      })),
      h("div", { id: "detail" }));
    if (st.selected) {
      const stn = st.stations.find((x) => x.id === st.selected);
      if (stn) renderDetail(stn);
    }
  }

  function select(id, fly) {
    st.selected = id;
    if (st.story.active) exitStory();
    openDrawer();
    document.querySelectorAll("#tab-stations .card").forEach((c) => c.classList.toggle("sel", c.dataset.id === id));
    Object.entries(st.stationMarkers).forEach(([sid, m]) => m.getElement().classList.toggle("selmk", sid === id));
    setTab("stations");
    const stn = st.stations.find((x) => x.id === id);
    if (fly && st.map && stn && stn.lat != null) {
      stopOrbit();
      st.map.flyTo({
        center: [stn.lon, stn.lat],
        zoom: Math.max(st.map.getZoom(), 12.6),
        pitch: st.is3d ? 62 : 0,
        padding: mapPadding(),
        duration: 850,
      });
    }
    if (stn) renderDetail(stn);
    const d = $("#detail");
    if (d) {
      d.tabIndex = -1;
      d.focus({ preventScroll: true });
      d.scrollIntoView({ behavior: reducedMotion.matches ? "instant" : "smooth", block: "start" });
    }
  }

  function downloadCsv(stn, rs) {
    const cols = ["station_id", "month", "source_id", "verification", "do", "do_flag", "ph", "bod", "cod", "nh4n", "po4", "fc", "source_url"];
    const esc = (v) => (v == null ? "" : '"' + String(v).replace(/"/g, '""') + '"');
    const lines = [cols.join(",")];
    for (const r of rs) {
      lines.push([r.station_id, r.month, r.source_id, r.verification, r.do, r.flags && r.flags.do, r.ph, r.bod, r.cod, r.nh4n, r.po4, r.fc, r.source_url].map(esc).join(","));
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }));
    a.download = "naditantra-" + stn.id + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function renderDetail(stn) {
    const rs = readingsFor(stn.id);
    const root = $("#detail");
    if (!root) return;
    const M = METRICS[st.metric];
    const structId = STATION_STRUCT[stn.id];
    const struct = structId && st.structures.structures.find((x) => x.id === structId);

    const best = {};
    for (const r of rs) if (r.verification !== "needs-review" && (!best[r.month] || (RANK[r.verification] || 0) > (RANK[best[r.month].verification] || 0))) best[r.month] = r;
    const months = Object.keys(best).sort();
    const vals = months.map(m => best[m][st.metric]);
    const maxV = Math.max(M.limit * 1.5, ...vals.map((v) => v || 0));

    const bars = months.length ? h("div", { class: "chartbox" },
      h("div", { class: "chhead" },
        h("b", { text: stn.name + " · " + M.label + " (" + M.unit + ")" }),
        h("span", { class: "note mono", text: M.limitText })),
      h("div", { class: "bars", role: "img", "aria-label": M.label + " history for " + stn.name },
        months.map((m) => {
          const r = best[m], v = r[st.metric], fl = r.flags && r.flags[st.metric];
          const nv = fl === "NIL" || fl === "BDL" ? null : v;
          return h("div", {
            class: "b",
            title: monthLabel(m) + ": " + fmt(v, fl) + " " + M.unit,
            style: "height:" + (nv == null ? 3 : Math.max(4, (nv / maxV) * 100)) + "%;background:" + COLORS[M.cls(v, fl)],
          });
        }),
        h("div", { class: "lim", style: "bottom:" + Math.min(96, (M.limit / maxV) * 100) + "%" })),
      h("div", { class: "barlab" }, months.map((m) => h("span", { text: monthLabel(m).replace("20", "'").toUpperCase() })))) :
      h("p", { class: "note", text: "No lab readings loaded." });

    const table = rs.length ? h("div", { class: "tablewrap" }, h("table", null,
      h("thead", null, h("tr", null, ["Month", "DO", "pH", "BOD", "COD", "NH4", "FC", "Tier", "Src"].map((c) => h("th", { text: c })))),
      h("tbody", null, rs.map((r) => {
        const v = VERIF[r.verification] || [r.verification, "rev"];
        const doBad = (r.flags && (r.flags.do === "NIL" || r.flags.do === "BDL")) || (r.do != null && r.do < STD.do);
        return h("tr", null,
          h("td", { text: monthLabel(r.month) }),
          h("td", { class: doBad ? "crit" : "", text: fmt(r.do, r.flags && r.flags.do) }),
          h("td", { text: fmt(r.ph) }),
          h("td", { class: r.bod != null && r.bod > STD.bod ? "over" : "", text: fmt(r.bod) }),
          h("td", { text: fmt(r.cod) }),
          h("td", { class: r.nh4n != null && r.nh4n > STD.nh4n ? "over" : "", text: fmt(r.nh4n) }),
          h("td", { class: r.fc != null && r.fc > STD.fc ? "over" : "", text: fmt(r.fc) }),
          h("td", null, h("span", { class: "tag " + v[1], text: v[0], title: r.source_id + (r.note ? " — " + r.note : "") })),
          h("td", null, r.source_url ? h("a", { href: r.source_url, target: "_blank", rel: "noopener", text: "PDF" }) : "–"));
      })))) : null;

    const latestR = activeReading(stn.id);
    const cv = citizenVerdict(latestR);
    const result = cards.station(stn, latestR);
    const evBlock = evidence ? evidence.renderForStation(stn.id) : null;
    fill(root,
      h("div", { class: "detailhead" },
        h("h3", { text: stn.name + (stn.cpcb_code ? " // CPCB " + stn.cpcb_code : "") })),
      h("div", { class: "verdict-box " + cv.cls },
        h("b", { text: cv.badge }),
        h("span", { text: cv.detail }),
        latestR && latestR.source_url
          ? h("a", { href: latestR.source_url, target: "_blank", rel: "noopener", text: "Verify in Govt PDF ↗" })
          : null),
      result ? h("button", { class: "hud-btn share-station", type: "button", text: "Share BOD result",
        "aria-haspopup": "dialog", onclick: () => window.NADITANTRA_SHARE.open(result) }) : null,
      h("p", { class: "lede", text: stn.role + "." }),
      ritual ? ritual.renderStationCallout(stn.id) : null,
      bars,
      rs.length ? progSection(
        "stn-table-" + stn.id,
        "Full Monthly Lab Table & CSV",
        rs.length + " verified readings · DO, pH, BOD, COD, NH₄, FC + source PDFs",
        rs.length + " ROWS",
        [
          h("div", { style: "display:flex;justify-content:space-between;align-items:center;gap:8px;margin:8px 0 6px;flex-wrap:wrap" },
            h("span", { class: "note mono", text: "POS: " + (stn.lat != null ? stn.lat.toFixed(5) + "°N, " + stn.lon.toFixed(5) + "°E" : "UNVERIFIED") }),
            h("button", { type: "button", class: "hud-btn", text: "EXPORT CSV", onclick: () => downloadCsv(stn, rs) })),
          table,
        ]
      ) : null,
      evBlock ? progSection(
        "stn-ev-" + stn.id,
        "Ground Photos & Linked Reports",
        "Dated visual evidence and agency reports for this stretch",
        "PROOF",
        [evBlock]
      ) : null,
      struct ? progSection(
        "stn-struct-" + stn.id,
        "Barrage & Infrastructure Facts",
        struct.name || "Verified engineering context",
        "FACTS",
        [factBlock(struct)]
      ) : null);
  }

  function factBlock(x) {
    return h("div", null, x.name ? h("h3", { text: x.name }) : null, x.summary ? h("p", { class: "lede", text: x.summary }) : null,
      h("ul", { class: "facts" }, x.facts.map((f) => h("li", null, f.text + " ", h("a", { href: f.url, target: "_blank", rel: "noopener", text: "[" + f.source_title + "]" })))));
  }

  function showStructure(id) {
    st.structFilter = "all";
    st.openSections.add("river-infra");
    if (st.story.active) exitStory();
    openDrawer();
    renderRiver();
    setTab("river");
    const el = document.getElementById("s-" + id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    const x = st.structures.structures.find((q) => q.id === id);
    if (x && st.map && x.lat != null) {
      stopOrbit();
      st.map.flyTo({ center: [x.lon, x.lat], zoom: Math.max(st.map.getZoom(), 12.6), pitch: st.is3d ? 62 : 0, padding: mapPadding(), duration: 850 });
    }
  }

  /* ---------- river & flow tab ---------- */
  const SEGCOL = { clean: "#4fd8ff", stressed: "#ffb547", critical: "#ff3b3b", recovering: "#52ffc8" };
  function profileSvg() {
    const P = st.profile, W = 540, X0 = 14, X1 = W - 14, BY = 54, BH = 18;
    const sx = (km) => X0 + (km / P.total_km) * (X1 - X0);
    const svg = s("svg", { viewBox: "0 0 " + W + " 172", role: "img", "aria-label": "River profile from Yamunotri to Prayagraj", width: "100%" });
    const ticks = [{ km: 0, t: "YAMUNOTRI", a: "start" }, { km: 172, t: "HATHNIKUND", a: "middle" }, { km: 978, t: "CHAMBAL", a: "middle" }, { km: 1376, t: "PRAYAGRAJ", a: "end" }];
    ticks.forEach((t, i) => {
      const y = i % 2 ? 18 : 34;
      svg.append(s("line", { x1: sx(t.km), x2: sx(t.km), y1: y + 4, y2: BY, stroke: "rgba(255,255,255,0.22)", "stroke-width": 1 }));
      svg.append(s("text", { x: sx(t.km), y, "text-anchor": t.a, class: "strong", style: "font-size:8.5px" }, t.t + " " + t.km + "KM"));
    });
    P.segments.forEach((sg) => svg.append(s("rect", { x: sx(sg.from), y: BY, width: Math.max(2, sx(sg.to) - sx(sg.from)), height: BH, fill: SEGCOL[sg.state] })));
    const dl = P.segments.find((q) => q.id === "delhi");
    const dx = sx(dl.from);
    svg.append(s("path", { d: "M" + dx + " " + (BY + BH) + " L90 106 M" + (dx + 3) + " " + (BY + BH) + " L" + (W - 90) + " 106", stroke: "#ff3b3b", fill: "none", "stroke-width": 1 }));
    svg.append(s("rect", { x: 90, y: 106, width: W - 180, height: 24, fill: "#ff3b3b" }));
    svg.append(s("text", { x: W / 2, y: 122, "text-anchor": "middle", style: "fill:#000;font-weight:700;font-size:10.5px" }, "WAZIRABAD → OKHLA · 22 KM"));
    svg.append(s("text", { x: W / 2, y: 148, "text-anchor": "middle", class: "strong", style: "font-size:10.5px" }, "< 2% OF RIVER LENGTH · > 80% OF TOTAL POLLUTION LOAD"));
    svg.append(s("text", { x: W / 2, y: 164, "text-anchor": "middle", style: "font-size:8.5px" }, "SEGMENTS: CWC & DDA · CHAMBAL MARK DERIVED"));
    return svg;
  }

  function flowHydrograph() {
    const pts = st.flow.filter((f) => f.orb_gauge_m != null);
    if (!pts.length) return null;
    const W = 540, H = 152, X0 = 42, X1 = W - 14, Y0 = 18, Y1 = 118;
    const gauges = pts.map((p) => p.orb_gauge_m);
    const minG = Math.min(203.2, ...gauges) - 0.3;
    const maxG = Math.max(205.8, ...gauges) + 0.3;
    const sx = (i) => X0 + (pts.length === 1 ? (X1 - X0) / 2 : (i / (pts.length - 1)) * (X1 - X0));
    const sy = (g) => Y1 - ((g - minG) / (maxG - minG)) * (Y1 - Y0);

    const svg = s("svg", { viewBox: "0 0 " + W + " " + H, width: "100%", role: "img", "aria-label": "Old Railway Bridge flood gauge hydrograph" });
    const dy = sy(STD.orbDanger), wy = sy(STD.orbWarn);
    svg.append(s("line", { x1: X0, x2: X1, y1: dy, y2: dy, stroke: "#ff3b3b", "stroke-dasharray": "4 3", "stroke-width": 1 }));
    svg.append(s("text", { x: X1, y: dy - 4, "text-anchor": "end", style: "fill:#ff6b6b;font-size:8.5px" }, "DANGER 205.33M"));
    svg.append(s("line", { x1: X0, x2: X1, y1: wy, y2: wy, stroke: "#ffb547", "stroke-dasharray": "3 3", "stroke-width": 1 }));
    svg.append(s("text", { x: X1, y: wy - 4, "text-anchor": "end", style: "fill:#ffb547;font-size:8.5px" }, "WARNING 204.50M"));
    svg.append(s("line", { x1: X0, x2: X1, y1: Y1, y2: Y1, stroke: "rgba(255,255,255,0.16)" }));

    const lineD = pts.map((p, i) => (i ? "L" : "M") + sx(i).toFixed(1) + " " + sy(p.orb_gauge_m).toFixed(1)).join(" ");
    const areaD = lineD + " L" + sx(pts.length - 1).toFixed(1) + " " + Y1 + " L" + sx(0).toFixed(1) + " " + Y1 + " Z";
    svg.append(s("path", { d: areaD, fill: "#00f6ff", opacity: "0.1" }));
    svg.append(s("path", { d: lineD, fill: "none", stroke: "#00f6ff", "stroke-width": 1.8 }));

    const peak = pts.reduce((a, b) => (b.orb_gauge_m > a.orb_gauge_m ? b : a), pts[0]);
    pts.forEach((p, i) => {
      const cx = sx(i), cy = sy(p.orb_gauge_m);
      const col = p.orb_gauge_m >= STD.orbDanger ? "#ff3b3b" : p.orb_gauge_m >= STD.orbWarn ? "#ffb547" : "#00f6ff";
      svg.append(s("circle", { cx, cy, r: p === peak ? 4.8 : 3.2, fill: col, stroke: "#000", "stroke-width": 1.2 }));
      if (i === 0 || i === pts.length - 1 || p === peak || i % 3 === 0) {
        svg.append(s("text", { x: cx, y: H - 12, "text-anchor": "middle", style: "font-size:8.5px" }, p.date.slice(5)));
      }
      if (p === peak) {
        svg.append(s("text", { x: cx, y: Math.max(11, cy - 8), "text-anchor": "middle", class: "mono strong", style: "font-size:9.5px" }, peak.orb_gauge_m.toFixed(2) + "M"));
      }
    });

    return h("div", { class: "chartbox" },
      h("div", { class: "chhead" },
        h("b", { text: "Old Railway Bridge water level · " + dayLabel(pts[0].date) + " – " + dayLabel(pts[pts.length - 1].date) }),
        h("span", { class: "note mono", text: "PEAK " + peak.orb_gauge_m + "M · " + dayLabel(peak.date).toUpperCase() })),
      svg,
      h("details", { style: "margin-top:6px" },
        h("summary", { class: "note mono", style: "cursor:pointer", text: "INSPECT ALL " + st.flow.length + " PARSED IFC BULLETINS & PDFS" }),
        h("div", { class: "tablewrap" }, h("table", null,
          h("thead", null, h("tr", null, ["Date", "ORB (m)", "Okhla (cusecs)", "PDF"].map((c) => h("th", { text: c })))),
          h("tbody", null, [...st.flow].reverse().map((f) => h("tr", null,
            h("td", { text: dayLabel(f.date) }),
            h("td", { class: f.orb_gauge_m >= STD.orbDanger ? "crit" : f.orb_gauge_m >= STD.orbWarn ? "over" : "", text: f.orb_gauge_m != null ? f.orb_gauge_m.toFixed(2) : "–" }),
            h("td", { text: f.okhla_cusecs != null ? f.okhla_cusecs.toLocaleString("en-US") : "–" }),
            h("td", null, f.source_url ? h("a", { href: f.source_url, target: "_blank", rel: "noopener", text: "PDF" }) : "–"))))))));
  }

  function renderRiver() {
    const root = $("#tab-river");
    const P = st.profile;
    const filters = [["all", "ALL"], ["barrage", "BARRAGES"], ["drain", "DRAINS"], ["stp", "STPS"], ["cluster", "CLUSTERS"]];
    const items = st.structures.structures.filter((x) => st.structFilter === "all" || x.type === st.structFilter);

    fill(root,
      h("h2", { text: "Basin Profile & Flow" }),
      h("p", { class: "lede", text: "Almost all fresh flow is impounded at Wazirabad. Below it, the 22 km Delhi corridor carries over 80% of the Yamuna's pollution load." }),
      h("div", { class: "chartbox" },
        h("div", { class: "chhead" }, h("b", { text: "RIVER PROFILE // YAMUNOTRI TO PRAYAGRAJ (1,376 KM)" })),
        profileSvg()),
      h("div", { class: "seg" }, P.segments.flatMap((sg) => [h("i", { style: "background:" + SEGCOL[sg.state] }),
        h("div", null, h("b", { class: "mono", style: "font-size:11px", text: sg.label.toUpperCase() + " (" + sg.from + "–" + sg.to + " KM) " }), h("span", { class: "note", text: sg.note }))])),
      flowHydrograph(),
      progSection(
        "river-infra",
        "Infrastructure, Drains & Pressure Points",
        "Filter barrages, drains, STPs, and industrial clusters along the corridor",
        items.length + " ITEMS",
        [
          h("div", { class: "filterbar", style: "margin-top:8px" }, filters.map(([val, lbl]) => h("button", {
            type: "button", class: st.structFilter === val ? "active" : "", text: lbl,
            onclick: () => { st.structFilter = val; renderRiver(); },
          }))),
          items.map((x) => h("div", { id: "s-" + x.id, class: "card", style: "margin-bottom:6px" },
            h("div", { class: "nm" }, h("b", { text: x.name }), h("span", { class: "tag " + x.type, text: x.type })),
            factBlock({ ...x, name: "", summary: x.summary }),
            h("div", { class: "cardfoot" },
              h("span", { class: "note mono", text: (x.approx ? "APPROX · " : "") + x.coords_source }),
              x.lat != null ? h("button", { type: "button", class: "linkbtn", text: "LOCATE 3D →", onclick: () => {
                stopOrbit();
                if (st.map) st.map.flyTo({ center: [x.lon, x.lat], zoom: 13.0, pitch: st.is3d ? 62 : 0, padding: mapPadding(), duration: 900 });
              } }) : null))),
        ]
      ),
      progSection(
        "river-loads",
        "Basin-Wide Pollution Loads & Attribution Rule",
        "CSE/CPCB load share summaries and attribution discipline",
        st.structures.loads.length + " NOTES",
        [
          st.structures.loads.map((x) => h("div", { class: "card", style: "margin:8px 0 6px" }, h("b", { class: "mono", style: "font-size:11.5px", text: x.name.toUpperCase() }), factBlock({ ...x, name: "" }))),
          h("p", { class: "warn", text: "Every claim cites a dated public source. Naditantra never attributes a drain's pollution load to a named company without a dated regulator order." }),
        ]
      ));
  }

  /* ---------- satellite tab ---------- */
  function satStatus(msg, bad) {
    const el = $("#satstatus");
    if (el) { el.textContent = msg; el.className = "status" + (bad ? " bad" : ""); }
  }
  function satUrl(layer, date) {
    return "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/" + layer.gibs_layer + "/default/" + date + "/" +
      layer.tile_matrix_set + "/{z}/{y}/{x}." + layer.ext;
  }
  function applySatellite() {
    const map = st.map;
    if (!map) return;
    if (!map.isStyleLoaded() && !map.getLayer("river-delhi")) { st.sat.pending = true; return; }
    st.sat.pending = false;
    if (map.getLayer("sat")) map.removeLayer("sat");
    if (map.getSource("sat")) map.removeSource("sat");
    if (!st.sat.on) { satStatus("NASA GIBS TIME-SERIES OVERLAY OFF · ESRI WORLD IMAGERY ACTIVE BY DEFAULT (EOX SENTINEL-2 10M IN S2 MODE)."); return; }
    const layer = st.layers.find((l) => l.id === st.sat.layerId) || st.layers[0];
    const date = st.sat.date;
    map.addSource("sat", { type: "raster", tiles: [satUrl(layer, date)], tileSize: 256, maxzoom: layer.maxzoom });
    map.addLayer({ id: "sat", type: "raster", source: "sat", paint: { "raster-opacity": st.sat.opacity } }, "river-upper-glow");
    satStatus("ACTIVE: " + layer.label.toUpperCase() + " // " + dayLabel(date).toUpperCase());
  }

  function renderSatellite() {
    const root = $("#tab-satellite");
    const iso = (d) => d.toISOString().slice(0, 10);
    const first = st.layers[0];
    const lag = (first && first.latency_days) || 1;
    const def = iso(new Date(Date.now() - lag * 86400000));
    st.sat.date = st.sat.date || def;
    st.sat.layerId = st.sat.layerId || (first && first.id);

    const sel = h("select", { id: "satlayer", "aria-label": "NASA GIBS layer", onchange: (e) => { st.sat.layerId = e.target.value; if (st.sat.on) applySatellite(); } },
      st.layers.map((l) => h("option", { value: l.id, selected: l.id === st.sat.layerId, text: l.label + (l.verified ? " ✓" : " (UNCHECKED)") })));
    const date = h("input", { type: "date", id: "satdate", value: st.sat.date, max: def, min: "2013-01-01", "aria-label": "Imagery date",
      onchange: (e) => { st.sat.date = e.target.value; if (st.sat.on) applySatellite(); } });
    const btn = h("button", { type: "button", class: "hud-btn" + (st.sat.on ? " primary" : ""), id: "satbtn", "aria-pressed": String(st.sat.on),
      text: st.sat.on ? "HIDE GIBS OVERLAY" : "ENGAGE GIBS OVERLAY",
      onclick: () => { st.sat.on = !st.sat.on; renderSatellite(); applySatellite(); } });
    const op = h("input", { type: "range", min: "20", max: "100", value: String(Math.round(st.sat.opacity * 100)), "aria-label": "Satellite opacity",
      oninput: (e) => {
        st.sat.opacity = Number(e.target.value) / 100;
        if (st.map && st.map.getLayer("sat")) st.map.setPaintProperty("sat", "raster-opacity", st.sat.opacity);
      } });

    const scenes = (st.scenesDoc && Array.isArray(st.scenesDoc.scenes)) ? st.scenesDoc.scenes : (Array.isArray(st.scenesDoc) ? st.scenesDoc : []);
    const byDate = {};
    for (const x of scenes) {
      const d = (x.datetime || x.date || "").slice(0, 10);
      if (!d) continue;
      if (!byDate[d] || (x.cloud ?? 999) < (byDate[d].cloud ?? 999)) byDate[d] = { ...x, day: d };
    }
    const uniqScenes = Object.values(byDate).sort((a, b) => (a.day < b.day ? 1 : -1));

    const scenesBlock = uniqScenes.length ? h("div", null,
      h("h3", { text: "Low-Cloud Sentinel-2 L2A Passes (" + scenes.length + " Tiles)" }),
      h("p", { class: "note", text: "Earth Search STAC over Delhi corridor. Click LOAD HLS to align NASA's 30 m Sentinel-2 HLS layer to that exact cloud-free pass." }),
      h("div", { class: "tablewrap" }, h("table", null,
        h("thead", null, h("tr", null, ["Pass Date", "Cloud %", "Preview", "Action"].map((c) => h("th", { text: c })))),
        h("tbody", null, uniqScenes.slice(0, 10).map((x) => h("tr", null,
          h("td", { text: dayLabel(x.day) }),
          h("td", { text: x.cloud != null ? x.cloud.toFixed(1) + "%" : "–" }),
          h("td", null, x.thumbnail ? h("a", { href: x.thumbnail, target: "_blank", rel: "noopener", text: "JPG" }) : "–"),
          h("td", null, h("button", { type: "button", class: "linkbtn", text: "LOAD HLS", onclick: () => {
            st.sat.layerId = "hls"; st.sat.date = x.day; st.sat.on = true;
            renderSatellite(); applySatellite();
          } })))))))) :
      h("p", { class: "note", text: "No Sentinel-2 scene catalogue found. Run `yamuna scenes`." });

    const chipInspector = optical ? optical.renderHotspotInspector(renderSatellite) : null;
    const waybackPanel = wayback ? wayback.renderWaybackPanel(renderSatellite) : null;
    const evidenceTimeline = evidence ? evidence.renderTimeline(renderSatellite) : null;

    const gibsBox = h("div", { class: "chartbox" },
      h("div", { class: "chhead" }, h("b", { text: "NASA GIBS DAILY SATELLITE OVERLAY" })),
      h("div", { class: "field", style: "margin-top:0" }, sel),
      h("div", { class: "field" }, date, btn),
      h("div", { class: "field", style: "margin-bottom:4px" }, h("span", { class: "micro", text: "OPACITY" }), op),
      h("p", { id: "satstatus", class: "status", style: "margin:0", text: st.sat.on ? "ACTIVE: " + dayLabel(st.sat.date).toUpperCase() : "NASA GIBS TIME-SERIES OVERLAY OFF." }));

    const validationNote = h("p", { class: "note", style: "margin-top:8px" },
      "Optical validation: offline Sentinel-2 L2A tests (Jun/Sep/Dec 2026) confirmed ~88–100% of naive bright-white froth hits are SWIR-bright bridges/shoals while narrow foam bands blur inside 10 m pixels; automated froth/hyacinth alerts therefore remain withheld.");

    fill(root,
      h("h2", { text: "Satellite & Ground Evidence" }),
      h("p", { class: "lede", text: "Compare satellite images with dated ground photos. At 10 metres per pixel, Sentinel-2 cannot reliably distinguish foam from bright bridges or sandbanks." }),
      chipInspector,
      waybackPanel ? progSection(
        "sat-wayback",
        "Historical Sub-Meter Imagery (2011–2025)",
        "10 dated Esri World Imagery Wayback captures streamed directly with attribution",
        "WAYBACK",
        [waybackPanel]
      ) : null,
      evidenceTimeline ? progSection(
        "sat-evidence",
        "Ground-Truth Photos & Reports Timeline",
        "CC-licensed field photos and dated agency/news reports aligned with lab data",
        "EVIDENCE",
        [evidenceTimeline]
      ) : null,
      progSection(
        "sat-gibs",
        "NASA GIBS & Sentinel-2 Pass Catalog",
        "Researcher tools: daily GIBS tile overlays, STAC scene list & validation note",
        uniqScenes.length + " PASSES",
        [gibsBox, scenesBlock, validationNote]
      ));
  }

  /* ---------- Phase 3B: Citizen Modes, Why Polluted & Synchronized Dry vs Monsoon ---------- */
  function updateRiverSeasonPaint(month) {
    const map = st.map;
    if (!map || !map.getLayer("river-delhi")) return;
    const isMonsoon = month === "2026-09";
    map.setPaintProperty("river-delhi", "line-color", isMonsoon ? "#ffb547" : "#ff3b3b");
    if (map.getLayer("river-delhi-glow")) {
      map.setPaintProperty("river-delhi-glow", "line-color", isMonsoon ? "#ffb547" : "#ff2e3b");
      map.setPaintProperty("river-delhi-glow", "line-opacity", isMonsoon ? 0.44 : 0.58);
    }
  }

  function setGapsMode(on, openConsoleTab = false) {
    st.gapsMode = !!on;
    document.body.classList.toggle("gaps-active", st.gapsMode);

    if (st.gapsMode) {
      if (st.story.active) exitStory();
      if (!st.is3d) { st.is3d = true; apply3DMode(false); }
      st.overlays.gapDrains = true;
      st.overlays.blindspot = true;
      st.overlays.stps = true;
      st.overlays.ritualSites = true;
      if (openConsoleTab) {
        openDrawer();
        setTab("gaps");
      }
    } else {
      st.overlays.gapDrains = false;
      st.overlays.blindspot = false;
      st.overlays.ritualSites = false;
      const tip = $("#gap-tip");
      if (tip) tip.hidden = true;
    }
    updateStpColors();
    syncOverlayVisibility();
  }

  function clearViewHash() {
    if (/^#(drain|view|station|structure)=/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search);
  }

  function focusGapDrain(id, openTab = true) {
    const d = ((st.gaps && st.gaps.drains) || []).find((x) => x.id === id);
    if (!d) return;
    if (!st.gapsMode || st.citizenMode !== "polluted") setCitizenMode("polluted", { fly: false });
    st.highlightGapId = id;
    st.pollutedView = "sewage";
    st.overlays.gapDrains = true;
    st.overlays.ritualSites = false;
    syncOverlayVisibility();
    if (openTab) {
      openDrawer();
      renderGaps();
      setTab("gaps");
      const picker = $(".progress-card select");
      const hash = "#drain=" + encodeURIComponent(id) + (storyLang === "hi" ? "&lang=hi" : "");
      if (location.hash !== hash) history.replaceState(null, "", hash);
      if (picker) picker.focus({ preventScroll: true });
    }
    if (st.mapLoaded && d.lat != null) {
      stopOrbit();
      if (!st.vectorLoaded) ensureVectorLayers();
      st.map.flyTo({ center: [d.lon, d.lat], zoom: 13.5, pitch: st.is3d ? 58 : 0, padding: mapPadding(), duration: 900 });
    }
  }

  function setActiveMonth(m) {
    st.month = m;
    const msel = $("#month-sel");
    if (msel) msel.value = m;
    const activeMo = m === "latest" ? st.meta.latest_usable_month : m;
    updateRiverSeasonPaint(activeMo);
    rebuildMarkers();
    renderStations();
    renderHeroCard();
    refreshStory();
  }

  function applySeasonComparison(month, hotspotId, { fly = true } = {}) {
    st.seasonMonth = month || st.seasonMonth || "2026-09";
    st.seasonHotspot = hotspotId || st.seasonHotspot || "okhla_kalindi_kunj";
    const isDry = st.seasonMonth === "2026-06";

    setActiveMonth(st.seasonMonth);

    const dryBtn = $("#season-dry");
    const monBtn = $("#season-monsoon");
    if (dryBtn) dryBtn.classList.toggle("active", isDry);
    if (monBtn) monBtn.classList.toggle("active", !isDry);

    document.querySelectorAll(".sd-hs-btns button").forEach((b) => {
      b.classList.toggle("active", b.dataset.hs === st.seasonHotspot);
    });

    const drapeBtn = $("#season-drape-toggle");
    if (drapeBtn) {
      drapeBtn.textContent = st.seasonDrape ? "Satellite image on" : "Satellite image off";
      drapeBtn.setAttribute("aria-pressed", String(st.seasonDrape));
    }

    let satHit = null;
    if (optical) {
      satHit = optical.showHotspotMonth(st.seasonHotspot, st.seasonMonth, {
        drape: st.seasonDrape,
        fly,
        mode: "enhanced",
      });
    }

    const ok = readingForMonth("okhla_barrage", st.seasonMonth);
    const asg = readingForMonth("asgarpur", st.seasonMonth);
    const isbt = readingForMonth("isbt", st.seasonMonth);
    const waz = readingForMonth("wazirabad", st.seasonMonth);
    const verdictEl = $("#season-verdict");
    if (verdictEl) {
      const atOkhla = st.seasonHotspot === "okhla_kalindi_kunj";
      const sample = atOkhla ? ok : isbt;
      const name = atOkhla ? "Okhla Barrage" : "ISBT Bridge";
      const adjacent = atOkhla ? asg : waz;
      const reading = citizen.comparison(sample?.bod, STD.bod);
      const headline = name + " · " + monthLabel(st.seasonMonth) + " · " +
        (reading.tone ? "BOD " + fmt(sample.bod) + " mg/L (" + reading.label + ")" : reading.label);
      const sub = "Dissolved oxygen at " + name + " was reported as " + assessment.oxygen(sample) +
        ". At " + (atOkhla ? "Asgarpur" : "Wazirabad") + " it was " + assessment.oxygen(adjacent) +
        ". Two samples alone cannot isolate the effect of river flow.";
      const cls = citizenVerdict(sample).cls;
      const festNote = !isDry && st.seasonHotspot === "okhla_kalindi_kunj"
        ? h("div", { class: "sd-fest" },
            "During festival season, what happens to flowers, idols and wrapping at the river? ",
            h("button", { type: "button", class: "linkbtn", text: "Visarjan & Bridges →", onclick: () => ritual && ritual.openRitualView("kalindi_kunj_bridge") }))
        : null;
      fill(verdictEl,
        h("div", { class: "sd-v-head " + cls, text: headline }),
        h("p", { class: "sd-v-sub", text: sub }),
        festNote);
    }

    const tblBox = $("#season-table-box");
    if (tblBox) {
      const compIds = [["palla", "Palla"], ["isbt", "ISBT Bridge"], ["okhla_barrage", "Okhla Barrage"], ["asgarpur", "Asgarpur"]];
      const otherMo = isDry ? "2026-09" : "2026-06";
      fill(tblBox, h("table", null,
        h("thead", null, h("tr", null, [
          "Station",
          isDry ? "Jun BOD" : "Sep BOD",
          isDry ? "Jun O₂" : "Sep O₂",
          "Limit",
          isDry ? "vs Sep" : "vs Jun",
        ].map((c) => h("th", { text: c })))),
        h("tbody", null, compIds.map(([sid, lbl]) => {
          const cur = readingForMonth(sid, st.seasonMonth);
          const oth = readingForMonth(sid, otherMo);
          const cb = cur ? cur.bod : null;
          const ob = oth ? oth.bod : null;
          const mult = cb != null ? (cb <= STD.bod ? "OK" : (cb / STD.bod).toFixed(cb >= 30 ? 0 : 1).replace(/\.0$/, "") + "×") : "–";
          let dTxt = "–", dCls = "season-delta";
          if (cb != null && ob != null && ob > 0) {
            const pct = Math.round(((cb - ob) / ob) * 100);
            dTxt = (pct > 0 ? "+" : "") + pct + "%";
            dCls += pct < 0 ? " better" : pct > 0 ? " worse" : "";
          }
          const doBad = cur && ((cur.flags && cur.flags.do === "NIL") || (cur.do != null && cur.do < 5));
          return h("tr", null,
            h("td", { text: lbl }),
            h("td", { class: cb > 30 ? "crit" : cb > 3 ? "over" : "", text: cur ? fmt(cur.bod) : "–" }),
            h("td", { class: doBad ? "crit" : "", text: cur ? fmt(cur.do, cur.flags && cur.flags.do) : "–" }),
            h("td", { class: cb > 30 ? "crit" : cb > 3 ? "over" : "", text: mult }),
            h("td", { class: dCls, text: dTxt }));
        }))));
    }

    const metaEl = $("#season-sat-meta");
    if (metaEl) {
      metaEl.textContent = satHit && satHit.chip
        ? "10 m Sentinel-2: " + dayLabel(satHit.chip.date) + " (" + satHit.chip.local_cloud_pct.toFixed(0) + "% cloud)"
        : "10 m Sentinel-2 L2A";
    }
    const pdfLink = $("#season-pdf-link");
    const refRow = st.seasonHotspot === "okhla_kalindi_kunj" ? ok : isbt;
    if (pdfLink) pdfLink.hidden = !refRow?.source_url;
    if (pdfLink && refRow && refRow.source_url) {
      pdfLink.href = refRow.source_url;
    }
  }

  function setCitizenMode(mode, { fly = true } = {}) {
    clearViewHash();
    st.citizenMode = mode;
    if (st.story.active) exitStory();
    const pop = $("#tools-popover");
    if (pop) { pop.hidden = true; const bt = $("#btn-tools"); if (bt) bt.setAttribute("aria-expanded", "false"); }

    citizen.active(mode === "season" ? "health" : mode);
    $("#toggle-rail").setAttribute("aria-expanded", "false");
    $("#left-rail").classList.add("collapsed");
    document.body.classList.toggle("season-active", mode === "season");

    const seasonDock = $("#season-dock");
    if (mode === "health") {
      if (seasonDock) seasonDock.hidden = true;
      if (optical) optical.clearChipLayer();
      setGapsMode(false, false);
      closeDrawer();
      const hero = $("#hero-card");
      hero.hidden = false;
      hero.classList.remove("is-minimized");
      hero.scrollTop = 0;
      $("#hero-collapse").setAttribute("aria-expanded", "true");
      $("#hero-collapse").textContent = "−";
      $("#hero-collapse").title = "Collapse 22 km overview";
      setActiveMonth("latest");
      if (fly) fitDelhi(true);
    } else if (mode === "polluted") {
      $("#hero-card").hidden = true;
      if (seasonDock) seasonDock.hidden = true;
      if (optical) optical.clearChipLayer();
      st.pollutedView = "overview";
      setActiveMonth(st.gaps?.report_month || "latest");
      setGapsMode(true, true);
      renderGaps();
      if (fly) fitDelhi(true);
    } else if (mode === "season") {
      $("#hero-card").hidden = true;
      setGapsMode(false, false);
      closeDrawer();
      if (seasonDock) seasonDock.hidden = false;
      applySeasonComparison(st.seasonMonth, st.seasonHotspot, { fly });
    }
  }

  function renderGaps() {
    const root = $("#tab-gaps");
    if (!root) return;
    if (!st.gaps) {
      fill(root, h("h2", { text: "Verified Gaps Audit" }), h("p", { class: "note", text: "No gaps.json loaded." }));
      return;
    }
    const G = st.gaps;
    const S = assessment.audit(G);
    const period = monthLabel(G.report_month);
    const progressRows = window.NADITANTRA_PROGRESS.records(G);
    const tracker = st.pollutedView === "sewage" && window.NADITANTRA_PROGRESS.render({
      h, gaps: G, rows: progressRows, selected: st.highlightGapId, focus: focusGapDrain, monthLabel, dayLabel,
    });
    const liveCount = liveSensorGroups().length;

    const score = h("div", { class: "gap-score" },
      h("div", { class: "gstat bad" },
        h("small", { text: S.drains_total + " DPCC DRAINS" }),
        h("b", { text: (S.drains_exceeding_bod ?? "–") + " / " + S.drains_total }),
        h("span", { text: "EXCEED 30 MG/L BOD · " + (S.drains_no_flow ?? 0) + " NO FLOW" })),
      h("div", { class: "gstat warn" },
        h("small", { text: S.units + " CURATED STP UNITS" }),
        h("b", { text: S.failed + " / " + S.sampled }),
        h("span", { text: "FAILED AMONG SAMPLED · " + S.rehab + " IN REHAB" })),
      h("div", { class: "gstat sig" },
        h("small", { text: "BASIN SNAPSHOT" }),
        h("b", { text: liveCount + " sensors" }),
        h("span", { text: sensorStamp(liveSensorGroups()) })));

    // 22 DPCC Monitored Drains (Sep 2026)
    const flagged = progressRows.filter(row => row.review);
    const dFilters = [["all", "ALL (" + S.drains_total + ")"], ["over", "OVER BOD (" + S.drains_exceeding_bod + ")"], ["no_flow", "NO FLOW (" + S.drains_no_flow + ")"], ["review", "Tapped + high BOD (" + flagged.length + ")"], ["east", "EAST BANK"], ["west", "WEST BANK"]];
    const drains = (G.drains || []).filter((d) => {
      if (st.gapDrainFilter === "review") return flagged.some(row => row.drain.id === d.id);
      if (st.gapDrainFilter === "over") return d.status === "flowing" && d.bod > G.standards.drain_bod_mg_l;
      if (st.gapDrainFilter === "no_flow") return d.status === "no_flow";
      if (st.gapDrainFilter === "east" || st.gapDrainFilter === "west") return d.bank === st.gapDrainFilter;
      return true;
    });

    const drainTable = h("div", { class: "chartbox" },
      h("div", { class: "chhead" },
        h("b", { text: S.drains_total + " DRAINS · DPCC " + period.toUpperCase() }),
        h("a", { href: G.sources[0].url, target: "_blank", rel: "noopener", text: "DPCC PDF" })),
      h("div", { class: "filterbar" }, dFilters.map(([val, lbl]) => h("button", {
        type: "button", class: st.gapDrainFilter === val ? "active" : "", text: lbl,
        onclick: () => { st.gapDrainFilter = val; renderGaps(); },
      }))),
      h("div", { class: "tablewrap gap-table" }, h("table", null,
        h("thead", null, h("tr", null, ["Drain", "Bank", "BOD", "COD", "TSS", "Status", "Detail"].map((c) => h("th", { text: c })))),
        h("tbody", null, drains.map((d) => {
          const isNo = d.status === "no_flow";
          const stTag = isNo ? ["NO FLOW", "ph"] : d.bod == null ? ["NO BOD", "ph"] : d.bod > 90 ? [">90 CRIT", "fail"] : d.bod > 30 ? ["OVER 30", "rev"] : ["OK", "ok"];
          return h("tr", { id: "gd-" + d.id, class: st.highlightGapId === d.id ? "gap-row-hl" : "" },
            h("td", { text: d.name }),
            h("td", { text: d.bank.toUpperCase() }),
            h("td", { class: !isNo && d.bod > 90 ? "crit" : (!isNo && d.bod > 30 ? "over" : ""), text: isNo ? "–" : String(d.bod) }),
            h("td", { class: !isNo && d.cod > 250 ? "over" : "", text: isNo ? "–" : String(d.cod) }),
            h("td", { class: !isNo && d.tss > 100 ? "over" : "", text: isNo ? "–" : String(d.tss) }),
            h("td", null, h("span", { class: "tag " + stTag[1], text: stTag[0] })),
            h("td", null, d.lat != null ? h("button", { type: "button", class: "linkbtn", text: "VIEW", onclick: () => focusGapDrain(d.id) }) : "–"));
        })))));

    // DPCC Sep 2026 STP Audit
    const stpList = G.stps || [];
    const stpTable = h("div", { class: "chartbox" },
      h("div", { class: "chhead" },
        h("b", { text: "STP COMPLIANCE AUDIT (DPCC " + period.toUpperCase() + " · " + stpList.length + " VERIFIED UNITS)" }),
        h("a", { href: G.sources[1].url, target: "_blank", rel: "noopener", text: "DPCC PDF" })),
      h("p", { class: "note", text: "Standard: BOD ≤ 10 mg/L, TSS ≤ 10 mg/L, Faecal Coliform ≤ 230 MPN/100ml. Counts cover only the units listed here. Units under rehabilitation were not sampled." }),
      h("div", { class: "tablewrap gap-table" }, h("table", null,
        h("thead", null, h("tr", null, ["STP Unit", "MGD", "In→Out BOD", "FC", "Result", "Go"].map((c) => h("th", { text: c })))),
        h("tbody", null, stpList.map((u) => {
          const badge = u.compliant === true ? ["PASS", "ok"] : u.compliant === false ? ["FAIL", "fail"] : u.status === "rehab" ? ["REHAB", "rev"] : ["UNKNOWN", "ph"];
          const bodTxt = u.inlet_bod != null ? u.inlet_bod + "→" + u.outlet_bod : "–";
          return h("tr", { title: u.remarks || "" },
            h("td", { text: u.name }),
            h("td", { text: String(u.capacity_mgd) }),
            h("td", { class: u.compliant === false ? "crit" : "", text: bodTxt }),
            h("td", { class: u.outlet_fc != null && u.outlet_fc > 230 ? "crit" : "", text: u.outlet_fc != null ? fmt(u.outlet_fc) : "–" }),
            h("td", null, h("span", { class: "tag " + badge[1], text: badge[0], title: u.remarks })),
            h("td", null, u.structure_id ? h("button", { type: "button", class: "linkbtn", text: "FLY", onclick: () => {
              if (!st.gapsMode) setGapsMode(true, false);
              const sObj = st.structures.structures.find((q) => q.id === u.structure_id);
              if (sObj && st.map && sObj.lat != null) {
                stopOrbit();
                if (!st.vectorLoaded) ensureVectorLayers();
                st.map.flyTo({ center: [sObj.lon, sObj.lat], zoom: 13.5, pitch: st.is3d ? 58 : 0, padding: mapPadding(), duration: 900 });
              }
            } }) : h("a", { href: u.source_url + "#page=" + u.pdf_page, target: "_blank", rel: "noopener", text: "P" + u.pdf_page })));
        })))));

    const setPollutedTrack = (key) => {
      $(".drawer-scroll").scrollTop = 0;
      if (key === "sewage" && G.progress?.projects?.length) {
        showProgress();
        return;
      }
      if (key !== "sewage") clearViewHash();
      st.pollutedView = key;
      citizen.active(key === "sewage" ? "progress" : "polluted");
      if (key === "sewage") {
        st.overlays.gapDrains = true;
        st.overlays.ritualSites = false;
      } else if (key === "ritual") {
        st.overlays.gapDrains = false;
        st.overlays.ritualSites = true;
      } else {
        st.overlays.gapDrains = true;
        st.overlays.ritualSites = true;
      }
      syncOverlayVisibility();
      renderGaps();
      if (key === "sewage") $(".progress-card select")?.focus({ preventScroll: true });
    };

    const subTabs = h("div", { class: "poll-subtabs", role: "tablist", "aria-label": "Pollution cause tracks" },
      [
        ["overview", "Overview"],
        ["sewage", "Sewage & Drains"],
        ["ritual", "Visarjan & Bridges"],
      ].map(([key, lbl]) => h("button", {
        type: "button",
        role: "tab",
        "data-sub": key,
        "aria-selected": String(st.pollutedView === key),
        class: st.pollutedView === key ? "active" : "",
        text: lbl,
        onclick: () => setPollutedTrack(key),
      })));

    if (st.pollutedView === "ritual" && ritual) {
      fill(root,
        h("h2", { text: "Why is the Yamuna polluted?" }),
        h("p", { class: "lede", text: "See where offerings, plastic wrapping and painted idols enter the river, and explore local collection ideas." }),
        subTabs,
        ...ritual.renderRitualPanel());
      return;
    }

    if (st.pollutedView === "sewage") {
      const sewJumps = h("div", { class: "quick-jumps" },
        h("button", { type: "button", class: "hud-btn", text: "↗ Najafgarh Outfall (Biggest Load)", onclick: () => focusGapDrain("najafgarh_drain") }),
        h("button", { type: "button", class: "hud-btn", text: "↗ Barapulla project", onclick: () => focusGapDrain("barapulla_drain") }),
        h("button", { type: "button", class: "hud-btn primary", text: "↗ Compare June and September", onclick: () => {
          st.seasonHotspot = "okhla_kalindi_kunj";
          st.seasonMonth = "2026-06";
          setCitizenMode("season", { fly: true });
        } }));

      const sewSolHandoff = h("div", { class: "sol-handoff" },
        h("span", null, h("b", { text: "What could help? " }), "Explore wastewater treatment, river flow and monitoring ideas."),
        h("a", { href: "solutions.html#sewage-solutions", class: "hud-btn", style: "text-decoration:none", text: "Get involved →" }));

      fill(root,
        tracker,
        h("h2", { text: "All drains and treatment plants" }),
        score,
        sewJumps,
        progSection(
          "gaps-drains",
          "Delhi drains · DPCC " + period,
          S.drains_exceeding_bod + " of " + S.drains_total + " drains exceed 30 mg/L BOD · filter by bank or fly to outfall",
          S.drains_total + " DRAINS",
          [drainTable]
        ),
        progSection(
          "gaps-stps",
          "Sewage treatment plants · DPCC " + period,
          stpList.length + " verified STP units · " + S.failed + " non-compliant · " + S.rehab + " under rehabilitation",
          stpList.length + " STPs",
          [stpTable]
        ),
        sewSolHandoff);
      return;
    }

    const rSitesCount = ritual ? ritual.allSites().length : 7;
    const overviewCards = h("div", { class: "cause-cards" },
      h("article", { class: "cause-card sew" },
        h("div", { class: "cause-card-kicker", text: "Year-round pollution" }),
        h("h3", { text: "Where does untreated sewage enter?" }),
        h("p", { text: "Explore how wastewater enters the river, check which treatment units met the standards and follow documented work on drains." }),
        h("div", { class: "cause-chips" },
          h("span", { class: "tag fail", text: S.drains_exceeding_bod + "/" + S.drains_total + " above BOD limit" }),
          h("span", { class: "tag rev", text: S.failed + "/" + S.sampled + " sampled units failed" })),
        h("div", { class: "cause-cta" },
          h("span", { class: "note", text: "See test results and projects" }),
          h("button", { type: "button", class: "hud-btn primary", text: "Track progress →", onclick: () => setPollutedTrack("sewage") }))),
      h("article", { class: "cause-card rit" },
        h("div", { class: "cause-card-kicker", text: "Bridges and riverbanks" }),
        h("h3", { text: "What happens to offerings at bridges?" }),
        h("p", { text: "Flowers often arrive wrapped in plastic. Painted idols can also introduce pollutants that routine water tests may miss." }),
        h("div", { class: "cause-chips" },
          h("span", { class: "tag rit", text: rSitesCount + " Delhi bridges & ghats" }),
          h("span", { class: "tag fail", text: "Disposal rules" })),
        h("div", { class: "cause-cta" },
          h("span", { class: "note", text: "See sites and collection ideas" }),
          h("button", { type: "button", class: "hud-btn", text: "Explore bridges →", onclick: () => setPollutedTrack("ritual") }))));

    const blindspotStrip = h("div", { class: "blindspot-strip" },
      h("span", null, h("b", { text: liveCount + " BASIN SENSORS " }), "· Snapshot " + sensorStamp(liveSensorGroups())),
      h("button", { type: "button", class: "linkbtn", text: "SEE SENSOR DATA →", onclick: () => { openDrawer(); setTab("sources"); } }));

    const overviewSolutions = h("div", { class: "sol-handoff" },
      h("span", null, h("b", { text: "What Fixes This? " }), "Explore ideas or tell us what you’ve seen."),
      h("a", { href: "solutions.html", class: "hud-btn", style: "text-decoration:none", text: "Get involved →" }));

    fill(root,
      h("h2", { text: "Why is the Yamuna polluted?" }),
      h("p", { class: "lede", text: "Explore pollution sources, track restoration projects or share a local observation." }),
      overviewCards,
      blindspotStrip,
      overviewSolutions);
  }

  /* ---------- sources tab ---------- */
  function renderSources() {
    const root = $("#tab-sources");
    const tagFor = (x) => (x === "seeded" || x === "active" || x === "browser" ? "ok" : "ph");
    const auto = Object.entries(st.auto);
    const liveGroups = liveSensorGroups();

    const liveTable = liveGroups.length ? h("div", { id: "live-sensors", class: "chartbox" },
      h("div", { class: "chhead" },
        h("b", { text: "CPCB BASIN SENSOR SNAPSHOT (" + liveGroups.length + ")" }),
        h("a", { href: "https://rtwqmsdb1.cpcb.gov.in/", target: "_blank", rel: "noopener", text: "CPCB PORTAL" })),
      h("p", { class: "note", text: "Hourly telemetry from CPCB public JSON (layer 10), including HR56 Mohana/Sonipat 19 km upstream of Delhi and UT57 River Hindon. Delhi-stretch stations are not in this feed." }),
      h("div", { class: "tablewrap" }, h("table", null,
        h("thead", null, h("tr", null, ["Station", "DO", "BOD", "pH", "UTC", "Go"].map((c) => h("th", { text: c })))),
        h("tbody", null, liveGroups.map((g) => h("tr", null,
          h("td", { text: g.station_no + " " + g.station_name.replace(/River Yamuna |Yamuna | \(.*\)/g, "").slice(0, 20) }),
          h("td", { class: g.params.do && g.params.do.value < STD.do ? "over" : "", text: g.params.do ? g.params.do.value.toFixed(1) : "–" }),
          h("td", { class: g.params.bod && g.params.bod.value > STD.bod ? "over" : "", text: g.params.bod ? g.params.bod.value.toFixed(1) : "–" }),
          h("td", { text: g.params.ph ? g.params.ph.value.toFixed(1) : "–" }),
          h("td", { text: g.ts ? g.ts.slice(0, 16).replace("T", " ") : "–" }),
          h("td", null, g.lat != null ? h("button", { type: "button", class: "linkbtn", text: "FLY", onclick: () => {
            stopOrbit();
            if (st.map) st.map.flyTo({ center: [g.lon, g.lat], zoom: 11.2, pitch: st.is3d ? 55 : 0, padding: mapPadding(), duration: 850 });
          } }) : "–"))))))) : null;

    const m = st.meta.latest_usable_month;
    const scCount = (st.scenesDoc && st.scenesDoc.scenes && st.scenesDoc.scenes.length) || 0;
    const buildStats = h("div", { class: "gap-score" },
      h("div", { class: "gstat warn" },
        h("small", { text: "VERIFIED LAB ROWS" }),
        h("b", { text: String(st.meta.readings || 0) }),
        h("span", { text: m ? "LATEST: " + monthLabel(m).toUpperCase() : "–" })),
      h("div", { class: "gstat sig" },
        h("small", { text: "CPCB BASIN SENSORS" }),
        h("b", { text: String(liveGroups.length) }),
        h("span", { text: sensorStamp(liveGroups) })),
      h("div", { class: "gstat" },
        h("small", { text: "FLOOD + S2 PASSES" }),
        h("b", { text: (st.flow.length || 0) + " / " + scCount }),
        h("span", { text: "REVIEW QUEUE: " + (st.meta.needs_review || 0) })));

    const activeSources = st.sources.filter((x) => !(x.id in st.auto));
    fill(root,
      h("h2", { text: "Sources & Data Freshness" }),
      h("p", { class: "lede", text: "Every number links to its dated public source and verification tier. Scanned DPCC PDFs are visually checked into data/manual/ rather than trusting noisy OCR." }),
      buildStats,
      h("p", { class: "note", text: "Atlas built " + (st.meta.generated_at ? dayLabel(st.meta.generated_at.slice(0, 10)) : "on an unknown date") +
        ". Laboratory dates indicate sample months. Sensor values reflect the downloaded snapshot." }),
      liveTable ? progSection(
        "src-live",
        "CPCB Basin Sensors (" + liveGroups.length + " stations)",
        "Latest measurement · " + sensorStamp(liveGroups),
        "SNAPSHOT",
        [liveTable],
        { open: true }
      ) : null,
      progSection(
        "src-auto",
        "Which monitoring feeds are connected?",
        "Connection status of CPCB, DPCC OLMS, DJB OCEMS STPs & India-WRIS",
        auto.length + " PORTALS",
        [h("div", { class: "cards", style: "margin-top:8px" }, auto.map(([id, x]) => h("div", { class: "card" },
          h("div", { class: "nm" }, h("b", { text: x.name }), h("span", { class: "tag " + (x.connected ? "live" : "ph"), text: x.connected ? "CONNECTED" : "NOT CONNECTED" })),
          h("div", { class: "note", style: "margin-top:4px", text: x.notes }),
          h("div", { class: "cardfoot" },
            h("span", { class: "note mono", text: (x.last_checked ? "Checked " + x.last_checked.slice(0, 10) : "Check date unavailable") }),
            x.url ? h("a", { href: x.url, target: "_blank", rel: "noopener", text: "PORTAL" }) : null))))]
      ),
      progSection(
        "src-reg",
        "Active & Seeded Source Registries",
        "Full list of public PDFs, curated audits, and open satellite feeds",
        activeSources.length + " SOURCES",
        [h("div", { class: "cards", style: "margin-top:8px" }, activeSources.map((x) => h("div", { class: "card" },
          h("div", { class: "nm" }, h("b", { text: x.name }), h("span", { class: "tag " + tagFor(x.status), text: x.status })),
          h("div", { class: "note", style: "margin-top:3px", text: x.publisher + (x.cadence ? " · " + x.cadence : "") }),
          h("div", { class: "cardfoot" },
            h("span", { class: "note mono", text: x.readings + " ROWS" }),
            x.url ? h("a", { href: x.url, target: "_blank", rel: "noopener", text: "SOURCE" }) : null))))]
      ),
      progSection(
        "src-caveats",
        "Methodological Caveats & Open Licenses",
        "What animated flow shows, grab-sample limits & MIT/ODbL/CC attribution",
        "NOTES",
        [
          h("ul", { class: "facts", style: "margin-top:8px" },
            h("li", { text: "Animated flow droplets illustrate verified river/drain flow direction and CSE load zones — not live flow-meter sensors." }),
            h("li", { text: "Monthly grab samples at fixed Delhi points miss short-lived foam, ammonia, or industrial discharge spikes." }),
            h("li", { text: "CPCB RTWQMS sensors publish automated probe readings directly (including occasional probe drift); values are shown verbatim." }),
            h("li", { text: "3D terrain uses open AWS Terrarium DEM tiles; 3D buildings and river/drain footprints come from OpenStreetMap (ODbL); code is MIT." })),
          h("p", { class: "note mono", style: "margin-top:6px", text: "BUILD " + (st.meta.generated_at ? st.meta.generated_at.slice(0, 10) : "–") + " · REVIEW QUEUE " + (st.meta.needs_review || 0) }),
        ]
      ));
  }

  /* ---------- quick search jump ---------- */
  function wireSearch() {
    const inp = $("#quick-search");
    const drop = $("#search-results");
    if (!inp || !drop) return;

    const narrow = window.matchMedia("(max-width: 1120px)");
    const hint = () => { inp.placeholder = narrow.matches ? "Search" : "Search places and drains"; };
    hint();
    narrow.addEventListener("change", hint);
    function buildIndex() {
      const out = [];
      for (const s of st.stations) if (s.lat != null) out.push({ name: s.name, kind: "LAB STATION", go: () => select(s.id, true) });
      for (const g of liveSensorGroups()) if (g.lat != null) out.push({ name: g.station_no + " · " + g.station_name, kind: "CPCB SENSOR", go: () => {
        stopOrbit();
        if (st.map) st.map.flyTo({ center: [g.lon, g.lat], zoom: 11.2, pitch: st.is3d ? 55 : 0, padding: mapPadding(), duration: 850 });
        openDrawer(); setTab("sources");
      } });
      for (const x of st.structures.structures) if (x.lat != null) out.push({ name: x.name, kind: x.type.toUpperCase(), go: () => showStructure(x.id) });
      for (const d of ((st.gaps && st.gaps.drains) || [])) if (d.lat != null) out.push({ name: d.name, kind: "DPCC DRAIN", go: () => focusGapDrain(d.id, true) });
      for (const site of (ritual ? ritual.allSites() : [])) if (site.lat != null) out.push({
        name: site.name,
        kind: site.kind === "ghat" ? "YAMUNA GHAT" : "YAMUNA BRIDGE",
        go: () => ritual.focusSite(site.id, true),
      });
      return out;
    }

    const normalize = text => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
    const renderMatches = () => {
      const q = normalize(inp.value);
      if (!q) { drop.hidden = true; return; }
      const hits = buildIndex().filter((item) => normalize(item.name).includes(q) || normalize(item.kind).includes(q)).slice(0, 8);
      if (!hits.length) { fill(drop, h("p", { class: "note", text: "No match. Try a station, drain, bridge or ghat, such as Okhla." })); drop.hidden = false; return; }
      fill(drop, hits.map((hit) => h("button", { type: "button", onclick: () => { inp.blur(); inp.value = ""; drop.hidden = true; hit.go(); } },
        h("span", { text: hit.name }), h("small", { text: hit.kind }))));
      drop.hidden = false;
    };
    inp.addEventListener("keydown", e => {
      if (e.key === "Escape") { drop.hidden = true; inp.blur(); }
      if (!drop.hidden && e.key === "Enter") { e.preventDefault(); drop.querySelector("button")?.click(); }
    });
    inp.addEventListener("input", renderMatches);
    inp.addEventListener("focus", renderMatches);
    document.addEventListener("click", (e) => { if (!inp.contains(e.target) && !drop.contains(e.target)) drop.hidden = true; });
  }

  function handleInitialHash() {
    const hash = (location.hash || "").slice(1);
    if (!hash) return false;
    const params = new URLSearchParams(hash);
    if (st.story.active && !params.has("chapter")) exitStory();
    if (params.has("lang")) setStoryLanguage(params.get("lang"));
    if ((params.has("chapter") || params.has("station")) && allMonths().includes(params.get("month"))) {
      setActiveMonth(params.get("month"));
    }
    if (params.has("drain") && st.gaps?.drains.some(d => d.id === params.get("drain"))) {
      focusGapDrain(params.get("drain"));
      return true;
    }
    if (params.has("chapter")) {
      const idx = Math.max(0, Math.min(6, (parseInt(params.get("chapter"), 10) || 1) - 1));
      startStory(idx);
      return true;
    }
    if (params.has("station") && st.stations.some(site => site.id === params.get("station"))) {
      select(params.get("station"), true);
      return true;
    }
    if (params.has("structure")) {
      showStructure(params.get("structure"));
      return true;
    }
    if (params.get("view") === "progress") {
      showProgress();
      return true;
    }
    if (params.get("view") === "gaps") {
      setCitizenMode("polluted", { fly: false });
      fitDelhi(false);
      return true;
    }
    if (params.get("view") === "season") {
      setCitizenMode("season", { fly: true });
      return true;
    }
    if (params.get("view") === "analyst") {
      openDrawer();
      $("#left-rail").classList.remove("collapsed");
      fitDelhi(false);
      return true;
    }
    return false;
  }

  /* ---------- tabs, expandable windows/frames & controls ---------- */
  function setDrawerWidth(px, modeLabel) {
    const desk = window.innerWidth >= 960;
    const minW = 340;
    const maxW = Math.max(minW, window.innerWidth - 28);
    const clamped = Math.round(Math.max(minW, Math.min(maxW, px)));
    st.drawerPx = clamped;
    if (modeLabel) st.drawerSize = modeLabel;
    else st.drawerSize = clamped >= maxW - 24 ? "full" : clamped >= 580 ? "wide" : "normal";

    if (desk) {
      document.documentElement.style.setProperty("--drawer-w", clamped + "px");
      document.body.classList.toggle("drawer-wide", clamped >= 580);
      document.body.classList.toggle("drawer-full", clamped >= maxW - 24);
    }
    const expBtn = $("#drawer-expand");
    if (expBtn) {
      const isExp = desk ? st.drawerSize !== "normal" : $("#context-drawer").classList.contains("drawer-mobile-full");
      expBtn.textContent = st.drawerSize === "full" || (!desk && isExp) ? "⤡" : "⤢";
      expBtn.classList.toggle("active", isExp);
      expBtn.title = desk
        ? (st.drawerSize === "normal" ? "Expand panel to wide view" : st.drawerSize === "wide" ? "Expand panel to full screen" : "Restore default panel width")
        : (isExp ? "Restore split view" : "Expand panel to full screen");
    }
  }

  function closeExpandedFrame() {
    if (!st.expandedFrameKey) return;
    st.expandedFrameKey = null;
    document.querySelectorAll(".chartbox.frame-expanded").forEach((el) => el.classList.remove("frame-expanded"));
    document.querySelectorAll(".frame-pop-btn[aria-expanded=true]").forEach((b) => {
      b.setAttribute("aria-expanded", "false");
      b.textContent = "⤢";
      b.title = "Expand this frame";
    });
    document.body.classList.remove("has-expanded-frame");
    const bd = $("#frame-backdrop");
    if (bd) bd.hidden = true;
  }

  function toggleExpandedFrame(key, boxEl) {
    if (!key || !boxEl) return;
    if (st.expandedFrameKey === key) {
      closeExpandedFrame();
      return;
    }
    closeExpandedFrame();
    st.expandedFrameKey = key;
    boxEl.classList.add("frame-expanded");
    document.body.classList.add("has-expanded-frame");
    const bd = $("#frame-backdrop");
    if (bd) bd.hidden = false;
    const btn = boxEl.querySelector(".frame-pop-btn");
    if (btn) {
      btn.setAttribute("aria-expanded", "true");
      btn.textContent = "⤡";
      btn.title = "Restore frame (Esc)";
    }
  }

  function decorateExpandableFrames(container) {
    if (!container) return;
    const boxes = container.querySelectorAll(".chartbox");
    boxes.forEach((box, idx) => {
      let head = box.querySelector(":scope > .chhead");
      if (!head) {
        head = h("div", { class: "chhead" }, h("b", { text: "FRAME" }));
        box.prepend(head);
      }
      const titleEl = head.querySelector("b");
      const key = (container.id || "p") + "::" + (titleEl ? titleEl.textContent.trim() : "box-" + idx);
      box.dataset.frameKey = key;

      if (!head.querySelector(".frame-pop-btn")) {
        const rightItems = [...head.children].slice(1);
        const popBtn = h("button", {
          type: "button",
          class: "frame-pop-btn",
          "aria-expanded": "false",
          "aria-label": "Expand frame",
          title: "Expand this frame",
          text: "⤢",
          onclick: (e) => {
            e.stopPropagation();
            toggleExpandedFrame(key, box);
          },
        });
        const wrap = h("div", { class: "chhead-right" }, ...rightItems, popBtn);
        head.append(wrap);
      }

      const optImg = box.querySelector(".opt-preview img");
      if (optImg && !optImg.dataset.expWired) {
        optImg.dataset.expWired = "1";
        optImg.title = "Click to expand / restore 10 m satellite frame";
        optImg.addEventListener("click", () => toggleExpandedFrame(key, box));
      }

      if (st.expandedFrameKey && st.expandedFrameKey === key) {
        box.classList.add("frame-expanded");
        const btn = box.querySelector(".frame-pop-btn");
        if (btn) {
          btn.setAttribute("aria-expanded", "true");
          btn.textContent = "⤡";
          btn.title = "Restore frame (Esc)";
        }
      }
    });
  }

  function wireExpandableChrome() {
    const drawer = $("#context-drawer");
    const expBtn = $("#drawer-expand");
    const closeBtn = $("#drawer-close");
    const resizer = $("#drawer-resizer");
    const backdrop = $("#frame-backdrop");

    const grip = $("#sheet-grip");
    let startY;
    grip.addEventListener("pointerdown", e => {
      startY = e.clientY;
      grip.setPointerCapture(e.pointerId);
    });
    grip.addEventListener("pointerup", e => {
      const delta = e.clientY - startY;
      if (Math.abs(delta) < 14) return;
      if (delta > 0 && !drawer.classList.contains("drawer-mobile-full")) closeDrawer();
      else setSheetFull(delta < 0);
    });
    grip.addEventListener("click", e => {
      if (!e.detail || Math.abs(e.clientY - startY) < 14) expBtn.click();
    });
    if (backdrop) backdrop.addEventListener("click", closeExpandedFrame);
    if (closeBtn) closeBtn.addEventListener("click", () => { closeExpandedFrame(); closeDrawer(); });

    if (expBtn) {
      expBtn.addEventListener("click", () => {
        if (window.innerWidth < 960) {
          setSheetFull(!drawer.classList.contains("drawer-mobile-full"));
          return;
        }
        if (st.drawerSize === "normal") {
          setDrawerWidth(Math.min(820, Math.round(window.innerWidth * 0.64)), "wide");
        } else if (st.drawerSize === "wide") {
          setDrawerWidth(window.innerWidth - 28, "full");
        } else {
          setDrawerWidth(448, "normal");
        }
      });
    }

    if (resizer) {
      resizer.addEventListener("dblclick", () => setDrawerWidth(448, "normal"));
      resizer.addEventListener("pointerdown", (e) => {
        if (window.innerWidth < 960) return;
        e.preventDefault();
        resizer.setPointerCapture(e.pointerId);
        document.body.classList.add("drawer-resizing");
        const onMove = (ev) => {
          const nextW = window.innerWidth - ev.clientX - 14;
          setDrawerWidth(nextW);
        };
        const onUp = () => {
          document.body.classList.remove("drawer-resizing");
          resizer.removeEventListener("pointermove", onMove);
          resizer.removeEventListener("pointerup", onUp);
          resizer.removeEventListener("pointercancel", onUp);
        };
        resizer.addEventListener("pointermove", onMove);
        resizer.addEventListener("pointerup", onUp);
        resizer.addEventListener("pointercancel", onUp);
      });
    }

    const railExp = $("#rail-expand");
    const railMin = $("#rail-minimize");
    const rail = $("#left-rail");
    const heroCard = $("#hero-card");
    const heroCol = $("#hero-collapse");
    const mapWrap = $(".mapwrap");
    let floatZ = 15;

    function bringFront(el) {
      if (!el) return;
      if (window.innerWidth < 960) return;
      floatZ += 1;
      el.style.zIndex = String(floatZ);
    }

    function clampFloatingPanel(el) {
      if (!el || !mapWrap || el.dataset.dragged !== "1") return;
      const box = mapWrap.getBoundingClientRect();
      const pad = 10;
      const maxL = Math.max(pad, box.width - el.offsetWidth - pad);
      const maxT = Math.max(pad, box.height - el.offsetHeight - pad);
      const curL = parseFloat(el.style.left) || pad;
      const curT = parseFloat(el.style.top) || pad;
      el.style.left = Math.round(Math.max(pad, Math.min(maxL, curL))) + "px";
      el.style.top = Math.round(Math.max(pad, Math.min(maxT, curT))) + "px";
    }

    function setHeroMinimized(min) {
      if (!heroCard) return;
      heroCard.classList.toggle("is-minimized", !!min);
      if (heroCol) {
        heroCol.setAttribute("aria-expanded", String(!min));
        heroCol.textContent = min ? "+" : "−";
        heroCol.title = min ? "Expand 22 km overview" : "Collapse 22 km overview";
      }
      clampFloatingPanel(heroCard);
    }

    function setRailMinimized(min) {
      if (!rail) return;
      rail.classList.toggle("is-minimized", !!min);
      if (railMin) {
        railMin.setAttribute("aria-expanded", String(!min));
        railMin.textContent = min ? "+" : "−";
        railMin.title = min ? "Expand layers body" : "Collapse layers body";
      }
      clampFloatingPanel(rail);
      syncFloatingLayout();
    }

    function syncFloatingLayout() {
      if (!rail || !heroCard || !mapWrap) return;
      if (heroCard.dataset.dragged === "1") {
        clampFloatingPanel(heroCard);
        return;
      }
      const railVisible = !rail.classList.contains("collapsed") && !rail.classList.contains("is-minimized") && rail.dataset.dragged !== "1";
      const heroVisible = !heroCard.hidden;
      if (!railVisible || !heroVisible) {
        heroCard.style.left = "";
        return;
      }
      const box = mapWrap.getBoundingClientRect();
      const railW = rail.offsetWidth || 228;
      const shiftLeft = 14 + railW + 14;
      const drawer = $("#context-drawer");
      const drawerOpen = drawer && !drawer.classList.contains("collapsed") && window.innerWidth >= 960;
      const rightReserve = drawerOpen ? (drawer.offsetWidth + 28) : 14;
      const availW = box.width - shiftLeft - rightReserve;
      if (availW >= 320) {
        heroCard.style.left = shiftLeft + "px";
      } else {
        // Tight viewport: collapse hero card into a neat non-overlapping bar at bottom-left
        heroCard.style.left = "";
        if (!heroCard.classList.contains("is-minimized")) {
          const rRect = rail.getBoundingClientRect();
          const hRect = heroCard.getBoundingClientRect();
          if (rRect.bottom + 8 > hRect.top) setHeroMinimized(true);
        }
      }
    }
    st.syncFloatingLayout = syncFloatingLayout;

    function makeFloatingDraggable(el, handle) {
      if (!el || !handle || !mapWrap) return;
      el.addEventListener("pointerdown", () => bringFront(el));
      handle.addEventListener("dblclick", (e) => {
        if (e.target && e.target.closest("button")) return;
        el.dataset.dragged = "";
        el.style.left = "";
        el.style.top = "";
        el.style.right = "";
        el.style.bottom = "";
        syncFloatingLayout();
      });
      handle.addEventListener("pointerdown", (e) => {
        if (window.innerWidth < 960 || e.button !== 0 || (e.target && e.target.closest("button, a, input, select"))) return;
        e.preventDefault();
        bringFront(el);
        const box = mapWrap.getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        const startLeft = rect.left - box.left;
        const startTop = rect.top - box.top;
        const startX = e.clientX;
        const startY = e.clientY;
        let moved = false;

        handle.setPointerCapture(e.pointerId);
        document.body.classList.add("panel-dragging");

        const onMove = (ev) => {
          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;
          if (!moved && Math.hypot(dx, dy) < 3) return;
          if (!moved) {
            moved = true;
            el.dataset.dragged = "1";
            el.style.right = "auto";
            el.style.bottom = "auto";
          }
          const pad = 10;
          const maxL = Math.max(pad, box.width - el.offsetWidth - pad);
          const maxT = Math.max(pad, box.height - el.offsetHeight - pad);
          el.style.left = Math.round(Math.max(pad, Math.min(maxL, startLeft + dx))) + "px";
          el.style.top = Math.round(Math.max(pad, Math.min(maxT, startTop + dy))) + "px";
        };
        const onUp = () => {
          document.body.classList.remove("panel-dragging");
          handle.removeEventListener("pointermove", onMove);
          handle.removeEventListener("pointerup", onUp);
          handle.removeEventListener("pointercancel", onUp);
          if (moved) syncFloatingLayout();
        };
        handle.addEventListener("pointermove", onMove);
        handle.addEventListener("pointerup", onUp);
        handle.addEventListener("pointercancel", onUp);
      });
    }

    makeFloatingDraggable(rail, $("#rail-drag-head"));
    makeFloatingDraggable(heroCard, $("#hero-drag-head"));

    if (railMin && rail) {
      railMin.addEventListener("click", () => setRailMinimized(!rail.classList.contains("is-minimized")));
    }
    if (heroCol && heroCard) {
      heroCol.addEventListener("click", () => setHeroMinimized(!heroCard.classList.contains("is-minimized")));
    }

    if (railExp && rail) {
      railExp.addEventListener("click", () => {
        const on = rail.classList.toggle("rail-expanded");
        railExp.setAttribute("aria-pressed", String(on));
        railExp.textContent = on ? "⤡" : "⤢";
        railExp.title = on ? "Restore layers panel width" : "Expand layers panel width";
        requestAnimationFrame(() => {
          clampFloatingPanel(rail);
          syncFloatingLayout();
        });
      });
    }

    const seasonExp = $("#season-expand");
    const seasonDock = $("#season-dock");
    if (seasonExp && seasonDock) {
      seasonExp.addEventListener("click", () => {
        const on = seasonDock.classList.toggle("dock-expanded");
        seasonExp.setAttribute("aria-pressed", String(on));
        seasonExp.textContent = on ? "⤡" : "⤢";
        seasonExp.title = on ? "Restore comparison dock" : "Expand comparison dock";
      });
    }

    window.addEventListener("resize", () => {
      if (window.innerWidth >= 960 && st.drawerPx) {
        setDrawerWidth(Math.min(st.drawerPx, window.innerWidth - 28));
      }
      clampFloatingPanel(rail);
      clampFloatingPanel(heroCard);
      syncFloatingLayout();
    });
  }

  function setTab(name) {
    if (name !== "gaps" && location.hash.startsWith("#drain=")) clearViewHash();
    const showingCauses = name === "gaps";
    $("#context-drawer").classList.toggle("citizen-panel", showingCauses);
    $("#toggle-drawer").setAttribute("aria-expanded", String(!showingCauses));
    $("#toggle-drawer").setAttribute("aria-label", showingCauses ? "Data and sources" : "Close data panel");
    citizen.active(name === "gaps" ? (st.pollutedView === "sewage" ? "progress" : "polluted") : "health");
    closeExpandedFrame();
    document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
    document.querySelectorAll(".panel").forEach((p) => (p.hidden = p.id !== "tab-" + name));
    const sc = $(".drawer-scroll");
    if (sc) sc.scrollTop = 0;
  }

  function showProgress() {
    const first = st.gaps?.progress?.projects[0]?.drains[0];
    if (first) focusGapDrain(st.highlightGapId || first);
    else setCitizenMode("polluted");
  }

  function wireControls() {
    document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
    window.addEventListener("hashchange", () => {
      if (/^#(drain|view|chapter|station)=/.test(location.hash)) handleInitialHash();
    });
    $("#brand-reset").addEventListener("click", () => { setCitizenMode("health"); });
    $("#zoom-delhi").addEventListener("click", () => { if (st.story.active) exitStory(); fitDelhi(true); });
    $("#zoom-upper").addEventListener("click", () => { if (st.story.active) exitStory(); fitUpper(true); });
    $("#zoom-basin").addEventListener("click", () => { if (st.story.active) exitStory(); fitFullBasin(true); });

    document.querySelectorAll("[data-base]").forEach((b) => b.addEventListener("click", () => {
      st.basemap = b.dataset.base;
      document.querySelectorAll("[data-base]").forEach((x) => x.classList.toggle("active", x === b));
      applyBasemap();
    }));

    $("#btn-3d").addEventListener("click", () => { st.is3d = !st.is3d; apply3DMode(true); });
    $("#btn-orbit").addEventListener("click", () => { st.orbitOn ? stopOrbit() : startOrbit(); });
    $("#btn-clean").addEventListener("click", () => setCleanMode(!st.cleanMode));
    $("#exit-clean").addEventListener("click", () => setCleanMode(false));

    citizen.mount($(".citizen-nav"), mode => {
      if (mode === "progress") showProgress();
      else setCitizenMode(mode);
    });
    $("#data-jump").addEventListener("click", () => { setTab("stations"); $(".tabs button").focus(); });
    $("#open-station-list").addEventListener("click", () => { openDrawer(); setTab("stations"); });
    $("#season-back").addEventListener("click", () => setCitizenMode("health"));

    // Tools popover (Basemap, Camera views, 3D/Orbit/Clean, Layers Rail)
    const toolsBtn = $("#btn-tools");
    const toolsPop = $("#tools-popover");
    if (toolsBtn && toolsPop) {
      toolsBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const nextOpen = toolsPop.hidden;
        toolsPop.hidden = !nextOpen;
        toolsBtn.setAttribute("aria-expanded", String(nextOpen));
      });
      document.addEventListener("click", (e) => {
        if (!toolsPop.hidden && !toolsPop.contains(e.target) && e.target !== toolsBtn) {
          toolsPop.hidden = true;
          toolsBtn.setAttribute("aria-expanded", "false");
        }
      });
    }
    const openRailBtn = $("#open-layers-rail");
    if (openRailBtn) {
      openRailBtn.addEventListener("click", () => {
        $("#left-rail").classList.remove("collapsed", "is-minimized");
        $("#toggle-rail").setAttribute("aria-expanded", "true");
        const rm = $("#rail-minimize");
        if (rm) { rm.setAttribute("aria-expanded", "true"); rm.textContent = "−"; }
        if (toolsPop) { toolsPop.hidden = true; toolsBtn.setAttribute("aria-expanded", "false"); }
        if (st.syncFloatingLayout) requestAnimationFrame(st.syncFloatingLayout);
      });
    }
    $("#open-hero-card").addEventListener("click", () => setCitizenMode("health"));

    // Story & Hero controls
    setStoryLanguage(storyLang);
    $("#btn-story").addEventListener("click", () => { st.story.active ? setCitizenMode("health") : startStory(0); });
    $("#hero-fly").addEventListener("click", () => startStory(0, true));
    const progress = $("#hero-progress");
    const firstDrain = st.gaps?.progress?.projects[0]?.drains[0];
    progress.hidden = !firstDrain;
    progress.addEventListener("click", showProgress);
    $("#hero-season").addEventListener("click", () => setCitizenMode("season", { fly: true }));
    $("#hero-dismiss").addEventListener("click", () => {
      $("#hero-card").hidden = true;
      if (st.syncFloatingLayout) st.syncFloatingLayout();
    });

    // Dry vs. Monsoon Visual Proof Dock controls
    $("#season-dry").addEventListener("click", () => applySeasonComparison("2026-06", st.seasonHotspot, { fly: false }));
    $("#season-monsoon").addEventListener("click", () => applySeasonComparison("2026-09", st.seasonHotspot, { fly: false }));
    document.querySelectorAll(".sd-hs-btns button[data-hs]").forEach((b) => b.addEventListener("click", () => {
      applySeasonComparison(st.seasonMonth, b.dataset.hs, { fly: true });
    }));
    const srcLink = $("#open-sources-link");
    if (srcLink) srcLink.addEventListener("click", () => { openDrawer(); setTab("sources"); });
    $("#season-drape-toggle").addEventListener("click", () => {
      st.seasonDrape = !st.seasonDrape;
      applySeasonComparison(st.seasonMonth, st.seasonHotspot, { fly: false });
    });

    $("#story-prev").addEventListener("click", () => goStoryChapter(st.story.index - 1, st.story.playing));
    $("#story-next").addEventListener("click", () => goStoryChapter(st.story.index + 1, st.story.playing));
    $("#story-exit").addEventListener("click", () => {
      setCitizenMode("health");
      $("#hero-fly").focus({ preventScroll: true });
    });
    $("#story-language").addEventListener("click", () => setStoryLanguage(storyLang === "hi" ? "en" : "hi"));
    $("#story-language-live").addEventListener("change", e => setStoryLanguage(e.target.value));
    $("#story-voice").addEventListener("click", () => {
      voiceEnabled = !voiceEnabled;
      if (voiceEnabled && !st.story.finished) {
        player.start(st.story.index, storyLang, true, st.story.playing);
        $("#story-progress-fill").style.width = "0%";
      } else if (!voiceEnabled) player.silence();
      updatePlayback();
    });
    $("#story-river").hidden = !window.AudioContext;
    $("#story-river").addEventListener("click", () => {
      riverEnabled = !riverEnabled;
      if (!water.play(riverEnabled && st.story.playing)) {
        riverEnabled = false;
        $("#story-river").hidden = true;
      }
      updatePlayback();
    });
    $("#story-play").addEventListener("click", () => {
      if (st.story.finished) return goStoryChapter(0, true);
      st.story.playing = !st.story.playing;
      if (st.story.playing) {
        player.resume();
        flyChapter(st.story.chapters[st.story.index], player.progress());
      } else {
        player.pause();
        if (st.map) st.map.stop();
      }
      water.play(riverEnabled && st.story.playing);
      updatePlayback();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && st.story.active && st.story.playing) $("#story-play").click();
    });
    $("#story-share").addEventListener("click", () => {
      if (st.story.playing) $("#story-play").click();
      window.NADITANTRA_SHARE.open(cards.chapter(st.story.index, tourMonth(), st.readings), storyLang);
    });

    document.addEventListener("keydown", (e) => {
      if ($("#share-dialog").open) return;
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA")) return;
      if (e.key === "h" || e.key === "H") setCleanMode(!st.cleanMode);
      else if (e.key === "Escape") {
        if (st.expandedFrameKey) closeExpandedFrame();
        else if (toolsPop && !toolsPop.hidden) { toolsPop.hidden = true; toolsBtn.setAttribute("aria-expanded", "false"); }
        else if (st.cleanMode) setCleanMode(false);
        else if (st.story.active) setCitizenMode("health");
        else if (!document.body.classList.contains("drawer-closed")) closeDrawer();
      } else if (st.story.active && e.key === "ArrowRight") goStoryChapter(st.story.index + 1, st.story.playing);
      else if (st.story.active && e.key === "ArrowLeft") goStoryChapter(st.story.index - 1, st.story.playing);
    });

    document.querySelectorAll("#metric-pills button").forEach((b) => b.addEventListener("click", () => {
      st.metric = b.dataset.metric;
      document.querySelectorAll("#metric-pills button").forEach((x) => x.classList.toggle("active", x === b));
      renderLegend();
      rebuildMarkers();
      renderStations();
    }));

    const msel = $("#month-sel");
    allMonths().forEach((m) => msel.append(h("option", { value: m, text: monthLabel(m).toUpperCase() })));
    msel.addEventListener("change", () => setActiveMonth(msel.value));

    document.querySelectorAll(".lchip[data-layer]").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.layer;
      st.overlays[k] = !st.overlays[k];
      syncOverlayVisibility();
    }));

    // Collapsible HUD panels
    const drawer = $("#context-drawer");
    $("#toggle-drawer").addEventListener("click", () => {
      if (drawer.classList.contains("collapsed") || drawer.classList.contains("citizen-panel")) {
        openDrawer();
        setTab("stations");
      } else closeDrawer();
    });
    const rail = $("#left-rail");
    $("#toggle-rail").addEventListener("click", () => {
      rail.classList.add("collapsed");
      $("#toggle-rail").setAttribute("aria-expanded", "false");
      if (st.syncFloatingLayout) st.syncFloatingLayout();
    });

    wireExpandableChrome();
    wireSearch();
  }

  async function main() {
    // Boot MapLibre immediately in parallel so Hi-Res Satellite tiles stream at t=0ms!
    initMap();
    try {
      const [stations, readings, structures, profile, sources, meta, flow, layers, auto, autoReadings, scenesDoc, chipsDoc, waybackDoc, visualEvidence, ritualWaste, hotspots, riverGeo, gaps] = await Promise.all([
        load("stations.json"), load("readings.json"), load("structures.json"), load("river_profile.json"),
        load("sources.json"), load("meta.json"), loadOpt("flow.json", []), load("satellite_layers.json"),
        loadOpt("automatic_wqm_status.json", {}), loadOpt("automatic_readings.json", []), loadOpt("scenes.json", null),
        loadOpt("chips.json", null), loadOpt("wayback.json", null), loadOpt("visual_evidence.json", null), loadOpt("ritual_waste.json", null), loadOpt("hotspots.json", []), loadOpt("river_geometry.geojson", null),
        loadOpt("gaps.json?v=affiliations", null, {cache:"no-cache"}),
      ]);
      Object.assign(st, { stations, readings, structures, profile, sources, meta, flow, layers, auto, autoReadings, scenesDoc, chipsDoc, waybackDoc, visualEvidence, ritualWaste, hotspots, riverGeo, gaps });
      st.dataLoaded = true;
      if (window.NADITANTRA_OPTICAL) {
        optical = window.NADITANTRA_OPTICAL.create({ st, h, dayLabel, monthLabel, fmt, readingForMonth, stopOrbit, mapPadding });
      }
      if (window.NADITANTRA_WAYBACK) {
        wayback = window.NADITANTRA_WAYBACK.create({ st, h, dayLabel, stopOrbit, mapPadding });
      }
      if (window.NADITANTRA_EVIDENCE) {
        evidence = window.NADITANTRA_EVIDENCE.create({ st, h, dayLabel, monthLabel, fmt, readingForMonth, optical, selectStation: select });
      }
      if (window.NADITANTRA_RITUAL) {
        ritual = window.NADITANTRA_RITUAL.create({
          st, h, stopOrbit, mapPadding, openDrawer, setTab,
          selectStation: select, syncOverlayVisibility, renderGaps, setGapsMode, progSection,
        });
      }
    } catch (e) {
      $("#fresh").textContent = "DATA LOAD ERROR (" + e.message + ") · SERVE OVER HTTP";
      return;
    }
    wireControls();
    renderTelemetry(); renderLegend(); renderStations(); renderGaps(); renderRiver(); renderSatellite(); renderSources();
    if (!st.mapLoaded && location.hash) {
      st.initialViewOpened = handleInitialHash();
    }
    hydrateMapData();
  }
  main();
})();
