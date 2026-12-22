/* Build a dated responsibility graph from the progress report alone.
   Drain samples supply identifiers and labels, never evidence of a role. */
(function () {
  "use strict";

  const roles = {
    planner: "Planning", builder: "Construction", consultant: "Proposal consultant",
    funding_request: "Funding requested from", approval_request: "Approval requested from",
    review_request: "Review requested from", observer: "Field observation",
    reporter: "Reported connection", surveyor: "Flow measurement", proposer: "Proposed by",
  };
  const states = {
    proposed: "Proposed", submitted: "Submitted", reported: "Reported", observed: "Observed",
    constrained: "Constraint", required: "Prerequisite", conditional: "Conditional",
    planned: "Planned", unresolved: "Plans differ", unknown: "Unconfirmed",
  };

  function check(condition, message) {
    if (!condition) throw Error("Responsibility data · " + message);
  }

  function evidence(report, pages) {
    check(/^\d{4}-(0[1-9]|1[012])$/.test(report?.report_month) &&
      /^https:\/\//.test(report.source_url) && report.source_title, "invalid source");
    check(Array.isArray(pages) && pages.length && pages.every(p => Number.isInteger(p) && p > 0),
      "invalid report pages");
    return { month: report.report_month, title: report.source_title, url: report.source_url, pages };
  }

  function build({ progress: report, drains }) {
    check(report?.responsibility_version === 1, "unsupported version");
    const nodes = [], edges = [];
    const index = new Map(), byDrain = new Map(), byAgency = new Map();
    function node(type, id, fields) {
      const key = type + ":" + id;
      check(typeof id === "string" && /^[a-z0-9_]+$/.test(id) && !index.has(key), "duplicate or invalid " + key);
      const item = { key, type, id, ...fields };
      index.set(key, item);
      nodes.push(item);
      return item;
    }
    function edge(from, to, kind, source) {
      check(from && to, "missing endpoint for " + kind);
      edges.push({ from: from.key, to: to.key, kind, evidence: source });
    }
    function agency(id) {
      check(byAgency.has(id), "unknown agency " + id);
      return byAgency.get(id);
    }
    for (const [id, entry] of Object.entries(report.agencies)) {
      check(entry.name && entry.short, "missing agency name " + id);
      byAgency.set(id, { agency: node("agency", id, entry), ownership: [], assignments: [] });
    }
    for (const { id, name } of drains) node("drain", id, { name, ownerState: "unconfirmed" });

    for (const p of report.projects) {
      const source = evidence(report, p.pages);
      const project = node("project", p.id, { status: p.status, evidence: source });
      check(p.drains.length && p.steps.length, "empty record " + p.id);
      const owner = p.owner_id === null ? null : agency(p.owner_id).agency;
      const historical = p.previous_owner_page != null;
      check(owner ? owner.name === p.owner : p.owner === null && !historical, "owner mismatch " + p.id);
      check(historical ? p.owner_page == null : p.pages.includes(p.owner_page), "invalid owner page " + p.id);
      const ownership = historical ? evidence(report.previous_owner_report, [p.previous_owner_page]) :
        evidence(report, [p.owner_page]);
      check(!historical || ownership.month < source.month, "invalid prior report " + p.id);
      const steps = [];
      const covered = p.drains.map(id => {
        const drain = index.get("drain:" + id);
        check(drain && !byDrain.has(id), "unknown or repeated drain " + id);
        edge(project, drain, "covers", source);
        if (owner) {
          drain.ownerState = historical ? "historical" : "listed";
          edge(owner, drain, historical ? "previously_listed_owner" : "listed_owner", ownership);
          agency(owner.id).ownership.push({ drain, evidence: ownership });
        }
        byDrain.set(id, { drain, project, owner, ownership, steps, linkedWork: [] });
        return drain;
      });

      for (const s of p.steps) {
        const proof = evidence(report, s.pages);
        check(s.label && s.summary && Object.hasOwn(states, s.state), "invalid step " + s.id);
        const step = node("step", s.id, {
          label: s.label, summary: s.summary, state: s.state, evidence: proof,
        });
        edge(project, step, "describes", proof);
        const assignments = [];
        for (const { agency: id, role } of s.roles) {
          const entry = agency(id);
          check(Object.hasOwn(roles, role) && !assignments.some(a => a.agency.id === id && a.role === role),
            "invalid role " + role);
          assignments.push({ agency: entry.agency, role });
          entry.assignments.push({ project, drains: covered, step, role });
          edge(entry.agency, step, role, proof);
        }
        steps.push({ step, assignments, requires: [] });
      }
      for (const { step_id, ...target } of p.targets || []) {
        const found = steps.find(item => item.step.id === step_id);
        check(found && !found.step.target, "invalid target " + step_id);
        found.step.target = target;
      }
    }

    check(byDrain.size === drains.length, "missing drain coverage");
    // Resolve links after every step exists. A work site is not a second owner.
    const dependencies = new Map();
    for (const p of report.projects) {
      const { project, steps } = byDrain.get(p.drains[0]);
      for (const [i, s] of p.steps.entries()) {
        const { step, requires } = steps[i];
        if (s.location) {
          const site = byDrain.get(s.location);
          check(site, "unknown location " + s.location);
          edge(step, site.drain, "located_at", step.evidence);
          site.linkedWork.push({ project, work: steps[i], drains: p.drains });
        }
        for (const id of s.requires || []) {
          const prerequisite = index.get("step:" + id);
          check(prerequisite && !requires.includes(prerequisite), "invalid prerequisite " + id);
          edge(step, prerequisite, "requires", step.evidence);
          requires.push(prerequisite);
        }
        dependencies.set(step, requires);
      }
    }
    const visiting = new Set(), done = new Set();
    function visit(step) {
      if (done.has(step)) return;
      check(!visiting.has(step), "dependency cycle at " + step.id);
      visiting.add(step);
      dependencies.get(step).forEach(visit);
      visiting.delete(step);
      done.add(step);
    }
    dependencies.forEach((_, step) => visit(step));
    return { nodes, edges, forDrain: id => byDrain.get(id), forAgency: id => byAgency.get(id) };
  }

  const api = { build, roles, states };
  if (typeof module !== "undefined") module.exports = api;
  else window.NADITANTRA_RESPONSIBILITY = api;
})();
