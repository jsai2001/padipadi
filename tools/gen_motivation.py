#!/usr/bin/env python3
"""Build the motivation audios: a spoken script over a soft music bed.
Usage:
    python3 tools/gen_motivation.py start failed morning
    python3 tools/gen_motivation.py --all
    python3 tools/gen_motivation.py --lang te --all     # Telugu (tools/motivation/te/)
    python3 tools/gen_motivation.py --lang ta --all     # Tamil (tools/motivation/ta/)
Needs `pip install edge-tts numpy scipy lameenc soundfile`, and the music beds already
rendered (tools/gen_focus.py). Scripts live in tools/motivation/<id>.txt: one spoken line
per text line; a blank line starts a new paragraph (a longer pause).
Output: audio/motivation/<id>.mp3 and <id>.json (paragraph start times, so the app can
show the text in time with the voice).
The scripts are original writing. Nothing is copied from any speaker or video.
"""
import asyncio
import hashlib
import json
import sys
import tempfile
from pathlib import Path

import edge_tts
import lameenc
import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS = Path(__file__).resolve().parent / "motivation"
OUT = ROOT / "audio" / "motivation"
TMP = Path(tempfile.gettempdir()) / "padipadi-motivation"
SR = 44100
# language -> (voice, rate). Telugu and Tamil words are longer, so they run a little slower.
LANGS = {"en": ("en-IN-PrabhatNeural", "+18%"), "te": ("te-IN-MohanNeural", "+10%"), "ta": ("ta-IN-ValluvarNeural", "+10%")}
VOICE, RATE = LANGS["en"]
PITCH = "-2Hz"
LEAD_IN, LINE_GAP, PARA_GAP, TAIL = 2.5, 0.35, 1.1, 5.0

# id -> music bed (a track from audio/focus)
BEDS = {
    "start": "cinematic", "failed": "piano", "morning": "morning", "burnout": "calm", "bigday": "deepfocus",
    "compare": "romantic", "grind": "lofi", "low": "sleep", "money": "nostalgic", "consistency": "guitar",
}


async def speak(sem, text, path):
    if path.exists() and path.stat().st_size > 1000:
        return
    async with sem:
        for attempt in range(8):
            try:
                await edge_tts.Communicate(text, VOICE, rate=RATE, pitch=PITCH).save(str(path))
                if path.exists() and path.stat().st_size > 1000:
                    return
                raise RuntimeError("empty audio")
            except Exception:  # rate limits: back off and retry
                if path.exists():
                    path.unlink()
                if attempt == 7:
                    raise
                await asyncio.sleep(3 * 2 ** min(attempt, 4))


def load(path):
    x, sr = sf.read(str(path), always_2d=True)
    x = x.mean(axis=1)
    if sr != SR:
        g = np.gcd(SR, sr)
        x = resample_poly(x, SR // g, sr // g)
    # The voice service pads each clip with ~0.4 s of silence at both ends; trim it so the
    # pacing comes from our own gaps.
    loud = np.where(np.abs(x) > 0.01)[0]
    if len(loud):
        pad = int(0.06 * SR)
        x = x[max(0, loud[0] - pad):loud[-1] + pad]
    return x


def hp(x, fc):
    return sosfilt(butter(2, fc, "high", fs=SR, output="sos"), x)


def build(name, lang="en"):
    global VOICE, RATE
    VOICE, RATE = LANGS[lang]
    src = SCRIPTS / f"{name}.txt" if lang == "en" else SCRIPTS / lang / f"{name}.txt"
    out = OUT if lang == "en" else OUT / lang
    paras = [[l.strip() for l in block.splitlines() if l.strip()] for block in src.read_text(encoding="utf-8").split("\n\n")]
    paras = [p for p in paras if p]
    TMP.mkdir(exist_ok=True)
    jobs, files = [], []
    sem = asyncio.Semaphore(2)
    for p in paras:
        row = []
        for line in p:
            f = TMP / (hashlib.sha1(f"{VOICE}|{RATE}|{PITCH}|{line}".encode()).hexdigest()[:16] + ".mp3")
            jobs.append(speak(sem, line, f))
            row.append(f)
        files.append(row)

    async def run():
        await asyncio.gather(*jobs)

    asyncio.run(run())
    # lay the lines on a timeline
    parts, marks, t = [], [], LEAD_IN
    for p, row in zip(paras, files):
        marks.append({"t": round(t, 2), "text": " ".join(p)})
        for i, f in enumerate(row):
            seg = load(f)
            parts.append((t, seg))
            t += len(seg) / SR + (LINE_GAP if i < len(row) - 1 else PARA_GAP)
    total = t - PARA_GAP + TAIL
    n = int(total * SR)
    voice = np.zeros(n)
    for t0, seg in parts:
        i = int(t0 * SR)
        voice[i:i + len(seg)] += seg
    voice = hp(voice, 80)
    voice *= 0.1 / (np.sqrt(np.mean(voice[voice != 0] ** 2)) + 1e-9)
    voice = np.tanh(voice * 1.6) / 1.6  # gentle limiter so no word jumps out
    # music bed: a looped stretch of the track, quieter while the voice speaks
    bed = sf.read(str(ROOT / "audio" / "focus" / f"{BEDS[name]}.mp3"), always_2d=True)[0].T
    reps = int(np.ceil(n / bed.shape[1])) + 1
    bed = np.tile(bed, (1, reps))[:, :n]
    bed = bed * (0.05 / (np.sqrt(np.mean(bed ** 2)) + 1e-9))
    env = np.abs(voice)
    k = int(0.4 * SR)
    c = np.cumsum(np.concatenate([np.zeros(1), env]))
    env = np.concatenate([np.zeros(k // 2), (c[k:] - c[:-k]) / k, np.zeros(k - k // 2)])[:n]
    env = np.clip(env / (np.percentile(env, 95) + 1e-9), 0, 1)
    duck = 1 - 0.45 * env
    fade = np.ones(n)
    fi, fo = int(3 * SR), int(4.5 * SR)
    fade[:fi] = np.linspace(0, 1, fi)
    fade[-fo:] = np.linspace(1, 0, fo)
    mix = np.stack([voice, voice]) + bed * duck * fade
    mix *= 0.9 / max(np.max(np.abs(mix)), 1e-9)
    out.mkdir(parents=True, exist_ok=True)
    enc = lameenc.Encoder()
    enc.set_bit_rate(64)
    enc.set_in_sample_rate(SR)
    enc.set_channels(2)
    enc.set_quality(2)
    data = enc.encode((np.clip(mix.T, -1, 1) * 32767).astype("<i2").tobytes()) + enc.flush()
    (out / f"{name}.mp3").write_bytes(data)
    (out / f"{name}.json").write_text(json.dumps({"id": name, "duration": round(total, 1), "paras": marks}, ensure_ascii=False), encoding="utf-8")
    print(f"{lang}/{name}: {total / 60:.1f} min, {len(data) / 1e6:.1f} MB, {len(paras)} paragraphs")


if __name__ == "__main__":
    args = sys.argv[1:]
    lang = "en"
    if "--lang" in args:
        i = args.index("--lang")
        lang = args[i + 1]
        del args[i:i + 2]
    if not args:
        sys.exit(__doc__)
    for name in (list(BEDS) if "--all" in args else args):
        build(name, lang)
