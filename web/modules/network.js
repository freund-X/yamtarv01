/* The explorer only filters the published graph. No inferred role or dependency edges. */
(function () {
  "use strict";

  function neighbourhood(graph, key) {
    const node = graph.nodes.find(n => n.key === key);
    if (!node) return { nodes: graph.nodes, edges: graph.edges, center: null };
    const keys = new Set([key]);
    const includeRecord = project => {
      keys.add(project.key);
      for (const e of graph.edges) {
        if (e.from === project.key) keys.add(e.to);
      }
    };
    let center = key;
    if (node.type === "agency") {
      const { ownership, assignments } = graph.forAgency(node.id);
      for (const { drain } of ownership) keys.add(drain.key);
      for (const { project, drains, step } of assignments) {
        keys.add(project.key);
        keys.add(step.key);
        for (const e of graph.edges) {
          if (e.from === step.key && e.kind === "located_at") keys.add(e.to);
        }
        drains.forEach(d => keys.add(d.key));
      }
    } else {
      if (node.type === "drain") {
        const { project, linkedWork } = graph.forDrain(node.id);
        center = project.key;
        includeRecord(project);
        for (const { work, project, drains } of linkedWork) {
          keys.add(work.step.key);
          keys.add(project.key);
          drains.forEach(id => keys.add("drain:" + id));
        }
      } else if (node.type === "project") {
        includeRecord(node);
      } else {
        const parent = graph.edges.find(e => e.to === key && e.kind === "describes");
        includeRecord(graph.nodes.find(n => n.key === parent.from));
      }
      for (const e of graph.edges) {
        if (keys.has(e.from) && ["located_at", "requires"].includes(e.kind)) keys.add(e.to);
      }
      for (const e of graph.edges) {
        if (keys.has(e.to) && e.from.startsWith("agency:")) keys.add(e.from);
      }
    }
    return {
      center, nodes: graph.nodes.filter(n => keys.has(n.key)),
      edges: graph.edges.filter(e => keys.has(e.from) && keys.has(e.to)),
    };
  }

  // Compact views keep connected branches adjacent around their common record.
  function orbit({ nodes, edges, center }) {
    const points = new Map([[center, { x: 0, y: 0, z: 0 }]]);
    const neighbors = new Map(nodes.map(n => [n.key, new Set()]));
    for (const { from, to } of edges) {
      neighbors.get(from).add(to);
      neighbors.get(to).add(from);
    }
    const seen = new Set([center]), order = [];
    function branch(key) {
      if (seen.has(key)) return;
      seen.add(key);
      order.push(key);
      neighbors.get(key).forEach(branch);
    }
    neighbors.get(center).forEach(branch);
    nodes.forEach(n => branch(n.key));
    order.forEach((key, i) => {
      const a = Math.PI + 2 * Math.PI * i / order.length;
      points.set(key, { x: Math.cos(a), y: Math.sin(a), z: 0.42 * Math.sin(2 * a + 0.65) });
    });
    return points;
  }

  // Deterministic spring layout for the full web and high-degree organisations.
  // Relax once per view, never per frame. Keep depth shallower than the label plane.
  function layout(view) {
    if (view.center && view.nodes.length <= 13) return orbit(view);
    const points = new Map(view.nodes.map(({ key }, i) => {
      const a = i * 2.399963, r = Math.sqrt((i + 1) / view.nodes.length);
      return [key, { x: r * Math.cos(a), y: r * Math.sin(a), z: Math.sin(3 * a) * .46 }];
    }));
    const all = [...points.values()];
    const links = view.edges.map(e => [points.get(e.from), points.get(e.to)]);
    const gap = 1.65 / Math.sqrt(all.length);
    for (let t = 0; t < 140; t++) {
      for (const a of all) { a.dx = -a.x * .16; a.dy = -a.y * .16; }
      for (let i = 0; i < all.length; i++) {
        const a = all[i];
        for (let j = 0; j < i; j++) {
          const b = all[j], x = a.x - b.x, y = a.y - b.y;
          const force = gap * gap / (x*x + y*y + .0001);
          a.dx += x * force; a.dy += y * force;
          b.dx -= x * force; b.dy -= y * force;
        }
      }
      for (const [a, b] of links) {
        const x = a.x - b.x, y = a.y - b.y;
        const force = Math.hypot(x, y) / gap;
        a.dx -= x * force; a.dy -= y * force;
        b.dx += x * force; b.dy += y * force;
      }
      for (const a of all) {
        const k = Math.min(.09, .09 * (1 - t/140) / (Math.hypot(a.dx, a.dy) || 1));
        a.x += a.dx * k; a.y += a.dy * k;
      }
    }
    // Centre each axis independently, then open up crowded parts of the web.
    for (const axis of ["x","y"]) {
      const values = all.map(p => p[axis]);
      const low = Math.min(...values), high = Math.max(...values);
      for (const p of all) p[axis] = 2 * (p[axis] - low) / (high - low || 1) - 1;
    }
    const separation = 1.55 / Math.sqrt(all.length);
    for (let t = 0; t < 28; t++) {
      for (let i = 0; i < all.length; i++) {
        const a = all[i];
        for (let j = 0; j < i; j++) {
          const b = all[j], x = a.x-b.x, y = a.y-b.y;
          const distance = Math.hypot(x,y);
          if (distance >= separation || !distance) continue;
          const f = (separation-distance) / (2*distance);
          a.x += x*f; a.y += y*f;
          b.x -= x*f; b.y -= y*f;
        }
      }
    }
    for (const p of all) {
      // Preserve the relaxed spacing at the initial camera angle.
      p.x *= 1-p.z/4;
      p.y *= 1-p.z/4;
      delete p.dx; delete p.dy;
    }
    return points;
  }

  function project({ x, y, z }, yaw, pitch) {
    const u = x * Math.cos(yaw) - z * Math.sin(yaw);
    const w = z * Math.cos(yaw) + x * Math.sin(yaw);
    const v = y * Math.cos(pitch) - w * Math.sin(pitch);
    const depth = w * Math.cos(pitch) + y * Math.sin(pitch);
    const scale = 4 / (4 - depth);
    return { x: u * scale, y: v * scale, depth, scale };
  }

  // Follow only prerequisite links through work steps. Stop at organisations
  // so their other projects cannot become implied downstream dependencies.
  function traceWork(view, key) {
    if (!key?.startsWith("step:")) return null;
    const steps = new Set([key]);
    for (const [from,to] of [["from","to"],["to","from"]]) {
      const queue = [key];
      while (queue.length) {
        const current = queue.pop();
        for (const edge of view.edges) {
          if (edge.kind !== "requires" || edge[from] !== current || steps.has(edge[to])) continue;
          steps.add(edge[to]);
          queue.push(edge[to]);
        }
      }
    }
    const keys = new Set(steps), edges = new Set();
    for (const edge of view.edges) {
      if (steps.has(edge.from) || steps.has(edge.to)) {
        if (edge.kind === "requires" && !(steps.has(edge.from) && steps.has(edge.to))) continue;
        keys.add(edge.from);
        keys.add(edge.to);
        edges.add(edge);
      }
    }
    for (const edge of view.edges) {
      if (edge.kind === "covers" && keys.has(edge.from)) {
        keys.add(edge.to);
        edges.add(edge);
      }
    }
    return {keys,edges};
  }

  // Keep the direction explicit even when a step is both a prerequisite and a dependent.
  function dependencies(graph, key) {
    const first = [], next = [];
    for (const {kind,from,to} of graph.edges) {
      if (kind !== "requires") continue;
      if (from === key) first.push(to);
      if (to === key) next.push(from);
    }
    return {first,next};
  }

  function matchesSearch(query, fields) {
    const clean = text => text.toLowerCase().replace(/[.&]/g,"").trim();
    const text = clean(fields.filter(Boolean).join(" "));
    return clean(query).split(/\s+/).every(word => text.includes(word));
  }

  // Point and tangent on the same quadratic curve used by the canvas connector.
  function curvePoint(a, control, b, t) {
    const s = 1-t;
    return {
      x:s*s*a.x + 2*s*t*control.x + t*t*b.x,
      y:s*s*a.y + 2*s*t*control.y + t*t*b.y,
      angle:Math.atan2(s*(control.y-a.y)+t*(b.y-control.y),s*(control.x-a.x)+t*(b.x-control.x)),
    };
  }

  const api = { neighbourhood, layout, project, traceWork, dependencies, matchesSearch, curvePoint };
  if (typeof module !== "undefined") module.exports = api;
  else window.NADITANTRA_NETWORK = api;
})();
