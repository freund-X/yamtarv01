/* Shared destinations and citizen-facing copy. Keep the catalogue separate
   from the scientific labels so a translation can use its own word order. */
(function (root) {
  "use strict";
  const languages = {
    en: {
      health: "Explore", polluted: "Understand", progress: "Track progress", involve: "Get involved",
      below: "Within limit", above: "Above limit", missing: "No sample",
      ratio: n => n + "× limit",
      compare: (name, value, limit) => name + " · " + value + " mg/L BOD · river benchmark " + limit + " mg/L",
      result: (n, kind) => "Organic pollution measured by BOD was " + n + " times the " + kind + " limit.",
    },
  };
  const locale = root.document?.documentElement.lang || "en";
  const copy = languages[locale] || languages.en;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  function comparison(value, limit, kind = "river") {
    if (!Number.isFinite(value) || !Number.isFinite(limit) || limit <= 0) return { label: copy.missing };
    if (value <= limit) return { label: copy.below, tone: "good" };
    const ratio = Math.round(value / limit * 10) / 10;
    if (ratio <= 1) return { label: copy.above, tone: "bad" };
    const n = number.format(ratio);
    return { label: copy.ratio(n), tone: "bad", sentence: copy.result(n, kind) };
  }

  const paths = {
    health: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15m6-12v15",
    polluted: "M3 7q3-4 9 0t9 0 M3 12q3-4 9 0t9 0 M3 17q3-4 9 0t9 0",
    progress: "M4 20V10m6 10V4m6 16v-6m5 6H2 M14 7l2 2 5-5",
    involve: "M20.5 5.5a5 5 0 0 0-7 0L12 7l-1.5-1.5a5 5 0 0 0-7 7L12 21l8.5-8.5a5 5 0 0 0 0-7Z",
  };
  function mount(nav, onMode) {
    const links = { health: "index.html", polluted: "index.html#view=gaps", progress: "index.html#view=progress", involve: "solutions.html" };
    for (const [mode, path] of Object.entries(paths)) {
      const local = onMode && mode !== "involve";
      const item = document.createElement(local ? "button" : "a");
      item.dataset.mode = mode;
      item.id = "mode-" + mode;
      if (local) {
        item.type = "button";
        item.addEventListener("click", () => onMode(mode));
      } else item.href = links[mode];
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("viewBox", "0 0 24 24");
      icon.setAttribute("aria-hidden", "true");
      const glyph = document.createElementNS(icon.namespaceURI, "path");
      glyph.setAttribute("d", path);
      icon.append(glyph);
      item.append(icon, copy[mode]);
      nav.append(item);
    }
    active(onMode ? "health" : "involve");
  }
  function active(mode) {
    for (const item of document.querySelectorAll(".citizen-nav [data-mode]")) {
      if (item.dataset.mode === mode) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    }
  }
  const api = { copy, comparison, mount, active };
  if (typeof module !== "undefined") module.exports = api;
  else root.NADITANTRA_CITIZEN = api;
})(globalThis);
