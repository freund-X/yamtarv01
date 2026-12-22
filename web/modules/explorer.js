(async function () {
  "use strict";
  const $ = selector => document.querySelector(selector);
  // Old bookmarked pages may be cached separately for each query string.
  if (!$("#network-size")) {
    if (performance.getEntriesByType("navigation")[0]?.type !== "reload") location.reload();
    else $("#subtitle").textContent = "The page is out of date. Refresh to load the latest version.";
    return;
  }
  window.NADITANTRA_CITIZEN.mount($(".citizen-nav"));
  window.NADITANTRA_CITIZEN.active("progress");
  const api = window.NADITANTRA_RESPONSIBILITY;
  const types = { drain: "Drain", agency: "Organisation", project: "Project record", step: "Step" };
  const names = { drain: "Drains", agency: "Organisations", project: "Project records", step: "Steps" };
  const title = n => n.name || n.label || n.status;
  const month = value => new Date(value+"-01T00:00:00Z").toLocaleDateString("en-GB",
    {month:"short", year:"numeric", timeZone:"UTC"});

  function el(tag, text, cls) {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    if (cls) item.className = cls;
    return item;
  }

  let data, graph;
  try {
    const response = await fetch("data/gaps.json?v=affiliations", {cache:"no-cache"});
    if (!response.ok) throw Error(response.statusText);
    data = await response.json();
    graph = api.build(data);
  } catch (error) {
    $("#subtitle").textContent = "The responsibility records couldn’t load. Refresh the page or return to the map.";
    console.error(error);
    return;
  }
  const projects = new Map(data.progress.projects.map(p => [p.id,p]));
  const nodes = new Map(graph.nodes.map(n => [n.key,n]));
  const group = type => graph.nodes.filter(n => n.type === type).sort((a,b) => title(a).localeCompare(title(b)));
  const place = new Map();
  for (const p of projects.values()) {
    const where = p.drains.map(id => nodes.get("drain:"+id).name).join(", ");
    place.set("project:"+p.id,where);
    for (const step of p.steps) place.set("step:"+step.id,where);
  }
  const contextualTitle = n => place.has(n.key) ? title(n)+" · "+place.get(n.key) : title(n);
  const relation = {
    covers: ["Covers", "Project record"], describes: ["Includes", "Part of"],
    requires: ["Needs first", "Needed for"], located_at: ["Work site", "Work here"],
    listed_owner: ["Listed owner of", "Listed owner"],
    previously_listed_owner: ["Previously listed owner of", "Previously listed owner"],
  };
  function links(key) {
    const entries = new Map();
    for (const e of graph.edges) {
      if (e.from !== key && e.to !== key) continue;
      const out = e.from === key;
      const other = out ? e.to : e.from;
      const label = relation[e.kind]?.[out ? 0 : 1] ||
        (out && e.kind === "review_request" ? "Asked to review" :
          out && e.kind === "proposer" ? "Proposed" : api.roles[e.kind]);
      if (!entries.has(other)) entries.set(other, {node:nodes.get(other), labels:[], proof:e.evidence});
      entries.get(other).labels.push(label);
    }
    return [...entries.values()];
  }
  function roleLabel(item) {
    const labels = item.labels;
    if (labels.includes(api.roles.funding_request) && labels.includes(api.roles.approval_request)) {
      return item.node.type==="agency" ? "Approval and funding requested from" : "Asked to approve and fund";
    }
    return labels.join(" · ");
  }
  function description(item) {
    return roleLabel(item) + " · " + month(item.proof.month);
  }
  const detail = $("#detail"), more = $("#more"), picker = $("#focus");
  let scope, selected, view, list;
  function nodeTip(n) {
    const lines = [];
    if (n.type === "drain") {
      const { drain, owner, project } = graph.forDrain(n.id);
      const label = drain.ownerState === "historical" ? "Earlier owner only" : "Listed owner";
      lines.push(owner ? label+" · "+(owner.short || owner.name) : "Owner unconfirmed",project.status);
    } else if (n.type === "agency") {
      lines.push(n.affiliation?.label);
      const item = selected && links(selected).find(l => l.node.key === n.key);
      if (item) lines.push(description(item));
    } else {
      lines.push(place.get(n.key));
      if (n.type === "step") {
        const {first,next} = window.NADITANTRA_NETWORK.dependencies(graph,n.key);
        const labels = keys => keys.map(k=>title(nodes.get(k))).join(", ");
        if (first.length) lines.push("Needs first · "+labels(first));
        if (next.length) lines.push("Needed for · "+labels(next));
      }
    }
    return {type:n.type, label:[types[n.type],api.states[n.state]].filter(Boolean).join(" · "),
      title:title(n), lines:lines.filter(Boolean)};
  }
  const scene = window.NADITANTRA_SCENE?.($("#space"), inspect, title, nodeTip);
  if (!scene) $("#web").disabled = true;
  $(".tools").hidden = $(".workspace").hidden = false;
  const sheet = window.NADITANTRA_RECORD_SHEET($(".workspace"));

  function row(n, label, action, name = contextualTitle(n)) {
    const btn = el("button",null,"link-row "+n.type);
    const text = el("span");
    if (label) text.append(el("small",label));
    text.append(name);
    if (n.affiliation) text.append(el("small",n.affiliation.label,"org-caption"));
    btn.append(text);
    btn.onclick = action;
    return btn;
  }
  const finder = $("#finder"), searchBox = $("#finder input"), matches = $("#matches");
  function matchesRecord(n, query) {
    return window.NADITANTRA_NETWORK.matchesSearch(query, [contextualTitle(n),types[n.type],n.short,
      n.affiliation?.label,api.states[n.state],...links(n.key).map(roleLabel)]);
  }
  function findRecords() {
    matches.replaceChildren();
    const term = searchBox.value.trim().toLowerCase();
    if (!term) matches.append(row({type:"overview"},"",()=>choose(""),"Whole web"));
    let count = 0;
    for (const type of term ? Object.keys(types) : ["drain","agency"]) {
      const found = group(type).filter(n => !term || matchesRecord(n,term));
      count += found.length;
      if (found.length) matches.append(el("h3",names[type]));
      for (const n of found) matches.append(row(n,"",()=>choose(n.key),
        n.short && n.short !== n.name ? n.name+" ("+n.short+")" : contextualTitle(n)));
    }
    $("#match-count").textContent = term ? count+" "+(count===1 ? "match" : "matches") : "";
    if (!matches.childElementCount) matches.append(el("p","No matches. Try a name, role or step."));
    matches.scrollTop = 0;
  }
  function choose(key) {
    finder.close();
    focus(key);
  }
  picker.onclick = () => {
    searchBox.value = "";
    findRecords();
    finder.showModal();
  };
  searchBox.oninput = findRecords;
  searchBox.onkeydown = e => {
    if (e.isComposing || !["ArrowDown","Enter"].includes(e.key)) return;
    e.preventDefault();
    const first = $("#matches button");
    if (e.key === "ArrowDown") first?.focus();
    else if (searchBox.value.trim()) first?.click();
  };
  $("#guide").onclick = () => {
    $("#network-size").textContent = "This view includes "+view.nodes.length+" records and "+view.edges.length+" connections.";
    $("#web-guide").showModal();
  };
  $("#hint button").onclick = () => { $("#hint").hidden = true; };

  // Brief definitions are optional. Keep the actual findings and their dates in the record.
  const glossary = {
    interceptor:"A structure that catches wastewater before it reaches the river.",
    interception:"Capturing wastewater in a drain so it can be sent for treatment.",
    diversion:"Routing water away from its original channel, for example to a treatment plant.",
    "feeder drains":"Smaller channels that flow into a larger drain.",
    "drain mouth":"The point where a drain empties into another waterway.",
    "stabilisation":"The period when a new treatment plant is being adjusted for steady operation.",
    dpcc:"Delhi Pollution Control Committee, the publisher of this report.",
  };
  const tip = $("#definition");
  let trigger;
  function hideTip() {
    trigger?.removeAttribute("aria-describedby");
    trigger = null;
    tip.hidden = true;
  }
  function term(word) {
    const button = el("button",word,"term");
    const definition = glossary[word.toLowerCase()];
    function explain() {
      hideTip();
      trigger = button;
      tip.textContent = definition;
      tip.hidden = false;
      button.setAttribute("aria-describedby","definition");
      const box = button.getBoundingClientRect();
      const left = Math.min(box.left,document.documentElement.clientWidth-tip.offsetWidth-12);
      tip.style.left = Math.max(12,left)+"px";
      tip.style.top = (box.top > tip.offsetHeight+12 ? box.top-tip.offsetHeight-8 : box.bottom+8)+"px";
    }
    button.onpointerenter = e => { if (e.pointerType === "mouse") explain(); };
    button.onpointerleave = () => { if (trigger===button && document.activeElement!==button) hideTip(); };
    button.onfocus = button.onclick = explain;
    button.onblur = () => { if (trigger===button) hideTip(); };
    return button;
  }
  document.addEventListener("keydown",e => { if (e.key==="Escape") hideTip(); });
  document.addEventListener("pointerdown",e => { if (e.target!==trigger) hideTip(); });
  document.addEventListener("scroll",hideTip,true);
  window.addEventListener("resize",hideTip);
  const terms = new RegExp("\\b("+Object.keys(glossary).join("|")+")\\b","gi");
  function prose(text) {
    const line = el("p");
    text.split(terms).forEach((part,i) => line.append(i%2 ? term(part) : part));
    return line;
  }
  function sources(proof, parent = detail) {
    const refs = el("div",null,"source");
    refs.append(term("DPCC")," · "+month(proof.month));
    for (const page of proof.pages) {
      const a = el("a", "p. "+page+" ↗");
      a.setAttribute("aria-label","DPCC report, "+month(proof.month)+", page "+page+" (opens in a new tab)");
      a.href = proof.url+"#page="+page;
      a.target = "_blank";
      a.rel = "noopener";
      refs.append(a);
    }
    parent.append(refs);
  }
  function heading(text) {
    const h = el("h2",text);
    h.tabIndex = -1;
    detail.append(h);
  }
  function section(label, count) {
    const group = el("details");
    const summary = el("summary",label);
    if (count) summary.append(el("small",String(count)));
    group.append(summary);
    more.append(group);
    return group;
  }
  function overview() {
    heading("Where to start");
    detail.append(el("p","Find a drain or organisation, or follow one of these examples."));
    const examples = [
      ["drain:barapulla_drain","Who owns this drain?"],
      ["agency:djb","Where is this agency involved?"],
      ["drain:shastri_park_drain","Which drains share a project?"],
    ];
    for (const [key,label] of examples) {
      if (nodes.has(key)) detail.append(row(nodes.get(key),label,()=>focus(key)));
    }
  }

  function fact(label, value, agency) {
    const line = el("div",null,"fact");
    line.append(el("small",label),el("span",value));
    const info = window.NADITANTRA_AFFILIATION?.(agency);
    if (info) line.append(info);
    detail.append(line);
  }
  function renderDetails(browsingList) {
    hideTip();
    detail.replaceChildren();
    more.replaceChildren();
    $("aside").scrollTop = 0;
    const n = nodes.get(selected);
    $(".workspace").classList.toggle("focused",Boolean(n) && !list);
    const record = n?.type === "drain" ? graph.forDrain(n.id) : null;
    const status = n?.type === "step" ? api.states[n.state] : "";
    const historical = record?.drain.ownerState === "historical";
    sheet.update({
      kind: n ? types[n.type] : "Whole web", type: n?.type || "overview",
      date: month(data.progress.report_month),
      title: n ? title(n) : "Who is responsible?",
      caption: record ? (record.owner ? (historical ? "Earlier owner · " : "Listed owner · ")+record.owner.name : "Owner unconfirmed")
        : n ? n.affiliation?.label || place.get(n.key) || ""
        : group("drain").length+" drains · "+group("agency").length+" organisations",
      status: record?.project.status || status,
      initial: n && !browsingList ? 1 : 0,
    });
    if (!n) return overview();
    detail.append(el("span",types[n.type]+(status ? " · "+status : ""),"kind "+n.type));
    heading(title(n));
    const connected = links(n.key);
    let project;
    if (record) {
      project = projects.get(record.project.id);
      fact(historical ? "Earlier owner only · current owner unconfirmed" : "Listed owner",
        record.owner?.name || "Unconfirmed in the report",record.owner);
      if (historical) sources(record.ownership);
    } else if (n.type === "project") {
      project = projects.get(n.id);
      detail.append(el("p",place.get(n.key)));
    } else if (n.type === "step") {
      detail.append(el("p",place.get(n.key),"place"),prose(n.summary));
      for (const item of connected) {
        if (item.node.type==="agency") fact(roleLabel(item),item.node.name,item.node);
        if (item.labels.includes("Needs first")) fact("Needed first",title(item.node));
      }
      if (n.target) fact(n.target.tentative ? "Tentative target" : "Report target",month(n.target.month));
      sources(n.evidence);
    } else {
      const { ownership, assignments } = graph.forAgency(n.id);
      const info = window.NADITANTRA_AFFILIATION?.(n);
      if (info) detail.append(info);
      const earlier = ownership.filter(o => o.drain.ownerState === "historical").length;
      const assigned = new Set(assignments.map(a => a.step.key)).size;
      const current = ownership.length-earlier;
      if (ownership.length) fact("Listed owner in "+month(data.progress.report_month),
        current+(current===1 ? " drain" : " drains")+(earlier ? " · "+earlier+" more in earlier records only" : ""));
      if (assigned) {
        const roleNames = {approval_request:"Asked to approve", funding_request:"Asked to fund",
          review_request:"Asked to review", proposer:"Proposed work"};
        const roles = [...new Set(assignments.map(a => roleNames[a.role] || api.roles[a.role]))];
        fact("Named in "+assigned+" "+(assigned===1 ? "step" : "steps"),roles.join(" · "));
      }
      detail.append(el("p","Choose a connection below for the dated report and exact role."));
    }
    if (project) {
      if (record) detail.append(el("h3",project.status,"finding"));
      const work = graph.forDrain(project.drains[0]).steps;
      const dependencies = work.filter(w => w.requires.length);
      // Keep the full wording visible for conditional or conflicting plans.
      const summarise = dependencies.length === 1 && !work.some(w =>
        ["conditional","unresolved","unknown"].includes(w.step.state));
      if (summarise) {
        const {step,requires} = dependencies[0];
        fact("Needed before “"+step.label+"”",requires.map(s => s.label).join(", "));
        for (const first of requires) {
          for (const {agency,role} of work.find(w=>w.step===first)?.assignments || []) {
            fact(api.roles[role],agency.name,agency);
          }
        }
      } else detail.append(prose(project.text));
      sources(record?.project.evidence || n.evidence);
      const workGroup = section("Reported work",work.length);
      if (summarise) workGroup.append(prose(project.text));
      for (const {step,requires} of work) {
        const label = !summarise && requires.length ? "Needs first · "+requires.map(s=>s.label).join(", ") :
          step.state==="required" ? "Needed first" : api.states[step.state];
        workGroup.append(row(step,label,()=>inspect(step.key,true),step.label));
      }
    }
    const actions = el("div",null,"actions");
    if (scope !== n.key) {
      const btn = el("button","Focus here");
      btn.onclick = () => focus(n.key);
      actions.append(btn);
    }
    if (record) {
      const map = el("a","View on map");
      map.href = "index.html#drain="+n.id;
      actions.append(map);
    }
    if (actions.childElementCount) detail.append(actions);
    const others = connected.filter(item => !(project && item.node.type==="step"));
    if (others.length) {
      const connections = section("Connections",others.length);
      for (const item of others) {
        const short = record && item.node.type==="project" && project.drains.length===1;
        connections.append(row(item.node,description(item),()=>inspect(item.node.key,true),
          short ? title(item.node) : contextualTitle(item.node)));
      }
      if (n.type==="agency" && others.length<=4) connections.open = true;
    }
    const note = section("How we identify roles");
    note.append(el("p","We use the roles named in each public report. A request for approval or funding does not confirm a decision. A water sample alone cannot identify who caused pollution."));
    more.append(el("p","A listed role does not establish who caused pollution.","caution"));
  }

  function directory() {
    const results = $("#results");
    results.replaceChildren();
    const search = $(".directory input").value.toLowerCase().trim();
    for (const type of Object.keys(types)) {
      for (const n of view.nodes.filter(n => n.type === type)) {
        const hint = n.type === "step" ? api.states[n.state] :
          n.short;
        const label = types[type]+(hint ? " · "+hint : "");
        if (search && !matchesRecord(n,search)) continue;
        const button = row(n,label,()=>inspect(n.key,true));
        button.setAttribute("aria-pressed",String(n.key===selected));
        results.append(button);
      }
    }
    if (!results.childElementCount) {
      results.append(el("p",scope ? "No matches in this view." : "No matches. Try another name, role or step."));
      if (scope) {
        const all = el("button","Search the whole web");
        all.onclick = () => {
          const input = $(".directory input"), value = input.value;
          focus("");
          input.value = value;
          directory();
          input.focus();
        };
        results.append(all);
      }
    }
  }

  function render(changeView, moveFocus, switchingMode = false) {
    if (changeView) {
      view = window.NADITANTRA_NETWORK.neighbourhood(graph,scope);
      $(".directory input").value = "";
      $(".directory").scrollTop = 0;
      const root = nodes.get(scope);
      $("#focus span").textContent = root ? title(root) : "Find a record";
      picker.setAttribute("aria-label",root ? "Change focus, currently "+title(root) : "Find a record");
      $("#all").hidden = !scope;
      const drain = root?.type === "drain" ? root.id : null;
      $("#back").href = "index.html#"+(drain ? "drain="+drain : "view=progress");
      $("#subtitle").textContent = month(data.progress.report_month)+" · "+
        (root ? "Restoration report" : group("drain").length+" drains · "+group("agency").length+" organisations");
      scene?.show(view,selected);
    } else scene?.select(selected);
    $("#web").setAttribute("aria-pressed",String(!list));
    $("#list").setAttribute("aria-pressed",String(list));
    $(".scene").hidden = list;
    $(".legend").hidden = list;
    $(".directory").hidden = !list;
    if (list) directory();
    renderDetails(switchingMode && list);
    if (moveFocus || (!switchingMode && !list && !changeView && matchMedia("(max-width:800px)").matches)) {
      $("#detail h2").focus({preventScroll:true});
      if (!sheet.active && matchMedia("(max-width:800px)").matches) detail.scrollIntoView({block:"nearest"});
    }
  }

  function save() {
    const url = new URL(location.href);
    url.search = "";
    if (scope) url.searchParams.set("focus",scope);
    if (selected && selected!==scope) url.searchParams.set("node",selected);
    if (list) url.searchParams.set("view","list");
    if (url.href!==location.href) history.pushState(null,"",url);
  }
  function focus(key) {
    scope = selected = key;
    save();
    render(true,false);
    picker.focus({preventScroll:true});
    window.scrollTo(0,0);
  }
  function inspect(key, moveFocus) {
    if (!view.nodes.some(n => n.key===key)) return focus(key);
    selected = key;
    save();
    render(false,moveFocus);
  }
  function load() {
    const params = new URLSearchParams(location.search);
    scope = nodes.has(params.get("focus")) ? params.get("focus") : "";
    selected = scope;
    list = !scene || params.get("view")==="list";
    const key = params.get("node");
    if (key && window.NADITANTRA_NETWORK.neighbourhood(graph,scope).nodes.some(n => n.key===key)) selected=key;
    render(true,false);
  }
  $("#all").onclick = () => focus("");
  $(".directory input").oninput = directory;
  for (const mode of ["web","list"]) {
    $("#"+mode).onclick = () => { list=mode==="list"; save(); render(false,false,true); };
  }
  window.addEventListener("popstate",load);
  load();
})();
