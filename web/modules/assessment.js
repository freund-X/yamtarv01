/* Shared by the atlas, Solutions and the zero-dependency Node tests. */
(function (root) {
  "use strict";
  const limits = Object.freeze({ bod: 3, do: 5, fc: 2500, phMin: 6.5, phMax: 8.5 });

  function oxygen(r) {
    const flag = r?.flags?.do;
    if (flag === "NIL") return "NIL";
    if (flag === "BDL" && r.do == null) return "Below detection";
    if (r?.do == null) return "Unavailable";
    const prefix = flag === "BDL" || flag === "lt" ? "<" : flag === "gt" ? ">" : "";
    return prefix + r.do + " mg/L";
  }

  function verdict(r) {
    if (!r || r.verification === "needs-review") {
      return { badge: "No verified reading", detail: "No verified sample for this period.", cls: "ph" };
    }
    const issues = [];
    const detail = [];
    const flag = r.flags?.do;
    const below = flag === "BDL" || flag === "lt";
    const nil = flag === "NIL";
    const low = nil || (r.do != null && flag !== "gt" && (below ? r.do <= limits.do : r.do < limits.do));
    if (low) issues.push(nil ? "Oxygen reported NIL" : "Low oxygen");
    detail.push("Dissolved oxygen " + oxygen(r) + (flag === "BDL" ? " (below detection limit)" : "") + " · minimum 5 mg/L");
    if (r.bod > limits.bod) issues.push("High BOD");
    detail.push("BOD " + (r.bod ?? "—") + " mg/L · maximum 3 mg/L");
    if (r.fc > limits.fc) issues.push("High bacteria");
    detail.push("Faecal coliform " + (r.fc?.toLocaleString("en-US") ?? "—") + " · maximum 2,500 MPN/100 mL");
    if (r.ph != null && (r.ph < limits.phMin || r.ph > limits.phMax)) issues.push("pH outside range");
    detail.push("pH " + (r.ph ?? "—") + " · range 6.5–8.5");
    const incomplete = [r.do, r.bod, r.fc, r.ph].some(v => v == null) || below || flag === "gt";
    const severe = nil || (low && r.do < 1) || r.bod > 3 * limits.bod;
    return {
      badge: issues.length ? issues.join(" · ") : incomplete ? "Incomplete assessment" : "Four indicators within limits",
      detail: detail.join("\n"),
      cls: severe ? "fail" : issues.length ? "rev" : incomplete ? "ph" : "ok",
    };
  }

  function sensorDate(groups) {
    const dates = groups.map(g => Date.parse(g.ts)).filter(Number.isFinite);
    return dates.length ? new Date(Math.max(...dates)).toISOString().slice(0, 10) : null;
  }

  function audit(gaps) {
    const { drains, stps, standards } = gaps;
    const failed = stps.filter(u => u.compliant === false).length;
    const rehab = stps.filter(u => u.status === "rehab").length;
    return {
      drains_total: drains.length,
      drains_no_flow: drains.filter(d => d.status === "no_flow").length,
      drains_exceeding_bod: drains.filter(d => d.status === "flowing" && d.bod > standards.drain_bod_mg_l).length,
      units: stps.length, failed, rehab,
      sampled: stps.filter(u => typeof u.compliant === "boolean").length,
    };
  }

  const api = { limits, oxygen, verdict, sensorDate, audit };
  if (typeof module !== "undefined") module.exports = api;
  else root.NADITANTRA_ASSESSMENT = api;
})(globalThis);
