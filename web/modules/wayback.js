/* Naditantra // Esri World Imagery Wayback (~0.3–0.5 m) Historical Snapshot Toggle */
(function (global) {
  "use strict";

  const BASIN_BOUNDS = [75.8, 24.8, 82.8, 31.6];
  const SUBMETER_VIEWS = [
    { id: "okhla", label: "Okhla z15", center: [77.313, 28.545], zoom: 15.2, pitch: 38, bearing: 120 },
    { id: "wazirabad", label: "Wazirabad z15", center: [77.234, 28.706], zoom: 15.2, pitch: 38, bearing: 145 },
    { id: "ito", label: "ITO z15", center: [77.253, 28.628], zoom: 15.0, pitch: 38, bearing: 150 },
  ];

  function createWayback(deps) {
    const { st, h, dayLabel, stopOrbit, mapPadding } = deps;

    const wb = {
      on: false,
      releaseNum: null,
      opacity: 1.0,
      pending: false,
      errorMsg: "",
    };

    function snapshots() {
      const doc = st.waybackDoc;
      return doc && Array.isArray(doc.snapshots) ? doc.snapshots : [];
    }

    function activeSnapshot() {
      const list = snapshots();
      if (!list.length) return null;
      if (wb.releaseNum == null) {
        // Default to the second snapshot (previous historical capture) when available
        // so enabling Wayback immediately reveals a real visual difference vs. live Esri World Imagery.
        const def = list.length > 1 ? list[1] : list[0];
        wb.releaseNum = def.release_num;
        return def;
      }
      const hit = list.find((s) => s.release_num === wb.releaseNum) || list[0];
      wb.releaseNum = hit.release_num;
      return hit;
    }

    function beforeLayerId(map) {
      const candidates = ["s2-chip", "sat", "3d-buildings", "blindspot-fill", "river-upper-glow"];
      for (const id of candidates) {
        if (map.getLayer(id)) return id;
      }
      return undefined;
    }

    function setStatus(msg, bad) {
      wb.errorMsg = bad ? msg : "";
      const el = document.getElementById("wbstatus");
      if (el) {
        el.textContent = msg;
        el.className = "status" + (bad ? " bad" : "");
      }
    }

    function snapSummary(snap) {
      if (!snap) return "WAYBACK OFF";
      const acq = snap.acquisition_date ? "CAPTURED " + dayLabel(snap.acquisition_date).toUpperCase() : "RELEASE " + dayLabel(snap.release_date).toUpperCase();
      const res = snap.resolution_m != null ? snap.resolution_m.toFixed(2) + "M" : null;
      const sensor = snap.sensor || null;
      return [acq, res, sensor, "REL " + snap.release_date].filter(Boolean).join(" · ");
    }

    function applyWaybackLayer() {
      const map = st.map;
      if (!map) return;
      if (!map.isStyleLoaded() && !map.getLayer("river-delhi")) {
        wb.pending = true;
        return;
      }
      wb.pending = false;

      if (map.getLayer("wayback-sat")) map.removeLayer("wayback-sat");
      if (map.getSource("wayback-sat")) map.removeSource("wayback-sat");

      if (!wb.on) {
        setStatus("ESRI WAYBACK HISTORICAL LAYER OFF · SHOWING CURRENT BASEMAP.", false);
        return;
      }

      const snap = activeSnapshot();
      if (!snap || !snap.tile_url) return;

      const before = beforeLayerId(map);
      map.addSource("wayback-sat", {
        type: "raster",
        tiles: [snap.tile_url],
        tileSize: 256,
        maxzoom: 17,
        bounds: BASIN_BOUNDS,
      });
      map.addLayer(
        {
          id: "wayback-sat",
          type: "raster",
          source: "wayback-sat",
          paint: {
            "raster-opacity": wb.opacity,
            "raster-contrast": 0.05,
            "raster-fade-duration": 120,
          },
        },
        before
      );
      setStatus("ACTIVE: " + snapSummary(snap), false);
    }

    function flyToSubmeter(view) {
      if (!st.map || !view) return;
      stopOrbit();
      st.map.flyTo({
        center: view.center,
        zoom: view.zoom,
        pitch: st.is3d ? view.pitch : 0,
        bearing: view.bearing,
        padding: mapPadding(),
        duration: 900,
      });
    }

    function renderWaybackPanel(onUpdate) {
      const list = snapshots();
      if (!list.length) {
        return h(
          "div",
          { class: "chartbox wb-box" },
          h("div", { class: "chhead" }, h("b", { text: "ESRI WORLD IMAGERY WAYBACK (~0.3–0.5 M)" })),
          h("p", { class: "note", text: "No Wayback index found. Run `yamuna wayback` to discover dated Delhi snapshots." })
        );
      }

      const snap = activeSnapshot();
      const idx = list.findIndex((s) => s.release_num === snap.release_num);
      const hasNewer = idx > 0;
      const hasOlder = idx >= 0 && idx < list.length - 1;

      const optLabel = (s, i) => {
        const dt = s.acquisition_date ? dayLabel(s.acquisition_date) : dayLabel(s.release_date);
        const parts = [dt];
        if (s.resolution_m != null) parts.push(s.resolution_m.toFixed(2) + "m");
        if (s.sensor) parts.push(s.sensor);
        if (i === 0) parts.push("(latest)");
        return parts.join(" · ");
      };

      const sel = h(
        "select",
        {
          id: "wb-select",
          "aria-label": "Esri Wayback historical snapshot date",
          onchange: (e) => {
            wb.releaseNum = Number(e.target.value);
            if (!wb.on) wb.on = true;
            applyWaybackLayer();
            onUpdate();
          },
        },
        list.map((s, i) =>
          h("option", {
            value: String(s.release_num),
            selected: s.release_num === snap.release_num,
            text: optLabel(s, i),
          })
        )
      );

      const olderBtn = h("button", {
        type: "button",
        class: "icon-btn",
        title: "Step to older satellite capture",
        disabled: !hasOlder,
        text: "◂",
        onclick: () => {
          if (!hasOlder) return;
          wb.releaseNum = list[idx + 1].release_num;
          if (!wb.on) wb.on = true;
          applyWaybackLayer();
          onUpdate();
        },
      });

      const newerBtn = h("button", {
        type: "button",
        class: "icon-btn",
        title: "Step to newer satellite capture",
        disabled: !hasNewer,
        text: "▸",
        onclick: () => {
          if (!hasNewer) return;
          wb.releaseNum = list[idx - 1].release_num;
          if (!wb.on) wb.on = true;
          applyWaybackLayer();
          onUpdate();
        },
      });

      const toggleBtn = h("button", {
        type: "button",
        id: "wb-toggle",
        class: "hud-btn" + (wb.on ? " primary" : ""),
        "aria-pressed": String(wb.on),
        text: wb.on ? "HIDE WAYBACK" : "SHOW WAYBACK ON MAP",
        onclick: () => {
          wb.on = !wb.on;
          applyWaybackLayer();
          if (wb.on && st.map && st.map.getZoom() < 13.5) {
            flyToSubmeter(SUBMETER_VIEWS[0]);
          }
          onUpdate();
        },
      });

      const opRange = h("input", {
        type: "range",
        min: "20",
        max: "100",
        value: String(Math.round(wb.opacity * 100)),
        "aria-label": "Esri Wayback opacity",
        oninput: (e) => {
          wb.opacity = Number(e.target.value) / 100;
          if (st.map && st.map.getLayer("wayback-sat")) {
            st.map.setPaintProperty("wayback-sat", "raster-opacity", wb.opacity);
          }
        },
      });

      const chips = h(
        "div",
        { class: "wb-chips", role: "group", "aria-label": "Dated sub-meter snapshots" },
        list.map((s) => {
          const yr = (s.acquisition_date || s.release_date || "").slice(0, 4);
          const mo = (s.acquisition_date || s.release_date || "").slice(5, 7);
          const active = s.release_num === snap.release_num;
          return h(
            "button",
            {
              type: "button",
              class: "wb-chip" + (active ? " active" : "") + (wb.on && active ? " live" : ""),
              title: optLabel(s, -1) + " · Esri release " + s.release_date,
              onclick: () => {
                wb.releaseNum = s.release_num;
                wb.on = true;
                applyWaybackLayer();
                onUpdate();
              },
            },
            h("b", { class: "mono", text: yr + "-" + mo }),
            h("span", { class: "mono", text: s.resolution_m != null ? s.resolution_m.toFixed(2) + "m" : "sub-m" })
          );
        })
      );

      const zoomBar = h(
        "div",
        { class: "wb-zooms", role: "group", "aria-label": "Zoom to sub-meter Delhi hotspot" },
        h("span", { class: "micro", text: "ZOOM SUB-METER:" }),
        SUBMETER_VIEWS.map((v) =>
          h("button", {
            type: "button",
            class: "linkbtn",
            text: v.label,
            onclick: () => {
              if (!wb.on) {
                wb.on = true;
                applyWaybackLayer();
                onUpdate();
              }
              flyToSubmeter(v);
            },
          })
        )
      );

      const badgeText = wb.on
        ? (snap.acquisition_date ? dayLabel(snap.acquisition_date).toUpperCase() : snap.release_date)
        : list.length + " CAPTURES";

      return h(
        "div",
        { class: "chartbox wb-box" },
        h(
          "div",
          { class: "chhead" },
          h("b", { text: "ESRI WORLD IMAGERY WAYBACK (~0.3–0.5 M)" }),
          h("span", { class: "tag " + (wb.on ? "ok" : "ph"), text: badgeText })
        ),
        h("p", {
          class: "note",
          style: "margin:2px 0 8px",
          text: "Keyless historical sub-meter archive (2011–2025) streamed directly from Esri with zero rehosting. Slide opacity to compare floodplain encroachment, channel width, and barrages against today.",
        }),
        h("div", { class: "wb-selrow" }, olderBtn, sel, newerBtn),
        chips,
        h("div", { class: "field opt-actions" }, toggleBtn, snap.item_url ? h("a", { href: snap.item_url, target: "_blank", rel: "noopener", class: "mono", style: "font-size:10px", text: "ESRI METADATA ↗" }) : null),
        h("div", { class: "field", style: "margin:4px 0 6px" }, h("span", { class: "micro", text: "WAYBACK OPACITY" }), opRange),
        zoomBar,
        h("p", {
          id: "wbstatus",
          class: "status" + (wb.errorMsg ? " bad" : ""),
          style: "margin:6px 0 4px",
          text: wb.errorMsg || (wb.on ? "ACTIVE: " + snapSummary(snap) : "ESRI WAYBACK HISTORICAL LAYER OFF · SHOWING CURRENT BASEMAP."),
        }),
        h("p", {
          class: "note",
          style: "margin:0",
          text: "Attribution: " + ((st.waybackDoc && st.waybackDoc.attribution) || "Esri, Maxar, Earthstar Geographics, GIS User Community (World Imagery Wayback)") + ". Capture dates reflect Esri metadata at Okhla Barrage.",
        })
      );
    }

    function clearWaybackLayer() {
      if (!wb.on && !(st.map && st.map.getLayer("wayback-sat"))) return;
      wb.on = false;
      applyWaybackLayer();
    }

    function isPending() {
      return wb.pending;
    }

    return {
      applyWaybackLayer,
      renderWaybackPanel,
      clearWaybackLayer,
      setStatus,
      isPending,
    };
  }

  global.NADITANTRA_WAYBACK = { create: createWayback };
})(window);
