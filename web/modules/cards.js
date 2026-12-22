/* One public record produces the PNG, caption, deep link and social metadata.
   No form fields, device notes or current-page query strings are included. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined";
  const story = node ? require("./story.js") : root.NADITANTRA_STORY;
  const riverLimit = (node ? require("./assessment.js") : root.NADITANTRA_ASSESSMENT).limits.bod;
  const names = {
    palla: "पल्ला", wazirabad: "वज़ीराबाद", isbt: "आईएसबीटी पुल", ito: "आईटीओ पुल",
    nizamuddin: "निज़ामुद्दीन पुल", hindon_cut: "हिंडन कट", okhla_barrage: "ओखला बैराज",
    agra_canal_madanpur: "आगरा नहर, मदनपुर खादर", asgarpur: "असगरपुर",
    sonia_vihar_drain: "सोनिया विहार नाला", najafgarh_drain: "नजफ़गढ़ नाला",
    magazine_road_drain: "मैगज़ीन रोड नाला", sweeper_colony_drain: "स्वीपर कॉलोनी नाला",
    khyber_pass_drain: "खैबर पास नाला", metcalf_house_drain: "मेटकाफ़ हाउस नाला",
    isbt_drain: "आईएसबीटी नाला", tonga_stand_drain: "ताँगा स्टैंड नाला",
    moat_vijay_ghat_drain: "मोट (विजय घाट) नाला", shastri_park_drain: "शास्त्री पार्क नाला",
    kailash_nagar_drain: "कैलाश नगर नाला", civil_mill_drain: "सिविल मिल नाला",
    power_house_delhi_gate_drain: "पावर हाउस / दिल्ली गेट नाला", sen_nursing_home_drain: "सेन नर्सिंग होम नाला",
    drain_no_12a: "नाला संख्या 12ए", drain_no_14: "नाला संख्या 14", barapulla_drain: "बारापुला नाला",
    maharani_bagh_drain: "महारानी बाग नाला", abul_fazal_drain: "अबुल फ़ज़ल नाला",
    shahdara_drain: "शाहदरा नाला", rme_rd_180: "आरएमई / आरडी 180", jaitpur_drain: "जैतपुर नाला",
  };
  function dateLabel(iso, lang) {
    return new Date((iso.length === 7 ? iso + "-01" : iso) + "T00:00:00Z").toLocaleDateString(
      lang === "hi" ? "hi-IN" : "en-GB",
      { ...(iso.length === 7 ? {} : { day: "numeric" }), month: "long", year: "numeric", timeZone: "UTC" });
  }
  function drain(d, gaps) {
    return { type: "drain", id: d.id, name: d.name, date: gaps.sampling_date,
      bod: d.status === "flowing" ? d.bod : null, dry: d.status === "no_flow",
      limit: gaps.standards.drain_bod_mg_l, source: "DPCC", url: d.source_url };
  }
  function station(site, row) {
    if (!row || row.verification === "needs-review" || row.station_id !== site.id) return null;
    return { type: "station", id: site.id, name: site.name, date: row.month,
      bod: row.flags?.bod ? null : row.bod, limit: riverLimit, url: row.source_url,
      source: row.source_id === "dpcc_river_monthly" ? "DPCC" : row.source_id === "lok_sabha_2025_nwmp" ? "CPCB · Lok Sabha" : row.source_id };
  }
  function chapter(index, month, readings) {
    const site = [null, "wazirabad", "isbt", null, "okhla_barrage", null, "asgarpur"][index];
    const record = site && readings.find(r => r.station_id === site && r.month === month && r.verification !== "needs-review");
    return { type: "chapter", id: String(index + 1), date: month, site,
      result: record ? station({ id: site }, record) : null };
  }
  function describe(item, lang) {
    const hi = lang === "hi";
    const { type, id, date, bod, limit, dry, source } = item;
    const hash = new URLSearchParams({ [type]: id });
    if (type !== "drain") hash.set("month", date);
    hash.set("lang", lang);
    const slug = lang + "/" + type + "-" + id + "-" + date;
    // A drain has a rolling snapshot. Keep its page address when the next sample arrives.
    const pageSlug = type === "drain" ? lang + "/drain-" + id : slug;
    const base = { lang, type, slug, pageSlug, hash: "#" + hash, date: dateLabel(date, lang) };
    if (type === "chapter") {
      const scene = story.caption(Number(id) - 1, lang);
      const siteName = hi ? names[item.site] : { wazirabad: "Wazirabad", isbt: "ISBT", okhla_barrage: "Okhla", asgarpur: "Asgarpur" }[item.site];
      const result = item.result;
      const reading = item.site && (Number.isFinite(result?.bod)
        ? siteName + " BOD " + result.bod + " mg/L   ·   " + (hi ? "नदी का मानक " : "River benchmark ") + riverLimit + " mg/L"
        : siteName + (hi ? " · इस महीने BOD का आँकड़ा उपलब्ध नहीं है" : " · No BOD reading this month"));
      const summary = reading ? [scene.text, reading, base.date, result?.source].filter(Boolean).join(" · ") : scene.text;
      return { ...base, title: scene.title, reading, url: result?.url, source: result?.source, above: result?.bod > riverLimit, label: (hi ? "यमुना की कहानी" : "The Yamuna story") + "   /   " + id + " / " + story.count,
        detail: scene.text, summary, action: hi ? "नदी के साथ चलिए" : "Follow the river" };
    }
    const title = hi ? names[id] || item.name : item.name;
    const isDrain = type === "drain";
    const label = isDrain ? (hi ? "नाले की जाँच · BOD" : "Drain · Organic pollution (BOD)") :
      (hi ? "नदी की जाँच · BOD" : "River · Organic pollution (BOD)");
    const measured = Number.isFinite(bod);
    const above = measured && bod > limit;
    const times = Math.round(10 * bod / limit) / 10;
    const unit = hi ? "मि.ग्रा./ली." : "mg/L";
    const benchmark = isDrain ? (hi ? "नाले की सीमा" : "Drain limit") : (hi ? "नदी का मानक" : "River benchmark");
    let headline, detail;
    if (measured) {
      headline = above ? (times > 1 ? (hi ? "सीमा का " + times + " गुना" : times + "×") : (hi ? "सीमा से अधिक" : "Above limit"))
        : (hi ? "सीमा के भीतर" : "Within limit");
      detail = "BOD " + bod + " " + unit + "   ·   " + benchmark + " " + limit + " " + unit;
    } else {
      headline = dry ? (hi ? "बहाव नहीं था" : "No flow") : (hi ? "आँकड़ा उपलब्ध नहीं" : "No reading");
      detail = hi ? "इससे पानी की गुणवत्ता तय नहीं की जा सकती।" : "Water quality could not be assessed.";
    }
    const qualifier = measured && above && times > 1 ? (hi ? "जैविक प्रदूषण (BOD)" : "the BOD limit") : "";
    const explanation = hi ? "जैविक प्रदूषण (BOD) " + headline : "Organic pollution (BOD) " +
      (qualifier ? "was " + headline + " the limit" : "was " + headline.toLowerCase());
    const summary = [base.date, measured ? explanation : headline, detail, source].join(" · ");
    return { ...base, label, title, above, headline, qualifier, detail, summary, source, url: item.url,
      action: hi ? "जाँच का नतीजा देखें" : "View the evidence" };
  }

  // Static preview paths are enabled only by the Pages build. A local checkout
  // always has a usable fragment link, even when no preview files are present.
  function urls(info, page, previewBase) {
    const direct = new URL("index.html" + info.hash, page);
    const local = /^(localhost|127\..*|0\.0\.0\.0|\[::1\]|.*\.local|10\..*|192\.168\..*|172\.(1[6-9]|2\d|3[01])\..*)$/i.test(direct.hostname);
    const href = previewBase && !local ? new URL("share/" + info.pageSlug + ".html", previewBase).href : direct.href;
    return { href, local };
  }

  function draw(canvas, info, logo) {
    canvas.width = 1200;
    canvas.height = 630;
    const c = canvas.getContext("2d");
    const hi = info.lang === "hi";
    const family = hi ? '"Noto Sans Devanagari", "Nirmala UI", sans-serif' : 'Arial, "Liberation Sans", sans-serif';
    const white = "#f4fbfb", mint = "#82edcf", muted = "#bcd3d6";
    const accent = info.above ? "#ffb48c" : mint;
    const chapter = info.type === "chapter";
    const bg = c.createLinearGradient(0, 0, 1200, 630);
    bg.addColorStop(0, "#081920");
    bg.addColorStop(1, "#103a42");
    c.fillStyle = bg;
    c.fillRect(0, 0, 1200, 630);

    // Decorative river contour. The graphic does not encode a location or measurement.
    for (let i = -10; i <= 14; i++) {
      const x = 995 + i * 18;
      c.beginPath();
      c.moveTo(x + 54, -20);
      c.bezierCurveTo(x + 95, 155, x - 165, 146, x, 323);
      c.bezierCurveTo(x + 154, 482, x - 155, 450, x - 32, 660);
      c.strokeStyle = i === 0 ? mint : "rgba(102,219,206," + (0.32 - Math.abs(i) * 0.02) + ")";
      c.lineWidth = i === 0 ? 6 : 1.5;
      c.stroke();
    }
    for (const [radius, color] of [[48, "#183d44"], [34, accent], [26, "#0b2028"], [13, accent]]) {
      c.beginPath();
      c.arc(995, 323, radius, 0, 2 * Math.PI);
      c.fillStyle = color;
      c.fill();
    }
    function line(text, x, y, size, color, weight = 400, max = 760) {
      do { c.font = weight + " " + size-- + "px " + family; }
      while (c.measureText(text).width > max && size > 20);
      c.fillStyle = color;
      c.fillText(text, x, y, max);
    }
    function block(text, start, size, color, bold, count) {
      let lines;
      do {
        c.font = bold + " " + size + "px " + family;
        lines = [""];
        for (const word of text.split(" ")) {
          const last = lines.length - 1;
          const next = (lines[last] + " " + word).trim();
          if (c.measureText(next).width > 735) lines.push(word);
          else lines[last] = next;
        }
        if (lines.length <= count) break;
        size--;
      } while (size > 21);
      lines.forEach((s, i) => line(s, 64, start + i * size * 1.32, size, color, bold));
    }

    if (logo?.naturalWidth) c.drawImage(logo, 64, 46, 252, 45);
    else line("Naditantra", 64, 82, 36, mint, 700);
    line(info.label, 350, 82, 27, muted, 500, 500);
    c.fillStyle = "#34505b";
    c.fillRect(64, 116, 730, 2);
    c.fillRect(64, 508, 730, 2);
    if (chapter) {
      block(info.title, 191, 51, white, 700, 2);
      block(info.detail, 327, 32, muted, 400, info.reading ? 3 : 4);
      if (info.reading) line(info.reading, 64, 472, 32, accent, 700);
    } else {
      line(info.title, 64, 204, 55, white, 700);
      line(info.headline, 62, info.qualifier ? 324 : 365, info.qualifier ? (hi ? 83 : 122) : 88, accent, 700);
      if (info.qualifier) line(info.qualifier, 65, 395, 35, accent, 500);
      line(info.detail, 65, 465, 34, white, 500);
    }
    line((info.source || info.action) + "   /   " + info.date, 64, 576, 28, muted, 500);
    return canvas;
  }

  const api = { drain, station, chapter, describe, urls, draw, dateLabel };
  if (node) module.exports = api;
  else root.NADITANTRA_CARDS = api;
})(globalThis);
