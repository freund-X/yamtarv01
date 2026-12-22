/* The map and record have independent gestures. Only the grip captures a drag. */
(function () {
  "use strict";
  const states = ["Collapsed", "Summary", "Expanded"];
  function stops(height, previewHeight) {
    // Reserve room for the legend, camera controls and nodes on short screens.
    const graphSpace = 238;
    const collapsed = Math.min(previewHeight, Math.max(128, height - graphSpace - 44));
    const summary = Math.max(collapsed + 44, Math.min(height - graphSpace, Math.round(height * .55)));
    return [collapsed, summary, height];
  }
  function destination(heights, height, velocity) {
    const target = height + Math.max(-1, Math.min(1, velocity)) * 100;
    return heights.reduce((best, h, i) =>
      Math.abs(h - target) < Math.abs(heights[best] - target) ? i : best, 0);
  }

  function mount(workspace) {
    const find = selector => workspace.querySelector(selector);
    const sheet = find("aside"), body = find("#record-body"), view = find(".view");
    const grip = find("#record-grip"), preview = find("#record-preview");
    const open = find("#sheet-open"), close = find("#sheet-close");
    const mobile = matchMedia("(max-width:800px) and (min-height:520px)");
    let position = 0, heights, drag;

    function resize() {
      if (!mobile.matches) return;
      heights = stops(workspace.clientHeight, find(".sheet-bar").offsetHeight + preview.offsetHeight + 1);
      if (!drag) sheet.style.height = heights[position]+"px";
    }
    function snap(next) {
      drag = null;
      sheet.classList.remove("dragging");
      position = Math.max(0, Math.min(2, next));
      const active = mobile.matches;
      const collapsed = active && position===0, expanded = active && position===2;
      if (active && ((collapsed && (body.contains(document.activeElement) || document.activeElement===close))
          || (expanded && view.contains(document.activeElement)) || document.activeElement===preview)) {
        grip.focus({preventScroll:true});
      }
      sheet.dataset.position = states[position].toLowerCase();
      grip.setAttribute("aria-valuenow",String(position));
      grip.setAttribute("aria-valuetext",states[position]);
      open.textContent = ["Details","Expand","Summary"][position];
      close.hidden = collapsed;
      view.inert = expanded;
      body.inert = collapsed;
      if (collapsed) body.scrollTop = 0;
      if (active) resize();
      else sheet.style.removeProperty("height");
    }
    function change(next) {
      snap(next);
      if (position === 1) body.scrollTop = 0;
    }
    open.onclick = () => change(position===1 ? 2 : 1);
    close.onclick = () => change(0);
    preview.onclick = () => change(1);
    grip.onkeydown = e => {
      const keys = {ArrowUp:position+1,ArrowRight:position+1,ArrowDown:position-1,
        ArrowLeft:position-1,Home:0,End:2,Enter:position===1 ? 2 : 1," ":position===1 ? 2 : 1};
      if (Object.hasOwn(keys,e.key)) {
        e.preventDefault();
        change(keys[e.key]);
      }
    };
    sheet.addEventListener("keydown",e => {
      if (e.key==="Escape" && mobile.matches && position && !e.defaultPrevented) {
        e.preventDefault();
        change(position-1);
        grip.focus({preventScroll:true});
      }
    });
    grip.onpointerdown = e => {
      if (!e.isPrimary || e.button!==0 || !mobile.matches) return;
      grip.setPointerCapture(e.pointerId);
      drag = {id:e.pointerId, start:e.clientY, y:e.clientY, time:e.timeStamp,
        height:sheet.getBoundingClientRect().height, speed:0, moved:false};
    };
    grip.onpointermove = e => {
      if (!drag || drag.id!==e.pointerId) return;
      if (!drag.moved && Math.abs(e.clientY-drag.start)<5) return;
      drag.moved = true;
      sheet.classList.add("dragging");
      const delta = drag.y-e.clientY;
      drag.speed = delta / Math.max(1,e.timeStamp-drag.time);
      drag.y = e.clientY;
      drag.time = e.timeStamp;
      drag.height = Math.min(heights[2],Math.max(heights[0],drag.height+delta));
      sheet.style.height = drag.height+"px";
    };
    grip.onpointerup = e => {
      if (!drag || drag.id!==e.pointerId) return;
      const speed = e.timeStamp-drag.time > 90 ? 0 : drag.speed;
      change(drag.moved ? destination(heights,drag.height,speed) : position===1 ? 2 : 1);
    };
    grip.onpointercancel = grip.onlostpointercapture = e => {
      if (drag?.id===e.pointerId) snap(position);
    };
    mobile.addEventListener("change",()=>snap(position));
    const observer = new ResizeObserver(resize);
    observer.observe(workspace);
    observer.observe(preview);
    document.body.classList.add("record-mode");
    return {
      get active() { return mobile.matches; },
      update({kind, type, date, title, caption, status, initial}) {
        const label = find("#record-grip .kind");
        label.className = "kind "+type;
        label.textContent = kind;
        find(".sheet-date").textContent = date;
        find("#record-preview strong").textContent = title;
        find("#record-preview span").textContent = caption;
        find("#record-preview small").textContent = status;
        body.scrollTop = 0;
        snap(initial);
      },
    };
  }
  if (typeof module !== "undefined") module.exports = {stops,destination};
  else window.NADITANTRA_RECORD_SHEET = mount;
})();
