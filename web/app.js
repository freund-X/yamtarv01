/* Yamuna Atlas viewer. Zero-build static page. Reads ./data/*.json & ./data/*.geojson written by the pipeline. */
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
  }
  const svgNS = "http://www.w3.org/2000/svg";
  function s(tag, attrs, text) {
    const el = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    if (text != null) el.textContent = text;
    return el;
  }
  const load = (n) => fetch("data/" + n).then((r) => { if (!r.ok) throw new Error(n + " " + r.status); return r.json(); });
  const loadOpt = (n, fallback) => load(n).catch(() => fallback);

  const STD = { bod: 3, do: 5, fc: 2500, nh4n: 1.0, orbWarn: 204.5, orbDanger: 205.33 };
  const RANK = { human: 4, "two-reads": 3, "parsed-ok": 2, "single-read": 1, "needs-review": 0 };
  const VERIF = {
    human: ["Checked", "ok"], "two-reads": ["Read twice", "ok"],
    "parsed-ok": ["Parsed", "ok"], "single-read": ["Read once", "rev"],
    "needs-review": ["Review", "rev"],
  };
  const STATION_STRUCT = { wazirabad: "wazirabad_barrage", okhla_barrage: "okhla_barrage_struct" };
  const MARKER_SKIP = new Set(["wazirabad_barrage", "okhla_barrage_struct"]);
  const RIVER_ORDER = ["palla", "wazirabad", "isbt", "ito", "nizamuddin", "okhla_barrage", "asgarpur"];
  const COLORS = ["#56666a", "#5eb6dc", "#e4be5c", "#e48248", "#d1463e"];

  const METRICS = {
    bod: {
      label: "BOD", unit: "mg/l", limit: 3, limitText: "≤ 3 mg/l (CPCB bathing class)",
      cls: (v) => (v == null ? 0 : v <= 3 ? 1 : v <= 10 ? 2 : v <= 30 ? 3 : 4),
      short: (v) => (v == null ? "–" : String(Math.round(v))),
      legend: [["c1", "≤ 3 (bathing norm)"], ["c2", "3 to 10"], ["c3", "10 to 30"], ["c4", "> 30 (severe)"], ["c0", "no value"]],
    },
    do: {
      label: "Dissolved Oxygen", unit: "mg/l", limit: 5, limitText: "≥ 5 mg/l (CPCB bathing class)",
      cls: (v, flag) => {
        if (flag === "NIL" || flag === "BDL") return 4;
        if (v == null) return 0;
        return v >= 5 ? 1 : v >= 3 ? 2 : v >= 1 ? 3 : 4;
      },
      short: (v, flag) => (flag === "NIL" ? "0" : flag === "BDL" ? "<.3" : v == null ? "–" : String(v)),
      legend: [["c1", "≥ 5 (healthy)"], ["c2", "3 to 5"], ["c3", "1 to 3 (hypoxic)"], ["c4", "< 1 / NIL (dead)"], ["c0", "no value"]],
    },
    fc: {
      label: "Faecal Coliform", unit: "MPN/100ml", limit: 2500, limitText: "≤ 2,500 MPN/100ml (max permissible)",
      cls: (v) => (v == null ? 0 : v <= 2500 ? 1 : v <= 25000 ? 2 : v <= 200000 ? 3 : 4),
      short: (v) => (v == null ? "–" : v >= 1e6 ? (v / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : v >= 1000 ? Math.round(v / 1000) + "k" : String(Math.round(v))),
      legend: [["c1", "≤ 2.5k (permissible)"], ["c2", "2.5k – 25k"], ["c3", "25k – 200k"], ["c4", "> 200k (extreme)"], ["c0", "no value"]],
    },
    nh4n: {
      label: "Ammonical Nitrogen", unit: "mg/l", limit: 1.0, limitText: "1.0 mg/l (WTP chlorination stress)",
      cls: (v) => (v == null ? 0 : v <= 0.5 ? 1 : v <= 1.2 ? 2 : v <= 3.0 ? 3 : 4),
      short: (v) => (v == null ? "–" : v.toFixed(1)),
      legend: [["c1", "≤ 0.5"], ["c2", "0.5 – 1.2"], ["c3", "1.2 – 3.0"], ["c4", "> 3.0 (high NH4-N)"], ["c0", "no value"]],
    },
  };

  const SECONDARY_STATIONS = new Set(["agra_canal_madanpur", "hindon_cut"]);
  const LEFT_LABEL_STATIONS = new Set(["nizamuddin", "asgarpur", "okhla_barrage"]);
  const S2_TILES = ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg"];
  const OFM_STYLE = "https://tiles.openfreemap.org/styles/dark";

  const st = {
    stations: [], readings: [], structures: null, profile: null, sources: [], meta: {}, flow: [],
    auto: {}, autoReadings: [], layers: [], scenesDoc: null, riverGeo: null,
    map: null, stationMarkers: {}, structMarkers: [],
    selected: null, metric: "bod", month: "latest", basemap: "carto",
    overlays: { live: true, drains: true, stps: true, structures: true },
    structFilter: "all",
    sat: { on: false, opacity: 0.85 },
  };

  const monthLabel = (m) => {
    if (!m) return "no date";
    const [y, mo] = m.split("-").map(Number);
    return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  };
  const dayLabel = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const fmt = (v, flag) => {
    if (flag === "NIL") return "NIL";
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
    if (st.month === "latest") {
      // If metric is nh4n, prefer newest reading that actually has nh4n when latest is chosen? No—keep newest overall so date stays honest!
      return usable[0];
    }
    return usable.find((r) => r.month === st.month) || null;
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
      if (r.ts && (!g.ts || r.ts > g.ts)) g.ts = r.ts;
      g.params[r.param] = { value: r.value, unit: r.unit };
    }
    return Object.values(map);
  }

  /* ---------- header KPIs & freshness ---------- */
  function renderFresh() {
    const m = st.meta.latest_usable_month;
    const el = $("#fresh");
    const liveGroups = liveSensorGroups();
    const liveTs = liveGroups.map((g) => g.ts).filter(Boolean).sort().pop();
    const liveSuffix = liveGroups.length
      ? " " + liveGroups.length + " Yamuna-basin CPCB RTWQMS sensors (incl. Mohana/Sonipat u/s of Delhi) are live-connected (" + (liveTs ? dayLabel(liveTs.slice(0, 10)) : "hourly") + ")."
      : " Published lab reports, never simulated sensors.";
    if (!m) {
      el.textContent = "Delhi stretch data is not live, and no verified lab readings are loaded yet." + liveSuffix;
    } else {
      const [y, mo] = m.split("-").map(Number);
      const now = new Date();
      const months = Math.max(0, (now.getUTCFullYear() - y) * 12 + (now.getUTCMonth() + 1 - mo));
      el.textContent = "Delhi stretch lab readings are not live (newest: " + monthLabel(m) + ", " + months +
        " month" + (months === 1 ? "" : "s") + " old)." + liveSuffix;
    }
    const kpis = $("#kpis");
    if (kpis) {
      const scCount = (st.scenesDoc && st.scenesDoc.scenes && st.scenesDoc.scenes.length) || 0;
      fill(kpis,
        h("span", { class: "kpi" }, h("b", { text: String(st.stations.length) }), " lab stations"),
        h("span", { class: "kpi" }, h("b", { text: String(st.meta.readings || 0) }), " readings"),
        liveGroups.length ? h("span", { class: "kpi", style: "border-color:#265f56;color:#7ef2de" }, h("b", { text: String(liveGroups.length) }), " live CPCB sensors") : null,
        h("span", { class: "kpi" }, h("b", { text: String(st.meta.flow_bulletins || 0) }), " flood bulletins"),
        scCount ? h("span", { class: "kpi" }, h("b", { text: String(scCount) }), " S2 passes") : null);
    }
  }

  function renderLegend() {
    const M = METRICS[st.metric];
    const el = $("#legend");
    if (!el) return;
    fill(el,
      h("b", { text: M.label + ", " + M.unit }),
      M.legend.map(([cls, txt]) => h("span", null, h("i", { class: "sw " + cls }), txt)),
      h("span", { style: "margin-top:4px;border-top:1px solid var(--line);padding-top:4px" }, h("i", { class: "sw ln", style: "background:#e0584d" }), "Delhi 22 km stretch"),
      h("span", null, h("i", { class: "sw ln", style: "background:var(--drain)" }), "Major drains (OSM)"),
      h("small", { text: st.riverGeo ? "River & drains: OSM ODbL" : "River line is schematic" }));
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

  function applyBasemap() {
    const map = st.map;
    if (!map) return;
    if (map.getLayer("void-base")) {
      map.setLayoutProperty("void-base", "visibility", st.basemap === "void" ? "visible" : "none");
    }
    if (map.getLayer("s2-base")) {
      map.setLayoutProperty("s2-base", "visibility", st.basemap === "s2" ? "visible" : "none");
    }
  }

  function initMap() {
    const box = $("#map");
    try {
      st.map = new maplibregl.Map({
        container: box,
        style: OFM_STYLE,
        center: [77.27, 28.62], zoom: 10.5, minZoom: 5.5, maxZoom: 16,
        attributionControl: { compact: true, customAttribution: "Yamuna Atlas · OpenFreeMap / OSM" },
        cooperativeGestures: window.innerWidth < 960,
      });
    } catch (e) {
      box.append(h("p", { class: "warn", text: "The map needs WebGL, which this browser did not provide. All data tabs still work." }));
      return;
    }
    st.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    st.map.on("load", () => {
      // Optional Sentinel-2 cloudless 10m & Minimal dark-void cover layers underneath our river overlays
      st.map.addLayer({ id: "void-base", type: "background", paint: { "background-color": "#091014" }, layout: { visibility: "none" } });
      st.map.addSource("s2-base", { type: "raster", tiles: S2_TILES, tileSize: 256, maxzoom: 14, attribution: "Sentinel-2 cloudless 2024 by EOX (CC BY 4.0)" });
      st.map.addLayer({ id: "s2-base", type: "raster", source: "s2-base", paint: { "raster-opacity": 0.92 }, layout: { visibility: "none" } });

      const geo = st.riverGeo || fallbackRiverLines();
      st.map.addSource("river", { type: "geojson", data: geo });
      st.map.addLayer({ id: "river-upper", type: "line", source: "river",
        filter: ["all", ["==", ["get", "kind"], "river"], ["==", ["get", "part"], "upper"]],
        paint: { "line-color": "#5eb6dc", "line-width": ["interpolate", ["linear"], ["zoom"], 7, 2, 12, 4], "line-opacity": 0.9 } });
      st.map.addLayer({ id: "river-delhi-glow", type: "line", source: "river",
        filter: ["all", ["==", ["get", "kind"], "river"], ["==", ["get", "part"], "delhi"]],
        paint: { "line-color": "#e0584d", "line-width": ["interpolate", ["linear"], ["zoom"], 7, 6, 12, 12], "line-blur": 4, "line-opacity": 0.45 } });
      st.map.addLayer({ id: "river-delhi", type: "line", source: "river",
        filter: ["all", ["==", ["get", "kind"], "river"], ["==", ["get", "part"], "delhi"]],
        paint: { "line-color": "#f06559", "line-width": ["interpolate", ["linear"], ["zoom"], 7, 2.5, 12, 4.5] } });
      st.map.addLayer({ id: "river-downstream", type: "line", source: "river",
        filter: ["all", ["==", ["get", "kind"], "river"], ["==", ["get", "part"], "downstream"]],
        paint: { "line-color": "#c9453d", "line-width": ["interpolate", ["linear"], ["zoom"], 7, 2, 12, 3.8], "line-opacity": 0.9 } });
      st.map.addLayer({ id: "canals", type: "line", source: "river",
        filter: ["==", ["get", "kind"], "canal"],
        paint: { "line-color": "#4b9aa0", "line-width": 2, "line-dasharray": [4, 2], "line-opacity": 0.8 } });
      st.map.addLayer({ id: "drains", type: "line", source: "river",
        filter: ["==", ["get", "kind"], "drain"],
        paint: { "line-color": "#d977c8", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.8, 13, 3.2], "line-dasharray": [3, 2], "line-opacity": 0.9 } });

      applyBasemap();
      rebuildMarkers();
      syncOverlayVisibility();
      const zoomClass = () => {
        const z = st.map.getZoom();
        box.classList.toggle("far", z < 9.3);
        box.classList.toggle("close", z >= 12.6);
      };
      st.map.on("zoom", zoomClass); zoomClass();
      fitDelhi(false);
      if (st.sat.pending) applySatellite();
    });
    st.map.on("error", (e) => {
      if (e && e.sourceId === "sat") satStatus("NASA GIBS tiles did not load for this date. Try an earlier date or another layer.", true);
    });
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
      const cls = (stn.approx ? "approx " : "") + (SECONDARY_STATIONS.has(stn.id) ? "secondary " : "") + (st.selected === stn.id ? "selmk" : "");
      const ttl = stn.name + ": " + M.label + " " + (r ? fmt(val, flag) + " " + M.unit + " (" + monthLabel(r.month) + ")" : "no reading");
      const mk = makeMarker(cls, [stn.lon, stn.lat], M.short(val, flag), stn.name, ttl, () => select(stn.id, true), COLORS[clsIdx], LEFT_LABEL_STATIONS.has(stn.id));
      st.stationMarkers[stn.id] = mk;
    }

    for (const x of st.structures.structures) {
      if (MARKER_SKIP.has(x.id) || x.lat == null) continue;
      let cls = "sq", txt = "", group = "structures";
      if (x.type === "cluster") { cls = "cl"; group = "structures"; }
      else if (x.type === "drain") { cls = "dr"; txt = "D"; group = "drains"; }
      else if (x.type === "stp") { cls = "stp"; txt = "S"; group = "stps"; }
      const mk = makeMarker(cls, [x.lon, x.lat], txt, x.name.replace(/\s*\([^)]*\)/, ""),
        x.name + (x.approx ? " (approximate position)" : ""), () => showStructure(x.id), null, false);
      st.structMarkers.push({ group, marker: mk });
    }

    for (const g of liveSensorGroups()) {
      if (g.lat == null || g.lon == null) continue;
      const bod = g.params.bod ? g.params.bod.value : null;
      const doVal = g.params.do ? g.params.do.value : null;
      const ttl = "LIVE CPCB RTWQMS (" + g.station_no + "): " + g.station_name + " · BOD " + (bod ?? "–") + " mg/L, DO " + (doVal ?? "–") + " mg/L (" + (g.ts || "").slice(0, 16).replace("T", " ") + " UTC)";
      const mk = makeMarker("live", [g.lon, g.lat], bod != null ? String(Math.round(bod)) : "●", g.station_no + " (live)", ttl, () => {
        setTab("sources");
        const el = document.getElementById("live-sensors");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, null, false);
      st.structMarkers.push({ group: "live", marker: mk });
    }
    syncOverlayVisibility();
  }

  function syncOverlayVisibility() {
    if (st.map && st.map.getLayer("drains")) {
      st.map.setLayoutProperty("drains", "visibility", st.overlays.drains ? "visible" : "none");
    }
    for (const item of st.structMarkers) {
      item.marker.getElement().style.display = st.overlays[item.group] ? "" : "none";
    }
  }

  function fitAll(animate) {
    if (!st.map) return;
    $("#zoom-all").classList.add("active"); $("#zoom-delhi").classList.remove("active");
    st.map.fitBounds([[76.85, 28.40], [77.72, 30.38]], { padding: { top: 105, left: 36, right: 120, bottom: 52 }, animate: !!animate, maxZoom: 9.2 });
  }
  function fitDelhi(animate = true) {
    if (!st.map) return;
    $("#zoom-delhi").classList.add("active"); $("#zoom-all").classList.remove("active");
    st.map.fitBounds([[77.08, 28.45], [77.42, 28.83]], { padding: { top: 108, left: 36, right: 145, bottom: 58 }, animate: !!animate, maxZoom: 11.2 });
  }

  /* ---------- stations tab + longitudinal river cliff SVG ---------- */
  function cliffChart() {
    const M = METRICS[st.metric];
    const pts = RIVER_ORDER.map((id) => {
      const stn = st.stations.find((x) => x.id === id);
      const r = activeReading(id);
      const v = r ? r[st.metric] : null;
      const fl = r && r.flags ? r.flags[st.metric] : null;
      const numVal = fl === "NIL" ? 0 : (v == null ? null : v);
      return { id, name: stn ? stn.name.replace(" Bridge", "").replace(" Barrage", "") : id, v, fl, numVal, month: r && r.month };
    });
    const hasAny = pts.some((p) => p.numVal != null);
    if (!hasAny) return h("p", { class: "note", text: "No " + M.label + " data for this period." });

    const W = 580, H = 165, X0 = 36, X1 = W - 40, Y0 = 22, Y1 = 128;
    const isLog = st.metric === "fc";
    const vals = pts.map((p) => p.numVal).filter((v) => v != null);
    const maxV = isLog ? Math.max(1e6, ...vals) : Math.max(M.limit * 2, ...vals) * 1.12;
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
    // Grid & limit line
    svg.append(s("line", { x1: X0, x2: X1, y1: Y1, y2: Y1, stroke: "#293b44", "stroke-width": 1 }));
    const limY = sy(M.limit);
    svg.append(s("line", { x1: X0, x2: X1, y1: limY, y2: limY, stroke: "#5eb6dc", "stroke-dasharray": "4 3", "stroke-width": 1 }));
    svg.append(s("text", { x: X1, y: Math.max(12, limY - 4), "text-anchor": "end", style: "fill:#7cc8e8;font-size:9.5px" }, M.limitText));

    // Najafgarh drain vertical marker between Wazirabad (1) and ISBT (2)
    const njX = (sx(1) + sx(2)) / 2;
    svg.append(s("line", { x1: njX, x2: njX, y1: Y0, y2: Y1, stroke: "#d977c8", "stroke-dasharray": "3 3", "stroke-width": 1.2, opacity: "0.85" }));
    svg.append(s("text", { x: njX - 5, y: Y0 + 6, "text-anchor": "end", style: "fill:#e59ad7;font-size:9px" }, "Najafgarh drain"));

    // Connect valid points
    let d = "";
    pts.forEach((p, i) => {
      if (p.numVal == null) return;
      d += (d ? " L" : "M") + sx(i).toFixed(1) + " " + sy(p.numVal).toFixed(1);
    });
    if (d) svg.append(s("path", { d, fill: "none", stroke: "#92a6a2", "stroke-width": 2 }));

    pts.forEach((p, i) => {
      const cx = sx(i);
      svg.append(s("text", { x: cx, y: H - 14, "text-anchor": "middle", class: st.selected === p.id ? "strong" : "" }, p.name));
      if (p.numVal == null) {
        svg.append(s("circle", { cx, cy: Y1 - 3, r: 3.5, fill: "#384850" }));
        return;
      }
      const cy = sy(p.numVal);
      const col = COLORS[M.cls(p.v, p.fl)];
      svg.append(s("circle", { cx, cy, r: st.selected === p.id ? 6 : 4.8, fill: col, stroke: "#091014", "stroke-width": 1.5 }));
      svg.append(s("text", { x: cx, y: Math.max(11, cy - 8), "text-anchor": "middle", class: "mono strong", style: "font-size:10px" }, M.short(p.v, p.fl)));
    });

    return h("div", { class: "chartbox" },
      h("div", { class: "chhead" },
        h("b", { text: "Upstream → downstream profile: " + M.label + (isLog ? " (log scale)" : "") }),
        h("span", { class: "note", text: st.month === "latest" ? "Latest verified per station" : monthLabel(st.month) })),
      svg);
  }

  function renderStations() {
    const root = $("#tab-stations");
    const M = METRICS[st.metric];
    fill(root,
      h("h2", { text: "Monitoring stations" }),
      h("p", { class: "lede", text: "Showing " + M.label + " (" + M.unit + "). Switch metric or month on the map HUD. Tap any station for full lab history and source PDFs." }),
      cliffChart(),
      h("div", { class: "cards" }, st.stations.map((stn) => {
        const r = activeReading(stn.id);
        const val = r ? r[st.metric] : null;
        const fl = r && r.flags ? r.flags[st.metric] : null;
        const ver = r ? (VERIF[r.verification] || [r.verification, "rev"]) : null;
        return h("button", {
          type: "button", class: "card" + (st.selected === stn.id ? " sel" : ""), "data-id": stn.id,
          onclick: () => select(stn.id, true),
        },
        h("div", { class: "nm" },
          h("b", { text: stn.name }),
          h("span", { class: "big", style: "color:" + COLORS[M.cls(val, fl)], text: r ? M.short(val, fl) : "–" },
            h("span", { class: "unit", text: " " + M.unit }))),
        h("div", { class: "note", text: r ? monthLabel(r.month) + " · " + r.source_id.replace(/_/g, " ") : "No reading for this month" }),
        h("div", { class: "minirow" },
          ver ? h("span", { class: "tag " + ver[1], text: ver[0] }) : null,
          r && r.do != null || (r && r.flags && r.flags.do) ? h("span", { class: "tag", text: "DO " + fmt(r.do, r.flags && r.flags.do) }) : null,
          r && r.nh4n != null ? h("span", { class: "tag", text: "NH4-N " + r.nh4n }) : null),
        h("div", { class: "note", style: "margin-top:5px", text: stn.role }));
      })),
      h("div", { id: "detail" }));
    if (st.selected) {
      const stn = st.stations.find((x) => x.id === st.selected);
      if (stn) renderDetail(stn);
    }
  }

  function select(id, fly) {
    st.selected = id;
    document.querySelectorAll("#tab-stations .card").forEach((c) => c.classList.toggle("sel", c.dataset.id === id));
    Object.entries(st.stationMarkers).forEach(([sid, m]) => m.getElement().classList.toggle("selmk", sid === id));
    setTab("stations");
    const stn = st.stations.find((x) => x.id === id);
    if (fly && st.map && stn && stn.lat != null) st.map.flyTo({ center: [stn.lon, stn.lat], zoom: Math.max(st.map.getZoom(), 11.6), duration: 700 });
    if (stn) renderDetail(stn);
    const d = $("#detail");
    if (d && window.innerWidth < 960) d.scrollIntoView({ behavior: "smooth", block: "start" });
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
    a.download = "yamuna-" + stn.id + ".csv";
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
    const vals = months.map((m) => {
      const r = best[m];
      if (r.flags && r.flags[st.metric] === "NIL") return 0;
      return r[st.metric];
    });
    const maxV = Math.max(M.limit * 1.5, ...vals.map((v) => v || 0));

    const bars = months.length ? h("div", { class: "chartbox" },
      h("div", { class: "chhead" }, h("b", { text: stn.name + " · " + M.label + " history (" + M.unit + ")" }),
        h("span", { class: "note", text: "Dashed line: " + M.limitText })),
      h("div", { class: "bars", role: "img", "aria-label": M.label + " by month for " + stn.name },
        months.map((m) => {
          const r = best[m], v = r[st.metric], fl = r.flags && r.flags[st.metric];
          const nv = fl === "NIL" ? 0 : v;
          const pct = nv == null ? 3 : Math.max(4, (nv / maxV) * 100);
          return h("div", {
            class: "b",
            title: monthLabel(m) + ": " + M.label + " " + fmt(v, fl) + " " + M.unit,
            style: "height:" + pct + "%;background:" + COLORS[M.cls(v, fl)],
          });
        }),
        h("div", { class: "lim", style: "bottom:" + Math.min(96, (M.limit / maxV) * 100) + "%", title: M.limitText })),
      h("div", { class: "barlab" }, months.map((m) => h("span", { text: monthLabel(m).replace("20", "'") })))) :
      h("p", { class: "note", text: "No readings loaded for this station." });

    const table = rs.length ? h("div", { class: "tablewrap" }, h("table", null,
      h("thead", null, h("tr", null, ["Month", "DO", "pH", "BOD", "COD", "NH4-N", "FC", "Check", "Source"].map((c) => h("th", { text: c })))),
      h("tbody", null, rs.map((r) => {
        const v = VERIF[r.verification] || [r.verification, "rev"];
        const doBad = (r.flags && (r.flags.do === "NIL" || r.flags.do === "BDL")) || (r.do != null && r.do < STD.do);
        return h("tr", null,
          h("td", { text: monthLabel(r.month) }),
          h("td", { class: "num" + (doBad ? " crit" : ""), text: fmt(r.do, r.flags && r.flags.do) }),
          h("td", { class: "num", text: fmt(r.ph) }),
          h("td", { class: "num" + (r.bod != null && r.bod > STD.bod ? " over" : ""), text: fmt(r.bod) }),
          h("td", { class: "num", text: fmt(r.cod) }),
          h("td", { class: "num" + (r.nh4n != null && r.nh4n > STD.nh4n ? " over" : ""), text: fmt(r.nh4n) }),
          h("td", { class: "num" + (r.fc != null && r.fc > STD.fc ? " over" : ""), text: fmt(r.fc) }),
          h("td", null, h("span", { class: "tag " + v[1], text: v[0], title: r.source_id + ": " + r.verification + (r.note ? " — " + r.note : "") })),
          h("td", null, r.source_url ? h("a", { href: r.source_url, target: "_blank", rel: "noopener", text: "Source" }) : h("span", { class: "note", text: "–" })));
      })))) : null;

    fill(root,
      h("div", { class: "detailhead" },
        h("h3", { text: stn.name + (stn.cpcb_code ? " · CPCB " + stn.cpcb_code : "") }),
        rs.length ? h("button", { type: "button", class: "btn sm", text: "Export CSV", onclick: () => downloadCsv(stn, rs) }) : null),
      h("p", { text: stn.role + "." }),
      h("p", { class: "note", text: "Coords: " + (stn.lat != null ? stn.lat.toFixed(5) + ", " + stn.lon.toFixed(5) : "unverified") + " (" + stn.coords_source + "). Networks: " + stn.networks.join(", ") + "." }),
      bars, table,
      h("p", { class: "note", text: "CPCB 'C' bathing criteria: DO ≥ 5, BOD ≤ 3, Faecal coliform ≤ 2,500 MPN/100ml. NH4-N > 1.0 mg/l stresses Delhi drinking-water chlorination." }),
      struct ? factBlock(struct) : null);
  }

  function factBlock(x) {
    return h("div", null, x.name ? h("h3", { text: x.name }) : null, x.summary ? h("p", { text: x.summary }) : null,
      h("ul", { class: "facts" }, x.facts.map((f) => h("li", null, f.text + " ", h("a", { href: f.url, target: "_blank", rel: "noopener", text: "[" + f.source_title + "]" })))));
  }

  function showStructure(id) {
    st.structFilter = "all";
    renderRiver();
    setTab("river");
    const el = document.getElementById("s-" + id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    const x = st.structures.structures.find((q) => q.id === id);
    if (x && st.map && x.lat != null) st.map.flyTo({ center: [x.lon, x.lat], zoom: Math.max(st.map.getZoom(), 11.2), duration: 700 });
  }

  /* ---------- river & flow tab ---------- */
  const SEGCOL = { clean: "#5eb6dc", stressed: "#e4be5c", critical: "#d1463e", recovering: "#7fa89a" };
  function profileSvg() {
    const P = st.profile, W = 640, X0 = 14, X1 = W - 14, BY = 60, BH = 20;
    const sx = (km) => X0 + (km / P.total_km) * (X1 - X0);
    const svg = s("svg", { viewBox: "0 0 " + W + " 186", role: "img", "aria-label": "River profile from source to Prayagraj", width: "100%" });
    const ticks = [{ km: 0, t: "Yamunotri", a: "start" }, { km: 172, t: "Hathnikund", a: "middle" }, { km: 978, t: "Chambal", a: "middle" }, { km: 1376, t: "Prayagraj", a: "end" }];
    ticks.forEach((t, i) => {
      const y = i % 2 ? 20 : 36;
      svg.append(s("line", { x1: sx(t.km), x2: sx(t.km), y1: y + 4, y2: BY, stroke: "#4a5b58", "stroke-width": 1 }));
      svg.append(s("text", { x: sx(t.km), y, "text-anchor": t.a, class: "strong" }, t.t + " " + t.km + " km"));
    });
    P.segments.forEach((sg) => svg.append(s("rect", { x: sx(sg.from), y: BY, width: Math.max(2, sx(sg.to) - sx(sg.from)), height: BH, fill: SEGCOL[sg.state] })));
    const dl = P.segments.find((q) => q.id === "delhi");
    const dx = sx(dl.from);
    svg.append(s("path", { d: "M" + dx + " " + (BY + BH) + " L120 116 M" + (dx + 3) + " " + (BY + BH) + " L" + (W - 120) + " 116", stroke: "#d1463e", fill: "none", "stroke-width": 1 }));
    svg.append(s("rect", { x: 120, y: 116, width: W - 240, height: 26, rx: 3, fill: "#d1463e" }));
    svg.append(s("text", { x: W / 2, y: 133, "text-anchor": "middle", class: "strong", style: "fill:#091014;font-weight:700;font-size:12px" }, "Wazirabad to Okhla · 22 km"));
    svg.append(s("text", { x: W / 2, y: 162, "text-anchor": "middle", class: "strong", style: "font-size:12.5px" }, "Under 2% of the river's length, over 80% of its pollution load"));
    svg.append(s("text", { x: W / 2, y: 178, "text-anchor": "middle" }, "Segment lengths from CWC & DDA. Chambal mark is derived."));
    return svg;
  }

  function flowHydrograph() {
    const pts = st.flow.filter((f) => f.orb_gauge_m != null);
    if (!pts.length) return null;
    const W = 580, H = 160, X0 = 48, X1 = W - 16, Y0 = 18, Y1 = 124;
    const gauges = pts.map((p) => p.orb_gauge_m);
    const minG = Math.min(203.2, ...gauges) - 0.3;
    const maxG = Math.max(205.8, ...gauges) + 0.3;
    const sx = (i) => X0 + (pts.length === 1 ? (X1 - X0) / 2 : (i / (pts.length - 1)) * (X1 - X0));
    const sy = (g) => Y1 - ((g - minG) / (maxG - minG)) * (Y1 - Y0);

    const svg = s("svg", { viewBox: "0 0 " + W + " " + H, width: "100%", role: "img", "aria-label": "Old Railway Bridge flood gauge hydrograph" });
    // Danger & warning lines
    const dy = sy(STD.orbDanger), wy = sy(STD.orbWarn);
    svg.append(s("line", { x1: X0, x2: X1, y1: dy, y2: dy, stroke: "#d1463e", "stroke-dasharray": "4 3", "stroke-width": 1.1 }));
    svg.append(s("text", { x: X1, y: dy - 4, "text-anchor": "end", style: "fill:#f0756e;font-size:9.5px" }, "Danger 205.33 m"));
    svg.append(s("line", { x1: X0, x2: X1, y1: wy, y2: wy, stroke: "#e4be5c", "stroke-dasharray": "3 3", "stroke-width": 1 }));
    svg.append(s("text", { x: X1, y: wy - 4, "text-anchor": "end", style: "fill:#e4be5c;font-size:9.5px" }, "Warning 204.50 m"));
    svg.append(s("line", { x1: X0, x2: X1, y1: Y1, y2: Y1, stroke: "#283942" }));

    const lineD = pts.map((p, i) => (i ? "L" : "M") + sx(i).toFixed(1) + " " + sy(p.orb_gauge_m).toFixed(1)).join(" ");
    const areaD = lineD + " L" + sx(pts.length - 1).toFixed(1) + " " + Y1 + " L" + sx(0).toFixed(1) + " " + Y1 + " Z";
    svg.append(s("path", { d: areaD, fill: "#5eb6dc", opacity: "0.14" }));
    svg.append(s("path", { d: lineD, fill: "none", stroke: "#5eb6dc", "stroke-width": 2.2 }));

    const peak = pts.reduce((a, b) => (b.orb_gauge_m > a.orb_gauge_m ? b : a), pts[0]);
    pts.forEach((p, i) => {
      const cx = sx(i), cy = sy(p.orb_gauge_m);
      const col = p.orb_gauge_m >= STD.orbDanger ? "#d1463e" : p.orb_gauge_m >= STD.orbWarn ? "#e4be5c" : "#5eb6dc";
      svg.append(s("circle", { cx, cy, r: p === peak ? 5 : 3.4, fill: col, stroke: "#091014", "stroke-width": 1.2 }));
      if (i === 0 || i === pts.length - 1 || p === peak || i % 3 === 0) {
        svg.append(s("text", { x: cx, y: H - 14, "text-anchor": "middle" }, p.date.slice(5)));
      }
      if (p === peak) {
        svg.append(s("text", { x: cx, y: Math.max(12, cy - 8), "text-anchor": "middle", class: "mono strong", style: "font-size:10px" }, peak.orb_gauge_m.toFixed(2) + " m"));
      }
    });

    return h("div", { class: "chartbox" },
      h("div", { class: "chhead" },
        h("b", { text: "Delhi IFC flood bulletins: Old Railway Bridge gauge (" + pts.length + " days)" }),
        h("span", { class: "note", text: "Peak " + peak.orb_gauge_m + " m on " + dayLabel(peak.date) + (peak.okhla_cusecs ? " · Okhla " + peak.okhla_cusecs.toLocaleString("en-US") + " cusecs" : "") })),
      svg,
      h("details", { style: "margin-top:6px" },
        h("summary", { class: "note", style: "cursor:pointer", text: "Inspect all " + st.flow.length + " parsed flood bulletins & PDF links" }),
        h("div", { class: "tablewrap" }, h("table", null,
          h("thead", null, h("tr", null, ["Date", "ORB gauge (m)", "Okhla (cusecs)", "PDF"].map((c) => h("th", { text: c })))),
          h("tbody", null, [...st.flow].reverse().map((f) => h("tr", null,
            h("td", { text: dayLabel(f.date) }),
            h("td", { class: "num" + (f.orb_gauge_m >= STD.orbDanger ? " crit" : f.orb_gauge_m >= STD.orbWarn ? " over" : ""), text: f.orb_gauge_m != null ? f.orb_gauge_m.toFixed(2) : "–" }),
            h("td", { class: "num", text: f.okhla_cusecs != null ? f.okhla_cusecs.toLocaleString("en-US") : "–" }),
            h("td", null, f.source_url ? h("a", { href: f.source_url, target: "_blank", rel: "noopener", text: "Bulletin" }) : "–"))))))));
  }

  function renderRiver() {
    const root = $("#tab-river");
    const P = st.profile;
    const filters = [["all", "All"], ["barrage", "Barrages"], ["drain", "Drains"], ["stp", "STPs"], ["cluster", "Industrial clusters"]];
    const items = st.structures.structures.filter((x) => st.structFilter === "all" || x.type === st.structFilter);

    fill(root,
      h("h2", { text: "From glacier to Prayagraj" }),
      h("p", { class: "lede", text: "The pollution is concentrated: almost all fresh water is impounded at Wazirabad, and the next 22 km carry over 80% of the entire river's load." }),
      h("div", { class: "chartbox" }, profileSvg()),
      h("div", { class: "seg" }, P.segments.flatMap((sg) => [h("i", { style: "background:" + SEGCOL[sg.state] }),
        h("div", null, h("b", { text: sg.label + ", km " + sg.from + " to " + sg.to + ". " }), h("span", { class: "note", text: sg.note }))])),
      flowHydrograph(),
      h("h3", { text: "Infrastructure, drains & pressure points" }),
      h("div", { class: "filterbar" }, filters.map(([val, lbl]) => h("button", {
        type: "button", class: st.structFilter === val ? "active" : "", text: lbl,
        onclick: () => { st.structFilter = val; renderRiver(); },
      }))),
      items.map((x) => h("div", { id: "s-" + x.id, class: "card", style: "margin-bottom:8px" },
        h("div", { class: "nm" },
          h("b", { text: x.name }),
          h("span", { class: "tag " + x.type, text: x.type.toUpperCase() })),
        factBlock({ ...x, name: "", summary: x.summary }),
        h("div", { class: "cardfoot" },
          h("span", { class: "note", text: (x.approx ? "Approx: " : "") + x.coords_source }),
          x.lat != null ? h("button", { type: "button", class: "linkbtn", text: "Locate on map", onclick: () => {
            if (st.map) st.map.flyTo({ center: [x.lon, x.lat], zoom: 12.2, duration: 700 });
          } }) : null))),
      h("h3", { text: "Basin-wide loads" }),
      st.structures.loads.map((x) => h("div", { class: "card", style: "margin-bottom:8px" }, h("b", { text: x.name }), factBlock({ ...x, name: "" }))),
      h("p", { class: "warn", text: "Every claim cites a dated public source. This atlas never attributes a drain's load to a named company without a regulator's dated order." }));
  }

  /* ---------- satellite tab (fixed scenes.json contract + interactive pass sync) ---------- */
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
    if (!st.sat.on) { satStatus("NASA GIBS time-series overlay is off. (You can also toggle Sentinel-2 10m cloudless directly in the map basemap bar.)"); return; }
    const layer = st.layers.find((l) => l.id === st.sat.layerId) || st.layers[0];
    const date = st.sat.date;
    map.addSource("sat", { type: "raster", tiles: [satUrl(layer, date)], tileSize: 256, maxzoom: layer.maxzoom,
      attribution: "Imagery: NASA GIBS / ESDIS, public domain" });
    map.addLayer({ id: "sat", type: "raster", source: "sat", paint: { "raster-opacity": st.sat.opacity } }, "river-upper");
    satStatus("Showing " + layer.label + " for " + dayLabel(date) + (layer.verified ? " (capabilities verified)." : " (unverified layer id)."));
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
      st.layers.map((l) => h("option", { value: l.id, selected: l.id === st.sat.layerId, text: l.label + (l.verified ? " ✓" : " (unchecked)") })));
    const date = h("input", { type: "date", id: "satdate", value: st.sat.date, max: def, min: "2013-01-01", "aria-label": "Imagery date",
      onchange: (e) => { st.sat.date = e.target.value; if (st.sat.on) applySatellite(); } });
    const btn = h("button", { type: "button", class: "btn", id: "satbtn", "aria-pressed": String(st.sat.on), text: st.sat.on ? "Hide GIBS overlay" : "Show GIBS overlay",
      onclick: () => {
        st.sat.on = !st.sat.on;
        btn.setAttribute("aria-pressed", String(st.sat.on));
        btn.textContent = st.sat.on ? "Hide GIBS overlay" : "Show GIBS overlay";
        applySatellite();
      } });
    const op = h("input", { type: "range", min: "20", max: "100", value: String(Math.round(st.sat.opacity * 100)), "aria-label": "Satellite opacity",
      oninput: (e) => {
        st.sat.opacity = Number(e.target.value) / 100;
        if (st.map && st.map.getLayer("sat")) st.map.setPaintProperty("sat", "raster-opacity", st.sat.opacity);
      } });

    const scenes = (st.scenesDoc && Array.isArray(st.scenesDoc.scenes)) ? st.scenesDoc.scenes : (Array.isArray(st.scenesDoc) ? st.scenesDoc : []);
    // Deduplicate by calendar date (keep lowest cloud cover per date)
    const byDate = {};
    for (const x of scenes) {
      const d = (x.datetime || x.date || "").slice(0, 10);
      if (!d) continue;
      if (!byDate[d] || (x.cloud ?? 999) < (byDate[d].cloud ?? 999)) byDate[d] = { ...x, day: d };
    }
    const uniqScenes = Object.values(byDate).sort((a, b) => (a.day < b.day ? 1 : -1));

    const scenesBlock = uniqScenes.length ? h("div", null,
      h("h3", { text: "Recent low-cloud Sentinel-2 L2A passes over Delhi (" + scenes.length + " tiles)" }),
      h("p", { class: "note", text: "From Element 84 Earth Search STAC. Click 'Load HLS date' to view NASA's 30 m Sentinel-2 HLS layer for that cloud-free pass." }),
      h("div", { class: "tablewrap" }, h("table", null,
        h("thead", null, h("tr", null, ["Pass date", "Cloud %", "Tile", "Action"].map((c) => h("th", { text: c })))),
        h("tbody", null, uniqScenes.slice(0, 10).map((x) => h("tr", null,
          h("td", { text: dayLabel(x.day) }),
          h("td", { class: "num", text: x.cloud != null ? x.cloud.toFixed(1) + "%" : "–" }),
          h("td", null, x.thumbnail ? h("a", { href: x.thumbnail, target: "_blank", rel: "noopener", text: "Preview" }) : h("span", { class: "note", text: x.id || "–" })),
          h("td", null, h("button", { type: "button", class: "linkbtn", text: "Load HLS date", onclick: () => {
            st.sat.layerId = "hls"; st.sat.date = x.day; st.sat.on = true;
            renderSatellite(); applySatellite();
          } })))))))) :
      h("p", { class: "note", text: "No Sentinel-2 scene catalogue yet. Run `yamuna scenes` to fetch recent low-cloud passes over Delhi." });

    fill(root,
      h("h2", { text: "Open satellite imagery" }),
      h("p", { class: "lede", text: "Switch the map basemap to Sentinel-2 10m Cloudless for crisp river & barrage detail, or overlay date-selectable NASA GIBS passes below." }),
      h("div", { class: "field" }, sel, date, btn),
      h("div", { class: "field" }, h("label", { class: "note", text: "Overlay opacity" }), op),
      h("p", { id: "satstatus", class: "status", text: st.sat.on ? "Showing GIBS overlay for " + dayLabel(st.sat.date) + "." : "NASA GIBS time-series overlay is off." }),
      scenesBlock,
      h("h3", { text: "What this does not claim" }),
      h("p", { class: "note", text: "No automated froth or water hyacinth classification is displayed. Published optical methods exist for floating vegetation, but nothing here is ground-truthed yet, so experimental indices remain offline in the pipeline." }));
  }

  /* ---------- sources tab ---------- */
  function renderSources() {
    const root = $("#tab-sources");
    const tagFor = (x) => (x === "seeded" || x === "active" || x === "browser" ? "ok" : "ph");
    const auto = Object.entries(st.auto);
    const liveGroups = liveSensorGroups();

    const liveTable = liveGroups.length ? h("div", { id: "live-sensors", class: "chartbox" },
      h("div", { class: "chhead" },
        h("b", { text: "Live CPCB RTWQMS Yamuna-basin sensors (" + liveGroups.length + " stations)" }),
        h("a", { href: "https://rtwqmsdb1.cpcb.gov.in/", target: "_blank", rel: "noopener", text: "CPCB RTWQMS portal" })),
      h("p", { class: "note", text: "Direct hourly telemetry from CPCB's public JSON feed (layer 10). Includes HR56 Mohana, Sonipat just 19 km upstream of Delhi and UT57 River Hindon. Delhi-stretch stations are not yet in this feed." }),
      h("div", { class: "tablewrap" }, h("table", null,
        h("thead", null, h("tr", null, ["Station", "DO", "BOD", "COD", "pH", "NO3", "Updated (UTC)", "Map"].map((c) => h("th", { text: c })))),
        h("tbody", null, liveGroups.map((g) => h("tr", null,
          h("td", { text: g.station_no + " · " + g.station_name.replace(/ \(.*\)/, "") }),
          h("td", { class: "num" + (g.params.do && g.params.do.value < STD.do ? " over" : ""), text: g.params.do ? g.params.do.value.toFixed(2) : "–" }),
          h("td", { class: "num" + (g.params.bod && g.params.bod.value > STD.bod ? " over" : ""), text: g.params.bod ? g.params.bod.value.toFixed(2) : "–" }),
          h("td", { class: "num", text: g.params.cod ? g.params.cod.value.toFixed(1) : "–" }),
          h("td", { class: "num", text: g.params.ph ? g.params.ph.value.toFixed(2) : "–" }),
          h("td", { class: "num", text: g.params.no3 ? g.params.no3.value.toFixed(2) : "–" }),
          h("td", { class: "num", text: g.ts ? g.ts.slice(5, 16).replace("T", " ") : "–" }),
          h("td", null, g.lat != null ? h("button", { type: "button", class: "linkbtn", text: "Fly", onclick: () => {
            if (st.map) st.map.flyTo({ center: [g.lon, g.lat], zoom: 10.5, duration: 700 });
          } }) : "–"))))))) : null;

    fill(root,
      h("h2", { text: "Where every number comes from" }),
      h("p", { class: "lede", text: "Every reading links to its public source and check level. Scanned DPCC PDFs go through visual verification into data/manual/ rather than trusting noisy OCR." }),
      h("div", { class: "cards" }, st.sources.filter((x) => !(x.id in st.auto)).map((x) => h("div", { class: "card" },
        h("div", { class: "nm" }, h("b", { text: x.name }), h("span", { class: "tag " + tagFor(x.status), text: x.status })),
        h("div", { class: "note", text: x.publisher + (x.cadence ? " · " + x.cadence : "") }),
        x.notes ? h("div", { class: "note", style: "margin-top:4px", text: x.notes }) : null,
        h("div", { class: "cardfoot" },
          h("span", { class: "note", text: x.readings + " reading" + (x.readings === 1 ? "" : "s") + " loaded" }),
          x.url ? h("a", { href: x.url, target: "_blank", rel: "noopener", text: "Open source" }) : null)))),
      h("h3", { text: "Automatic (real-time) monitoring: Second Sweep status" }),
      liveTable,
      h("div", { class: "cards" }, auto.map(([id, x]) => h("div", { class: "card" },
        h("div", { class: "nm" }, h("b", { text: x.name }), h("span", { class: "tag " + (x.connected ? "ok" : "ph"), text: x.state })),
        h("div", { class: "note", text: x.publisher }),
        h("div", { class: "note", style: "margin-top:4px", text: x.notes }),
        h("div", { class: "cardfoot" },
          h("span", { class: "note", text: "Checked: " + (x.last_checked ? x.last_checked.slice(0, 10) : "never") }),
          x.url ? h("a", { href: x.url, target: "_blank", rel: "noopener", text: "Portal" }) : null)))),
      h("h3", { text: "Methodological caveats" }),
      h("ul", { class: "facts" },
        h("li", { text: "Monthly grab samples at fixed Delhi points miss short-lived foam, ammonia, or industrial discharge spikes." }),
        h("li", { text: "CPCB RTWQMS sensors report automated optical/electrochemical values (note occasional uncalibrated pH drift such as HR56 pH 2.29); values are displayed as published by CPCB." }),
        h("li", { text: "River, drain, and STP footprints use OpenStreetMap (ODbL); city-level industrial cluster markers denote district centres, not factory gates." })),
      h("p", { class: "note", text: "Pipeline built " + (st.meta.generated_at ? st.meta.generated_at.slice(0, 10) : "unknown") + " · " + (st.meta.needs_review || 0) + " rows awaiting review." }));
  }

  /* ---------- tabs & controls ---------- */
  function setTab(name) {
    document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
    document.querySelectorAll(".panel").forEach((p) => (p.hidden = p.id !== "tab-" + name));
  }

  function wireControls() {
    document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
    $("#zoom-delhi").addEventListener("click", () => fitDelhi(true));
    $("#zoom-all").addEventListener("click", () => fitAll(true));

    document.querySelectorAll("[data-base]").forEach((b) => b.addEventListener("click", () => {
      st.basemap = b.dataset.base;
      document.querySelectorAll("[data-base]").forEach((x) => x.classList.toggle("active", x === b));
      applyBasemap();
    }));

    document.querySelectorAll("#metric-pills button").forEach((b) => b.addEventListener("click", () => {
      st.metric = b.dataset.metric;
      document.querySelectorAll("#metric-pills button").forEach((x) => x.classList.toggle("active", x === b));
      renderLegend();
      rebuildMarkers();
      renderStations();
    }));

    const msel = $("#month-sel");
    allMonths().forEach((m) => msel.append(h("option", { value: m, text: monthLabel(m) })));
    msel.addEventListener("change", () => {
      st.month = msel.value;
      rebuildMarkers();
      renderStations();
    });

    document.querySelectorAll(".layerbar button").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.layer;
      st.overlays[k] = !st.overlays[k];
      b.setAttribute("aria-pressed", String(st.overlays[k]));
      syncOverlayVisibility();
    }));
  }

  async function main() {
    try {
      const [stations, readings, structures, profile, sources, meta, flow, layers, auto, autoReadings, scenesDoc, riverGeo] = await Promise.all([
        load("stations.json"), load("readings.json"), load("structures.json"), load("river_profile.json"),
        load("sources.json"), load("meta.json"), loadOpt("flow.json", []), load("satellite_layers.json"),
        loadOpt("automatic_wqm_status.json", {}), loadOpt("automatic_readings.json", []), loadOpt("scenes.json", null), loadOpt("river_geometry.geojson", null),
      ]);
      Object.assign(st, { stations, readings, structures, profile, sources, meta, flow, layers, auto, autoReadings, scenesDoc, riverGeo });
    } catch (e) {
      $("#fresh").textContent = "Could not load data files (" + e.message + "). Serve web/ over HTTP (e.g., python -m http.server).";
      return;
    }
    wireControls();
    renderFresh(); renderLegend(); renderStations(); renderRiver(); renderSatellite(); renderSources();
    initMap();
  }
  main();
})();
