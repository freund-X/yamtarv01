/* YAMTAR // Yamuna Basin Intelligence Console. Zero-build static viewer reading ./data/*.json & *.geojson. */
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
    human: ["CHECKED", "ok"], "two-reads": ["2-READ", "ok"],
    "parsed-ok": ["PARSED", "ok"], "single-read": ["1-READ", "rev"],
    "needs-review": ["REVIEW", "rev"],
  };
  const STATION_STRUCT = { wazirabad: "wazirabad_barrage", okhla_barrage: "okhla_barrage_struct" };
  const MARKER_SKIP = new Set(["wazirabad_barrage", "okhla_barrage_struct"]);
  const RIVER_ORDER = ["palla", "wazirabad", "isbt", "ito", "nizamuddin", "okhla_barrage", "asgarpur"];
  const COLORS = ["#5a6970", "#4fd8ff", "#ffb547", "#ff7a3d", "#ff3b3b"];

  const METRICS = {
    bod: {
      label: "BOD", unit: "MG/L", limit: 3, limitText: "≤ 3 MG/L BATHING NORM",
      cls: (v) => (v == null ? 0 : v <= 3 ? 1 : v <= 10 ? 2 : v <= 30 ? 3 : 4),
      short: (v) => (v == null ? "–" : String(Math.round(v))),
      legend: [["c1", "≤ 3 · BATHING NORM"], ["c2", "3 – 10 · STRESSED"], ["c3", "10 – 30 · SEVERE"], ["c4", "> 30 · CRITICAL"], ["c0", "NO VALUE"]],
    },
    do: {
      label: "DISSOLVED O₂", unit: "MG/L", limit: 5, limitText: "≥ 5 MG/L BATHING NORM",
      cls: (v, flag) => {
        if (flag === "NIL" || flag === "BDL") return 4;
        if (v == null) return 0;
        return v >= 5 ? 1 : v >= 3 ? 2 : v >= 1 ? 3 : 4;
      },
      short: (v, flag) => (flag === "NIL" ? "0" : flag === "BDL" ? "<.3" : v == null ? "–" : String(v)),
      legend: [["c1", "≥ 5 · HEALTHY"], ["c2", "3 – 5 · LOW"], ["c3", "1 – 3 · HYPOXIC"], ["c4", "< 1 / NIL · ANOXIC"], ["c0", "NO VALUE"]],
    },
    fc: {
      label: "FAECAL COLIFORM", unit: "MPN/100ML", limit: 2500, limitText: "≤ 2,500 MAX PERMISSIBLE",
      cls: (v) => (v == null ? 0 : v <= 2500 ? 1 : v <= 25000 ? 2 : v <= 200000 ? 3 : 4),
      short: (v) => (v == null ? "–" : v >= 1e6 ? (v / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : v >= 1000 ? Math.round(v / 1000) + "K" : String(Math.round(v))),
      legend: [["c1", "≤ 2.5K · PERMISSIBLE"], ["c2", "2.5K – 25K"], ["c3", "25K – 200K"], ["c4", "> 200K · EXTREME"], ["c0", "NO VALUE"]],
    },
    nh4n: {
      label: "AMMONIA NH₄-N", unit: "MG/L", limit: 1.0, limitText: "1.0 MG/L WTP STRESS",
      cls: (v) => (v == null ? 0 : v <= 0.5 ? 1 : v <= 1.2 ? 2 : v <= 3.0 ? 3 : 4),
      short: (v) => (v == null ? "–" : v.toFixed(1)),
      legend: [["c1", "≤ 0.5 · LOW"], ["c2", "0.5 – 1.2 · WATCH"], ["c3", "1.2 – 3.0 · HIGH"], ["c4", "> 3.0 · WTP RISK"], ["c0", "NO VALUE"]],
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
    if (!m) return "NO DATE";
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
      if (r.ts && (!g.ts || r.ts > g.ts)) g.ts = r.ts;
      g.params[r.param] = { value: r.value, unit: r.unit };
    }
    return Object.values(map);
  }

  /* ---------- live UTC clock, freshness & dotted-leader telemetry strip ---------- */
  function startClock() {
    const el = $("#utc-clock");
    if (!el) return;
    const tick = () => {
      const now = new Date();
      el.textContent = "UTC " + now.toISOString().slice(11, 19);
    };
    tick();
    setInterval(tick, 1000);
  }

  function renderTelemetry() {
    const m = st.meta.latest_usable_month;
    const liveGroups = liveSensorGroups();
    const liveTs = liveGroups.map((g) => g.ts).filter(Boolean).sort().pop();
    const pill = $("#live-pill-txt");
    if (pill) {
      pill.textContent = liveGroups.length
        ? liveGroups.length + " LIVE · LAB " + (m ? monthLabel(m).toUpperCase() : "N/A")
        : "LAB " + (m ? monthLabel(m).toUpperCase() : "NO DATA");
    }
    const fresh = $("#fresh");
    if (fresh) {
      if (!m) {
        fresh.textContent = "DELHI LAB NOT LIVE · NO VERIFIED READINGS";
      } else {
        const [y, mo] = m.split("-").map(Number);
        const now = new Date();
        const months = Math.max(0, (now.getUTCFullYear() - y) * 12 + (now.getUTCMonth() + 1 - mo));
        fresh.textContent = "DELHI LAB: " + monthLabel(m).toUpperCase() + " (" + months + "M LAG, NOT LIVE) · CPCB BASIN TELEMETRY: " +
          (liveTs ? dayLabel(liveTs.slice(0, 10)).toUpperCase() : "OFFLINE");
      }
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
        row("CPCB LIVE", liveGroups.length + " SENSORS", "sig"),
        row("FLOOD BULLETINS", (st.meta.flow_bulletins || 0) + " DAYS", ""),
        row("S2 LOW-CLOUD", scCount + " PASSES", ""));
    }
  }

  function renderLegend() {
    const M = METRICS[st.metric];
    const el = $("#legend");
    if (!el) return;
    fill(el,
      h("b", { text: M.label + " · " + M.unit }),
      M.legend.map(([cls, txt]) => h("span", null, h("i", { class: "sw " + cls }), txt)),
      h("span", { style: "margin-top:4px;padding-top:4px;border-top:1px solid var(--line-dim)" }, h("i", { class: "sw ln", style: "background:#ff3b3b" }), "DELHI 22 KM CRITICAL"),
      h("span", null, h("i", { class: "sw ln", style: "background:var(--drain)" }), "MAJOR DRAINS (OSM)"),
      h("small", { text: st.riverGeo ? "GEOMETRY: OSM ODBL" : "SCHEMATIC RIVER LINE" }));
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
    if (map.getLayer("void-base")) map.setLayoutProperty("void-base", "visibility", st.basemap === "void" ? "visible" : "none");
    if (map.getLayer("s2-base")) map.setLayoutProperty("s2-base", "visibility", st.basemap === "s2" ? "visible" : "none");
  }

  function mapPadding() {
    const box = $("#map");
    const w = (box && box.clientWidth) || window.innerWidth;
    const hgt = (box && box.clientHeight) || window.innerHeight;
    const desk = window.innerWidth >= 960;
    const drawerOpen = desk && !document.body.classList.contains("drawer-closed");
    const railOpen = desk && !$("#left-rail").classList.contains("collapsed");
    let left = railOpen ? 236 : 36;
    let right = drawerOpen ? 436 : 44;
    // Never let horizontal padding exceed 68% of canvas width so fitBounds always animates cleanly
    const maxHoriz = Math.floor(w * 0.68);
    if (left + right > maxHoriz) {
      const scale = maxHoriz / (left + right);
      left = Math.floor(left * scale);
      right = Math.floor(right * scale);
    }
    return { top: Math.min(28, Math.floor(hgt * 0.08)), left, right, bottom: Math.min(62, Math.floor(hgt * 0.14)) };
  }

  function initMap() {
    const box = $("#map");
    try {
      st.map = new maplibregl.Map({
        container: box,
        style: OFM_STYLE,
        center: [77.27, 28.62], zoom: 10.6, minZoom: 4.8, maxZoom: 16,
        attributionControl: false,
        cooperativeGestures: window.innerWidth < 960,
      });
    } catch (e) {
      box.append(h("p", { class: "warn", text: "WebGL unavailable in this browser. Context telemetry panels remain active." }));
      return;
    }
    st.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    const coordEl = $("#cursor-coords");
    const fmtCoord = (lat, lon, z) =>
      "LAT " + Math.abs(lat).toFixed(4) + "° " + (lat >= 0 ? "N" : "S") + " · LON " +
      Math.abs(lon).toFixed(4) + "° " + (lon >= 0 ? "E" : "W") + " · Z " + z.toFixed(1);
    st.map.on("mousemove", (e) => { if (coordEl) coordEl.textContent = fmtCoord(e.lngLat.lat, e.lngLat.lng, st.map.getZoom()); });
    st.map.on("move", () => {
      const c = st.map.getCenter();
      if (coordEl) coordEl.textContent = fmtCoord(c.lat, c.lng, st.map.getZoom());
    });

    st.map.on("load", () => {
      st.map.addLayer({ id: "void-base", type: "background", paint: { "background-color": "#020406" }, layout: { visibility: "none" } });
      st.map.addSource("s2-base", { type: "raster", tiles: S2_TILES, tileSize: 256, maxzoom: 14 });
      st.map.addLayer({ id: "s2-base", type: "raster", source: "s2-base", paint: { "raster-opacity": 0.92 }, layout: { visibility: "none" } });

      const geo = st.riverGeo || fallbackRiverLines();
      st.map.addSource("river", { type: "geojson", data: geo });
      st.map.addLayer({ id: "river-upper", type: "line", source: "river",
        filter: ["all", ["==", ["get", "kind"], "river"], ["==", ["get", "part"], "upper"]],
        paint: { "line-color": "#4fd8ff", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 1.8, 12, 3.8], "line-opacity": 0.9 } });
      st.map.addLayer({ id: "river-delhi-glow", type: "line", source: "river",
        filter: ["all", ["==", ["get", "kind"], "river"], ["==", ["get", "part"], "delhi"]],
        paint: { "line-color": "#ff3b3b", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 6, 12, 14], "line-blur": 5, "line-opacity": 0.45 } });
      st.map.addLayer({ id: "river-delhi", type: "line", source: "river",
        filter: ["all", ["==", ["get", "kind"], "river"], ["==", ["get", "part"], "delhi"]],
        paint: { "line-color": "#ff4b4b", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 2.4, 12, 4.2] } });
      st.map.addLayer({ id: "river-downstream", type: "line", source: "river",
        filter: ["all", ["==", ["get", "kind"], "river"], ["==", ["get", "part"], "downstream"]],
        paint: { "line-color": "#d9433d", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 1.8, 12, 3.6], "line-opacity": 0.9 } });
      st.map.addLayer({ id: "canals", type: "line", source: "river",
        filter: ["==", ["get", "kind"], "canal"],
        paint: { "line-color": "#4fa0a8", "line-width": 1.8, "line-dasharray": [4, 2], "line-opacity": 0.78 } });
      st.map.addLayer({ id: "drains", type: "line", source: "river",
        filter: ["==", ["get", "kind"], "drain"],
        paint: { "line-color": "#d96bff", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.8, 13, 3.2], "line-dasharray": [3, 2], "line-opacity": 0.92 } });

      applyBasemap();
      rebuildMarkers();
      syncOverlayVisibility();
      const zoomClass = () => {
        const z = st.map.getZoom();
        box.classList.toggle("far", z < 9.2);
        box.classList.toggle("close", z >= 12.6);
      };
      st.map.on("zoom", zoomClass); zoomClass();
      fitDelhi(false);
      if (st.sat.pending) applySatellite();
    });
    st.map.on("error", (e) => {
      if (e && e.sourceId === "sat") satStatus("NASA GIBS tiles unavailable for this date. Try an earlier pass.", true);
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
      const ttl = stn.name + " · " + M.label + " " + (r ? fmt(val, flag) + " " + M.unit + " (" + monthLabel(r.month) + ")" : "no reading");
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
        x.name + (x.approx ? " (approx)" : ""), () => showStructure(x.id), null, false);
      st.structMarkers.push({ group, marker: mk });
    }

    for (const g of liveSensorGroups()) {
      if (g.lat == null || g.lon == null) continue;
      const bod = g.params.bod ? g.params.bod.value : null;
      const doVal = g.params.do ? g.params.do.value : null;
      const badge = g.station_no + (bod != null ? " · " + bod.toFixed(1) : " LIVE");
      const ttl = "LIVE CPCB RTWQMS (" + g.station_no + "): " + g.station_name + " · BOD " + (bod ?? "–") + " mg/L, DO " + (doVal ?? "–") + " mg/L";
      const mk = makeMarker("live", [g.lon, g.lat], bod != null ? String(Math.round(bod)) : "●", badge, ttl, () => {
        openDrawer();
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

  function setCamActive(id) {
    ["zoom-delhi", "zoom-upper", "zoom-basin"].forEach((k) => {
      const b = $("#" + k);
      if (b) b.classList.toggle("active", k === id);
    });
  }
  function fitDelhi(animate = true) {
    if (!st.map) return;
    setCamActive("zoom-delhi");
    st.map.fitBounds([[77.12, 28.45], [77.42, 28.83]], { padding: mapPadding(), animate: !!animate, maxZoom: 11.4 });
  }
  function fitUpper(animate = true) {
    if (!st.map) return;
    setCamActive("zoom-upper");
    st.map.fitBounds([[76.90, 28.42], [77.65, 30.36]], { padding: mapPadding(), animate: !!animate, maxZoom: 9.2 });
  }
  function fitFullBasin(animate = true) {
    if (!st.map) return;
    setCamActive("zoom-basin");
    st.map.fitBounds([[76.90, 25.30], [82.00, 30.38]], { padding: mapPadding(), animate: !!animate, maxZoom: 7.4 });
  }

  function openDrawer() {
    $("#context-drawer").classList.remove("collapsed");
    document.body.classList.remove("drawer-closed");
    const btn = $("#toggle-drawer");
    if (btn) { btn.setAttribute("aria-expanded", "true"); btn.textContent = "CONTEXT ▸"; }
  }

  /* ---------- stations tab + longitudinal cliff SVG ---------- */
  function cliffChart() {
    const M = METRICS[st.metric];
    const pts = RIVER_ORDER.map((id) => {
      const stn = st.stations.find((x) => x.id === id);
      const r = activeReading(id);
      const v = r ? r[st.metric] : null;
      const fl = r && r.flags ? r.flags[st.metric] : null;
      const numVal = fl === "NIL" ? 0 : (v == null ? null : v);
      return { id, name: stn ? stn.name.replace(" Bridge", "").replace(" Barrage", "") : id, v, fl, numVal };
    });
    if (!pts.some((p) => p.numVal != null)) return h("p", { class: "note", text: "No " + M.label + " data for this period." });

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
      d += (d ? " L" : "M") + sx(i).toFixed(1) + " " + sy(p.numVal).toFixed(1);
    });
    if (d) svg.append(s("path", { d, fill: "none", stroke: "rgba(255,255,255,0.55)", "stroke-width": 1.8 }));

    pts.forEach((p, i) => {
      const cx = sx(i);
      svg.append(s("text", { x: cx, y: H - 12, "text-anchor": "middle", class: st.selected === p.id ? "strong" : "", style: "font-size:8.5px" }, p.name.toUpperCase()));
      if (p.numVal == null) {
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
      h("p", { class: "lede", text: "Active metric: " + M.label + " (" + M.unit + "). Select any station to inspect historical lab records and source PDFs." }),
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
        h("div", { class: "note mono", style: "margin-top:2px", text: r ? monthLabel(r.month).toUpperCase() : "NO DATA" }),
        h("div", { class: "minirow" },
          ver ? h("span", { class: "tag " + ver[1], text: ver[0] }) : null,
          r && (r.do != null || (r.flags && r.flags.do)) ? h("span", { class: "tag", text: "DO " + fmt(r.do, r.flags && r.flags.do) }) : null,
          r && r.nh4n != null ? h("span", { class: "tag", text: "NH4 " + r.nh4n }) : null));
      })),
      h("div", { id: "detail" }));
    if (st.selected) {
      const stn = st.stations.find((x) => x.id === st.selected);
      if (stn) renderDetail(stn);
    }
  }

  function select(id, fly) {
    st.selected = id;
    openDrawer();
    document.querySelectorAll("#tab-stations .card").forEach((c) => c.classList.toggle("sel", c.dataset.id === id));
    Object.entries(st.stationMarkers).forEach(([sid, m]) => m.getElement().classList.toggle("selmk", sid === id));
    setTab("stations");
    const stn = st.stations.find((x) => x.id === id);
    if (fly && st.map && stn && stn.lat != null) {
      st.map.flyTo({ center: [stn.lon, stn.lat], zoom: Math.max(st.map.getZoom(), 11.8), padding: mapPadding(), duration: 700 });
    }
    if (stn) renderDetail(stn);
    const d = $("#detail");
    if (d) d.scrollIntoView({ behavior: "smooth", block: "nearest" });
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
    a.download = "yamtar-" + stn.id + ".csv";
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
    const vals = months.map((m) => (best[m].flags && best[m].flags[st.metric] === "NIL" ? 0 : best[m][st.metric]));
    const maxV = Math.max(M.limit * 1.5, ...vals.map((v) => v || 0));

    const bars = months.length ? h("div", { class: "chartbox" },
      h("div", { class: "chhead" },
        h("b", { text: stn.name + " · " + M.label + " (" + M.unit + ")" }),
        h("span", { class: "note mono", text: M.limitText })),
      h("div", { class: "bars", role: "img", "aria-label": M.label + " history for " + stn.name },
        months.map((m) => {
          const r = best[m], v = r[st.metric], fl = r.flags && r.flags[st.metric];
          const nv = fl === "NIL" ? 0 : v;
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

    fill(root,
      h("div", { class: "detailhead" },
        h("h3", { text: stn.name + (stn.cpcb_code ? " // CPCB " + stn.cpcb_code : "") }),
        rs.length ? h("button", { type: "button", class: "hud-btn", text: "EXPORT CSV", onclick: () => downloadCsv(stn, rs) }) : null),
      h("p", { class: "lede", text: stn.role + "." }),
      h("p", { class: "note mono", text: "POS: " + (stn.lat != null ? stn.lat.toFixed(5) + "°N, " + stn.lon.toFixed(5) + "°E" : "UNVERIFIED") + " · " + stn.coords_source }),
      bars, table,
      struct ? factBlock(struct) : null);
  }

  function factBlock(x) {
    return h("div", null, x.name ? h("h3", { text: x.name }) : null, x.summary ? h("p", { class: "lede", text: x.summary }) : null,
      h("ul", { class: "facts" }, x.facts.map((f) => h("li", null, f.text + " ", h("a", { href: f.url, target: "_blank", rel: "noopener", text: "[" + f.source_title + "]" })))));
  }

  function showStructure(id) {
    st.structFilter = "all";
    openDrawer();
    renderRiver();
    setTab("river");
    const el = document.getElementById("s-" + id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    const x = st.structures.structures.find((q) => q.id === id);
    if (x && st.map && x.lat != null) st.map.flyTo({ center: [x.lon, x.lat], zoom: Math.max(st.map.getZoom(), 11.4), padding: mapPadding(), duration: 700 });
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
        h("b", { text: "IFC FLOOD HYDROGRAPH // ORB GAUGE (" + pts.length + "D)" }),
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
      h("div", { class: "chartbox" }, profileSvg()),
      h("div", { class: "seg" }, P.segments.flatMap((sg) => [h("i", { style: "background:" + SEGCOL[sg.state] }),
        h("div", null, h("b", { class: "mono", style: "font-size:11px", text: sg.label.toUpperCase() + " (" + sg.from + "–" + sg.to + " KM) " }), h("span", { class: "note", text: sg.note }))])),
      flowHydrograph(),
      h("h3", { text: "Infrastructure, Drains & Pressure Points" }),
      h("div", { class: "filterbar" }, filters.map(([val, lbl]) => h("button", {
        type: "button", class: st.structFilter === val ? "active" : "", text: lbl,
        onclick: () => { st.structFilter = val; renderRiver(); },
      }))),
      items.map((x) => h("div", { id: "s-" + x.id, class: "card", style: "margin-bottom:6px" },
        h("div", { class: "nm" }, h("b", { text: x.name }), h("span", { class: "tag " + x.type, text: x.type })),
        factBlock({ ...x, name: "", summary: x.summary }),
        h("div", { class: "cardfoot" },
          h("span", { class: "note mono", text: (x.approx ? "APPROX · " : "") + x.coords_source }),
          x.lat != null ? h("button", { type: "button", class: "linkbtn", text: "LOCATE →", onclick: () => {
            if (st.map) st.map.flyTo({ center: [x.lon, x.lat], zoom: 12.2, padding: mapPadding(), duration: 700 });
          } }) : null))),
      h("h3", { text: "Basin-Wide Loads" }),
      st.structures.loads.map((x) => h("div", { class: "card", style: "margin-bottom:6px" }, h("b", { class: "mono", style: "font-size:11.5px", text: x.name.toUpperCase() }), factBlock({ ...x, name: "" }))),
      h("p", { class: "warn", text: "Every claim cites a dated public source. Yamtar never attributes a drain's pollution load to a named company without a dated regulator order." }));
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
    if (!st.sat.on) { satStatus("NASA GIBS TIME-SERIES OVERLAY OFF · USE TOP BAR FOR SENTINEL-2 10M CLOUDLESS."); return; }
    const layer = st.layers.find((l) => l.id === st.sat.layerId) || st.layers[0];
    const date = st.sat.date;
    map.addSource("sat", { type: "raster", tiles: [satUrl(layer, date)], tileSize: 256, maxzoom: layer.maxzoom });
    map.addLayer({ id: "sat", type: "raster", source: "sat", paint: { "raster-opacity": st.sat.opacity } }, "river-upper");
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
      onclick: () => {
        st.sat.on = !st.sat.on;
        renderSatellite();
        applySatellite();
      } });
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

    fill(root,
      h("h2", { text: "Orbital Imagery" }),
      h("p", { class: "lede", text: "Toggle SENTINEL-2 10M in the top bar for crisp cloudless river & barrage detail, or overlay date-selectable NASA GIBS passes below." }),
      h("div", { class: "chartbox" },
        h("div", { class: "field", style: "margin-top:0" }, sel),
        h("div", { class: "field" }, date, btn),
        h("div", { class: "field", style: "margin-bottom:4px" }, h("span", { class: "micro", text: "OPACITY" }), op),
        h("p", { id: "satstatus", class: "status", style: "margin:0", text: st.sat.on ? "ACTIVE: " + dayLabel(st.sat.date).toUpperCase() : "NASA GIBS TIME-SERIES OVERLAY OFF." })),
      scenesBlock,
      h("h3", { text: "Optical Validation Discipline" }),
      h("p", { class: "note", text: "Automated froth or water hyacinth detection is intentionally withheld from the public console until validated against ground truth. Experimental index helpers stay offline in pipeline/sources/satellite.py." }));
  }

  /* ---------- sources tab ---------- */
  function renderSources() {
    const root = $("#tab-sources");
    const tagFor = (x) => (x === "seeded" || x === "active" || x === "browser" ? "ok" : "ph");
    const auto = Object.entries(st.auto);
    const liveGroups = liveSensorGroups();

    const liveTable = liveGroups.length ? h("div", { id: "live-sensors", class: "chartbox" },
      h("div", { class: "chhead" },
        h("b", { text: "LIVE CPCB RTWQMS BASIN SENSORS (" + liveGroups.length + ")" }),
        h("a", { href: "https://rtwqmsdb1.cpcb.gov.in/", target: "_blank", rel: "noopener", text: "CPCB PORTAL" })),
      h("p", { class: "note", text: "Hourly telemetry from CPCB public JSON (layer 10), including HR56 Mohana/Sonipat 19 km upstream of Delhi and UT57 River Hindon. Delhi-stretch stations are not in this feed." }),
      h("div", { class: "tablewrap" }, h("table", null,
        h("thead", null, h("tr", null, ["Station", "DO", "BOD", "pH", "UTC", "Go"].map((c) => h("th", { text: c })))),
        h("tbody", null, liveGroups.map((g) => h("tr", null,
          h("td", { text: g.station_no + " " + g.station_name.replace(/River Yamuna |Yamuna | \(.*\)/g, "").slice(0, 20) }),
          h("td", { class: g.params.do && g.params.do.value < STD.do ? "over" : "", text: g.params.do ? g.params.do.value.toFixed(1) : "–" }),
          h("td", { class: g.params.bod && g.params.bod.value > STD.bod ? "over" : "", text: g.params.bod ? g.params.bod.value.toFixed(1) : "–" }),
          h("td", { text: g.params.ph ? g.params.ph.value.toFixed(1) : "–" }),
          h("td", { text: g.ts ? g.ts.slice(11, 16) : "–" }),
          h("td", null, g.lat != null ? h("button", { type: "button", class: "linkbtn", text: "FLY", onclick: () => {
            if (st.map) st.map.flyTo({ center: [g.lon, g.lat], zoom: 10.6, padding: mapPadding(), duration: 700 });
          } }) : "–"))))))) : null;

    fill(root,
      h("h2", { text: "Provenance & Telemetry" }),
      h("p", { class: "lede", text: "Every number links to its dated public source and check tier. Scanned DPCC PDFs are visually verified into data/manual/ rather than trusting noisy OCR." }),
      liveTable,
      h("h3", { text: "Automatic Monitoring · Second Sweep Status" }),
      h("div", { class: "cards" }, auto.map(([id, x]) => h("div", { class: "card" },
        h("div", { class: "nm" }, h("b", { text: x.name }), h("span", { class: "tag " + (x.connected ? "live" : "ph"), text: x.connected ? "LIVE" : "OFFLINE" })),
        h("div", { class: "note", style: "margin-top:4px", text: x.notes }),
        h("div", { class: "cardfoot" },
          h("span", { class: "note mono", text: "CHK " + (x.last_checked ? x.last_checked.slice(0, 10) : "NEVER") }),
          x.url ? h("a", { href: x.url, target: "_blank", rel: "noopener", text: "PORTAL" }) : null)))),
      h("h3", { text: "Active & Seeded Registries" }),
      h("div", { class: "cards" }, st.sources.filter((x) => !(x.id in st.auto)).map((x) => h("div", { class: "card" },
        h("div", { class: "nm" }, h("b", { text: x.name }), h("span", { class: "tag " + tagFor(x.status), text: x.status })),
        h("div", { class: "note", style: "margin-top:3px", text: x.publisher + (x.cadence ? " · " + x.cadence : "") }),
        h("div", { class: "cardfoot" },
          h("span", { class: "note mono", text: x.readings + " ROWS" }),
          x.url ? h("a", { href: x.url, target: "_blank", rel: "noopener", text: "SOURCE" }) : null)))),
      h("h3", { text: "Methodological Caveats" }),
      h("ul", { class: "facts" },
        h("li", { text: "Monthly grab samples at fixed Delhi points miss short-lived foam, ammonia, or industrial discharge spikes." }),
        h("li", { text: "CPCB RTWQMS sensors publish automated probe readings directly (including occasional probe drift such as HR56 pH 2.29); values are shown verbatim." }),
        h("li", { text: "River, drain, and STP footprints come from OpenStreetMap (ODbL); industrial cluster markers denote district centres." })),
      h("p", { class: "note mono", text: "BUILD " + (st.meta.generated_at ? st.meta.generated_at.slice(0, 10) : "–") + " · REVIEW QUEUE " + (st.meta.needs_review || 0) }));
  }

  /* ---------- quick search jump ---------- */
  function wireSearch() {
    const inp = $("#quick-search");
    const drop = $("#search-results");
    if (!inp || !drop) return;

    function buildIndex() {
      const out = [];
      for (const s of st.stations) if (s.lat != null) out.push({ name: s.name, kind: "LAB STATION", go: () => select(s.id, true) });
      for (const g of liveSensorGroups()) if (g.lat != null) out.push({ name: g.station_no + " · " + g.station_name, kind: "LIVE CPCB", go: () => {
        if (st.map) st.map.flyTo({ center: [g.lon, g.lat], zoom: 10.6, padding: mapPadding(), duration: 700 });
        openDrawer(); setTab("sources");
      } });
      for (const x of st.structures.structures) if (x.lat != null) out.push({ name: x.name, kind: x.type.toUpperCase(), go: () => showStructure(x.id) });
      return out;
    }

    const renderMatches = () => {
      const q = inp.value.trim().toLowerCase();
      if (!q) { drop.hidden = true; return; }
      const hits = buildIndex().filter((item) => item.name.toLowerCase().includes(q) || item.kind.toLowerCase().includes(q)).slice(0, 8);
      if (!hits.length) { drop.hidden = true; return; }
      fill(drop, hits.map((hit) => h("button", { type: "button", onclick: () => { hit.go(); inp.value = ""; drop.hidden = true; } },
        h("span", { text: hit.name }), h("small", { text: hit.kind }))));
      drop.hidden = false;
    };
    inp.addEventListener("input", renderMatches);
    inp.addEventListener("focus", renderMatches);
    document.addEventListener("click", (e) => { if (!inp.contains(e.target) && !drop.contains(e.target)) drop.hidden = true; });
  }

  /* ---------- tabs & controls ---------- */
  function setTab(name) {
    document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
    document.querySelectorAll(".panel").forEach((p) => (p.hidden = p.id !== "tab-" + name));
    const sc = $(".drawer-scroll");
    if (sc) sc.scrollTop = 0;
  }

  function wireControls() {
    document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
    $("#brand-reset").addEventListener("click", () => fitDelhi(true));
    $("#zoom-delhi").addEventListener("click", () => fitDelhi(true));
    $("#zoom-upper").addEventListener("click", () => fitUpper(true));
    $("#zoom-basin").addEventListener("click", () => fitFullBasin(true));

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
    allMonths().forEach((m) => msel.append(h("option", { value: m, text: monthLabel(m).toUpperCase() })));
    msel.addEventListener("change", () => {
      st.month = msel.value;
      rebuildMarkers();
      renderStations();
    });

    document.querySelectorAll(".lchip[data-layer]").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.layer;
      st.overlays[k] = !st.overlays[k];
      b.setAttribute("aria-pressed", String(st.overlays[k]));
      syncOverlayVisibility();
    }));

    // Collapsible HUD panels
    const drawer = $("#context-drawer");
    const tbtn = $("#toggle-drawer");
    tbtn.addEventListener("click", () => {
      const closed = drawer.classList.toggle("collapsed");
      document.body.classList.toggle("drawer-closed", closed);
      tbtn.setAttribute("aria-expanded", String(!closed));
      tbtn.textContent = closed ? "◂ CONTEXT" : "CONTEXT ▸";
    });
    const rail = $("#left-rail");
    const reopen = $("#rail-reopen");
    $("#toggle-rail").addEventListener("click", () => { rail.classList.add("collapsed"); reopen.hidden = false; });
    reopen.addEventListener("click", () => { rail.classList.remove("collapsed"); reopen.hidden = true; });

    wireSearch();
  }

  async function main() {
    startClock();
    try {
      const [stations, readings, structures, profile, sources, meta, flow, layers, auto, autoReadings, scenesDoc, riverGeo] = await Promise.all([
        load("stations.json"), load("readings.json"), load("structures.json"), load("river_profile.json"),
        load("sources.json"), load("meta.json"), loadOpt("flow.json", []), load("satellite_layers.json"),
        loadOpt("automatic_wqm_status.json", {}), loadOpt("automatic_readings.json", []), loadOpt("scenes.json", null), loadOpt("river_geometry.geojson", null),
      ]);
      Object.assign(st, { stations, readings, structures, profile, sources, meta, flow, layers, auto, autoReadings, scenesDoc, riverGeo });
    } catch (e) {
      $("#fresh").textContent = "DATA LOAD ERROR (" + e.message + ") · SERVE OVER HTTP";
      return;
    }
    wireControls();
    renderTelemetry(); renderLegend(); renderStations(); renderRiver(); renderSatellite(); renderSources();
    initMap();
  }
  main();
})();
