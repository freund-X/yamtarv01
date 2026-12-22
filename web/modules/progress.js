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

  const graphs = new WeakMap();
  function responsibility(h, gaps, id, monthLabel, source) {
    const api = window.NADITANTRA_RESPONSIBILITY;
    if (!api || !gaps.progress.responsibility_version) return null;
    if (!graphs.has(gaps)) {
      try {
        graphs.set(gaps, api.build(gaps));
      } catch (error) {
        // Keep the dated progress card usable if a snapshot fails validation.
        console.warn(error.message);
        graphs.set(gaps, null);
      }
    }
    const record = graphs.get(gaps)?.forDrain(id);
    if (!record) return null;
    function citation(proof) {
      return h("div", { class: "progress-links" }, proof.pages.map(page =>
        source(proof.url + "#page=" + page, monthLabel(proof.month) + " · p. " + page + " ↗")));
    }
    function roleLabel(keys) {
      if (keys.length === 2 && keys.includes("approval_request") && keys.includes("funding_request")) {
        return "Approval and funding requested from";
      }
      return keys.map(key => api.roles[key]).join(" · ");
    }
    function item({ step, assignments, requires }, context = "") {
      const byAgency = new Map();
      for (const { agency, role } of assignments) {
        if (!byAgency.has(agency)) byAgency.set(agency, []);
        byAgency.get(agency).push(role);
      }
      return h("li", { class: "role-step", "data-state": step.state },
        h("span", { class: "role-status", text: context || api.states[step.state] }),
        h("b", { text: step.label }),
        Array.from(byAgency, ([agency, labels]) => h("p", { class: "role-agency" },
          h("span", { text: roleLabel(labels) }), agency.name, window.NADITANTRA_AFFILIATION?.(agency))),
        h("p", { text: step.summary }),
        requires.map(other => h("p", { class: "role-needs", text: "Depends on · " + other.label })),
        citation(step.evidence));
    }
    const { owner, drain, ownership, steps, linkedWork } = record;
    const ownerLabel = { listed: "Listed drain owner", historical: "Previously listed owner",
      unconfirmed: "Drain owner unconfirmed" }[drain.ownerState];
    return h("details", { class: "role-map" },
      h("summary", { text: "Who does what?" }),
      h("p", { text: "These records describe roles at the time of reporting. A water sample alone cannot identify who caused pollution." }),
      h("ul", {},
        h("li", { class: "role-step" },
          h("span", { class: "role-status", text: ownerLabel }),
          owner ? h("b", { text: owner.name }) : null,
          window.NADITANTRA_AFFILIATION?.(owner),
          drain.ownerState === "listed" ? null : h("p", {
            text: "The " + monthLabel(gaps.progress.report_month) + " table leaves the owner blank." }),
          citation(ownership)),
        steps.map(work => item(work)),
        linkedWork.map(link => item(link.work, "Work here affecting " +
          link.drains.map(key => gaps.drains.find(d => d.id === key).name).join(", ")))),
      h("p", { class: "role-note", text: "We name an organisation only where the report links it to that step." }));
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
    const comparisonText = sampled ? window.NADITANTRA_CITIZEN.comparison(drain.bod, limit, "drain").sentence : null;
    const previous = report.previous_owner_report;
    const roles = project && responsibility(h, gaps, drain.id, monthLabel, source);
    const related = rows.find(row => row.drain.id === project?.related);
    const linkTo = related || (project?.drains.length === 2 ?
      rows.find(row => row.project === project && row !== current) : null);
    const owner = !project?.owner ? "Drain owner unconfirmed" :
        (project.previous_owner_page ? "Owner listed in " + monthLabel(previous.report_month) + " · " : "Drain owner · ") + project.owner;
    const share = h("button", { class: "hud-btn", type: "button", text: "Share result", "aria-haspopup": "dialog",
      onclick: () => window.NADITANTRA_SHARE.open(window.NADITANTRA_CARDS.drain(drain, gaps)) });
    return h("section", { class: "progress-card", "aria-label": "Drain progress" },
      h("div", { class: "progress-head" },
        h("h2", { text: "Track restoration" }),
        h("small", { text: rows.filter(r => r.project).length + " of " + rows.length + " reviewed" })),
      select,
      roles ? h("a", { class: "web-launch", href: "responsibility.html?focus=drain:" + encodeURIComponent(drain.id) },
        h("span", { text: "Explore the 3D responsibility web" }), h("span", { text: "→", "aria-hidden": "true" })) : null,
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
        h("p", { class: "progress-owner", text: owner },
          window.NADITANTRA_AFFILIATION?.(report.agencies?.[project.owner_id])),
        !roles && project.previous_owner_page ? source(previous.source_url + "#page=" + project.previous_owner_page,
          "Owner record · " + monthLabel(previous.report_month) + " ↗") : null,
        h("div", { class: "progress-links" }, project.pages.map((page, i) =>
          source(report.source_url + "#page=" + page, (i ? "p. " : "DPCC progress · p. ") + page + " ↗"))),
        linkTo ? h("button", { type: "button", class: "linkbtn", text: (related ? "Related · " : "Shared plant · ") + linkTo.drain.name + " →",
          onclick: () => focus(linkTo.drain.id) }) : null,
        roles,
        h("p", { class: "progress-question", text: project.question })) :
        h("p", { class: "note", text: "No project update verified in this atlas yet." }),
      h("div", { class: "progress-actions" },
        h("a", { class: "hud-btn", href: "solutions.html?drain=" + encodeURIComponent(drain.id) + "#sewage-solutions", text: "Share an observation ↗" }),
        share),
      comparison);
  }

  if (typeof module !== "undefined") module.exports = { records, groups };
  else window.NADITANTRA_PROGRESS = { render, records };
})();
