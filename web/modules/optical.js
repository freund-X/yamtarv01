/* Naditantra // 10 m Sentinel-2 Hotspot Chips Inspector & MapLibre Image Drape */
(function (global) {
  "use strict";

  function createOptical(deps) {
    const { st, h, dayLabel, monthLabel, fmt, readingForMonth, stopOrbit, mapPadding } = deps;

    const opt = {
      hotspotId: "okhla_kalindi_kunj",
      chipDate: null,
      mode: "enhanced",
      draped: false,
      opacity: 0.92,
      pending: false,
    };

    function hotspotList() {
      const map = (st.chipsDoc && st.chipsDoc.hotspots) || {};
      if (Array.isArray(st.hotspots) && st.hotspots.length) {
        return st.hotspots.map((item) => map[item.id]).filter(Boolean);
      }
      return Object.values(map);
    }

    function activeHotspot() {
      const list = hotspotList();
      if (!list.length) return null;
      const hit = list.find((x) => x.id === opt.hotspotId) || list[0];
      opt.hotspotId = hit.id;
      return hit;
    }

    function activeChip(hs) {
      const chips = (hs && hs.chips) || [];
      if (!chips.length) return null;
      const hit = chips.find((c) => c.date === opt.chipDate) || chips[0];
      opt.chipDate = hit.date;
      return hit;
    }

    function applyChipLayer() {
      const map = st.map;
      if (!map) return;
      if (!map.isStyleLoaded() && !map.getLayer("river-delhi")) {
        opt.pending = true;
        return;
      }
      opt.pending = false;

      if (map.getLayer("s2-chip-box")) map.removeLayer("s2-chip-box");
      if (map.getSource("s2-chip-box")) map.removeSource("s2-chip-box");
      if (map.getLayer("s2-chip")) map.removeLayer("s2-chip");
      if (map.getSource("s2-chip")) map.removeSource("s2-chip");

      if (!opt.draped) return;
      const hs = activeHotspot();
      const chip = activeChip(hs);
      if (!hs || !chip || !Array.isArray(hs.coordinates)) return;

      const imgUrl = chip[opt.mode] || chip.natural || chip.enhanced;
      if (!imgUrl) return;

      const before = map.getLayer("river-upper-glow") ? "river-upper-glow" : undefined;
      map.addSource("s2-chip", {
        type: "image",
        url: imgUrl,
        coordinates: hs.coordinates,
      });
      map.addLayer(
        {
          id: "s2-chip",
          type: "raster",
          source: "s2-chip",
          paint: {
            "raster-opacity": opt.opacity,
            "raster-resampling": "linear",
          },
        },
        before
      );

      const ring = [...hs.coordinates, hs.coordinates[0]];
      map.addSource("s2-chip-box", {
        type: "geojson",
        data: {
          type: "Feature",
          geometry: { type: "LineString", coordinates: ring },
        },
      });
      map.addLayer(
        {
          id: "s2-chip-box",
          type: "line",
          source: "s2-chip-box",
          paint: {
            "line-color": "#00f6ff",
            "line-width": 1.4,
            "line-dasharray": [4, 3],
            "line-opacity": 0.78,
          },
        },
        before
      );
    }

    function flyToHotspot(hotspotId) {
      const list = hotspotList();
      const hs = list.find((x) => x.id === (hotspotId || opt.hotspotId)) || activeHotspot();
      if (!hs || !hs.focus_camera || !st.map) return;
      stopOrbit();
      const cam = hs.focus_camera;
      st.map.flyTo({
        center: cam.center,
        zoom: cam.zoom,
        pitch: st.is3d ? cam.pitch : 0,
        bearing: cam.bearing || 0,
        padding: mapPadding(),
        duration: 950,
      });
    }

    function matchedLabContext(hs, chip) {
      const stations = (hs && hs.stations) || [];
      if (!stations.length) return null;

      const passMonth = chip && chip.date ? chip.date.slice(0, 7) : null;
      const targetMonth = (chip && chip.anchor_month) || passMonth;
      let rows = [];
      let labelMonth = targetMonth;
      let isMatched = Boolean(chip && chip.anchor_month);

      if (targetMonth) {
        rows = stations.map((sid) => [sid, readingForMonth(sid, targetMonth)]).filter(([, r]) => r);
        if (rows.length && passMonth === targetMonth) isMatched = true;
      }

      if (!rows.length && st.meta && st.meta.latest_usable_month) {
        labelMonth = st.meta.latest_usable_month;
        isMatched = false;
        rows = stations.map((sid) => [sid, readingForMonth(sid, labelMonth)]).filter(([, r]) => r);
      }

      if (!rows.length) return null;
      const firstUrl = rows.find(([, r]) => r.source_url)?.[1].source_url;
      const headerTxt = isMatched
        ? "DPCC LAB ANCHOR · " + monthLabel(labelMonth).toUpperCase()
        : "LATEST LAB CONTEXT · " + monthLabel(labelMonth).toUpperCase();

      return h(
        "div",
        { class: "opt-lab" },
        h(
          "div",
          { class: "opt-lab-head" },
          h("span", { class: "micro", text: headerTxt }),
          firstUrl ? h("a", { href: firstUrl, target: "_blank", rel: "noopener", text: "DPCC PDF" }) : null
        ),
        h(
          "div",
          { class: "opt-lab-rows" },
          rows.map(([sid, r]) => {
            const stn = (st.stations || []).find((x) => x.id === sid);
            const nm = stn ? stn.name.replace(/ Bridge| Barrage/g, "") : sid.toUpperCase();
            const doTxt = fmt(r.do, r.flags && r.flags.do);
            const bodCrit = r.bod != null && r.bod > 3;
            return h(
              "span",
              { class: "tag " + (bodCrit ? "fail" : "ok") },
              nm + " · BOD " + fmt(r.bod) + " · DO " + doTxt
            );
          })
        )
      );
    }

    function renderHotspotInspector(onUpdate) {
      const list = hotspotList();
      if (!st.chipsDoc || !list.length) {
        return h(
          "div",
          { class: "chartbox opt-box" },
          h("div", { class: "chhead" }, h("b", { text: "10 M SENTINEL-2 HOTSPOT CHIPS" })),
          h("p", { class: "note", text: "No cropped 10 m Sentinel-2 chips found. Run `yamuna chips`." })
        );
      }

      const hs = activeHotspot();
      const chip = activeChip(hs);
      const imgUrl = chip ? (chip[opt.mode] || chip.natural || chip.enhanced) : null;

      const pills = h(
        "div",
        { class: "filterbar opt-pills", role: "group", "aria-label": "Delhi corridor hotspots" },
        list.map((item) =>
          h("button", {
            type: "button",
            class: item.id === hs.id ? "active" : "",
            text: item.short_name || item.name,
            onclick: () => {
              opt.hotspotId = item.id;
              opt.chipDate = null;
              if (opt.draped) applyChipLayer();
              onUpdate();
            },
          })
        )
      );

      const drapeBtn = h("button", {
        type: "button",
        class: "hud-btn" + (opt.draped ? " primary" : ""),
        "aria-pressed": String(opt.draped),
        text: opt.draped ? "HIDE 10M ON MAP" : "DRAPE 10M ON MAP",
        onclick: () => {
          opt.draped = !opt.draped;
          applyChipLayer();
          if (opt.draped) flyToHotspot(hs.id);
          onUpdate();
        },
      });

      const flyBtn = h("button", {
        type: "button",
        class: "hud-btn",
        text: "FLY TO HOTSPOT",
        onclick: () => flyToHotspot(hs.id),
      });

      const modeToggle = h(
        "div",
        { class: "seggrp opt-mode", role: "group", "aria-label": "10 m chip rendition" },
        [
          ["enhanced", "WATER-ENHANCED"],
          ["natural", "NATURAL"],
        ].map(([val, lbl]) =>
          h("button", {
            type: "button",
            class: opt.mode === val ? "active" : "",
            text: lbl,
            onclick: () => {
              opt.mode = val;
              if (opt.draped) applyChipLayer();
              onUpdate();
            },
          })
        )
      );

      const opRange = h("input", {
        type: "range",
        min: "30",
        max: "100",
        value: String(Math.round(opt.opacity * 100)),
        "aria-label": "10 m chip opacity",
        oninput: (e) => {
          opt.opacity = Number(e.target.value) / 100;
          if (st.map && st.map.getLayer("s2-chip")) {
            st.map.setPaintProperty("s2-chip", "raster-opacity", opt.opacity);
          }
        },
      });

      const preview = chip
        ? h(
            "div",
            { class: "opt-preview" },
            h("img", {
              src: imgUrl,
              alt: hs.name + " Sentinel-2 10 m " + chip.date + " (" + opt.mode + ")",
              loading: "lazy",
            }),
            h(
              "div",
              { class: "opt-meta" },
              h("span", { class: "mono", text: dayLabel(chip.date).toUpperCase() }),
              h("span", {
                class: "mono",
                text: "LOCAL CLOUD " + chip.local_cloud_pct.toFixed(1) + "% · " + chip.width + "×" + chip.height + " PX",
              }),
              h("span", { class: "mono opt-scene-id", text: chip.scene_id })
            ),
            matchedLabContext(hs, chip)
          )
        : h("p", { class: "note", text: "No cloud-free passes archived for this hotspot yet." });

      const filmstrip =
        hs.chips && hs.chips.length
          ? h(
              "div",
              { class: "opt-strip", role: "list", "aria-label": "Sentinel-2 hotspot pass filmstrip" },
              hs.chips.map((c) => {
                const thumbUrl = c[opt.mode] || c.natural || c.enhanced;
                return h(
                  "button",
                  {
                    type: "button",
                    role: "listitem",
                    class: "opt-card" + (chip && c.date === chip.date ? " active" : ""),
                    onclick: () => {
                      opt.chipDate = c.date;
                      if (opt.draped) applyChipLayer();
                      onUpdate();
                    },
                  },
                  h("img", { src: thumbUrl, alt: hs.short_name + " " + c.date, loading: "lazy" }),
                  h("b", { class: "mono", text: dayLabel(c.date) }),
                  h("span", { class: "mono", text: c.local_cloud_pct.toFixed(1) + "% CLD" }),
                  c.anchor_month
                    ? h("span", { class: "opt-anchor-tag", text: "DPCC " + monthLabel(c.anchor_month).toUpperCase() })
                    : null
                );
              })
            )
          : null;

      return h(
        "div",
        { class: "chartbox opt-box" },
        h(
          "div",
          { class: "chhead" },
          h("b", { text: "10 M SENTINEL-2 HOTSPOT CHIPS" }),
          chip
            ? h("span", {
                class: "tag " + (chip.local_cloud_pct <= 5 ? "ok" : "rev"),
                text: chip.local_cloud_pct.toFixed(1) + "% CLOUD",
              })
            : null
        ),
        pills,
        hs.why ? h("p", { class: "note", style: "margin:4px 0 8px", text: hs.why }) : null,
        preview,
        h("div", { class: "field opt-actions" }, drapeBtn, flyBtn, modeToggle),
        h("div", { class: "field", style: "margin:4px 0 8px" }, h("span", { class: "micro", text: "CHIP OPACITY" }), opRange),
        filmstrip,
        h("p", {
          class: "note",
          style: "margin:8px 0 0",
          text:
            "10 m ESA Copernicus Sentinel-2 L2A true color cropped from Earth Search COGs. Water-Enhanced applies linear percentile contrast stretch only — dissolved chemicals (BOD, NH₄-N, coliform) cannot be measured from orbit.",
        })
      );
    }

    function bestChipForHotspot(hotspotId) {
      const hs = st.chipsDoc && st.chipsDoc.hotspots && st.chipsDoc.hotspots[hotspotId];
      if (!hs || !Array.isArray(hs.chips) || !hs.chips.length) return null;
      const sorted = [...hs.chips].sort((a, b) => {
        const ca = a.local_cloud_pct ?? 999;
        const cb = b.local_cloud_pct ?? 999;
        if (Math.abs(ca - cb) > 1.0) return ca - cb;
        return a.date < b.date ? 1 : -1;
      });
      const best = sorted[0];
      return {
        url: best.enhanced || best.natural,
        date: best.date,
        scene_id: best.scene_id,
        local_cloud_pct: best.local_cloud_pct,
      };
    }

    function showHotspotMonth(hotspotId, anchorMonth, opts = {}) {
      const hs = st.chipsDoc && st.chipsDoc.hotspots && st.chipsDoc.hotspots[hotspotId];
      if (!hs || !Array.isArray(hs.chips) || !hs.chips.length) return null;
      const chip =
        hs.chips.find((c) => c.anchor_month === anchorMonth) ||
        hs.chips.find((c) => c.date && c.date.startsWith(anchorMonth)) ||
        hs.chips[0];
      opt.hotspotId = hs.id;
      opt.chipDate = chip.date;
      if (opts.mode) opt.mode = opts.mode;
      opt.draped = opts.drape !== false;
      applyChipLayer();
      if (opts.fly !== false) flyToHotspot(hs.id);
      return { hotspot: hs, chip };
    }

    function clearChipLayer() {
      if (!opt.draped && !(st.map && st.map.getLayer("s2-chip"))) return;
      opt.draped = false;
      applyChipLayer();
    }

    function isPending() {
      return opt.pending;
    }

    return {
      applyChipLayer,
      flyToHotspot,
      renderHotspotInspector,
      bestChipForHotspot,
      showHotspotMonth,
      clearChipLayer,
      isPending,
    };
  }

  global.NADITANTRA_OPTICAL = { create: createOptical };
})(window);
