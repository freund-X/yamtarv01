/* YAMTAR // Warm Editorial Solutions Cards, Focus Blueprint & Private Inbox */
(function () {
  "use strict";

  // Paste your deployed Google Apps Script Web App URL below (see docs/PRIVATE_INBOX_SETUP.md)
  // Example: "https://script.google.com/macros/s/AKfycb.../exec"
  const INBOX_ENDPOINT = "https://script.google.com/macros/s/AKfycbzwEMAzBevaPxqJ2lxIPRZirX2ngsDVJH_NyH-fYvjMLIHF5tLKL5Nxe5_rgDjnELIx/exec";

  const STORAGE_KEY = "yamtar_solution_field_notes_v1";

  function getInboxEndpoint() {
    const override = typeof window.YAMTAR_INBOX_ENDPOINT === "string" ? window.YAMTAR_INBOX_ENDPOINT : "";
    return (override || INBOX_ENDPOINT || "").trim();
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
        badge: "15 / 22 failing",
        title: "Intercept & Treat Drains",
        blurb: "Tap remaining sub-drains and stop treated STP water from re-mixing into open sewage drains.",
        facts: [
          ["Core problem", "Najafgarh & Shahdara carry over 80% of Delhi's BOD load into the 22 km stretch."],
          ["What changes it", "Dedicated interceptors and separate conveyance so treated water stays clean."],
          ["Observed baseline", "DPCC Sep 2026: 15 of 22 monitored drains still exceed 30 mg/L BOD."],
        ],
        source: { label: "DPCC Sep 2026 Drains Audit (PDF)", url: "https://dpcc.delhi.gov.in/sites/default/files/DPCC/analysis-report/analysis_report_drain_sep-2026_0001_0001.pdf" },
      },
      {
        id: "sew-stps",
        icon: "stp",
        badge: "7 / 30 failing",
        title: "Upgrade STP Compliance & Reuse",
        blurb: "Bring every plant to 10/10 BOD/TSS + disinfection norms and pipe treated water for reuse.",
        facts: [
          ["Core problem", "7 of 30 Sep 2026 STP sheets fail norms (1 under rehab); high coliform remains common."],
          ["What changes it", "Enforce 10/10 BOD/TSS & FC ≤ 230, then reuse in parks, cooling, and construction."],
          ["Observed baseline", "Verified across 21 flagship & failing STP sheets in YAMTAR's audit."],
        ],
        source: { label: "DPCC Sep 2026 STP Audit (PDF)", url: "https://dpcc.delhi.gov.in/sites/default/files/DPCC/analysis-report/stp_report_sep_2026_0001.pdf" },
      },
      {
        id: "sew-eflow",
        icon: "flow",
        badge: "-79% BOD in monsoon",
        title: "Restore Environmental Flow",
        blurb: "Release sustained dilution flow below Wazirabad so aquatic oxygen can actually recover.",
        facts: [
          ["Core problem", "Wazirabad Barrage impounds nearly all fresh upstream water for drinking supply."],
          ["What changes it", "Minimum e-flow releases paired with demand reduction through treated reuse."],
          ["Observed proof", "Monsoon flow alone cuts Okhla BOD from 48 to 10 mg/L (Dry Jun vs. Sep 2026)."],
        ],
        source: { label: "CSE Yamuna Agenda Report", url: "https://www.cseindia.org/content/downloadreports/12691" },
      },
      {
        id: "sew-telemetry",
        icon: "sensor",
        badge: "0 / 7 in Delhi",
        title: "Publish Live Delhi Telemetry",
        blurb: "Open DPCC OLMS river/drain probes and DJB STP OCEMS feeds for hourly public tracking.",
        facts: [
          ["Core problem", "Zero public live sensors appear inside Delhi; citizens wait months for scanned PDFs."],
          ["What changes it", "Stream hourly river, drain, and STP outlet telemetry openly like CPCB RTWQMS."],
          ["Observed baseline", "CPCB publishes 7 basin sensors outside Delhi; DPCC/DJB remain login-gated."],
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
          ["Safety benefit", "Eliminates mid-span vehicle halts and pedestrian weaving in fast traffic."],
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
    kind: "idea",
    submitting: false,
    notes: loadNotes(),
  };

  function loadNotes() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveNotes() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(st.notes)); } catch (_) {}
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
      cta.textContent = isAct ? "Hide details ↑" : "Inspect details →";

      btn.append(top, h2, p, cta);
      btn.addEventListener("click", () => {
        st.selectedCard[track] = isAct ? null : item.id;
        renderGrid(track);
        if (st.selectedCard[track]) {
          bp.scrollIntoView({ behavior: "smooth", block: "nearest" });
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
    noteJump.textContent = "+ Share idea / note on this";
    noteJump.addEventListener("click", () => {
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
    base.forEach((t) => {
      const o = document.createElement("option");
      o.value = t;
      o.textContent = t;
      sel.appendChild(o);
    });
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
    form.scrollIntoView({ behavior: "smooth", block: "nearest" });
    const ta = $("#disc-body");
    if (ta) ta.focus();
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
      ? "Sent privately to the YAMTAR team · Never shown to other visitors."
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
      emp.textContent = st.track === "ritual"
        ? "No submissions from this device yet. Click '+ Share Idea / Note' to privately share a design idea, bridge location, or blocker — no sign-in required."
        : "No submissions from this device yet. Click '+ Share Idea / Note' to privately share a solution idea, drain/STP observation, or blocker — no sign-in required.";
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
      const contactNote = n.has_contact ? " · Contact shared privately" : "";
      who.textContent = (n.author || "Anonymous") + " · " + formatDate(n.created_at) + contactNote;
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

  async function postToInbox(endpoint, payload) {
    // Use text/plain so Apps Script receives JSON without triggering a blocked CORS preflight.
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "follow",
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    try {
      const data = await res.json();
      if (data && data.ok === false) throw new Error(data.error || "Rejected");
    } catch (err) {
      if (err && err.message && err.message !== "Unexpected end of JSON input") {
        // Ignore non-JSON opaque/HTML edge cases only if SyntaxError; rethrow explicit ok:false
        if (!(err instanceof SyntaxError)) throw err;
      }
    }
  }

  function wire() {
    initTooltips();
    document.querySelectorAll(".ed-pill-switch button").forEach((b) => {
      b.addEventListener("click", () => setTrack(b.dataset.track, true));
    });
    document.querySelectorAll("[data-jump-track]").forEach((b) => {
      b.addEventListener("click", () => {
        setTrack(b.dataset.jumpTrack, true);
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
    document.querySelectorAll(".ed-kind-row button").forEach((b) => {
      b.addEventListener("click", () => {
        st.kind = b.dataset.kind;
        document.querySelectorAll(".ed-kind-row button").forEach((x) => x.classList.toggle("active", x === b));
      });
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
      if (!body) return;

      const hp = ($("#disc-hp") && $("#disc-hp").value || "").trim();
      if (hp) {
        $("#disc-body").value = "";
        $("#disc-form").hidden = true;
        showStatus("ok", "Thank you — your submission has been received.");
        return;
      }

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
        topic,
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
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Sending...";
      }

      let delivery = "local";
      let statusTone = "warn";
      let statusMsg = "Saved locally in this browser (preview mode). Connect your Google Apps Script URL in web/modules/solutions.js to receive submissions privately in Google Sheets.";

      if (endpoint) {
        try {
          await postToInbox(endpoint, payload);
          delivery = "sent";
          statusTone = "ok";
          statusMsg = "Sent privately to the YAMTAR team. Thank you for contributing — shortlisted ideas may be shared with relevant government bodies or NGO projects.";
        } catch (_) {
          delivery = "local";
          statusTone = "err";
          statusMsg = "Could not reach the private inbox right now — your note was saved locally on this device so nothing was lost. You can export your copy or try again shortly.";
        }
      }

      // Store a sanitized receipt locally (never persist private contact info in browser localStorage)
      st.notes.unshift({
        id,
        track: st.track,
        kind: st.kind,
        topic,
        author: author || "Anonymous",
        has_contact: Boolean(contact),
        body,
        ref,
        delivery,
        created_at: createdAt,
      });
      saveNotes();

      $("#disc-body").value = "";
      $("#disc-ref").value = "";
      if ($("#disc-contact")) $("#disc-contact").value = "";
      $("#disc-form").hidden = true;
      st.submitting = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Send Privately";
      }
      renderNotes();
      showStatus(statusTone, statusMsg);
    });

    $("#disc-export").addEventListener("click", () => {
      if (!st.notes.length) return;
      const blob = new Blob([JSON.stringify(st.notes, null, 2)], { type: "application/json;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "yamtar-field-notes.json";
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
})();
