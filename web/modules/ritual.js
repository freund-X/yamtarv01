/* Naditantra // Visarjan, Nirmalya & Bridge Dumping Module (Delhi 22 km Corridor) */
(function (global) {
  "use strict";

  function createRitual(deps) {
    const {
      st, h, stopOrbit, mapPadding, openDrawer, setTab,
      selectStation, syncOverlayVisibility, renderGaps, setGapsMode, progSection,
    } = deps;

    const rState = {
      kindFilter: "all",
      selectedSiteId: "ito_vikas_marg_bridge",
    };

    function doc() {
      return st.ritualWaste || null;
    }

    function allSites() {
      const d = doc();
      return d && Array.isArray(d.sites) ? d.sites : [];
    }

    function sitesForStation(stationId) {
      return allSites().filter((s) => s.station_id === stationId);
    }

    function openRitualView(siteId) {
      if (siteId) rState.selectedSiteId = siteId;
      st.pollutedView = "ritual";
      if (!st.gapsMode && setGapsMode) setGapsMode(true, false);
      st.overlays.ritualSites = true;
      st.overlays.gapDrains = false;
      if (syncOverlayVisibility) syncOverlayVisibility();
      if (openDrawer) openDrawer();
      if (renderGaps) renderGaps();
      if (setTab) setTab("gaps");
    }

    function focusSite(siteId, openTab = true) {
      const site = allSites().find((s) => s.id === siteId);
      if (!site) return;
      rState.selectedSiteId = site.id;
      st.pollutedView = "ritual";
      if (!st.gapsMode && setGapsMode) setGapsMode(true, false);
      st.overlays.ritualSites = true;
      st.overlays.gapDrains = false;
      if (syncOverlayVisibility) syncOverlayVisibility();
      if (openTab) {
        if (openDrawer) openDrawer();
        if (renderGaps) renderGaps();
        if (setTab) setTab("gaps");
        const el = document.getElementById("rit-detail");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } else if (renderGaps) {
        renderGaps();
      }
      if (st.map && site.lat != null) {
        if (stopOrbit) stopOrbit();
        const cam = site.camera || { center: [site.lon, site.lat], zoom: 14.2, pitch: 58, bearing: 140 };
        st.map.flyTo({
          center: cam.center || [site.lon, site.lat],
          zoom: cam.zoom || 14.2,
          pitch: st.is3d ? (cam.pitch ?? 58) : 0,
          bearing: cam.bearing ?? 140,
          padding: mapPadding ? mapPadding() : undefined,
          duration: 950,
        });
      }
    }

    function renderTwoPollutionsMatrix() {
      const d = doc();
      if (!d || !d.two_pollutions) return null;
      const tp = d.two_pollutions;
      const rows = [
        ["Cadence", tp.sewage.cadence, tp.ritual_solid.cadence],
        ["What enters", tp.sewage.what_enters, tp.ritual_solid.what_enters],
        ["River impact", tp.sewage.river_impact, tp.ritual_solid.river_impact],
        ["City / road impact", tp.sewage.city_impact, tp.ritual_solid.city_impact],
        ["Lab visibility", tp.sewage.lab_visibility, tp.ritual_solid.lab_visibility],
        ["What fixes it", tp.sewage.solution_track, tp.ritual_solid.solution_track],
      ];

      return h("div", { class: "two-poll-grid" },
        h("p", { class: "note", style: "margin:6px 0 4px", text: d.framing }),
        h("div", { class: "tp-col-heads" },
          h("span", { class: "tp-sew", text: "TRACK 1 · SEWAGE & DRAINS" }),
          h("span", { class: "tp-rit", text: "TRACK 2 · VISARJAN & BRIDGES" })),
        rows.map(([dim, sVal, rVal]) => h("div", { class: "tp-row" },
          h("div", { class: "tp-dim", text: dim }),
          h("div", { class: "tp-cells" },
            h("div", { class: "tp-cell sew", text: sVal }),
            h("div", { class: "tp-cell rit", text: rVal })))));
    }

    function renderSelectedSiteCard(site) {
      if (!site) return null;
      const kindBadge = site.kind === "ghat" ? "GHAT CLUSTER" : "ROAD BRIDGE SPAN";
      return h("div", { id: "rit-detail", class: "chartbox rit-detail-card" },
        h("div", { class: "chhead" },
          h("b", { text: site.name }),
          h("span", { class: "tag rit", text: kindBadge })),
        h("div", { class: "rit-meta-row" },
          h("span", { class: "mono note", text: site.lat.toFixed(4) + "°N, " + site.lon.toFixed(4) + "°E" }),
          h("button", {
            type: "button", class: "linkbtn", text: "FLY TO SPAN →",
            onclick: () => focusSite(site.id, false),
          }),
          site.station_id && selectStation
            ? h("button", {
                type: "button", class: "linkbtn", text: "NEAREST LAB STATION →",
                onclick: () => selectStation(site.station_id, true),
              })
            : null),
        h("div", { class: "rit-haz-grid" },
          h("div", { class: "rit-haz eco" },
            h("small", { text: "ECOLOGICAL & RIVER HAZARD" }),
            h("p", { text: site.ecological_hazard })),
          h("div", { class: "rit-haz traf" },
            h("small", { text: site.kind === "ghat" ? "FESTIVAL ACCESS & CROWD IMPACT" : "BRIDGE TRAFFIC & SAFETY HAZARD" }),
            h("p", { text: site.traffic_hazard })),
          h("div", { class: "rit-haz fix" },
            h("small", { text: "MITIGATION & CIVIC GAP" }),
            h("p", { text: site.mitigation }))),
        h("div", { class: "rit-src-foot" },
          h("a", { href: site.source_url, target: "_blank", rel: "noopener", text: "Source: " + site.source_title + " (" + site.source_date + ") ↗" })));
    }

    function renderRitualPanel() {
      const d = doc();
      if (!d) {
        return [h("p", { class: "note", text: "No ritual_waste.json loaded." })];
      }
      const sites = allSites();
      const filtered = sites.filter((s) => rState.kindFilter === "all" || s.kind === rState.kindFilter);
      const selected = sites.find((s) => s.id === rState.selectedSiteId) || sites[0];

      const framingBox = h("div", { class: "verdict-box rev rit-frame" },
        h("b", { text: "Respecting devotion while stopping plastics, toxic paints & mid-bridge stops" }),
        h("span", { text: d.framing }));

      const kpis = h("div", { class: "gap-score" },
        h("div", { class: "gstat bad" },
          h("small", { text: "STATUTORY STATUS" }),
          h("b", { text: "BANNED" }),
          h("span", { text: "ON PAPER (PoP & TOXIC DYES) · WIDELY FLOUTED" })),
        h("div", { class: "gstat warn" },
          h("small", { text: "NGT / DPCC FINES" }),
          h("b", { text: "₹5K–50K" }),
          h("span", { text: "LAX ON-GROUND ENFORCEMENT" })),
        h("div", { class: "gstat rit-kpi" },
          h("small", { text: "LAB MONITORING" }),
          h("b", { text: "UNTRACKED" }),
          h("span", { text: "NOT IN MONTHLY DPCC PDFs" })));

      const eg = d.enforcement_gap;
      const governanceBox = eg ? h("div", { class: "verdict-box fail", style: "margin-top:0" },
        h("b", { text: eg.headline }),
        h("span", { text: eg.summary }),
        eg.source_url ? h("a", { href: eg.source_url, target: "_blank", rel: "noopener", text: "Source: " + eg.source_title + " ↗" }) : null) : null;

      const sitePills = h("div", null,
        h("div", { class: "micro", style: "margin-top:4px", text: "PICK A DELHI BRIDGE OR GHAT TO FLY THERE" }),
        h("div", { class: "rit-pills", role: "group", "aria-label": "Delhi bridges and ghats" },
          sites.map((site) => h("button", {
            type: "button",
            class: selected && selected.id === site.id ? "active" : "",
            text: site.short_name || site.name,
            onclick: () => focusSite(site.id, false),
          }))));

      const rulesBody = h("div", { class: "rit-rules" }, (d.rules || []).map((rule) => h("article", { class: "rit-rule" },
        h("div", { class: "rit-rule-head" },
          h("span", { class: "tag fail", text: rule.badge }),
          h("span", { class: "mono note", text: rule.agency + " · " + rule.date })),
        h("strong", { text: rule.title }),
        h("p", { text: rule.detail }),
        h("a", { href: rule.source_url, target: "_blank", rel: "noopener", text: "Open Official Directive / Report ↗" }))));

      const bridgeCount = sites.filter((s) => s.kind === "bridge").length;
      const ghatCount = sites.filter((s) => s.kind === "ghat").length;
      const filters = [
        ["all", "ALL (" + sites.length + ")"],
        ["bridge", "BRIDGES (" + bridgeCount + ")"],
        ["ghat", "GHATS (" + ghatCount + ")"],
      ];
      const auditTableBody = h("div", null,
        h("div", { class: "filterbar", style: "margin-top:8px" }, filters.map(([val, lbl]) => h("button", {
          type: "button",
          class: rState.kindFilter === val ? "active" : "",
          text: lbl,
          onclick: () => { rState.kindFilter = val; if (renderGaps) renderGaps(); },
        }))),
        h("div", { class: "tablewrap gap-table" }, h("table", null,
          h("thead", null, h("tr", null, ["Bridge / Ghat", "Type", "Dual Risk", "3D"].map((c) => h("th", { text: c })))),
          h("tbody", null, filtered.map((site) => {
            const isSel = selected && selected.id === site.id;
            const riskTag = site.kind === "ghat" ? "FESTIVAL + BANK" : "PLASTIC + TRAFFIC";
            return h("tr", {
              class: isSel ? "gap-row-hl" : "",
              onclick: () => focusSite(site.id, false),
              style: "cursor:pointer",
            },
              h("td", { text: site.short_name || site.name }),
              h("td", null, h("span", { class: "tag " + (site.kind === "ghat" ? "rev" : "rit"), text: site.kind.toUpperCase() })),
              h("td", { class: "mono", style: "font-size:9.5px", text: riskTag }),
              h("td", null, h("button", {
                type: "button", class: "linkbtn", text: "FLY",
                onclick: (e) => { e.stopPropagation(); focusSite(site.id, false); },
              })));
          })))));

      const wrap = progSection || ((_id, title, _sub, _badge, kids) => h("div", { class: "chartbox" }, h("b", { text: title }), kids));

      const solHandoff = h("div", { class: "sol-handoff rit" },
        h("span", null, h("b", { text: "Solutions & Civic Design: " }), "Why static drop boxes fail & proposed ritual-first infrastructure (Jal-Pravah, Panch-Tatva, circular loop)."),
        h("a", { href: "solutions.html#ritual-solutions", class: "hud-btn", style: "text-decoration:none", text: "Open Solutions Page ↗" }));

      return [
        framingBox,
        kpis,
        governanceBox,
        sitePills,
        renderSelectedSiteCard(selected),
        wrap("rit-rules", "Statutory Rules & Penalties (On Paper)", "CPCB May 2020 Guidelines, DPCC Sec 33A Directions & NGT fine orders", "3 RULES", [rulesBody], { tone: "rit-tone" }),
        wrap("rit-table", "Full 7-Site Corridor Table", "Filter bridges vs. ghats and jump to each crossing", "7 SITES", [auditTableBody], { tone: "rit-tone" }),
        solHandoff,
      ];
    }

    function renderStationCallout(stationId) {
      const sites = sitesForStation(stationId);
      if (!sites.length) return null;
      const names = sites.map((s) => s.short_name || s.name).join(" · ");
      return h("div", { class: "rit-stn-callout" },
        h("div", { class: "rit-stn-head" },
          h("span", { class: "tag rit", text: "UNMEASURED SOLID & RITUAL LOAD" }),
          h("button", {
            type: "button",
            class: "linkbtn",
            text: "INSPECT BRIDGES →",
            onclick: () => focusSite(sites[0].id, true),
          })),
        h("p", {
          text: "Monthly lab sheets measure sewage chemistry — not polythene-wrapped Nirmalya, PoP/heavy-metal paints, or mid-span bridge dumping at " + names + ".",
        }));
    }

    function renderFestivalBanner() {
      const d = doc();
      if (!d || !d.summary) return null;
      return h("div", { class: "rit-fest-note" },
        h("span", { class: "tag rit", text: "SEP–NOV FESTIVAL COLLISION" }),
        h("span", {
          text: "Ganesh Chaturthi, Durga Puja & Chhath arrive right as monsoon dilution drops back into dry low flow — compounding ghat sewage exposure with solid ritual waste.",
        }),
        h("button", {
          type: "button", class: "linkbtn", text: "VISARJAN & BRIDGES →",
          onclick: () => openRitualView("kalindi_kunj_bridge"),
        }));
    }

    return {
      allSites,
      sitesForStation,
      openRitualView,
      focusSite,
      renderTwoPollutionsMatrix,
      renderRitualPanel,
      renderStationCallout,
      renderFestivalBanner,
    };
  }

  global.NADITANTRA_RITUAL = { create: createRitual };
})(window);
