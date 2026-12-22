/* Perspective projection onto a high-DPI canvas. Redraw only on interaction. */
(function () {
  "use strict";
  window.NADITANTRA_SCENE = function (canvas, onSelect, title, preview) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const tip = document.querySelector("#tooltip");
    const announcement = document.querySelector("#preview-status");
    const { layout, project, curvePoint } = window.NADITANTRA_NETWORK;
    const css = getComputedStyle(document.documentElement);
    const colors = Object.fromEntries(["agency","drain","step","project","needs"].map(k =>
      [k, css.getPropertyValue("--" + k).trim()]));
    let width, height, view, points, selected, hovered, drag, frame;
    let yaw = 0, pitch = 0, zoom = 1, hits = [];

    function paint() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function reset() {
      clearHover();
      yaw = pitch = 0;
      zoom = 1;
      paint();
    }
    function magnify(ratio) {
      clearHover();
      zoom = Math.max(.65, Math.min(3, zoom * ratio));
      paint();
    }
    function circle(x, y, radius, fill, stroke, weight = 1) {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.lineWidth = weight; ctx.strokeStyle = stroke; ctx.stroke(); }
    }
    function draw() {
      frame = 0;
      if (!view || !canvas.clientWidth || !canvas.clientHeight) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(width*dpr) || canvas.height !== Math.round(height*dpr)) {
        canvas.width = Math.round(width*dpr);
        canvas.height = Math.round(height*dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      // Reclaim the hint space gradually while the sheet moves up.
      const compression = Math.max(0,Math.min(1,(350-height)/100));
      const margin = width < 560 ? 82 : 94;
      let cx = width/2, cy = height/2 + 2 + compression * 20;
      const rx = (width/2 - Math.min(90, width*.155)) * zoom;
      const ry = Math.max(10,height/2 - margin + compression*(margin-53)) * zoom;
      const compact = width < 560, dense = view.nodes.length > 14;
      if (selected && zoom > 1) {
        const anchor = project(points.get(selected),yaw,pitch);
        cx -= anchor.x * rx * (1-1/zoom);
        cy -= anchor.y * ry * (1-1/zoom);
      }
      const active = hovered || selected;
      const trace = window.NADITANTRA_NETWORK.traceWork(view,active);
      const adjacent = new Set([active]);
      const selectedLinks = new Set(), prerequisites = new Set();
      for (const e of view.edges) {
        if (e.from === active || e.to === active) { adjacent.add(e.from); adjacent.add(e.to); }
        if (e.from === selected) selectedLinks.add(e.to);
        if (e.to === selected) selectedLinks.add(e.from);
        if (e.kind === "requires" && e.from === selected) prerequisites.add(e.to);
      }
      const related = key => !active || key === selected || adjacent.has(key) || trace?.keys.has(key);
      const positions = new Map();
      for (const n of view.nodes) {
        const p = project(points.get(n.key), yaw, pitch);
        const large = selected === n.key;
        const radius = large ? (compact ? 12 : 17) : dense ? (compact ? 4 : 7) :
          n.key === view.center ? 16 : compact ? 9 : 12;
        positions.set(n.key, { n, x: cx + p.x*rx, y: cy + p.y*ry, depth: p.depth,
          r: radius*p.scale*Math.sqrt(zoom), color: colors[n.type] });
      }

      // A faint point field and three reference circles make depth legible during rotation.
      for (let i=1; i<=310; i++) {
        const p = project({ x: Math.sin(i*37.27)*1.8, y: Math.cos(i*13.53)*1.8, z: Math.sin(i)*1.2 }, yaw, pitch);
        circle(cx+p.x*rx, cy+p.y*ry, .75*p.scale, "#b4f4ff31");
      }
      for (let j=0; j<3; j++) {
        ctx.beginPath();
        for (let i=0; i<=120; i++) {
          const a = i*Math.PI/60, b = .45+j*.45;
          const p = project({ x: 1.21*Math.cos(a), y: 1.21*Math.sin(a)*Math.cos(b), z: 1.21*Math.sin(a)*Math.sin(b) }, yaw, pitch);
          ctx.lineTo(cx+p.x*rx, cy+p.y*ry);
        }
        ctx.lineWidth = 1;
        ctx.strokeStyle = "#71bbcb20";
        ctx.stroke();
      }

      const drawn = new Set(), arrows = [], paths = [];
      for (const e of view.edges) {
        const pair = e.from + "/" + e.to;
        if (drawn.has(pair)) continue; // Two roles on one request share a wire.
        drawn.add(pair);
        const a = positions.get(e.from), b = positions.get(e.to);
        const needs = e.kind === "requires";
        const lit = e.from === active || e.to === active;
        const dx = b.x-a.x, dy = b.y-a.y;
        const bend = needs ? (dense ? .36 : .22) : dense ? .095 : .14;
        const u = (a.x+b.x)/2 - dy*bend, v = (a.y+b.y)/2 + dx*bend;
        const control = {x:u,y:v}, length = Math.hypot(dx,dy);
        // Prefer label positions clear of the wires, especially gold dependencies.
        if (!dense || needs) {
          const count = Math.ceil(length/12);
          for (let i=1;i<count;i++) {
            const {x,y} = curvePoint(a,control,b,i/count);
            paths.push({x,y,weight:needs ? 35 : 8});
          }
        }
        const gradient = ctx.createLinearGradient(a.x,a.y,b.x,b.y);
        gradient.addColorStop(0,a.color);
        gradient.addColorStop(1,b.color);
        ctx.beginPath();
        ctx.moveTo(a.x,a.y);
        ctx.quadraticCurveTo(u,v,b.x,b.y);
        ctx.strokeStyle = needs ? colors.needs : gradient;
        ctx.globalAlpha = lit ? 1 : needs ? .92 : dense ? (active ? .23 : .5) : (hovered ? .3 : .56);
        if (trace) ctx.globalAlpha = trace.edges.has(e) ? .98 : .14;
        // Weight encodes focus and edge type only. No dependency scores are inferred.
        const earlier = e.kind === "previously_listed_owner";
        ctx.lineWidth = needs || lit ? 2.2 : earlier ? 1.5 : dense ? .85 : 1.1;
        if (needs || earlier) ctx.setLineDash(needs ? [6,4] : [2,5]);
        ctx.stroke();
        ctx.setLineDash([]);
        if (needs) {
          ctx.save();
          const {x,y,angle} = curvePoint(a,control,b,length>95 ? .65 : .5);
          ctx.translate(x,y);
          ctx.rotate(angle);
          ctx.beginPath();
          const size = dense && compact ? 4 : lit ? 7 : 5;
          arrows.push([x-9,y-9,x+9,y+9]);
          ctx.moveTo(-size,-size); ctx.lineTo(size+1,0); ctx.lineTo(-size,size);
          ctx.lineTo(-size/2,0); ctx.closePath();
          ctx.strokeStyle = "#191d24";
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = colors.needs;
          ctx.fill();
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      }

      const ordered = [...positions.values()].sort((a,b) => a.depth-b.depth);
      hits = [];
      for (const {n, x, y, r, color} of ordered) {
        const chosen = n.key === selected, hot = n.key === hovered;
        ctx.globalAlpha = related(n.key) ? 1 : trace ? .38 : dense || hovered ? .55 : .86;
        const glow = ctx.createRadialGradient(x,y,0,x,y,r*3.8);
        glow.addColorStop(0, color+(chosen || hot ? "63" : "45")); glow.addColorStop(1,color+"00");
        circle(x,y,r*3.8,glow);
        const fill = ctx.createRadialGradient(x-r*.32,y-r*.35,0,x,y,r);
        fill.addColorStop(0,"#ffffff"); fill.addColorStop(.38,color); fill.addColorStop(1,"#112937");
        circle(x,y,r,fill,color,1.1);
        if (!dense || hot || chosen) circle(x,y,r+4,null,color+"80");
        if (chosen || hot) circle(x,y,r+8,null,hot ? "#fff" : color,2);
        ctx.globalAlpha = 1;
        hits.push({key:n.key, x, y, r:Math.max(14,r+6)});
      }

      // Place labels in screen space, reserving room for nodes, controls and each other.
      const bounds = hits.map(({x,y,r}) => [x-r,y-r,x+r,y+r]).concat(arrows);
      const organisation = view.center?.startsWith("agency:");
      // Hover changes colour only. Keep existing labels fixed beneath the pointer.
      const rank = ({n}) => n.key === selected ? 6 : prerequisites.has(n.key) ? 5 :
        n.type === "step" && selectedLinks.has(n.key) ? 4 :
        organisation && n.type === "drain" ? 3 : n.type === "agency" ? 2 :
        selectedLinks.has(n.key) && !organisation ? 3 : 1;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      const size = compact ? 12 : 13, line = size + 3;
      const family = css.getPropertyValue("--sans").trim();
      for (const point of ordered.reverse().sort((a,b) => rank(b)-rank(a))) {
        const {n,x,y,r} = point;
        const chosen = n.key === selected, hot = n.key === hovered;
        if (dense && rank(point) < 2 && zoom <= 1.25 && !adjacent.has(n.key)) continue;
        if (x<0 || y<0 || x>width || y>height) continue;
        ctx.font = (chosen ? "500 " : "400 ") + size + "px " + family;
        const words = (n.short || title(n)).split(" ");
        const limit = compact ? 112 : 166;
        const lines = [words.shift()];
        for (const word of words) {
          const last = lines.length-1, more = lines[last]+" "+word;
          if (ctx.measureText(more).width > limit) lines.push(word);
          else lines[last] = more;
        }
        // Avoid leaving a single short word on the last line.
        if (lines.length === 2) {
          const first = lines[0].split(" ");
          while (first.length>1) {
            const second = first.pop()+" "+lines[1];
            if (ctx.measureText(second).width >= ctx.measureText(lines[0]).width) break;
            lines[0] = first.join(" ");
            lines[1] = second;
          }
        }
        const w = Math.max(...lines.map(s => ctx.measureText(s).width))/2+5, h = lines.length*line/2;
        const offset = Math.max(16,r+(chosen ? 12 : 9));
        const candidates = [[x,y+offset+h],[x,y-offset-h],[x+offset+w,y],[x-offset-w,y]];
        if (rank(point)>=2 || hot) {
          for (const d of [offset,28,48,68]) {
            for (const side of [-1,1]) {
              candidates.push([x,y+side*(d+h)], [x+side*(d+w),y],
                [x+side*(w+d),y+d+h], [x+side*(w+d),y-d-h]);
            }
          }
        }
        let best;
        for (const [xx,yy] of candidates) {
          const tx = Math.max(w+4,Math.min(width-w-4,xx));
          const box = [tx-w,yy-h,tx+w,yy+h];
          if (box[0]<0 || box[2]>width || box[1]<52 || box[3]>height-(height<330 ? 6 : 32) ||
            bounds.some(([l,t,r,b]) => box[0]<r && box[2]>l && box[1]<b && box[3]>t)) continue;
          const endX = Math.max(box[0],Math.min(x,box[2])), endY = Math.max(box[1],Math.min(y,box[3]));
          const distance = Math.hypot(endX-x,endY-y);
          let score = Math.max(0,distance-offset);
          if (best && score>=best.score) continue;
          // A leader running through another node makes the label ambiguous.
          if (distance > offset+3 && ordered.some(other => {
            if (other === point) return false;
            const dx = endX-x, dy = endY-y;
            const t = ((other.x-x)*dx+(other.y-y)*dy)/(distance*distance);
            return t>0 && t<1 && Math.hypot(x+t*dx-other.x,y+t*dy-other.y)<other.r+3;
          })) continue;
          for (const p of paths) {
            if (p.x>box[0] && p.x<box[2] && p.y>box[1] && p.y<box[3]) score += p.weight;
          }
          if (!best || score<best.score) best = {tx,yy,box,score,distance,endX,endY};
          if (!score) break;
        }
        if (best) {
          const {tx,yy,box,distance,endX,endY} = best;
          if (distance > offset+3) {
            ctx.beginPath();
            ctx.moveTo(x,y);
            ctx.lineTo(endX,endY);
            ctx.strokeStyle = point.color+"90";
            ctx.lineWidth = .8;
            ctx.stroke();
          }
          bounds.push(box);
          hits.push({key:n.key,box});
          ctx.lineWidth=3; ctx.strokeStyle="#06171ff2";
          ctx.fillStyle=hot ? "#fff" : chosen ? point.color :
            !related(n.key) && (trace || hovered || dense) ? "#96afb9" : "#e2f0f3";
          lines.forEach((s,i) => {
            const ty = yy+(i-(lines.length-1)/2)*line;
            ctx.strokeText(s,tx,ty); ctx.fillText(s,tx,ty);
          });
        }
      }
    }

    function hit(e) {
      const x = e.offsetX, y = e.offsetY;
      let key = null, nearest = Infinity;
      for (const point of hits) {
        if (point.box) {
          const [l,t,r,b] = point.box;
          if (x>=l && x<=r && y>=t && y<=b) return point.key;
        } else {
          const d = Math.hypot(point.x-x,point.y-y);
          if (d <= point.r && d <= nearest) { key = point.key; nearest = d; }
        }
      }
      return key;
    }
    function clearHover() {
      hovered = null;
      tip.hidden = true;
      announcement.textContent = "";
      canvas.style.cursor = "";
      paint();
    }
    function showPreview(key, keyboard = false) {
      if (hovered === key && !keyboard) return;
      const point = hits.find(p => p.key === key && !p.box);
      if (!point) return;
      hovered = key;
      const info = preview(view.nodes.find(n => n.key === key));
      const label = document.createElement("span");
      label.className = "kind "+info.type;
      label.textContent = info.label;
      const heading = document.createElement("strong");
      heading.textContent = info.title;
      tip.replaceChildren(label,heading);
      for (const text of info.lines) {
        const line = document.createElement("div");
        line.textContent = text;
        tip.append(line);
      }
      if (keyboard) announcement.textContent = [info.label,info.title,...info.lines].join(". ");
      else canvas.style.cursor = "pointer";
      // Anchor to the point so small pointer movements don't make the preview jitter.
      tip.hidden = false;
      const gap = point.r+10, w = tip.offsetWidth, h = tip.offsetHeight;
      const box = hits.find(p => p.box && p.key===key)?.box;
      const left = Math.min(point.x-gap,box ? box[0]-6 : Infinity);
      const right = Math.max(point.x+gap,box ? box[2]+6 : -Infinity);
      let x = point.x-w/2, y = point.y-h/2;
      if (right+w+6 <= width) x = right;
      else if (left-w >= 6) x = left-w;
      else y = point.y > height/2 ? point.y-gap-h : point.y+gap;
      tip.style.left = Math.round(Math.max(6,Math.min(x,width-w-6)))+"px";
      tip.style.top = Math.round(Math.max(6,Math.min(y,height-h-6)))+"px";
      paint();
    }
    function browse(direction) {
      const visible = hits.filter(p => !p.box && p.x>=0 && p.x<=width && p.y>=0 && p.y<=height);
      if (!visible.length) return;
      const index = visible.findIndex(p => p.key === (hovered || selected));
      const start = index < 0 && direction < 0 ? 0 : index;
      showPreview(visible[(start+direction+visible.length)%visible.length].key,true);
    }
    function rotate(dx,dy) {
      if (hovered) clearHover();
      yaw += dx;
      pitch = Math.max(-1.35,Math.min(1.35,pitch+dy));
      paint();
    }
    canvas.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      drag = {x:e.clientX, y:e.clientY, key:hit(e), moved:false};
      clearHover();
    };
    canvas.onpointermove = e => {
      if (!e.isPrimary) return;
      if (drag) {
        const x = e.clientX-drag.x, y = e.clientY-drag.y;
        if (!drag.moved && Math.hypot(x,y) < 5) return;
        drag.moved = true;
        rotate(x*.009,-y*.009);
        drag.x=e.clientX; drag.y=e.clientY;
      } else if (e.pointerType === "mouse") {
        const next = hit(e);
        if (!next) { if (hovered) clearHover(); return; }
        showPreview(next);
      }
    };
    canvas.onpointerup = e => {
      if (!e.isPrimary || !drag) return;
      const {key,moved} = drag;
      drag=null;
      if (!moved && key) onSelect(key);
    };
    canvas.onlostpointercapture = canvas.onpointercancel = () => { drag=null; };
    canvas.onblur = canvas.onpointerleave = clearHover;
    canvas.onkeydown = e => {
      if (e.shiftKey && (e.key==="ArrowLeft" || e.key==="ArrowRight")) {
        e.preventDefault();
        browse(e.key==="ArrowLeft" ? -1 : 1);
        return;
      }
      if (e.key==="Enter" && (hovered || selected)) {
        e.preventDefault();
        onSelect(hovered || selected,true);
        return;
      }
      const keys = {
        ArrowLeft:()=>rotate(-.15,0), ArrowRight:()=>rotate(.15,0),
        ArrowUp:()=>rotate(0,.15), ArrowDown:()=>rotate(0,-.15),
        "+":()=>magnify(1.2), "=":()=>magnify(1.2), "-":()=>magnify(1/1.2), Home:reset, Escape:clearHover,
      };
      if (Object.hasOwn(keys,e.key)) { e.preventDefault(); keys[e.key](); }
    };
    document.querySelector("#in").onclick = () => magnify(1.2);
    document.querySelector("#out").onclick = () => magnify(1/1.2);
    document.querySelector("#reset").onclick = reset;
    document.fonts.ready.then(paint);
    new ResizeObserver(clearHover).observe(canvas);
    return {
      show(next,key) { view=next; points=layout(view); selected=key; reset(); },
      select(key) { selected=key; clearHover(); },
    };
  };
})();
