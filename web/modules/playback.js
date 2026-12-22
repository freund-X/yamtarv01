/* One player for all chapters. Reuse the media element to retain user activation
   on mobile. Media time drives progress, including while a clip buffers. */
(function (root) {
  "use strict";
  const story = typeof module !== "undefined" ? require("./story.js") : root.NADITANTRA_STORY;

  function track(index, lang) {
    const key = lang + "-" + (index + 1);
    const clip = root.NADITANTRA_AUDIO?.[key];
    if (!clip || clip.line !== story.line(index, lang)) return null;
    return { ...clip, url: "audio/tour/" + key + ".mp3?v=" + clip.version };
  }

  function duration(index, lang) {
    // Split the remaining minute between chapters as time to read the map.
    const times = Array.from({ length: story.count }, (_, i) => track(i, lang)?.ms || 60000 / story.count);
    const spare = 60000 - times.reduce((a, b) => a + b, 0);
    return times[index] + Math.max(0, spare / story.count);
  }

  function create(notify) {
    const media = root.Audio ? new root.Audio() : null;
    const fallback = story.narrator(() => {
      mode = "clock";
      notify("silent");
    });
    let mode = "idle", elapsed = 0, since = 0, revision = 0;
    let paused = true, watchdog, index, lang, total;
    const now = () => performance.now();
    function time() {
      if (mode === "clip") return media.currentTime * 1000;
      return paused ? elapsed : elapsed + now() - since;
    }
    function detach() {
      ++revision;
      clearTimeout(watchdog);
      if (media) {
        media.onerror = media.onended = media.ontimeupdate = null;
        media.pause();
      }
      fallback.stop();
    }
    function stop() {
      detach();
      mode = "idle";
      paused = true;
      elapsed = 0;
    }
    function clock(offset) {
      mode = "clock";
      elapsed = offset;
      since = now();
    }
    function deviceVoice() {
      detach();
      clock(0);
      mode = "device";
      notify("device");
      fallback.speak(story.line(index, lang), lang);
    }
    function playClip() {
      const current = ++revision;
      const fail = () => {
        if (revision !== current || paused || mode !== "clip") return;
        deviceVoice();
      };
      const arm = () => {
        if (revision !== current || paused || mode !== "clip") return;
        clearTimeout(watchdog);
        watchdog = setTimeout(fail, 7000);
      };
      media.ontimeupdate = arm;
      media.onerror = fail;
      media.onended = () => {
        if (revision !== current || paused) return;
        const end = time();
        detach();
        clock(end);
      };
      arm();
      try { media.play()?.catch(fail); } catch { fail(); }
    }
    function start(i, language, voiced, playing) {
      stop();
      index = i;
      lang = language;
      total = duration(index, lang);
      paused = !playing;
      notify("");
      clock(0);
      if (!voiced) return;
      const clip = track(index, lang);
      if (!media || !clip) {
        mode = "device";
        if (playing) deviceVoice();
        return;
      }
      mode = "clip";
      media.src = clip.url;
      media.currentTime = 0;
      if (playing) playClip();
    }
    function pause() {
      if (paused) return;
      elapsed = time();
      paused = true;
      detach();
    }
    function resume() {
      if (!paused || mode === "idle") return;
      paused = false;
      since = now();
      if (mode === "clip") playClip();
      if (mode === "device") deviceVoice();
    }
    function silence() {
      const offset = time();
      detach();
      clock(offset);
      notify("");
    }
    function progress() {
      const value = time() / total;
      return Math.min(mode === "clip" || fallback.busy() ? 0.995 : 1, value);
    }
    return { start, pause, resume, stop, silence, progress };
  }

  // Optional synthesized ripple and current. No ambient track is fetched.
  function river() {
    let context, gain;
    function open() {
      if (context) return;
      context = new root.AudioContext();
      gain = context.createGain();
      gain.gain.value = 0;
      gain.connect(context.destination);
      const rate = context.sampleRate;
      const bed = context.createBuffer(2, 8 * rate, rate);
      for (let side = 0; side < 2; side++) {
        const channel = bed.getChannelData(side);
        let low = 0, smooth = 0;
        for (let i = 0; i < channel.length; i++) {
          const t = i / rate;
          low += 0.13 * (Math.random() * 2 - 1 - low);
          smooth += 0.02 * (low - smooth);
          channel[i] = (low - smooth) * (0.65 + 0.12 * Math.sin(2 * Math.PI * t / 4 + side));
        }
        // Small rising tones break up the sound of the continuous current.
        for (let i = 0; i < 145; i++) {
          const start = Math.floor(Math.random() * channel.length);
          const f = 440 + Math.random() * 1350;
          for (let j = 0; j < rate * 0.085; j++) {
            const t = j / rate;
            channel[(start + j) % channel.length] += 0.04 * Math.sin(2 * Math.PI * f * t * (1 + t))
              * Math.sin(Math.PI * t / 0.085) * Math.exp(-34 * t);
          }
        }
      }
      const source = context.createBufferSource();
      source.buffer = bed;
      source.loop = true;
      source.connect(gain);
      source.start();
    }
    function play(on) {
      if (on && !context) {
        try { open(); } catch { close(); return false; }
      }
      if (!context) return true;
      if (on && context.state === "suspended") context.resume().catch(() => {});
      gain.gain.setTargetAtTime(on ? 0.105 : 0, context.currentTime, on ? 0.18 : 0.025);
      return true;
    }
    function close() {
      if (context) context.close().catch(() => {});
      context = gain = null;
    }
    return { play, close };
  }

  const api = { track, duration, create, river };
  if (typeof module !== "undefined") module.exports = api;
  else root.NADITANTRA_PLAYBACK = api;
})(globalThis);
