/* Link a drain sample to a separately dated project report. */
(function () {
  "use strict";

  const groups = {
    tapped: "Reported tapped", partial: "Partly tapped", untapped: "Untapped",
    upstream: "Upstream works", unclear: "Status unclear", missing: "Lab record only",
  };

  function records(gaps) {
    const byId = new Map();
    for (const project of gaps.progress?.projects || []) {
      for (const id of project.drains) byId.set(id, project);
    }
    return gaps.drains.map(drain => {
      const project = byId.get(drain.id);
      const group = Object.hasOwn(groups, project?.group) ? project.group : "missing";
      const sampled = drain.status === "flowing" && Number.isFinite(drain.bod);
      const above = sampled && drain.bod > gaps.standards.drain_bod_mg_l;
      return { drain, project, group, sampled, above, review: group === "tapped" && above };
    });
  }

  function render({ h, gaps, rows, selected, focus, monthLabel, dayLabel }) {
    const report = gaps.progress;
    if (!report?.projects?.length) return null;
    const current = rows.find(row => row.drain.id === selected) ||
      rows.find(row => row.drain.id === report.projects[0].drains[0]);
    if (!current) return null;
    const { drain, project, group, sampled, above } = current;
    const select = h("select", {
      "aria-label": "Drain to track",
      onchange: e => focus(e.target.value),
    });
    for (const [key, label] of Object.entries(groups)) {
      const subset = rows.filter(row => row.group === key);
      if (!subset.length) continue;
      select.append(h("optgroup", { label: label + " · " + subset.length },
        subset.map(({ drain: d }) => h("option", { value: d.id, text: d.name, selected: d.id === drain.id }))));
    }

    const tapped = rows.filter(row => row.group === "tapped");
    const review = tapped.filter(row => row.review);
    const dry = tapped.filter(row => row.drain.status === "no_flow").length;
    const comparison = review.length ? h("details", { class: "progress-review" },
      h("summary", { text: tapped.length + " reported tapped · " + review.length + " above limit · " + dry + " no flow" }),
      h("p", { text: "Tapping diverts wastewater for treatment. The drains below were listed as tapped in " +
        monthLabel(report.report_month) + " and exceeded the limit on " + dayLabel(gaps.sampling_date) +
        ". A dry observation cannot confirm compliance." }),
      review.map(({ drain: d }) => h("button", {
        type: "button", "aria-pressed": String(d.id === drain.id), onclick: () => focus(d.id),
      }, h("span", { text: d.name }), h("b", { text: d.bod + " mg/L" })))) : null;

    const source = (href, text) => h("a", { href, text, target: "_blank", rel: "noopener" });
    const limit = gaps.standards.drain_bod_mg_l;
    const result = sampled ? drain.bod + " mg/L BOD" : drain.status === "no_flow" ? "No flow at sampling" : "No BOD sample";
    const comparisonText = sampled ? window.YAMTAR_CITIZEN.comparison(drain.bod, limit, "drain").sentence : null;
    const previous = report.previous_owner_report;
    const related = rows.find(row => row.drain.id === project?.related);
    const linkTo = related || (project?.drains.length === 2 ?
      rows.find(row => row.project === project && row !== current) : null);
    const owner = !project?.owner ? "Drain owner unconfirmed" :
      (project.previous_owner_page ? "Previously listed owner · " : "Drain owner · ") + project.owner;
    const share = h("button", { class: "hud-btn", type: "button", text: "Share result", "aria-haspopup": "dialog",
      onclick: () => window.YAMTAR_SHARE.open(window.YAMTAR_CARDS.drain(drain, gaps)) });
    return h("section", { class: "progress-card", "aria-label": "Drain progress" },
      h("div", { class: "progress-head" },
        h("h2", { text: "Track restoration" }),
        h("small", { text: rows.filter(r => r.project).length + " of " + rows.length + " reviewed" })),
      select,
      h("div", { class: "progress-event" },
        h("small", { text: (sampled ? "Measured" : "Observed") + " · " + dayLabel(gaps.sampling_date) }),
        h("strong", { class: above ? "over" : "", text: comparisonText || result }),
        comparisonText ? h("p", { text: result + " · Drain limit " + limit + " mg/L" }) :
        h("p", { text: sampled ? "Drain limit for biochemical oxygen demand (BOD) · " + limit + " mg/L" :
          "Compliance cannot be assessed from this observation." }),
        h("details", { class: "reading-key" },
          h("summary", { text: "How to read this result" }),
          h("p", { text: "Biochemical oxygen demand (BOD) measures the oxygen microbes need to break down organic matter. The drain limit is " + limit + " mg/L. River samples use a different benchmark." }),
          h("p", { text: "Tapped means a diversion system was reported. A single sample cannot confirm how well the system works." })),
        source(drain.source_url + "#page=1", "DPCC lab report ↗")),
      project ? h("div", { class: "progress-event" },
        h("small", { text: "Reported · " + (group === "tapped" ? "Tapped" : groups[group]) + " · " + monthLabel(report.report_month) }),
        h("strong", { text: project.status }),
        h("p", { text: project.text }),
        (project.targets || []).map(target => h("p", { class: "progress-target" },
          h("b", { text: (target.tentative ? "Tentative target" : "Target") + " · " + monthLabel(target.month) }),
          h("span", { text: target.work }))),
        h("p", { class: "progress-owner", text: owner }),
        project.previous_owner_page ? source(previous.source_url + "#page=" + project.previous_owner_page,
          "Owner record · " + monthLabel(previous.report_month) + " ↗") : null,
        h("div", { class: "progress-links" }, project.pages.map((page, i) =>
          source(report.source_url + "#page=" + page, (i ? "p. " : "DPCC progress · p. ") + page + " ↗"))),
        linkTo ? h("button", { type: "button", class: "linkbtn", text: (related ? "Related · " : "Shared plant · ") + linkTo.drain.name + " →",
          onclick: () => focus(linkTo.drain.id) }) : null,
        h("p", { class: "progress-question", text: project.question })) :
        h("p", { class: "note", text: "No project update verified in this atlas yet." }),
      h("div", { class: "progress-actions" },
        h("a", { class: "hud-btn", href: "solutions.html?drain=" + encodeURIComponent(drain.id) + "#sewage-solutions", text: "Share an observation ↗" }),
        share),
      comparison);
  }

  if (typeof module !== "undefined") module.exports = { records, groups };
  else window.YAMTAR_PROGRESS = { render, records };
})();
