/* Keep institutional background separate from the roles in a dated drain report. */
(function () {
  "use strict";
  function element(tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  }

  function explain(name, info) {
    const dialog = element("dialog");
    dialog.className = "org-info";
    dialog.setAttribute("aria-label", name+" affiliation");
    const close = element("button","×");
    close.type = "button";
    close.setAttribute("aria-label","Close affiliation");
    close.onclick = () => dialog.close();
    const link = element("a",info.source_title+" ↗");
    link.href = info.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const date = new Date(info.checked+"T00:00:00Z").toLocaleDateString("en-GB",
      {day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
    dialog.append(close,element("small","Organisation affiliation"),element("h2",name),
      element("strong",info.label),element("p",info.detail),link,element("small","Checked "+date));
    document.body.append(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
  }

  window.NADITANTRA_AFFILIATION = function (agency) {
    if (!agency?.affiliation?.url?.startsWith("https://")) return null;
    const info = agency.affiliation;
    const button = element("button",info.label);
    button.className = "org-label";
    button.type = "button";
    button.setAttribute("aria-haspopup","dialog");
    button.setAttribute("aria-label",info.label+" · View affiliation and source for "+agency.name);
    button.onclick = () => explain(agency.name,info);
    return button;
  };
})();
