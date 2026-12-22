/* Share only the public result. Never append the current query or field notes. */
(() => {
  "use strict";
  const cards = window.NADITANTRA_CARDS;
  const el = key => document.getElementById("share-" + key);
  const dialog = el("dialog");
  let item, state;

  function render() {
    const lang = el("language").value;
    const hi = lang === "hi";
    const info = cards.describe(item, lang);
    const { href, local } = cards.urls(info, location.href, document.querySelector('meta[name="naditantra-share-base"]')?.content);
    const text = info.title + "\n" + info.summary;
    const payload = { title: info.title + " · Naditantra", text };
    if (!local || info.url) payload.url = local ? info.url : href;
    state = { payload, href, hi };
    dialog.lang = lang;
    el("title").textContent = hi ? "साझा करें" : "Share";
    el("close").setAttribute("aria-label", hi ? "बंद करें" : "Close");
    el("caption").textContent = text;
    el("source").hidden = !info.url;
    el("source").href = info.url || "";
    el("source").textContent = hi ? "मूल रिपोर्ट देखें ↗" : "Read the original report ↗";
    el("local").hidden = !local;
    el("local").textContent = hi ? "स्थानीय लिंक केवल इस डिवाइस पर खुलेगा। दूसरों के लिए तस्वीर सहेजें।" :
      "Local links only work on this device. Save the image to share it with others.";
    el("wa").href = "https://wa.me/?text=" + encodeURIComponent([text, payload.url].filter(Boolean).join("\n"));
    el("wa").textContent = hi ? "WhatsApp पर भेजें ↗" : "WhatsApp ↗";
    el("copy").textContent = local ? (hi ? "स्थानीय लिंक कॉपी करें" : "Copy local link") : (hi ? "लिंक कॉपी करें" : "Copy link");
    el("url").hidden = true;
    el("url").setAttribute("aria-label", el("copy").textContent);
    el("status").textContent = "";
    el("native").hidden = typeof navigator.share !== "function";
    el("native").textContent = hi ? "साझा करें…" : "Share via…";
    const canvas = el("image");
    canvas.setAttribute("aria-label", text);
    canvas.hidden = el("download").hidden = false;
    el("download").textContent = hi ? "तस्वीर सहेजें" : "Save image";
    const filename = "naditantra-" + info.slug.replace("/", "-") + ".png";
    el("download").removeAttribute("href");
    try {
      const png = cards.draw(canvas, info, document.querySelector(".naditantra-logo")).toDataURL("image/png");
      el("download").href = png;
      el("download").download = filename;
      // Prepare the file now so native share stays in the user's click event.
      if (navigator.share && navigator.canShare) {
        const bytes = Uint8Array.from(atob(png.split(",")[1]), c => c.charCodeAt(0));
        const files = [new File([bytes], filename, { type: "image/png" })];
        if (navigator.canShare({ ...payload, files })) payload.files = files;
      }
    } catch {
      if (!el("download").href.startsWith("data:image/png")) {
        canvas.hidden = el("download").hidden = true;
        el("status").textContent = hi ? "तस्वीर उपलब्ध नहीं है।" : "Image unavailable. You can still share the text.";
      }
    }
  }

  el("language").addEventListener("change", render);
  el("close").addEventListener("click", () => dialog.close());
  el("native").addEventListener("click", async () => {
    const current = state;
    try { await navigator.share(current.payload); }
    catch (err) {
      if (err.name !== "AbortError" && current === state)
        el("status").textContent = current.hi ? "साझा नहीं कर पाए। लिंक कॉपी करें।" : "Sharing unavailable. Try copying the link.";
    }
  });
  el("copy").addEventListener("click", async () => {
    const current = state;
    try {
      await navigator.clipboard.writeText(current.href);
      if (state === current) el("status").textContent = current.hi ? "लिंक कॉपी हो गया" : "Link copied";
    } catch {
      if (state !== current || !dialog.open) return;
      const field = el("url");
      field.hidden = false;
      field.value = current.href;
      field.focus();
      field.select();
      el("status").textContent = current.hi ? "चुना हुआ लिंक कॉपी करें।" : "Copy the selected link.";
    }
  });
  window.NADITANTRA_SHARE = {
    open(result, language = document.getElementById("story-language").value) {
      item = result;
      el("language").value = language;
      render();
      dialog.showModal();
      dialog.scrollTop = 0;
    }
  };
})();
