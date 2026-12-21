/* Captions and narration share a script. Numeric evidence comes from the atlas. */
(function (root) {
  "use strict";
  const chapters = [
    {
      en: ["Source", "The Himalayan source", "The Yamuna begins in the Himalayas.",
        "From the Yamunotri glacier, the river travels towards the plains. At Hathnikund, canals take much of its flow."],
      hi: ["स्रोत", "हिमालय से शुरुआत", "यमुना हिमालय से निकलती है।",
        "यमुनोत्री हिमनद से नदी मैदानों की ओर बढ़ती है। हथिनीकुंड में इसका काफ़ी पानी नहरों में चला जाता है।"],
    },
    {
      en: ["Water", "Wazirabad", "Delhi draws drinking water at Wazirabad.",
        "The barrage holds water back. Less fresh water remains downstream to dilute wastewater."],
      hi: ["पानी", "वज़ीराबाद", "दिल्ली को वज़ीराबाद से पीने का पानी मिलता है।",
        "बैराज पानी रोकता है। आगे नदी में कम साफ़ पानी बचता है, इसलिए गंदा पानी मिलने पर प्रदूषण का असर बढ़ता है।"],
    },
    {
      en: ["Drains", "Below Wazirabad", "A major drain joins the river.",
        "Just 600 metres below Wazirabad, the Najafgarh Drain carries wastewater into the Yamuna."],
      hi: ["नाले", "वज़ीराबाद के आगे", "एक बड़ा नाला यमुना में मिलता है।",
        "वज़ीराबाद से सिर्फ़ छह सौ मीटर आगे नजफ़गढ़ नाला गंदा पानी यमुना में लाता है।"],
    },
    {
      en: ["Bridges", "Bridges and visarjan", "What reaches the river from bridges?",
        "When worshippers return flowers to the river, plastic wrapping can go in too. Where could people leave offerings instead?"],
      hi: ["पुल", "पुल और विसर्जन", "पुलों से नदी में क्या पहुँचता है?",
        "फूलों के साथ प्लास्टिक की थैलियाँ भी नदी में जा सकती हैं। पूजा की सामग्री सम्मान से इकट्ठा करने की जगह कहाँ बन सकती है?"],
    },
    {
      en: ["Foam", "Okhla", "Why does foam collect at Okhla?",
        "Water tumbles over the barrage. Detergents in the water can trap bubbles and form persistent foam."],
      hi: ["झाग", "ओखला", "ओखला में झाग क्यों जमा होता है?",
        "बैराज से पानी गिरता है तो उसमें बुलबुले बनते हैं। पानी में मिले डिटर्जेंट की वजह से झाग देर तक रह सकता है।"],
    },
    {
      en: ["Data", "Monitoring the river", "How recently was the water tested?",
        "Delhi’s river samples come from monthly lab reports. Sensors elsewhere in the basin have separate observation dates."],
      hi: ["जाँच", "नदी की निगरानी", "पानी की जाँच कब हुई थी?",
        "दिल्ली में नदी के पानी की जाँच की रिपोर्ट हर महीने आती है। दूसरे इलाकों के सेंसर के आँकड़ों की तारीखें अलग हैं।"],
    },
    {
      en: ["Next", "Downstream of Delhi", "What happens downstream of Okhla?",
        "Follow the water to Asgarpur. Check what work is planned at each drain and share what you’ve seen."],
      hi: ["आगे", "दिल्ली के आगे", "ओखला के बाद क्या होता है?",
        "नदी के साथ असगरपुर तक चलिए। देखिए किस नाले पर क्या काम होना है और बताइए कि आपने वहाँ क्या देखा।"],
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

  const api = { caption, count: chapters.length, narrator };
  if (typeof module !== "undefined") module.exports = api;
  else root.YAMTAR_STORY = api;
})(globalThis);
