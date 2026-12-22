/* Captions and narration share a script. Numeric evidence comes from the atlas. */
(function (root) {
  "use strict";
  const chapters = [
    {
      en: ["Source", "The Himalayas", "High in the Himalayas, the Yamuna begins.",
        "Follow her down to Delhi. What happens to the water along the way?"],
      hi: ["स्रोत", "हिमालय", "हिमालय की गोद में यमुना जन्म लेती है।",
        "आइए, यमुना के साथ दिल्ली तक चलें। रास्ते में पानी कैसे बदलता है?"],
    },
    {
      en: ["Water", "Wazirabad", "At Wazirabad, Delhi draws drinking water.",
        "Less fresh water flows past the barrage to dilute the wastewater ahead."],
      hi: ["पानी", "वज़ीराबाद", "वज़ीराबाद में दिल्ली पीने का पानी लेती है।",
        "आगे गंदा पानी मिलता है, पर नदी में साफ़ पानी कम बचता है।"],
    },
    {
      en: ["Drains", "Below Wazirabad", "Six hundred metres downstream, the river changes.",
        "The Najafgarh drain brings in wastewater. How much oxygen is left?"],
      hi: ["नाले", "वज़ीराबाद के आगे", "सिर्फ़ छह सौ मीटर आगे नदी बदल जाती है।",
        "नजफ़गढ़ नाला गंदा पानी यमुना में लाता है। यहाँ ऑक्सीजन का स्तर देखिए।"],
    },
    {
      en: ["Bridges", "Bridges and offerings", "Flowers float beneath the bridges.",
        "Plastic wrapping can follow them into the river. Where could we collect offerings with care?"],
      hi: ["पुल", "पुल और पूजा सामग्री", "पूजा के फूलों के साथ प्लास्टिक भी नदी में पहुँच सकता है।",
        "हम इन फूलों को सम्मान से कहाँ इकट्ठा कर सकते हैं?"],
    },
    {
      en: ["Foam", "Okhla", "Why does foam gather at Okhla?",
        "Water tumbles over the barrage. Detergents can trap air bubbles, keeping that foam afloat."],
      hi: ["झाग", "ओखला", "ओखला में झाग क्यों बनता है?",
        "गिरते पानी में बुलबुले बनते हैं। डिटर्जेंट की वजह से झाग देर तक रहता है।"],
    },
    {
      en: ["Data", "Monitoring the river", "When was this water tested?",
        "Delhi’s labs report monthly. Look at the dates before you compare two places."],
      hi: ["जाँच", "नदी की निगरानी", "हर जाँच उस वक़्त की तस्वीर है।",
        "दिल्ली में हर महीने रिपोर्ट आती है। दो जगहों की तुलना से पहले तारीख़ देखिए।"],
    },
    {
      en: ["Act", "Downstream of Delhi", "The Yamuna flows on beyond Delhi.",
        "Find a drain near you. See what’s being done, and tell us what you’ve seen."],
      hi: ["जुड़ें", "दिल्ली के आगे", "दिल्ली के आगे भी यमुना का सफ़र जारी है।",
        "पास का नाला चुनिए। वहाँ क्या काम हुआ है? जो देखा, हमें बताइए।"],
    },
  ];

  function caption(index, lang) {
    const [shortLabel, kicker, title, text] = chapters[index][lang];
    return { shortLabel, kicker, title, text };
  }

  // Only begin speech after a user gesture. A missing voice leaves captions usable.
  function narrator(onUnavailable) {
    let current, timer;
    function stop() {
      clearTimeout(timer);
      if (!current) return;
      current.onend = current.onerror = null;
      current = null;
      root.speechSynthesis?.cancel();
    }
    function speak(text, lang) {
      stop();
      const synth = root.speechSynthesis;
      if (!synth || !root.SpeechSynthesisUtterance) return onUnavailable();
      let voices;
      try { voices = synth.getVoices(); } catch { return onUnavailable(); }
      const matches = voices.filter(v => v.lang.toLowerCase().split(/[-_]/)[0] === lang);
      if (!matches.length) return onUnavailable();
      const line = new root.SpeechSynthesisUtterance(text);
      line.lang = lang === "hi" ? "hi-IN" : "en-IN";
      const voice = matches.find(v => v.lang === line.lang && v.localService) ||
        matches.find(v => v.localService) || matches.find(v => v.lang === line.lang) || matches[0];
      if (voice) { line.voice = voice; line.lang = voice.lang; }
      current = line;
      line.onend = () => {
        if (current !== line) return;
        clearTimeout(timer);
        current = null;
      };
      line.onerror = () => {
        if (current !== line) return;
        stop();
        onUnavailable();
      };
      timer = setTimeout(line.onerror, 35000);
      try { synth.speak(line); } catch { line.onerror?.(); }
    }
    return { speak, stop, busy: () => Boolean(current) };
  }

  function line(index, lang) {
    const { title, text } = caption(index, lang);
    return title + " " + text;
  }

  const api = { caption, count: chapters.length, narrator, line };
  if (typeof module !== "undefined") module.exports = api;
  else root.NADITANTRA_STORY = api;
})(globalThis);
