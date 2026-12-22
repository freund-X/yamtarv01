"""Generate Naditantra's static tour MP3s. No models or service keys go in web/."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import subprocess

import lameenc
import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web/audio/tour"
RATE = 24000
# Tune for natural pauses and approximately one minute per complete tour.
SPEED = {"en": [0.93, 0.96, 0.99, 0.98, 0.96, 0.95, 0.94],
         "hi": [1.00, 1.03, 1.02, 1.04, 1.02, 1.02, 1.04]}
VOICES = {"en": "af_heart", "hi": "hf_alpha"}
# eSpeak's English defaults drop the L in Okhla and stress the wrong syllable in Yamuna.
SOUNDS = {
    "jæmˈuːnə": "jˈʌmʊnɑː",
    "wæzˈɜːɹɐbˌɑːd": "wəzˌiːɹɑːbˈɑːd",
    "nˈædʒɐfɡˌɑːɹ": "nˈʌdʒəfɡˌʌɹ",
    "ˈɑːkə": "ˈoʊklɑː",
    "nˌəɟəfəɡˈʌr.h": "nˌəɟəf ɡˈʌɾʰ",
}


def local_generator(folder):
    import onnxruntime as rt
    from kokoro_onnx import Kokoro
    opts = rt.SessionOptions()
    opts.intra_op_num_threads = 4
    session = rt.InferenceSession(str(folder / "kokoro-v1.0.onnx"), opts,
                                  providers=["CPUExecutionProvider"])
    model = Kokoro.from_session(session, str(folder / "voices-v1.0.bin"))

    def render(lang, index, line):
        sounds = model.tokenizer.phonemize(line.replace("।", "."), "hi" if lang == "hi" else "en-us")
        for original, preferred in SOUNDS.items():
            sounds = sounds.replace(original, preferred)
        return model.create(sounds, voice=VOICES[lang], speed=SPEED[lang][index], is_phonemes=True)

    return render


def chirp_generator():
    from google.cloud import texttospeech as tts
    client = tts.TextToSpeechClient()

    def render(lang, index, line):
        locale = lang + "-IN"
        result = client.synthesize_speech(
            input=tts.SynthesisInput(text=line),
            voice=tts.VoiceSelectionParams(language_code=locale, name=locale + "-Chirp3-HD-Sulafat"),
            audio_config=tts.AudioConfig(audio_encoding=tts.AudioEncoding.LINEAR16, sample_rate_hertz=RATE))
        return sf.read(io.BytesIO(result.audio_content), dtype="float32")

    return render


def encode(samples, rate):
    if rate != RATE or samples.ndim != 1 or not np.isfinite(samples).all():
        raise ValueError("Expected finite 24 kHz mono samples")
    speech = np.flatnonzero(np.abs(samples) > 0.01)
    if not len(speech):
        raise ValueError("Silent clip")
    samples = samples[max(0, speech[0] - 1440):speech[-1] + 2400].copy()
    if not 2 * RATE < len(samples) < 20 * RATE:
        raise ValueError("Unexpected chapter length")
    samples *= min(0.10 / np.sqrt(np.mean(samples**2)), 0.91 / np.max(np.abs(samples)))
    fade = np.linspace(0, 1, 200)
    samples[:200] *= fade
    samples[-200:] *= fade[::-1]
    audio = np.pad(samples, (2400, 4800))
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(80)
    encoder.set_in_sample_rate(RATE)
    encoder.set_channels(1)
    encoder.set_quality(2)
    return bytes(encoder.encode((audio * 32767).astype("<i2").tobytes()) + encoder.flush())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--model-dir", type=Path, help="Local Kokoro ONNX and voice directory")
    source.add_argument("--chirp", action="store_true", help="Use Google Cloud credentials, billable API")
    parser.add_argument("--chapter", choices=[f"{l}-{i}" for l in VOICES for i in range(1, 8)])
    args = parser.parse_args()
    render = chirp_generator() if args.chirp else local_generator(args.model_dir)
    lines = json.loads(subprocess.check_output(["node", "-e", """
      const story = require('./web/modules/story');
      console.log(JSON.stringify(Object.fromEntries(['en','hi'].map(lang =>
        [lang,Array.from({length:story.count},(_,i)=>story.line(i,lang))]))));
    """], cwd=ROOT, encoding="utf-8"))
    manifest = OUT / "manifest.js"
    prefix = "globalThis.NADITANTRA_AUDIO = "
    records = json.loads(manifest.read_text("utf8").removeprefix(prefix).rstrip(";\n")) if args.chapter else {}
    pending = {}
    for lang, chapters in lines.items():
        for i, line in enumerate(chapters):
            key = f"{lang}-{i + 1}"
            if args.chapter and key != args.chapter:
                if records[key]["line"] != line:
                    raise ValueError(f"{key} also changed. Rebuild the whole tour.")
                continue
            data = encode(*render(lang, i, line))
            pending[key] = data
            records[key] = {"line": line, "voice": "Chirp3-HD-Sulafat" if args.chirp else VOICES[lang],
                            "ms": round(sf.info(io.BytesIO(data)).duration * 1000),
                            "version": hashlib.sha256(data).hexdigest()[:12]}
            print(key, records[key]["ms"], "ms", flush=True)
    OUT.mkdir(exist_ok=True, parents=True)
    for key, data in pending.items():
        (OUT / f"{key}.mp3").write_bytes(data)
    manifest.write_text(prefix + json.dumps(records, ensure_ascii=False, indent=2) + ";\n", encoding="utf8")


if __name__ == "__main__":
    main()
