/* Naditantra // Ground-Truth Visual Evidence & Correlation Timeline */
(function (global) {
  "use strict";

  const KIND_META = {
    cc_photo: { label: "CC PHOTO", cls: "ok" },
    news_visual: { label: "NEWS REPORT", cls: "rev" },
    agency_report: { label: "GOVT AUDIT", cls: "barrage" },
  };

  function createEvidence(deps) {
    const { st, h, dayLabel, monthLabel, fmt, readingForMonth, optical, selectStation } = deps;

    const evState = {
      kindFilter: "all",
      hotspotFilter: "all",
    };

    function allItems() {
      const doc = st.visualEvidence;
      const items = doc && Array.isArray(doc.items) ? doc.items : [];
      return [...items].sort((a, b) => ((a.date || "") < (b.date || "") ? 1 : -1));
    }

    function correlatedLabBadges(item) {
      const sids = Array.isArray(item.station_ids) ? item.station_ids : [];
      const mo = item.correlated_month;
      if (!sids.length || !mo) return null;

      const picks = sids
        .slice(0, 3)
        .map((sid) => [sid, readingForMonth(sid, mo)])
        .filter(([, r]) => r);
      if (!picks.length) return null;

      return h(
        "div",
        { class: "ev-corr" },
        h("span", { class: "micro", text: "CORRELATED LAB · " + monthLabel(mo).toUpperCase() }),
        h(
          "div",
          { class: "opt-lab-rows" },
          picks.map(([sid, r]) => {
            const stn = (st.stations || []).find((x) => x.id === sid);
            const nm = stn ? stn.name.replace(/ Bridge| Barrage/g, "") : sid.toUpperCase();
            const doTxt = fmt(r.do, r.flags && r.flags.do);
            const bad = r.bod != null && r.bod > 3;
            return h(
              "button",
              {
                type: "button",
                class: "tag ev-lab-btn " + (bad ? "fail" : "ok"),
                title: "Inspect " + (stn ? stn.name : sid) + " lab record",
                onclick: () => selectStation && selectStation(sid, true),
              },
              nm + " · BOD " + fmt(r.bod) + " · DO " + doTxt
            );
          })
        )
      );
    }

    function correlatedFlowBadge(item) {
      if (!item.date || !Array.isArray(st.flow) || !st.flow.length) return null;
      // Match an IFC flood bulletin within 5 days of item.date
      const t0 = Date.parse(item.date + "T00:00:00Z");
      if (Number.isNaN(t0)) return null;
      let best = null;
      let bestDiff = Infinity;
      for (const f of st.flow) {
        if (!f.date || f.orb_gauge_m == null) continue;
        const tf = Date.parse(f.date + "T00:00:00Z");
        const diff = Math.abs(tf - t0) / 86400000;
        if (diff <= 5 && diff < bestDiff) {
          best = f;
          bestDiff = diff;
        }
      }
      if (!best) return null;
      return h(
        "div",
        { class: "ev-flow mono" },
        "IFC FLOOD GAUGE (" + dayLabel(best.date).toUpperCase() + "): ORB " + best.orb_gauge_m.toFixed(2) + " m" +
          (best.okhla_cusecs != null ? " · OKHLA " + best.okhla_cusecs.toLocaleString("en-US") + " CUSECS" : "")
      );
    }

    function renderCard(item, { compact = false } = {}) {
      const km = KIND_META[item.kind] || { label: "EVIDENCE", cls: "ph" };
      const hasChip = Boolean(item.hotspot_id && item.correlated_month && optical);

      const media = item.image_url
        ? h(
            "a",
            {
              class: "ev-thumb",
              href: item.source_url,
              target: "_blank",
              rel: "noopener",
              title: "Open original file and license on " + (item.source_title || "source"),
            },
            h("img", {
              src: item.image_url,
              alt: item.title + " (" + item.license + ")",
              loading: "lazy",
            })
          )
        : null;

      const actions = h(
        "div",
        { class: "ev-foot" },
        h(
          "span",
          {
            class: "note mono",
            text: (item.author ? item.author + " · " : "") + (item.license || ""),
          }
        ),
        h(
          "div",
          { class: "ev-links" },
          hasChip
            ? h("button", {
                type: "button",
                class: "linkbtn",
                text: "DRAPE 10M CHIP",
                onclick: () => {
                  optical.showHotspotMonth(item.hotspot_id, item.correlated_month, { drape: true, fly: true });
                },
              })
            : item.hotspot_id && optical
            ? h("button", {
                type: "button",
                class: "linkbtn",
                text: "FLY HOTSPOT",
                onclick: () => optical.flyToHotspot(item.hotspot_id),
              })
            : null,
          h("a", {
            href: item.source_url,
            target: "_blank",
            rel: "noopener",
            class: "mono",
            style: "font-size:10px",
            text: item.kind === "cc_photo" ? "COMMONS ↗" : "SOURCE ↗",
          })
        )
      );

      return h(
        "article",
        { class: "ev-card" + (compact ? " compact" : "") },
        h(
          "div",
          { class: "ev-head" },
          h("span", { class: "mono ev-date", text: dayLabel(item.date).toUpperCase() }),
          h("span", { class: "tag " + km.cls, text: km.label })
        ),
        h("h4", { class: "ev-title", text: item.title }),
        h("div", { class: "note mono", style: "margin-bottom:4px", text: item.location_label }),
        media,
        h("p", { class: "note", style: "margin:4px 0 6px", text: item.summary }),
        !compact ? correlatedLabBadges(item) : null,
        !compact ? correlatedFlowBadge(item) : null,
        actions
      );
    }

    function renderTimeline(onUpdate) {
      const items = allItems();
      if (!items.length) {
        return h(
          "div",
          { class: "chartbox ev-box" },
          h("div", { class: "chhead" }, h("b", { text: "GROUND-TRUTH VISUAL EVIDENCE & TIMELINE" })),
          h("p", { class: "note", text: "No visual evidence records loaded." })
        );
      }

      const kinds = [
        ["all", "ALL (" + items.length + ")"],
        ["cc_photo", "CC PHOTOS (" + items.filter((x) => x.kind === "cc_photo").length + ")"],
        ["news_visual", "NEWS & REPORTS (" + items.filter((x) => x.kind !== "cc_photo").length + ")"],
      ];
      const spots = [
        ["all", "ALL HOTSPOTS"],
        ["okhla_kalindi_kunj", "OKHLA"],
        ["wazirabad_najafgarh", "WAZIRABAD"],
        ["ito_nizamuddin", "ITO / NIZAMUDDIN"],
      ];

      const filtered = items.filter((x) => {
        if (evState.kindFilter === "cc_photo" && x.kind !== "cc_photo") return false;
        if (evState.kindFilter === "news_visual" && x.kind === "cc_photo") return false;
        if (evState.hotspotFilter !== "all" && x.hotspot_id !== evState.hotspotFilter) return false;
        return true;
      });

      return h(
        "div",
        { class: "chartbox ev-box" },
        h(
          "div",
          { class: "chhead" },
          h("b", { text: "GROUND-TRUTH VISUAL EVIDENCE & TIMELINE" }),
          h("span", { class: "tag ok", text: filtered.length + " VERIFIED" })
        ),
        h("p", {
          class: "note",
          style: "margin:2px 0 8px",
          text:
            "CC-licensed Wikimedia Commons ground photos and dated link-out news/agency reports aligned with DPCC lab readings, IFC flood flow, and 10 m Sentinel-2 chips.",
        }),
        h(
          "div",
          { class: "filterbar", role: "group", "aria-label": "Filter visual evidence by type" },
          kinds.map(([val, lbl]) =>
            h("button", {
              type: "button",
              class: evState.kindFilter === val ? "active" : "",
              text: lbl,
              onclick: () => {
                evState.kindFilter = val;
                onUpdate();
              },
            })
          )
        ),
        h(
          "div",
          { class: "filterbar", style: "margin-top:-6px", role: "group", "aria-label": "Filter visual evidence by hotspot" },
          spots.map(([val, lbl]) =>
            h("button", {
              type: "button",
              class: evState.hotspotFilter === val ? "active" : "",
              text: lbl,
              onclick: () => {
                evState.hotspotFilter = val;
                onUpdate();
              },
            })
          )
        ),
        filtered.length
          ? h("div", { class: "ev-list" }, filtered.map((it) => renderCard(it)))
          : h("p", { class: "note", text: "No evidence entries match this filter." })
      );
    }

    function renderForStation(stationId) {
      const hits = allItems().filter(
        (it) => Array.isArray(it.station_ids) && it.station_ids.includes(stationId)
      );
      if (!hits.length) return null;
      // Show up to 3 most relevant (preferring CC photos first, then latest dated reports)
      const ordered = [...hits].sort((a, b) => {
        const pa = a.kind === "cc_photo" ? 0 : 1;
        const pb = b.kind === "cc_photo" ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return (a.date || "") < (b.date || "") ? 1 : -1;
      });
      return h(
        "div",
        { class: "ev-station-block" },
        h("h3", { text: "Ground-Truth Visual Evidence (" + hits.length + ")" }),
        h("div", { class: "ev-list" }, ordered.slice(0, 3).map((it) => renderCard(it, { compact: true })))
      );
    }

    return {
      renderTimeline,
      renderForStation,
    };
  }

  global.NADITANTRA_EVIDENCE = { create: createEvidence };
})(window);
