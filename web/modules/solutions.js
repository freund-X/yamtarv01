/* Naditantra // Warm Editorial Solutions Cards, Focus Blueprint & Private Inbox */
(function () {
  "use strict";

  // Paste your deployed Google Apps Script Web App URL below (see docs/PRIVATE_INBOX_SETUP.md)
  // Example: "https://script.google.com/macros/s/AKfycb.../exec"
  const INBOX_ENDPOINT = "https://script.google.com/macros/s/AKfycbzwEMAzBevaPxqJ2lxIPRZirX2ngsDVJH_NyH-fYvjMLIHF5tLKL5Nxe5_rgDjnELIx/exec";

  const STORAGE_KEY = "naditantra_solution_field_notes_v1";
  // Keep existing device-only receipts readable until the next successful save.
  const LEGACY_STORAGE_KEYS = ["jalantir_solution_field_notes_v1", "yamtar_solution_field_notes_v1"];

  function getInboxEndpoint() {
    const override = window.NADITANTRA_INBOX_ENDPOINT ?? window.JALANTIR_INBOX_ENDPOINT ?? window.YAMTAR_INBOX_ENDPOINT;
    return (typeof override === "string" && override ? override : INBOX_ENDPOINT).trim();
  }

  const ICONS = {
    drain: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h10a4 4 0 0 1 4 4v2"/><path d="M4 12h8a2 2 0 0 1 2 2v4"/><circle cx="18" cy="18" r="2"/></svg>',
    stp: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="10" width="18" height="10" rx="2"/><path d="M7 10V6a5 5 0 0 1 10 0v4"/><path d="M8 15h8"/></svg>',
    flow: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8c2.5-2 5.5-2 8 0s5.5 2 8 0"/><path d="M3 13c2.5-2 5.5-2 8 0s5.5 2 8 0"/><path d="M3 18c2.5-2 5.5-2 8 0s5.5 2 8 0"/></svg>',
    sensor: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2.5"/><path d="M8.5 8.5a5 5 0 0 0 0 7"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M5.5 5.5a9.5 9.5 0 0 0 0 13"/><path d="M18.5 5.5a9.5 9.5 0 0 1 0 13"/></svg>',
    arch: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V11a8 8 0 0 1 16 0v8"/><path d="M8 19v-6a4 4 0 0 1 8 0v6"/><path d="M2 19h20"/></svg>',
    shrine: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 6H5l7-6z"/><path d="M7 9v10M17 9v10M4 19h16"/><circle cx="12" cy="14" r="1.5"/></svg>',
    chute: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h6l8 10h4"/><path d="M3 10h4l8 10h6"/></svg>',
    van: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="14" height="9" rx="2"/><path d="M16 10h4l2 3v3h-6"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
  };

  const CARDS = {
    sewage: [
      {
        id: "sew-drains",
        icon: "drain",
        badge: "Drain audit",
        title: "Catch sewage before it reaches the river",
        blurb: "Connect smaller drains to treatment plants and keep treated water separate from raw sewage.",
        facts: [
          ["Core problem", "Najafgarh & Shahdara carry over 80% of Delhi's BOD load into the 22 km stretch."],
          ["What changes it", "Dedicated interceptors and separate conveyance so treated water stays clean."],
          ["Observed baseline", "See the dated drain audit for individual samples and no-flow observations."],
        ],
        source: { label: "DPCC Sep 2026 Drains Audit (PDF)", url: "https://dpcc.delhi.gov.in/sites/default/files/DPCC/analysis-report/analysis_report_drain_sep-2026_0001_0001.pdf" },
      },
      {
        id: "sew-stps",
        icon: "stp",
        badge: "Treatment audit",
        title: "Improve treatment and reuse water",
        blurb: "Upgrade plants that fail water tests and reuse treated water in parks, cooling systems and construction.",
        facts: [
          ["Core problem", "Review each treatment unit separately. A single report page can list several units."],
          ["What changes it", "Enforce 10/10 BOD/TSS & FC ≤ 230 MPN/100 mL, then reuse in parks, cooling, and construction."],
          ["Observed baseline", "The atlas covers a subset of the treatment units in the report."],
        ],
        source: { label: "DPCC Sep 2026 STP Audit (PDF)", url: "https://dpcc.delhi.gov.in/sites/default/files/DPCC/analysis-report/stp_report_sep_2026_0001.pdf" },
      },
      {
        id: "sew-eflow",
        icon: "flow",
        badge: "Seasonal comparison",
        title: "Keep more water flowing",
        blurb: "Explore how regular releases of fresh water below Wazirabad could support river life.",
        facts: [
          ["Core problem", "Wazirabad Barrage impounds nearly all fresh upstream water for drinking supply."],
          ["What changes it", "Minimum e-flow releases paired with demand reduction through treated reuse."],
          ["Measured change", "Okhla BOD fell from 48 mg/L in June to 10 mg/L in September 2026. These samples alone cannot isolate the effect of flow."],
        ],
        source: { label: "Compare June and September lab reports", url: "index.html#view=season" },
      },
      {
        id: "sew-telemetry",
        icon: "sensor",
        badge: "Sensor coverage",
        title: "Make monitoring data public",
        blurb: "Publish hourly sensor readings from the river, drains and treatment plants so people can spot changes sooner.",
        facts: [
          ["Core problem", "Naditantra relies on monthly laboratory reports for the Delhi stretch."],
          ["What changes it", "Stream hourly river, drain, and STP outlet telemetry openly like CPCB RTWQMS."],
          ["Observed baseline", "Basin sensor snapshots in the atlas have separate observation dates."],
        ],
        source: { label: "CPCB RTWQMS Public Portal", url: "https://rtwqmsdb1.cpcb.gov.in/" },
      },
    ],
    ritual: [
      {
        id: "rit-jalpravah",
        icon: "arch",
        badge: "Primary concept",
        title: "Jal-Pravah Pavilion",
        blurb: "Solar drive-thru flowing-water lay-by 200–500 m before bridge ramps, paired with bridge fencing.",
        facts: [
          ["Where it sits", "Safe pull-off lay-by 200–500 m ahead of major bridge approaches — never mid-span."],
          ["How it feels", "Waist-high closed-loop flowing water under a sacred arch carries offerings into a hidden basket."],
          ["Plastic separation", "Built-in unwrapping shelf & dedicated polythene bin right beside the water channel."],
        ],
        source: null,
      },
      {
        id: "rit-panchtatva",
        icon: "shrine",
        badge: "Temples & RWAs",
        title: "Panch-Tatva Shrines",
        blurb: "Elemental sorting kiosks with temple chimes placed right inside temples and residential societies.",
        facts: [
          ["Where it sits", "Neighbourhood temples, park gates, and RWA entrances before items reach bridges."],
          ["How it feels", "Dignified temple iconography and brass chimes remove the 'municipal dustbin' stigma."],
          ["What it sorts", "Cleanly separates flowers, natural clay, textiles, and plastic/glass frames at source."],
        ],
        source: null,
      },
      {
        id: "rit-aqueduct",
        icon: "chute",
        badge: "Tight bridges",
        title: "Sacred Aqueducts",
        blurb: "Compact water-flushed chutes for space-constrained bridge approaches where lay-bys don't fit.",
        facts: [
          ["Where it sits", "Bridge entry aprons with limited road width (e.g., dense central-Delhi approaches)."],
          ["How it works", "Gentle recirculated water flush moves offerings into concealed municipal collection tanks."],
          ["Proposed benefit", "Test whether this reduces mid-span stops and pedestrian crossings."],
        ],
        source: null,
      },
      {
        id: "rit-raths",
        icon: "van",
        badge: "Festival surges",
        title: "Nirmalya Raths",
        blurb: "Mobile electric immersion vans visiting colonies during Navratri, Ganeshotsav, Durga Puja & Chhath.",
        facts: [
          ["When it runs", "Scheduled neighbourhood loops and peak Sep–Nov festival immersion windows."],
          ["How it works", "On-board lined immersion tank and segregated floral/clay bins bring Visarjan to the doorstep."],
          ["River benefit", "Intercepts PoP, heavy-metal paint, and polythene surges before crowds reach ghats."],
        ],
        source: null,
      },
    ],
  };

  const KIND_META = {
    observation: { label: "Observation", cls: "idea" },
    idea: { label: "Solution idea", cls: "idea" },
    blocker: { label: "Blocker", cls: "blocker" },
    tried: { label: "Already tried", cls: "tried" },
    works: { label: "Why it works", cls: "works" },
  };

  const TERM_TIPS = {
    BOD: "Biochemical Oxygen Demand — measures organic sewage load; higher means less oxygen in the river.",
    TSS: "Total Suspended Solids — visible solid particles carried in wastewater.",
    STP: "Sewage Treatment Plant — cleans household wastewater before it enters drains or the river.",
    "e-flow": "Environmental flow — minimum fresh river water needed to sustain dilution and aquatic life.",
    OLMS: "Online Monitoring System — DPCC's automated river and drain water-quality probes.",
    OCEMS: "Online Continuous Effluent Monitoring System — automated outlet sensors at treatment plants.",
    RTWQMS: "Real-Time Water Quality Monitoring System — CPCB's public network of live river sensors.",
    FC: "Faecal Coliform — indicator bacteria measuring untreated sewage contamination.",
  };
  const TERM_RE = /\b(RTWQMS|OCEMS|OLMS|e-flow|BOD|TSS|STP|FC)\b/g;

  function appendWithTerms(el, text) {
    const str = String(text || "");
    let last = 0;
    TERM_RE.lastIndex = 0;
    let m;
    while ((m = TERM_RE.exec(str)) !== null) {
      if (m.index > last) el.appendChild(document.createTextNode(str.slice(last, m.index)));
      const term = m[0];
      const tip = TERM_TIPS[term];
      if (tip) {
        const ab = document.createElement("abbr");
        ab.className = "ed-term";
        ab.tabIndex = 0;
        ab.dataset.tip = tip;
        ab.textContent = term;
        el.appendChild(ab);
      } else {
        el.appendChild(document.createTextNode(term));
      }
      last = m.index + term.length;
    }
    if (last < str.length) el.appendChild(document.createTextNode(str.slice(last)));
  }

  function initTooltips() {
    const tipEl = document.createElement("div");
    tipEl.className = "ed-tooltip";
    tipEl.setAttribute("role", "tooltip");
    document.body.appendChild(tipEl);
    let activeTarget = null;

    function hide() {
      activeTarget = null;
      tipEl.classList.remove("show");
    }

    function show(target) {
      const text = target && target.dataset && target.dataset.tip;
      if (!text) return;
      activeTarget = target;
      tipEl.textContent = text;
      tipEl.classList.add("show");
      const r = target.getBoundingClientRect();
      const tw = tipEl.offsetWidth;
      const th = tipEl.offsetHeight;
      const pad = 12;
      let left = r.left + r.width / 2 - tw / 2;
      left = Math.max(pad, Math.min(window.innerWidth - tw - pad, left));
      let top = r.top - th - 9;
      if (top < pad) top = r.bottom + 9;
      tipEl.style.left = Math.round(left) + "px";
      tipEl.style.top = Math.round(top) + "px";
    }

    document.addEventListener("mouseover", (e) => {
      const t = e.target && e.target.closest ? e.target.closest(".ed-term[data-tip]") : null;
      if (t) show(t);
    });
    document.addEventListener("mouseout", (e) => {
      if (!activeTarget) return;
      const t = e.target && e.target.closest ? e.target.closest(".ed-term[data-tip]") : null;
      if (t && t === activeTarget) hide();
    });
    document.addEventListener("focusin", (e) => {
      const t = e.target && e.target.closest ? e.target.closest(".ed-term[data-tip]") : null;
      if (t) show(t);
    });
    document.addEventListener("focusout", () => hide());
    document.addEventListener("click", (e) => {
      const t = e.target && e.target.closest ? e.target.closest(".ed-term[data-tip]") : null;
      if (t) {
        e.stopPropagation();
        if (activeTarget === t) hide();
        else show(t);
      } else if (activeTarget) {
        hide();
      }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
    window.addEventListener("scroll", hide, { passive: true });
  }

  const $ = (s) => document.querySelector(s);
  const st = {
    track: "sewage",
    selectedCard: { sewage: null, ritual: null },
    kind: "observation",
    submitting: false,
    notes: loadNotes(),
    drains: [],
  };

  function loadNotes() {
    try {
      let raw = localStorage.getItem(STORAGE_KEY);
      for (const key of LEGACY_STORAGE_KEYS) raw ??= localStorage.getItem(key);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveNotes() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(st.notes));
      for (const key of LEGACY_STORAGE_KEYS) localStorage.removeItem(key);
      return true;
    } catch (_) { return false; }
  }

  function renderGrid(track) {
    const grid = $("#grid-" + track);
    const bp = $("#bp-" + track);
    if (!grid || !bp) return;
    grid.replaceChildren();
    const list = CARDS[track] || [];
    const activeId = st.selectedCard[track];
    const cls = track === "ritual" ? "rit" : "sew";

    list.forEach((item) => {
      const isAct = activeId === item.id;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ed-card " + cls + (isAct ? " active" : "");
      btn.setAttribute("aria-expanded", String(isAct));

      const top = document.createElement("div");
      top.className = "ed-card-top";
      const ico = document.createElement("span");
      ico.className = "ed-ico " + cls;
      ico.innerHTML = ICONS[item.icon] || "";
      const badge = document.createElement("span");
      badge.className = "ed-badge";
      badge.textContent = item.badge;
      top.append(ico, badge);

      const h2 = document.createElement("h2");
      h2.textContent = item.title;
      const p = document.createElement("p");
      p.textContent = item.blurb;
      const cta = document.createElement("span");
      cta.className = "ed-card-cta";
      cta.textContent = isAct ? "Hide details ↑" : "How it works →";

      btn.append(top, h2, p, cta);
      btn.addEventListener("click", () => {
        st.selectedCard[track] = isAct ? null : item.id;
        renderGrid(track);
        if (st.selectedCard[track]) {
          bp.tabIndex = -1;
          bp.focus({ preventScroll: true });
          bp.scrollIntoView({ block: "start" });
        }
      });
      grid.appendChild(btn);
    });

    const chosen = list.find((x) => x.id === activeId);
    if (!chosen) {
      bp.hidden = true;
      bp.replaceChildren();
      return;
    }

    bp.hidden = false;
    bp.replaceChildren();

    const head = document.createElement("div");
    head.className = "ed-bp-head";
    const left = document.createElement("div");
    const kick = document.createElement("span");
    kick.className = "ed-kicker " + cls;
    kick.style.marginBottom = "4px";
    kick.textContent = chosen.badge;
    const h3 = document.createElement("h3");
    h3.textContent = chosen.title;
    left.append(kick, h3);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "ed-bp-close";
    closeBtn.textContent = "Close ✕";
    closeBtn.addEventListener("click", () => {
      st.selectedCard[track] = null;
      renderGrid(track);
      grid.children[list.indexOf(chosen)]?.focus();
    });
    head.append(left, closeBtn);

    const cols = document.createElement("div");
    cols.className = "ed-bp-cols";
    chosen.facts.forEach(([lbl, txt]) => {
      const box = document.createElement("div");
      box.className = "ed-bp-fact";
      const sm = document.createElement("small");
      sm.textContent = lbl;
      const fp = document.createElement("p");
      if (track === "sewage") appendWithTerms(fp, txt);
      else fp.textContent = txt;
      box.append(sm, fp);
      cols.appendChild(box);
    });

    const foot = document.createElement("div");
    foot.className = "ed-bp-foot";
    if (chosen.source) {
      const a = document.createElement("a");
      a.href = chosen.source.url;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = "Source: " + chosen.source.label + " ↗";
      foot.appendChild(a);
    } else {
      const sp = document.createElement("span");
      sp.textContent = "Proposed civic-design concept — open for field feedback below.";
      foot.appendChild(sp);
    }
    const noteJump = document.createElement("button");
    noteJump.type = "button";
    noteJump.className = "ed-bp-close";
    noteJump.textContent = "Share an idea about this";
    noteJump.addEventListener("click", () => {
      chooseKind("idea");
      openNoteForm(chosen.title);
    });
    foot.appendChild(noteJump);

    bp.append(head, cols, foot);
  }

  function syncTopics() {
    const sel = $("#disc-topic");
    if (!sel) return;
    sel.replaceChildren();
    const base = st.track === "ritual"
      ? ["General · Visarjan & Bridges", "Why Current Drop Boxes Fail", "Closing the Circular Loop", ...CARDS.ritual.map((c) => c.title)]
      : ["General · Sewage & Flow", ...CARDS.sewage.map((c) => c.title)];
    if (st.track === "sewage") base.push(...st.drains.map(d => d.name));
    base.forEach((t) => {
      const o = document.createElement("option");
      o.value = t;
      o.textContent = t;
      sel.appendChild(o);
    });
  }

  function chooseKind(kind) {
    st.kind = kind;
    for (const button of document.querySelectorAll("[data-kind]")) {
      button.classList.toggle("active", button.dataset.kind === kind);
      button.setAttribute("aria-pressed", String(button.dataset.kind === kind));
    }
    const prompts = {
      observation: ["What did you see, where and when?", "For example, I saw water flowing near the footbridge on Sunday morning."],
      idea: ["What would you change?", "Tell us what might work here and who could help."],
      blocker: ["What is getting in the way?", "Describe the obstacle and what could help resolve it."],
      tried: ["What did you try?", "Where did you try it, and what happened?"],
      works: ["What worked here?", "Describe what improved and how you could tell."],
    };
    const [label, hint] = prompts[kind];
    $("#disc-prompt").textContent = label;
    $("#disc-body").placeholder = hint;
  }

  function openNoteForm(preselectTopic) {
    const form = $("#disc-form");
    if (!form) return;
    form.hidden = false;
    if (preselectTopic) {
      const sel = $("#disc-topic");
      if (sel) {
        const match = [...sel.options].find((o) => o.value === preselectTopic);
        if (match) sel.value = preselectTopic;
      }
    }
    form.focus({ preventScroll: true });
    form.scrollIntoView({ block: "start" });
  }

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    } catch (_) {
      return "";
    }
  }

  function showStatus(tone, text) {
    const el = $("#disc-status");
    if (!el) return;
    if (!text) {
      el.hidden = true;
      el.textContent = "";
      el.className = "ed-status";
      return;
    }
    el.hidden = false;
    el.className = "ed-status " + (tone || "ok");
    el.textContent = text;
  }

  function syncHint() {
    const hint = $("#disc-hint");
    if (!hint) return;
    hint.textContent = getInboxEndpoint()
      ? "Delivery is confirmed when the team’s inbox returns your reference."
      : "Preview mode (Apps Script URL not connected yet) — saves locally on this device until connected.";
  }

  function renderNotes() {
    const root = $("#disc-list");
    const expBtn = $("#disc-export");
    if (expBtn) expBtn.hidden = st.notes.length === 0;
    if (!root) return;
    root.replaceChildren();

    const list = st.notes.filter((n) => n.track === st.track);
    if (!list.length) {
      const emp = document.createElement("div");
      emp.className = "ed-empty";
      emp.textContent = "Your private copies will appear here on this device.";
      root.appendChild(emp);
      return;
    }

    const cap = document.createElement("div");
    cap.className = "ed-notes-cap";
    cap.textContent = "Your submissions from this device (private — other visitors cannot see these)";
    root.appendChild(cap);

    list.forEach((n) => {
      const km = KIND_META[n.kind] || KIND_META.idea;
      const card = document.createElement("article");
      card.className = "ed-note";

      const top = document.createElement("div");
      top.className = "ed-note-top";
      const tags = document.createElement("div");
      tags.className = "ed-note-tags";
      const t1 = document.createElement("span");
      t1.className = "ed-ntag " + km.cls;
      t1.textContent = km.label;
      const t2 = document.createElement("span");
      t2.className = "ed-ntag topic";
      t2.textContent = n.topic || "General";
      const t3 = document.createElement("span");
      const isSent = n.delivery === "sent";
      t3.className = "ed-ntag " + (isSent ? "sent" : "local");
      t3.textContent = isSent ? "Sent privately" : "Saved locally";
      tags.append(t1, t2, t3);

      const del = document.createElement("button");
      del.type = "button";
      del.className = "ed-del";
      del.textContent = "Clear from device";
      del.addEventListener("click", () => {
        st.notes = st.notes.filter((x) => x.id !== n.id);
        saveNotes();
        renderNotes();
      });
      top.append(tags, del);

      const p = document.createElement("p");
      p.textContent = n.body;

      const foot = document.createElement("div");
      foot.className = "ed-note-foot";
      const who = document.createElement("span");
      const contactNote = isSent && n.has_contact ? " · Contact shared privately" : "";
      who.textContent = (n.author || "Anonymous") + " · " + formatDate(n.created_at) + contactNote + (isSent ? " · " + n.id : "");
      foot.appendChild(who);
      if (n.ref && /^https?:\/\//i.test(n.ref)) {
        const a = document.createElement("a");
        a.href = n.ref;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = "Reference ↗";
        foot.appendChild(a);
      }

      card.append(top, p, foot);
      root.appendChild(card);
    });
  }

  function setTrack(track, updateHash = true) {
    st.track = track === "ritual" ? "ritual" : "sewage";
    document.querySelectorAll(".ed-pill-switch button").forEach((b) => {
      b.setAttribute("aria-selected", String(b.dataset.track === st.track));
    });
    $("#panel-sewage").hidden = st.track !== "sewage";
    $("#panel-ritual").hidden = st.track !== "ritual";
    $("#disc-heading").textContent = st.track === "ritual"
      ? "Share an Idea or Field Note · Visarjan & Bridges"
      : "Share an Idea or Field Note · Sewage & Flow";
    $("#disc-form").hidden = true;
    showStatus("", "");
    renderGrid(st.track);
    syncTopics();
    syncHint();
    renderNotes();
    if (updateHash) {
      try {
        history.replaceState(null, "", "#" + (st.track === "ritual" ? "ritual-solutions" : "sewage-solutions"));
      } catch (_) {}
    }
  }

  async function loadAudit() {
    try {
      const response = await fetch("data/gaps.json");
      if (!response.ok) throw new Error("Missing audit");
      const data = await response.json();
      const a = window.NADITANTRA_ASSESSMENT.audit(data);
      const failures = a.failed + " / " + a.sampled;
      const drains = a.drains_exceeding_bod + " / " + a.drains_total;
      $("#audit-drains").textContent = drains;
      $("#audit-units").textContent = failures;
      $("#audit-rehab").textContent = a.rehab;
      const date = new Date(data.sampling_date + "T00:00:00Z").toLocaleDateString("en-GB",
        { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
      $("#audit-caption").textContent = "DPCC · " + date + " · " + a.drains_no_flow +
        " drains had no flow. " + a.units +
        " selected treatment units. The failure count excludes unsampled units.";
      const [drainCard, unitCard] = CARDS.sewage;
      drainCard.badge = drains + " above limit";
      drainCard.facts[2][1] = drains + " drains above the BOD limit on " + data.sampling_date +
        ". No flow recorded at " + a.drains_no_flow + " drains.";
      unitCard.badge = failures + " failed";
      unitCard.facts[2][1] = a.failed + " of " + a.sampled + " sampled units failed. " +
        a.rehab + " under rehabilitation were not sampled.";
      st.drains = data.drains;
      if (st.track !== "sewage") return;
      renderGrid("sewage");
      const previous = $("#disc-topic").value;
      syncTopics();
      $("#disc-topic").value = previous;
      const id = new URLSearchParams(location.search).get("drain");
      const drain = st.drains.find(d => d.id === id);
      if (drain) {
        for (const link of document.querySelectorAll(".ed-back, .ed-footer a, #mode-progress")) {
          link.hash = "drain=" + encodeURIComponent(drain.id);
        }
        if ($("#disc-form").hidden) openNoteForm(drain.name);
      }
    } catch {
      $("#audit-caption").textContent = "Audit unavailable. The project concepts below remain available.";
    }
  }

  function wire() {
    window.NADITANTRA_CITIZEN.mount($(".citizen-nav"));
    chooseKind(st.kind);
    for (const button of document.querySelectorAll("[data-contribute]")) {
      button.addEventListener("click", () => {
        chooseKind(button.dataset.contribute);
        showStatus("", "");
        openNoteForm();
      });
    }
    initTooltips();
    document.querySelectorAll(".ed-pill-switch button").forEach((b) => {
      b.addEventListener("click", () => setTrack(b.dataset.track, true));
    });
    document.querySelectorAll("[data-kind]").forEach(b => {
      b.addEventListener("click", () => chooseKind(b.dataset.kind));
    });

    $("#disc-toggle-form").addEventListener("click", () => {
      const f = $("#disc-form");
      if (f.hidden) {
        showStatus("", "");
        openNoteForm();
      } else {
        f.hidden = true;
      }
    });
    $("#disc-cancel").addEventListener("click", () => { $("#disc-form").hidden = true; });

    $("#disc-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (st.submitting) return;
      const body = ($("#disc-body").value || "").trim();
      if (!body) {
        $("#disc-body").focus();
        showStatus("err", "Add a short note before sending.");
        return;
      }

      const hp = ($("#disc-hp") && $("#disc-hp").value || "").trim();
      if (hp) return;

      const author = ($("#disc-author").value || "").trim();
      const contact = ($("#disc-contact") && $("#disc-contact").value || "").trim();
      const topic = ($("#disc-topic").value || "").trim();
      const refRaw = ($("#disc-ref").value || "").trim();
      const ref = /^https?:\/\//i.test(refRaw) ? refRaw : "";
      const id = "sub-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6);
      const createdAt = new Date().toISOString();

      const payload = {
        id,
        track: st.track,
        kind: st.kind,
        // Older receivers classify unknown kinds as ideas. Preserve the intent in the topic too.
        topic: st.kind === "observation" ? "Observation · " + topic : topic,
        author: author || "Anonymous",
        contact,
        body,
        ref,
        page_url: location.href,
        website: "",
      };

      const endpoint = getInboxEndpoint();
      const submitBtn = $("#disc-submit");
      st.submitting = true;
      const fields = $("#disc-form").querySelectorAll("input, textarea, select, button");
      fields.forEach(field => { field.disabled = true; });
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Sending...";
      }

      let delivery = "local";
      let statusTone = "warn";
      let statusMsg = "Preview mode. A local copy was saved without the contact field.";

      if (endpoint) {
        try {
          await window.NADITANTRA_INBOX.postToInbox(endpoint, payload);
          delivery = "sent";
          statusTone = "ok";
          statusMsg = "Delivery confirmed. Your reference is " + id + ".";
        } catch (_) {
          delivery = "local";
          statusTone = "err";
          statusMsg = "Delivery unconfirmed. A copy without the contact field was saved on this device.";
        }
      }

      // Store a sanitized receipt locally (never persist private contact info in browser localStorage)
      st.notes.unshift({
        id,
        track: payload.track,
        kind: payload.kind,
        topic,
        author: payload.author,
        has_contact: Boolean(contact),
        body,
        ref,
        delivery,
        created_at: createdAt,
      });
      const saved = saveNotes();
      if (!saved) {
        st.notes.shift();
        statusMsg = delivery === "sent" ? statusMsg + " No local copy was saved." :
          "Delivery unconfirmed and browser storage unavailable. Copy your note before leaving.";
      }
      if (saved || delivery === "sent") {
        $("#disc-body").value = "";
        $("#disc-ref").value = "";
        $("#disc-contact").value = "";
        $(".optional-fields").open = false;
        $("#disc-form").hidden = true;
      }
      st.submitting = false;
      fields.forEach(field => { field.disabled = false; });
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Send Privately";
      }
      renderNotes();
      showStatus(statusTone, statusMsg);
      $("#disc-status").scrollIntoView({ block: "center" });
    });

    $("#disc-export").addEventListener("click", () => {
      if (!st.notes.length) return;
      const blob = new Blob([JSON.stringify(st.notes, null, 2)], { type: "application/json;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "naditantra-field-notes.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });

    const initHash = (location.hash || "").toLowerCase();
    setTrack(initHash.includes("ritual") ? "ritual" : "sewage", false);
    window.addEventListener("hashchange", () => {
      const h = (location.hash || "").toLowerCase();
      if (h.includes("ritual")) setTrack("ritual", false);
      else if (h.includes("sewage")) setTrack("sewage", false);
    });
  }

  wire();
  loadAudit();
})();
