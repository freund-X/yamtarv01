/* Yamuna Atlas viewer. Static page, no build step. Reads ./data/*.json written by the pipeline. */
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
  const load = (n) => fetch("data/" + n + ".json").then((r) => { if (!r.ok) throw new Error(n + " " + r.status); return r.json(); });
  const loadOpt = (n, fallback) => load(n).catch(() => fallback);

  const STD = { bod: 3, do: 5, fc: 2500 };
  const RANK = { human: 4, "two-reads": 3, "parsed-ok": 2, "single-read": 1, "needs-review": 0 };
  const VERIF = {
    human: ["Checked", "ok"], "two-reads": ["Read twice", "ok"],
    "parsed-ok": ["Parsed", "ok"], "single-read": ["Read once", "rev"],
    "needs-review": ["Review", "rev"],
  };
  const STATION_STRUCT = { wazirabad: "wazirabad_barrage", okhla_barrage: "okhla_barrage_struct" };
  const MARKER_SKIP = new Set(["wazirabad_barrage", "okhla_barrage_struct"]);

  const st = { stations: [], readings: [], structures: null, profile: null, sources: [], meta: {}, flow: [],
               auto: {}, layers: [], map: null, markers: {}, selected: null, sat: { on: false } };

  const monthLabel = (m) => {
    if (!m) return "no date";
    const [y, mo] = m.split("-").map(Number);
    return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  };
  const dayLabel = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const fmt = (v, flag) => (v == null ? "–" : (flag === "BDL" ? "<" : "") + (v >= 1000 ? Math.round(v).toLocaleString("en-US") : String(v)));
  const bodClass = (v) => (v == null ? 0 : v <= 3 ? 1 : v <= 10 ? 2 : v <= 30 ? 3 : 4);
  const COLORS = ["#56666a", "#6fb3d6", "#e2b95b", "#e0804d", "#c9453d"];

  function readingsFor(id) {
    return st.readings.filter((r) => r.station_id === id).sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : RANK[b.verification] - RANK[a.verification]));
  }
  function latest(id) {
    const usable = readingsFor(id).filter((r) => r.verification !== "needs-review");
    return usable[0] || null;
  }

  /* ---------- freshness banner ---------- */
  function renderFresh() {
    const m = st.meta.latest_usable_month;
    const el = $("#fresh");
    if (!m) { el.textContent = "Nothing here is live, and no verified readings are loaded yet."; return; }
    const [y, mo] = m.split("-").map(Number);
    const now = new Date();
    const months = (now.getUTCFullYear() - y) * 12 + (now.getUTCMonth() + 1 - mo);
    el.textContent = "Nothing here is live. The newest verified reading is " + monthLabel(m) + ", about " + months +
      " month" + (months === 1 ? "" : "s") + " old. These are lab results published late, not a sensor feed.";
  }

  /* ---------- map ---------- */
  function riverLines() {
    const by = Object.fromEntries(st.stations.map((x) => [x.id, x]));
    const hk = st.structures.structures.find((x) => x.id === "hathnikund");
    const pt = (o) => [o.lon, o.lat];
    const delhi = ["palla", "wazirabad", "isbt", "ito", "nizamuddin", "okhla_barrage"].map((k) => by[k]).filter(Boolean).map(pt);
    return {
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { part: "upper" }, geometry: { type: "LineString", coordinates: [pt(hk), delhi[0]] } },
        { type: "Feature", properties: { part: "delhi" }, geometry: { type: "LineString", coordinates: delhi } },
      ],
    };
  }

  function marker(cls, lngLat, text, label, title, onClick, bg) {
    const el = h("button", { class: "mk " + cls, type: "button", title, "aria-label": title, onclick: onClick },
      h("span", { text }), label ? h("span", { class: "mlabel", text: label }) : null);
    if (bg) el.style.background = bg;
    el.style.padding = "0";
    return new maplibregl.Marker({ element: el }).setLngLat(lngLat).addTo(st.map);
  }

  function initMap() {
    const box = $("#map");
    if (!window.maplibregl || !maplibregl.supported || (maplibregl.supported && !maplibregl.supported())) {
      /* maplibre 5 has no .supported; the try below handles failure */
    }
    try {
      st.map = new maplibregl.Map({
        container: box,
        style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#0b1316" } }] },
        center: [77.2, 29.3], zoom: 7, minZoom: 5, maxZoom: 14,
        attributionControl: { compact: true, customAttribution: "Yamuna Atlas" },
        cooperativeGestures: window.innerWidth < 900,
      });
    } catch (e) {
      box.append(h("p", { class: "warn", text: "The map needs WebGL, which this browser did not provide. The Stations, River and Sources tabs still work." }));
      return;
    }
    st.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    st.map.on("load", () => {
      st.map.addSource("river", { type: "geojson", data: riverLines() });
      st.map.addLayer({ id: "river-upper", type: "line", source: "river", filter: ["==", ["get", "part"], "upper"],
        paint: { "line-color": "#6fb3d6", "line-width": 2, "line-dasharray": [2, 3], "line-opacity": 0.7 } });
      st.map.addLayer({ id: "river-delhi", type: "line", source: "river", filter: ["==", ["get", "part"], "delhi"],
        paint: { "line-color": "#6fb3d6", "line-width": 3.5 } });
      addMarkers();
      const zoomClass = () => box.classList.toggle("far", st.map.getZoom() < 9.5);
      st.map.on("zoom", zoomClass); zoomClass();
      fitAll(false);
      if (st.sat.pending) applySatellite();
    });
    st.map.on("error", (e) => {
      if (e && e.sourceId === "sat") satStatus("Imagery tiles did not load. This host may block NASA's tile server, the layer id may be wrong, or the date has no coverage yet. Try an earlier date.", true);
    });
  }

  function addMarkers() {
    for (const stn of st.stations) {
      if (stn.lat == null) continue;
      const l = latest(stn.id);
      const bod = l ? l.bod : null;
      const m = marker(stn.approx ? "approx" : "", [stn.lon, stn.lat], bod == null ? "–" : String(Math.round(bod)), stn.name,
        stn.name + ", " + (l ? "BOD " + bod + " mg/l in " + monthLabel(l.month) : "no value"), () => select(stn.id, true), COLORS[bodClass(bod)]);
      st.markers[stn.id] = m;
    }
    for (const x of st.structures.structures) {
      if (MARKER_SKIP.has(x.id) || x.lat == null) continue;
      const cl = x.type === "cluster";
      marker(cl ? "cl" : "sq", [x.lon, x.lat], "", x.name, x.name + (x.approx ? " (approximate position)" : ""), () => showStructure(x.id), null);
    }
  }

  function fitAll(animate) {
    if (!st.map) return;
    st.map.fitBounds([[76.85, 28.45], [77.75, 30.45]], { padding: { top: 56, left: 24, right: 56, bottom: window.innerWidth < 900 ? 150 : 24 }, animate: !!animate, maxZoom: 9 });
  }
  function fitDelhi() {
    if (!st.map) return;
    st.map.fitBounds([[77.12, 28.5], [77.36, 28.84]], { padding: 40, maxZoom: 12.5 });
  }

  /* ---------- stations tab ---------- */
  function renderStations() {
    const root = $("#tab-stations");
    fill(root, 
      h("h2", { text: "Monitoring stations" }),
      h("p", { class: "lede", text: "Each number is BOD in mg/l from the newest reading we could verify. Below 3 is the bathing-water criterion. Tap a station for its history." }),
      h("div", { class: "cards" }, st.stations.map((stn) => {
        const l = latest(stn.id);
        return h("button", { type: "button", class: "card", "data-id": stn.id, onclick: () => select(stn.id, true) },
          h("div", { class: "nm" }, h("b", { text: stn.name }),
            h("span", { class: "big", style: "color:" + COLORS[bodClass(l && l.bod)], text: l && l.bod != null ? String(l.bod) : "–" },
              h("span", { class: "unit", text: " mg/l" }))),
          h("div", { class: "note", text: l ? "BOD, " + monthLabel(l.month) : "No usable reading yet" }),
          h("div", { class: "note", text: stn.role }),
          stn.lat == null ? h("div", { class: "note", text: "Not on the map: coordinates not yet sourced." }) : null);
      })),
      h("div", { id: "detail" }));
  }

  function select(id, fly) {
    st.selected = id;
    document.querySelectorAll("#tab-stations .card").forEach((c) => c.classList.toggle("sel", c.dataset.id === id));
    setTab("stations");
    const stn = st.stations.find((x) => x.id === id);
    if (fly && st.map && stn.lat != null) st.map.flyTo({ center: [stn.lon, stn.lat], zoom: Math.max(st.map.getZoom(), 11), duration: 700 });
    renderDetail(stn);
    const d = $("#detail");
    if (d && window.innerWidth < 900) d.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderDetail(stn) {
    const rs = readingsFor(stn.id);
    const root = $("#detail");
    const structId = STATION_STRUCT[stn.id];
    const struct = structId && st.structures.structures.find((x) => x.id === structId);

    const best = {};
    for (const r of rs) if (r.verification !== "needs-review" && (!best[r.month] || RANK[r.verification] > RANK[best[r.month].verification])) best[r.month] = r;
    const months = Object.keys(best).sort();
    const maxBod = Math.max(10, ...months.map((m) => best[m].bod || 0));

    const bars = months.length ? h("div", null,
      h("div", { class: "bars", role: "img", "aria-label": "BOD by month for " + stn.name },
        months.map((m) => {
          const v = best[m].bod;
          return h("div", { class: "b", title: monthLabel(m) + ": BOD " + (v == null ? "no value" : v), style: "height:" + (v == null ? 2 : Math.max(2, (v / maxBod) * 100)) + "%;background:" + COLORS[bodClass(v)] });
        }),
        h("div", { class: "lim", style: "bottom:" + (STD.bod / maxBod) * 100 + "%", title: "BOD 3 mg/l criterion" })),
      h("div", { class: "barlab" }, months.map((m) => h("span", { text: monthLabel(m).slice(0, 3) }))),
      h("p", { class: "note", text: "Dashed line: BOD 3 mg/l. Scale tops out at " + Math.round(maxBod) + " mg/l." })) : h("p", { class: "note", text: "No readings loaded for this station." });

    const table = rs.length ? h("div", { class: "tablewrap" }, h("table", null,
      h("thead", null, h("tr", null, ["Month", "DO", "pH", "BOD", "Faecal coliform", "Check"].map((c) => h("th", { text: c })))),
      h("tbody", null, rs.map((r) => {
        const v = VERIF[r.verification] || [r.verification, "rev"];
        return h("tr", null,
          h("td", { text: monthLabel(r.month) }),
          h("td", { class: "num" + (r.do != null && r.do < STD.do ? " over" : ""), text: fmt(r.do, r.flags && r.flags.do) }),
          h("td", { class: "num", text: fmt(r.ph) }),
          h("td", { class: "num" + (r.bod != null && r.bod > STD.bod ? " over" : ""), text: fmt(r.bod) }),
          h("td", { class: "num" + (r.fc != null && r.fc > STD.fc ? " over" : ""), text: fmt(r.fc) }),
          h("td", null, h("span", { class: "tag " + v[1], text: v[0], title: r.source_id + ": " + r.verification })));
      })))) : null;

    fill(root, 
      h("h3", { text: stn.name }),
      h("p", { text: stn.role + "." }),
      h("p", { class: "note", text: "Position: " + (stn.approx ? "approximate. " : "") + stn.coords_source + (stn.cpcb_code ? ". CPCB code " + stn.cpcb_code : "") + ". Networks: " + stn.networks.join(", ") + "." }),
      bars, table,
      h("p", { class: "note", text: "Criteria for bathing-water class: DO above 5, BOD below 3, faecal coliform below 2,500 per 100 ml. Red-orange values break them. DO shown as <0.3 means below the detection limit." }),
      struct ? factBlock(struct) : null);
  }

  function factBlock(x) {
    return h("div", null, h("h3", { text: x.name }), x.summary ? h("p", { text: x.summary }) : null,
      h("ul", { class: "facts" }, x.facts.map((f) => h("li", null, f.text + " ", h("a", { href: f.url, target: "_blank", rel: "noopener", text: "[" + f.source_title + "]" })))));
  }

  function showStructure(id) {
    setTab("river");
    const el = document.getElementById("s-" + id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    const x = st.structures.structures.find((q) => q.id === id);
    if (x && st.map && x.lat != null) st.map.flyTo({ center: [x.lon, x.lat], zoom: Math.max(st.map.getZoom(), 9.5), duration: 700 });
  }

  /* ---------- river tab ---------- */
  const SEGCOL = { clean: "#6fb3d6", stressed: "#e2b95b", critical: "#c9453d", recovering: "#7fa89a" };
  function profileSvg() {
    const P = st.profile, W = 640, X0 = 14, X1 = W - 14, BY = 62, BH = 20;
    const sx = (km) => X0 + (km / P.total_km) * (X1 - X0);
    const svg = s("svg", { viewBox: "0 0 " + W + " 190", role: "img", "aria-label": "River profile from source to Prayagraj with the Delhi stretch highlighted", width: "100%" });
    const ticks = [{ km: 0, t: "Yamunotri", a: "start" }, { km: 172, t: "Hathnikund", a: "middle" }, { km: 978, t: "Chambal", a: "middle" }, { km: 1376, t: "Prayagraj", a: "end" }];
    ticks.forEach((t, i) => {
      const y = i % 2 ? 20 : 36;
      svg.append(s("line", { x1: sx(t.km), x2: sx(t.km), y1: y + 4, y2: BY, stroke: "#4a5b58", "stroke-width": 1 }));
      svg.append(s("text", { x: sx(t.km), y, "text-anchor": t.a, class: "strong" }, t.t + " " + t.km + " km"));
    });
    P.segments.forEach((sg) => svg.append(s("rect", { x: sx(sg.from), y: BY, width: Math.max(2, sx(sg.to) - sx(sg.from)), height: BH, fill: SEGCOL[sg.state] })));
    const dl = P.segments.find((q) => q.id === "delhi");
    const dx = sx(dl.from);
    svg.append(s("path", { d: "M" + dx + " " + (BY + BH) + " L" + 120 + " 118 M" + (dx + 3) + " " + (BY + BH) + " L" + (W - 120) + " 118", stroke: "#c9453d", fill: "none", "stroke-width": 1 }));
    svg.append(s("rect", { x: 120, y: 118, width: W - 240, height: 26, fill: "#c9453d" }));
    svg.append(s("text", { x: W / 2, y: 135, "text-anchor": "middle", class: "strong", style: "fill:#0c1215;font-weight:600;font-size:12px" }, "Wazirabad to Okhla, 22 km"));
    svg.append(s("text", { x: W / 2, y: 164, "text-anchor": "middle", class: "strong", style: "font-size:13px" }, "Under 2% of the river's length, over 80% of its pollution load"));
    svg.append(s("text", { x: W / 2, y: 180, "text-anchor": "middle" }, "Segment lengths from CWC and DDA. The Chambal mark is derived."));
    return svg;
  }

  function renderRiver() {
    const root = $("#tab-river");
    const P = st.profile;
    const flow = st.flow.length ? st.flow[st.flow.length - 1] : null;
    fill(root, 
      h("h2", { text: "From glacier to Prayagraj" }),
      h("p", { class: "lede", text: "The pollution is concentrated. Most of it enters in one short stretch through Delhi, and most of that is sewage." }),
      profileSvg(),
      h("div", { class: "seg" }, P.segments.flatMap((sg) => [h("i", { style: "background:" + SEGCOL[sg.state] }),
        h("div", null, h("b", { text: sg.label + ", km " + sg.from + " to " + sg.to + ". " }), h("span", { class: "note", text: sg.note }))])),
      flow ? h("div", { class: "card" }, h("b", { text: "Flow at the head of the plains, " + dayLabel(flow.date) }),
        h("p", { class: "note", text: (flow.hathnikund_cusecs != null ? "Hathnikund " + flow.hathnikund_cusecs.toLocaleString("en-US") + " cusecs. " : "") +
          (flow.orb_gauge_m != null ? "Old Railway Bridge gauge " + flow.orb_gauge_m + " m. " : "") + "Monsoon-season figures say little about the dry months, when almost no fresh water passes Wazirabad. " + (flow.note || "") })) : null,
      h("h3", { text: "Pressure points" }),
      st.structures.structures.map((x) => h("div", { id: "s-" + x.id, class: "card", style: "margin-bottom:8px" },
        h("b", { text: x.name }), x.approx ? h("span", { class: "tag", style: "margin-left:8px", text: "approximate position" }) : null, factBlock({ ...x, name: "", summary: x.summary }))),
      h("h3", { text: "Loads not placed on the map" }),
      st.structures.loads.map((x) => h("div", { class: "card", style: "margin-bottom:8px" }, h("b", { text: x.name }), factBlock({ ...x, name: "" }))),
      h("p", { class: "warn", text: "Each claim above names a dated public source. This atlas does not attribute a drain's load to a named company. Position markers for clusters are city centres, not factory locations." }));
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
    if (!st.sat.on) { satStatus("Imagery is off."); return; }
    const layer = st.layers.find((l) => l.id === st.sat.layerId) || st.layers[0];
    const date = st.sat.date;
    map.addSource("sat", { type: "raster", tiles: [satUrl(layer, date)], tileSize: 256, maxzoom: layer.maxzoom,
      attribution: "Imagery: NASA GIBS / ESDIS, public domain" });
    map.addLayer({ id: "sat", type: "raster", source: "sat", paint: { "raster-opacity": 0.9 } }, "river-upper");
    satStatus("Requested " + layer.label + " for " + dayLabel(date) + (layer.verified ? "." : ". This layer id has not been checked against NASA's capabilities file yet, so it may come back blank."));
  }

  function renderSatellite() {
    const root = $("#tab-satellite");
    const iso = (d) => d.toISOString().slice(0, 10);
    const first = st.layers[0];
    const lag = (first && first.latency_days) || 1;
    const def = iso(new Date(Date.now() - lag * 86400000));
    st.sat.date = st.sat.date || def; st.sat.layerId = st.sat.layerId || (first && first.id);
    const sel = h("select", { id: "satlayer", "aria-label": "Imagery layer", onchange: (e) => { st.sat.layerId = e.target.value; if (st.sat.on) applySatellite(); } },
      st.layers.map((l) => h("option", { value: l.id, text: l.label + (l.verified ? "" : " (unchecked)") })));
    const date = h("input", { type: "date", id: "satdate", value: st.sat.date, max: def, min: "2013-01-01", "aria-label": "Imagery date",
      onchange: (e) => { st.sat.date = e.target.value; if (st.sat.on) applySatellite(); } });
    const btn = h("button", { type: "button", class: "btn", id: "satbtn", "aria-pressed": "false", text: "Show imagery on map",
      onclick: () => { st.sat.on = !st.sat.on; btn.setAttribute("aria-pressed", String(st.sat.on)); btn.textContent = st.sat.on ? "Hide imagery" : "Show imagery on map"; applySatellite(); } });
    fill(root, 
      h("h2", { text: "Satellite view" }),
      h("p", { class: "lede", text: "Daily and near-daily true-colour imagery from NASA GIBS. Use it to see turbidity, colour and floating mats along the river. Resolution is coarse: 250 to 375 m for the daily layers, 30 m for Sentinel-2 based HLS." }),
      h("div", { class: "field" }, sel, date, btn),
      h("p", { id: "satstatus", class: "status", text: "Imagery is off." }),
      h("h3", { text: "What this does not do" }),
      h("p", { text: "There is no froth or water hyacinth detection here. Published methods exist for hyacinth in Sentinel-2, but nothing in this project has been validated against ground truth, so it is not shown. The pipeline has experimental index code, labelled as such, for people who want to test it." }),
      h("div", { id: "scenes" }));
    loadOpt("scenes", null).then((sc) => {
      const box = $("#scenes");
      if (!box) return;
      if (!sc || !sc.length) { box.append(h("p", { class: "note", text: "No Sentinel-2 scene list yet. Run `yamuna scenes` to fetch recent low-cloud passes over Delhi." })); return; }
      box.append(h("h3", { text: "Recent Sentinel-2 passes over Delhi" }), h("div", { class: "tablewrap" }, h("table", null,
        h("thead", null, h("tr", null, h("th", { text: "Date" }), h("th", { text: "Cloud %" }))),
        h("tbody", null, sc.slice(0, 8).map((x) => h("tr", null, h("td", { text: dayLabel(x.date.slice(0, 10)) }), h("td", { class: "num", text: String(x.cloud) })))))));
    });
  }

  /* ---------- sources tab ---------- */
  function renderSources() {
    const root = $("#tab-sources");
    const tagFor = (x) => (x === "seeded" || x === "active" ? "ok" : "ph");
    const auto = Object.entries(st.auto);
    fill(root, 
      h("h2", { text: "Where the numbers come from" }),
      h("p", { class: "lede", text: "Every reading carries its source and a check level. Parsed scanned PDFs stay in a review queue until a person confirms them." }),
      h("div", { class: "cards" }, st.sources.filter((x) => !(x.id in st.auto)).map((x) => h("div", { class: "card" },
        h("div", { class: "nm" }, h("b", { text: x.name }), h("span", { class: "tag " + tagFor(x.status), text: x.status })),
        h("div", { class: "note", text: x.publisher + (x.cadence ? ". " + x.cadence : "") }),
        x.notes ? h("div", { class: "note", text: x.notes }) : null,
        h("div", { class: "note", text: x.readings + " reading" + (x.readings === 1 ? "" : "s") + " loaded" }),
        x.url ? h("a", { href: x.url, target: "_blank", rel: "noopener", text: "Open source" }) : null))),
      h("h3", { text: "Automatic (real-time) monitoring: placeholder" }),
      h("p", { text: "CPCB lists automatic water quality monitoring data and Delhi has tendered online stations, but no machine-readable feed has been confirmed. These slots stay empty until a probe finds a CSV or API. Nothing is simulated." }),
      h("div", { class: "cards" }, auto.map(([id, x]) => h("div", { class: "card" },
        h("div", { class: "nm" }, h("b", { text: x.name }), h("span", { class: "tag ph", text: x.state })),
        h("div", { class: "note", text: x.publisher }),
        h("div", { class: "note", text: x.notes }),
        h("div", { class: "note", text: "Last probed " + (x.last_checked ? x.last_checked.slice(0, 10) : "never") + ". Candidate links: " + (x.candidates || []).length + "." })))),
      h("h3", { text: "Caveats" }),
      h("ul", { class: "facts" },
        h("li", { text: "Grab samples taken once a month at fixed points can miss events such as a foam day or a spill." }),
        h("li", { text: "Different publishers report different stations, units and detection limits. Values are shown as published." }),
        h("li", { text: "River lines are schematic. Positions marked approximate are city centres or drain mouths." })),
      h("p", { class: "note", text: "Data built " + (st.meta.generated_at ? st.meta.generated_at.slice(0, 10) : "unknown") + ". " + (st.meta.needs_review || 0) + " rows await review." }));
  }

  /* ---------- tabs ---------- */
  function setTab(name) {
    document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
    document.querySelectorAll(".panel").forEach((p) => (p.hidden = p.id !== "tab-" + name));
  }

  async function main() {
    document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
    $("#zoom-delhi").addEventListener("click", fitDelhi);
    $("#zoom-all").addEventListener("click", () => fitAll(true));
    try {
      const [stations, readings, structures, profile, sources, meta, flow, layers, auto] = await Promise.all([
        load("stations"), load("readings"), load("structures"), load("river_profile"), load("sources"), load("meta"),
        loadOpt("flow", []), load("satellite_layers"), loadOpt("automatic_wqm_status", {})]);
      Object.assign(st, { stations, readings, structures, profile, sources, meta, flow, layers, auto });
    } catch (e) {
      $("#fresh").textContent = "Could not load the data files (" + e.message + "). Serve this folder over http, for example with python -m http.server.";
      return;
    }
    renderFresh(); renderStations(); renderRiver(); renderSatellite(); renderSources();
    initMap();
  }
  main();
})();
