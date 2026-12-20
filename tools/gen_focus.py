#!/usr/bin/env python3
"""Synthesize the Focus-mode background loops (no samples, no copyrighted material).
Usage:
    python3 tools/gen_focus.py calm lofi electronic     # only these
    python3 tools/gen_focus.py --all
Needs `pip install numpy scipy lameenc` (not dependencies of the app). Output:
audio/focus/<id>.mp3, stereo 44.1 kHz. Every sound is added to the timeline with
wrap-around and every reverb/delay is circular, so the end of a loop flows straight into
its start. A fixed random seed makes the output repeatable.
"""
import sys
import urllib.request
from pathlib import Path

import lameenc
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

SR = 44100
OUT = Path(__file__).resolve().parent.parent / "audio" / "focus"


def mtof(m):
    return 440.0 * 2 ** ((np.asarray(m, dtype=float) - 69) / 12)


def lp(x, fc, order=2):
    return sosfilt(butter(order, fc, "low", fs=SR, output="sos"), x, axis=-1)


def hp(x, fc, order=2):
    return sosfilt(butter(order, fc, "high", fs=SR, output="sos"), x, axis=-1)


def tvec(seconds):
    return np.arange(int(seconds * SR)) / SR


class Mix:
    """A looping stereo timeline: adding past the end wraps to the start."""

    def __init__(self, seconds):
        self.n = int(seconds * SR)
        self.buf = np.zeros((2, self.n))

    def add(self, t0, sig, gain=1.0, pan=0.0):
        a = (pan + 1) * np.pi / 4
        gl, gr = np.cos(a) * gain, np.sin(a) * gain
        i = int(round(t0 * SR)) % self.n
        pos = 0
        while pos < len(sig):
            take = min(len(sig) - pos, self.n - i)
            seg = sig[pos:pos + take]
            self.buf[0, i:i + take] += seg * gl
            self.buf[1, i:i + take] += seg * gr
            pos += take
            i = 0


def circ_reverb(stereo, rt=3.0, damp=3500, rng=None):
    """Circular convolution with a decaying-noise impulse response (different per channel)."""
    n = stereo.shape[1]
    out = np.zeros_like(stereo)
    t = tvec(rt * 1.3)
    for ch in range(2):
        ir = rng.standard_normal(len(t)) * np.exp(-6.9 * t / rt)
        ir = lp(ir, damp)
        ir[: int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))
        ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
        full = fftconvolve(stereo[ch], ir)
        out[ch] = full[:n]
        out[ch, : len(full) - n] += full[n:]
    return out


def circ_delay(stereo, seconds, feedback=0.4, taps=5, cross=True):
    out = stereo.copy()
    d = int(seconds * SR)
    for k in range(1, taps + 1):
        g = feedback ** k
        rolled = np.roll(stereo, d * k, axis=1)
        out += (rolled[::-1] if cross else rolled) * g
    return out


def finish(mix, name, rng, rev_mix, rt, rms=0.1, extra=None):
    x = mix.buf
    wet = circ_reverb(x, rt=rt, rng=rng)
    x = x * (1 - rev_mix) + wet * rev_mix * 1.6
    if extra:
        x = extra(x)
    x = hp(x, 28)
    # Same loudness for every track (RMS), with a soft limiter for the peaks.
    x = x * (rms / (np.sqrt(np.mean(x ** 2)) + 1e-9))
    x = 0.9 * np.tanh(x / 0.9)
    # Tiny fades only guard against a click at the file edge; the content itself loops.
    f = int(0.004 * SR)
    x[:, :f] *= np.linspace(0, 1, f)
    x[:, -f:] *= np.linspace(1, 0, f)
    OUT.mkdir(parents=True, exist_ok=True)
    enc = lameenc.Encoder()
    enc.set_bit_rate(128)
    enc.set_in_sample_rate(SR)
    enc.set_channels(2)
    enc.set_quality(2)
    pcm = (np.clip(x.T, -1, 1) * 32767).astype("<i2").tobytes()
    data = enc.encode(pcm) + enc.flush()
    path = OUT / f"{name}.mp3"
    path.write_bytes(data)
    print(f"{name}: {x.shape[1] / SR:.0f}s loop, {len(data) / 1e6:.1f} MB")


# ---------------------------------------------------------------- instruments
def rhodes(f, dur, vel=1.0):
    t = tvec(dur + 1.2)
    idx = 1.6 * np.exp(-t * 3.2) + 0.25
    ph = 2 * np.pi * f * t
    y = np.sin(ph + idx * np.sin(ph)) * np.exp(-t * 1.5)
    y += 0.12 * np.sin(2 * np.pi * f * 7 * t) * np.exp(-t * 10)
    rel = np.clip((dur + 0.3 - t) / 0.3, 0, 1)
    att = np.clip(t / 0.004, 0, 1)
    return y * rel * att * vel * 0.5


def pad(f, dur, detunes=(-8, -3, 3, 8)):
    t = tvec(dur)
    y = np.zeros_like(t)
    for c in detunes:
        ff = f * 2 ** (c / 1200)
        y += np.sin(2 * np.pi * ff * t) + 0.35 * np.sin(4 * np.pi * ff * t + 1) + 0.12 * np.sin(6 * np.pi * ff * t + 2)
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 2
    return y / len(detunes) * env


def bell(f, dur=4.0):
    t = tvec(dur)
    y = np.zeros_like(t)
    for ratio, amp, dec in ((1, 1, 1.4), (2.76, 0.35, 2.4), (5.4, 0.15, 3.5), (8.9, 0.06, 5)):
        y += amp * np.sin(2 * np.pi * f * ratio * t) * np.exp(-t * dec)
    return y * np.clip(t / 0.003, 0, 1) * 0.4


def kick(vol=1.0, dur=0.32):
    t = tvec(dur)
    freq = 45 + 90 * np.exp(-t * 28)
    ph = 2 * np.pi * np.cumsum(freq) / SR
    return np.tanh(np.sin(ph) * 1.4) * np.exp(-t * 11) * vol


def snare(rng, vol=1.0, dur=0.22):
    t = tvec(dur)
    n = hp(rng.standard_normal(len(t)), 1500) * np.exp(-t * 20)
    tone = np.sin(2 * np.pi * 185 * t) * np.exp(-t * 28)
    return (n * 0.6 + tone * 0.5) * vol


def hat(rng, vol=1.0, dur=0.06, open_=False):
    d = 0.22 if open_ else dur
    t = tvec(d)
    return hp(rng.standard_normal(len(t)), 7000) * np.exp(-t * (14 if open_ else 55)) * vol


def pluck(f, dur=0.3, bright=2200):
    t = tvec(dur)
    ph = (f * t) % 1.0
    saw = 2 * ph - 1
    y = lp(saw, bright) * np.exp(-t * 9)
    return y * np.clip(t / 0.002, 0, 1)


def sub(f, dur):
    t = tvec(dur)
    y = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t)
    return y * np.clip(t / 0.01, 0, 1) * np.clip((dur - t) / 0.05, 0, 1)


# ---------------------------------------------------------------------- genres
def make_calm(rng):
    secs = 240.0
    m = Mix(secs)
    chords = [  # Cmaj9, Am9, Fmaj7#11, G6/9, Em7, Dm9 (slow, bright, unresolved)
        [36, 48, 55, 59, 62, 64], [33, 45, 52, 59, 60, 67], [29, 41, 48, 52, 57, 59],
        [31, 43, 50, 57, 59, 64], [28, 40, 47, 55, 59, 62], [38, 50, 53, 57, 60, 64],
    ]
    step = 12.0
    for k in range(int(secs / step)):
        for j, note in enumerate(chords[k % len(chords)]):
            m.add(k * step - 2.0, pad(mtof(note), step + 4.0), gain=0.11 if note > 40 else 0.08, pan=(j - 2.5) * 0.28)
    # airy texture: slowly breathing filtered noise
    t = tvec(secs)
    wind = lp(rng.standard_normal(len(t)), 900)
    breath = 0.55 + 0.45 * np.sin(2 * np.pi * t / 30.0 - 1.2) ** 2
    m.add(0, wind * breath, gain=0.045, pan=0.0)
    # soft bells from a pentatonic set, sparse
    scale = [72, 74, 76, 79, 81, 84]
    tt = 3.0
    while tt < secs - 4:
        m.add(tt, bell(mtof(rng.choice(scale)), 5.0), gain=rng.uniform(0.18, 0.33), pan=rng.uniform(-0.8, 0.8))
        tt += rng.uniform(5.5, 10.5)

    def extra(x):
        return circ_delay(x, 0.62, feedback=0.35, taps=3)

    finish(m, "calm", rng, rev_mix=0.42, rt=5.0, rms=0.12, extra=extra)


def make_lofi(rng):
    bpm = 76.0
    beat = 60 / bpm
    bars = 76
    secs = bars * 4 * beat
    m = Mix(secs)
    sw = 0.58  # swing: off-beat 8ths land late
    prog = [  # (bass root, chord)
        (38, [53, 57, 60, 64]), (43, [53, 59, 64, 69]), (36, [52, 55, 59, 62]), (45, [55, 60, 64, 71]),
    ]
    motif_scale = [72, 74, 76, 79, 81, 69]
    for bar in range(bars):
        t0 = bar * 4 * beat
        root, chord = prog[bar % 4]
        for j, note in enumerate(chord):
            m.add(t0 + j * 0.018 + rng.uniform(0, 0.01), rhodes(mtof(note), 2.6 * beat, vel=rng.uniform(0.75, 1.0)), gain=0.4, pan=(j - 1.5) * 0.25)
            m.add(t0 + beat * (1 + sw) + j * 0.015, rhodes(mtof(note), 1.2 * beat, vel=0.55), gain=0.3, pan=(j - 1.5) * 0.25)
        m.add(t0, sub(mtof(root), beat * 1.8), gain=0.26)
        m.add(t0 + beat * 2.5, sub(mtof(root + (7 if bar % 2 else 12)), beat * 1.0), gain=0.18)
        # drums
        m.add(t0, kick(0.9), gain=0.45)
        if bar % 2 == 0:
            m.add(t0 + beat * (1 + sw) * 1.0 + beat * 1.0, kick(0.6), gain=0.3)
        m.add(t0 + beat * 1, snare(rng, 0.7), gain=0.35, pan=0.1)
        m.add(t0 + beat * 3, snare(rng, 0.7), gain=0.35, pan=0.1)
        for e in range(8):
            off = (e // 2) * beat + (sw * beat if e % 2 else 0)
            m.add(t0 + off, hat(rng, rng.uniform(0.35, 0.7)), gain=0.28, pan=0.3)
        # sparse melody, two phrases of every four bars
        if bar % 8 in (2, 3, 6) and rng.random() < 0.9:
            for e in rng.choice(8, size=rng.integers(2, 5), replace=False):
                off = (e // 2) * beat + (sw * beat if e % 2 else 0)
                m.add(t0 + off, rhodes(mtof(rng.choice(motif_scale)), 0.6 * beat, vel=0.6), gain=0.32, pan=0.35)

    def extra(x):
        # tape: slow pitch wobble, dull top end, vinyl dust
        n = x.shape[1]
        t = np.arange(n) / SR
        warp = t + 0.0016 * np.sin(2 * np.pi * 0.43 * t) + 0.0007 * np.sin(2 * np.pi * 1.9 * t)
        warp = (warp - warp[0]) % (n / SR)  # keep it circular
        idx = warp * SR
        x = np.stack([np.interp(idx, np.arange(n), x[c], period=n) for c in range(2)])
        x = lp(x, 6200)
        dust = np.zeros(n)
        hits = rng.integers(0, n, size=int(secs * 3.5))
        dust[hits] = rng.uniform(0.2, 1.0, size=len(hits)) * rng.choice([-1, 1], size=len(hits))
        dust = lp(dust, 7500) * 0.5 + lp(rng.standard_normal(n), 3000) * 0.012
        return x + dust * 0.05

    finish(m, "lofi", rng, rev_mix=0.16, rt=1.8, rms=0.1, extra=extra)


def make_electronic(rng):
    bpm = 120.0
    beat = 60 / bpm
    bars = 120
    secs = bars * 4 * beat
    m = Mix(secs)
    n = m.n
    roots = [33, 29, 36, 31]  # A, F, C, G (two bars each)
    chords = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]]
    bed = Mix(secs)  # sidechained layer: pads, bass, arp
    arp_len = 16
    for bar in range(bars):
        t0 = bar * 4 * beat
        k = (bar // 2) % 4
        for beat_i in range(4):
            m.add(t0 + beat_i * beat, kick(1.0), gain=0.5)
            m.add(t0 + beat_i * beat + beat / 2, hat(rng, 0.9, open_=True), gain=0.16, pan=0.35)
        for e in range(16):
            if e % 2 == 1 and rng.random() < 0.6:
                m.add(t0 + e * beat / 4, hat(rng, rng.uniform(0.3, 0.6)), gain=0.1, pan=-0.3)
        if bar % 4 >= 1:
            m.add(t0 + beat, snare(rng, 0.5), gain=0.16, pan=0.0)
            m.add(t0 + 3 * beat, snare(rng, 0.5), gain=0.16, pan=0.0)
        # sub bass, syncopated 16ths
        for step in (2, 5, 7, 10, 14) if bar % 2 == 0 else (3, 6, 10, 11, 15):
            bed.add(t0 + step * beat / 4, sub(mtof(roots[k] + (12 if step in (7, 15) else 0)), beat * 0.5), gain=0.3)
        if bar % 2 == 0:
            for j, note in enumerate(chords[k]):
                bed.add(t0 - 0.2, pad(mtof(note + 12), 8 * beat + 0.8), gain=0.12, pan=(j - 1) * 0.5)
        # arpeggio: gentle, grows and fades over 32 bars
        swell = 0.35 + 0.65 * np.sin(np.pi * ((bar % 32) / 32.0)) ** 2
        pool = [c + 12 for c in chords[k]] + [chords[k][0] + 24, chords[k][1] + 24]
        for e in range(arp_len):
            if rng.random() < 0.72:
                note = pool[(e * 3 + bar) % len(pool)]
                bed.add(t0 + e * beat / 4, pluck(mtof(note), 0.28), gain=0.16 * swell, pan=0.4 * np.sin(e))
    t = np.arange(n) / SR
    duck = 1 - 0.6 * np.exp(-((t % beat)) / 0.11)
    m.buf += bed.buf * duck

    def extra(x):
        x = circ_delay(x, beat * 0.75, feedback=0.3, taps=3)
        return lp(x, 14000)

    finish(m, "electronic", rng, rev_mix=0.2, rt=2.2, rms=0.1, extra=extra)


# ============================================================== more instruments
QUAL = {
    "maj": [0, 4, 7], "min": [0, 3, 7], "maj7": [0, 4, 7, 11], "m7": [0, 3, 7, 10], "7": [0, 4, 7, 10],
    "m9": [3, 7, 10, 14], "maj9": [4, 7, 11, 14], "sus": [0, 5, 7, 10], "dim": [0, 3, 6, 9],
}


def voicing(root, q, lo=53, n=4):
    """Close voicing inside one octave above `lo`."""
    return sorted(((root + i - lo) % 12) + lo for i in QUAL[q])[:n]


def piano(f, dur, vel=1.0):
    t = tvec(dur + 1.4)
    y = np.zeros_like(t)
    for k, a in enumerate((1.0, 0.7, 0.45, 0.28, 0.18, 0.1, 0.06), start=1):
        fk = f * k * (1 + 0.0003 * k * k)
        y += a * np.sin(2 * np.pi * fk * t + k) * np.exp(-t * (0.9 + 0.8 * k) * (1 + f / 1500))
    return y * np.clip(t / 0.003, 0, 1) * np.clip((dur + 1.2 - t) / 1.2, 0, 1) * vel * 0.35


def strings(f, dur, vel=1.0):
    t = tvec(dur + 0.8)
    y = np.zeros_like(t)
    for c in (-9, 0, 9):
        ff = f * 2 ** (c / 1200)
        ph = 2 * np.pi * ff * t + 0.5 * np.sin(2 * np.pi * 5.2 * t + c)
        for k in range(1, 9):
            y += np.sin(k * ph) / k
    y = lp(y, 2400)
    env = np.clip(t / 0.55, 0, 1) * np.clip((dur + 0.8 - t) / 0.8, 0, 1)
    return y * env * vel * 0.18


def marimba(f, dur, vel=1.0):
    t = tvec(dur + 0.5)
    y = np.sin(2 * np.pi * f * t) * np.exp(-t * 6) + 0.35 * np.sin(2 * np.pi * 3.9 * f * t) * np.exp(-t * 20)
    return y * np.clip(t / 0.002, 0, 1) * vel * 0.5


def musicbox(f, dur=0.0, vel=1.0):
    t = tvec(2.8)
    y = np.sin(2 * np.pi * f * t) * np.exp(-t * 2.4) + 0.3 * np.sin(2 * np.pi * 2.76 * f * t) * np.exp(-t * 5) + 0.12 * np.sin(2 * np.pi * 5.4 * f * t) * np.exp(-t * 9)
    return y * np.clip(t / 0.002, 0, 1) * vel * 0.4


def bowl(f, dur=16.0):
    t = tvec(dur)
    y = np.zeros_like(t)
    for ratio, amp, dec in ((1.0, 1.0, 0.28), (2.71, 0.45, 0.4), (5.15, 0.18, 0.7)):
        for beat_hz in (-1.4, 1.4):
            y += amp * np.sin(2 * np.pi * (f * ratio + beat_hz * ratio * 0.3) * t) * np.exp(-t * dec)
    return y * np.clip(t / 0.18, 0, 1) * 0.25


def pluck_sine(f, dur=0.5, vel=1.0):
    t = tvec(dur)
    return np.sin(2 * np.pi * f * t) * np.exp(-t * 7) * np.clip(t / 0.003, 0, 1) * vel * 0.5


INSTR = {"rhodes": rhodes, "piano": piano, "strings": strings, "marimba": marimba, "musicbox": musicbox, "pluck": pluck_sine}


def tape_fx(x, rng, secs, dust=0.05):
    n = x.shape[1]
    t = np.arange(n) / SR
    warp = t + 0.0016 * np.sin(2 * np.pi * 0.43 * t) + 0.0007 * np.sin(2 * np.pi * 1.9 * t)
    warp = (warp - warp[0]) % (n / SR)
    idx = warp * SR
    x = np.stack([np.interp(idx, np.arange(n), x[c], period=n) for c in range(2)])
    x = lp(x, 6200)
    if dust:
        d = np.zeros(n)
        hits = rng.integers(0, n, size=int(secs * 3.5))
        d[hits] = rng.uniform(0.2, 1.0, size=len(hits)) * rng.choice([-1, 1], size=len(hits))
        d = lp(d, 7500) * 0.5 + lp(rng.standard_normal(n), 3000) * 0.012
        x = x + d * dust
    return x


# ======================================================== generic band (chords + bass + drums + melody)
def make_band(name, rng, cfg):
    bpm = cfg["bpm"]
    beat = 60 / bpm
    bars = cfg.get("bars", int(round(bpm)))  # bars == bpm gives a 240 s loop
    secs = bars * 4 * beat
    m = Mix(secs)
    sw = cfg.get("swing", 0.5)
    prog = cfg["prog"]
    bpc = cfg.get("bpc", 1)
    inst = INSTR[cfg.get("inst", "rhodes")]

    def at(b):  # swing: off-beat eighths land late
        fl = int(b)
        return fl + sw if abs((b - fl) - 0.5) < 1e-6 else b

    for bar in range(bars):
        t0 = bar * 4 * beat
        ci = (bar // bpc) % len(prog)
        local = bar % bpc
        root, q = prog[ci]
        nroot, _ = prog[(ci + 1) % len(prog)]
        chord = voicing(root, q)
        if cfg.get("pad") and local == 0:
            pk = cfg["pad"]
            for j, note in enumerate(chord + [root + 12 if root < 40 else root]):
                m.add(t0 - 0.1, strings(mtof(note), bpc * 4 * beat, 1.0) if pk.get("kind") == "strings" else pad(mtof(note), bpc * 4 * beat + 0.8),
                      gain=pk["gain"], pan=(j - 2) * 0.3)
        for b, d, v in cfg.get("comp", []):
            for j, note in enumerate(chord):
                m.add(t0 + at(b) * beat + j * cfg.get("strum", 0.013) + rng.uniform(0, 0.008), inst(mtof(note), d * beat, vel=v * rng.uniform(0.8, 1.0)),
                      gain=cfg.get("comp_gain", 0.4), pan=(j - 1.5) * 0.25)
        arp = cfg.get("arp")
        if arp:
            pool = chord + [chord[0] + 12, chord[1] + 12]
            for idx, b in enumerate(arp["steps"]):
                note = pool[arp["order"][idx % len(arp["order"])] % len(pool)]
                m.add(t0 + at(b) * beat, inst(mtof(note), arp.get("dur", 1.0) * beat, vel=rng.uniform(0.6, 0.95)), gain=arp.get("gain", 0.35), pan=(idx % 4 - 1.5) * 0.2)
        bs = cfg.get("bass")
        if bs:
            third = 3 if q in ("min", "m7", "m9") else 4
            if bs["kind"] == "walk":
                steps = [root, root + third, root + 7, (nroot - 1 if nroot > root else nroot + 1)]
                for i, note in enumerate(steps):
                    m.add(t0 + i * beat, sub(mtof(note + (12 if note < 34 else 0)), beat * 0.9), gain=bs["gain"])
            else:
                for b, d, semi in bs["pat"]:
                    m.add(t0 + at(b) * beat, sub(mtof(root + semi), d * beat), gain=bs["gain"])
        dr = cfg.get("drums")
        if dr:
            for b in dr.get("kick", []):
                m.add(t0 + at(b) * beat, kick(dr.get("kick_vol", 0.8)), gain=dr.get("kick_gain", 0.4))
            for b in dr.get("snare", []):
                m.add(t0 + at(b) * beat, snare(rng, 0.6), gain=dr.get("snare_gain", 0.3), pan=0.1)
            if dr.get("hat"):
                step = 0.5 if dr["hat"] == "8" else 0.25
                for i in range(int(4 / step)):
                    if rng.random() < dr.get("hat_prob", 1.0):
                        m.add(t0 + at(i * step) * beat, hat(rng, rng.uniform(0.35, 0.7)), gain=dr.get("hat_gain", 0.25), pan=0.3)
            if dr.get("ride"):
                for b in (0, 1, 1.5, 2, 3, 3.5):
                    m.add(t0 + at(b) * beat, hat(rng, 0.6, dur=0.12, open_=True), gain=0.13, pan=0.35)
        me = cfg.get("melody")
        if me and (bar % me.get("every", 8)) in me["bars"] and rng.random() < me.get("prob", 0.9):
            minst = INSTR[me.get("inst", cfg.get("inst", "rhodes"))]
            grid = int(me.get("grid", 8))
            for e in sorted(rng.choice(grid, size=int(rng.integers(*me["count"])), replace=False)):
                m.add(t0 + at(e * 4.0 / grid) * beat, minst(mtof(rng.choice(me["scale"])), me.get("dur", 1.0) * beat, vel=0.65), gain=me.get("gain", 0.3), pan=0.35)

    def extra(x):
        if cfg.get("tape"):
            x = tape_fx(x, rng, secs, cfg.get("dust", 0.05))
        if cfg.get("delay"):
            x = circ_delay(x, cfg["delay"] * beat, feedback=0.3, taps=3)
        return lp(x, cfg["lp"]) if cfg.get("lp") else x

    if cfg.get("layer"):
        cfg["layer"](m, rng, secs)
    finish(m, name, rng, rev_mix=cfg.get("rev", 0.2), rt=cfg.get("rt", 2.0), rms=cfg.get("rms", 0.1), extra=extra)


# ====================================================== generic ambient (long pads, optional bells etc.)
def make_ambient(name, rng, cfg):
    secs = 240.0
    m = Mix(secs)
    step = cfg["step"]
    chords = cfg["chords"]
    for k in range(int(secs / step)):
        for j, note in enumerate(chords[k % len(chords)]):
            kind = cfg.get("kind", "pad")
            sig = strings(mtof(note), step + 3.0) if kind == "strings" else pad(mtof(note), step + 4.0)
            m.add(k * step - 2.0, sig, gain=cfg["gain"] if note > 40 else cfg.get("low_gain", cfg["gain"] * 0.6), pan=(j - 2.5) * 0.28)
    t = tvec(secs)
    if cfg.get("wind"):
        w = lp(rng.standard_normal(len(t)), cfg.get("wind_fc", 900))
        m.add(0, w * (0.55 + 0.45 * np.sin(2 * np.pi * t * 8 / secs - 1.2) ** 2), gain=cfg["wind"])
    if cfg.get("pulse"):
        pu = cfg["pulse"]
        k = 0.0
        while k < secs - 1:
            m.add(k, sub(mtof(pu["note"]), pu.get("dur", 0.8)) * np.exp(-tvec(pu.get("dur", 0.8)) * 3), gain=pu["gain"])
            k += pu["every"]
    bl = cfg.get("bells")
    if bl:
        tt = bl.get("start", 3.0)
        while tt < secs - 8:
            f = mtof(rng.choice(bl["scale"]))
            sig = bowl(f, 18.0) if bl["kind"] == "bowl" else musicbox(f) if bl["kind"] == "box" else bell(f, 5.0)
            m.add(tt, sig, gain=rng.uniform(*bl["gain"]), pan=rng.uniform(-0.8, 0.8))
            tt += rng.uniform(*bl["gap"])

    def extra(x):
        if cfg.get("delay"):
            x = circ_delay(x, cfg["delay"], feedback=0.35, taps=3)
        return x

    finish(m, name, rng, rev_mix=cfg.get("rev", 0.45), rt=cfg.get("rt", 5.0), rms=cfg.get("rms", 0.12), extra=extra)


# ================================================================== nature / noise
def slow_lfo(secs, cycles, phase=0.0):
    """Periodic over the whole loop (whole number of cycles), so it joins up at the seam."""
    return np.sin(2 * np.pi * cycles * tvec(secs) / secs + phase)


def band_noise(rng, n, fn):
    return fn(rng.standard_normal(3 * n))[n:2 * n]


def make_ocean(rng):
    secs = 240.0
    m = Mix(secs)
    n = m.n
    wave = 0.5 + 0.5 * slow_lfo(secs, 22) * 0.6 + 0.5 * slow_lfo(secs, 29, 2.0) * 0.4  # ~11 s and ~8 s swells
    wave = np.clip(wave, 0, 1) ** 2
    for ch in range(2):
        rumble = band_noise(rng, n, lambda x: lp(np.cumsum(x) * 0.02, 600))
        rumble -= np.mean(rumble)
        foam = band_noise(rng, n, lambda x: hp(lp(x, 6500), 700))
        m.buf[ch] = rumble * (0.35 + 0.9 * wave) * 1.2 + foam * (wave ** 2) * 0.55
    finish(m, "ocean", rng, rev_mix=0.0, rt=1.0, rms=0.1)


def make_noise(rng):
    secs = 240.0
    m = Mix(secs)
    n = m.n
    for ch in range(2):
        b = band_noise(rng, n, lambda x: hp(np.cumsum(x), 25))  # brown noise
        m.buf[ch] = lp(b, 2200)
    finish(m, "noise", rng, rev_mix=0.0, rt=1.0, rms=0.1)


# ===================================================================== configs
CS3 = [72, 74, 76, 79, 81, 84]
MINOR_PENT = [69, 72, 74, 76, 79, 81]
AMB = {
    "deepfocus": dict(step=16.0, chords=[[33, 40, 45, 52, 57], [31, 38, 43, 50, 55], [29, 36, 41, 48, 53], [31, 38, 43, 50, 57]], gain=0.1, low_gain=0.12,
                      wind=0.05, wind_fc=500, pulse=dict(note=36, every=4.0, gain=0.5), rev=0.4, rt=4.0, rms=0.1),
    "sleep": dict(step=20.0, chords=[[36, 43, 48, 55, 59], [33, 40, 45, 52, 57], [41, 48, 53, 57, 60], [43, 50, 55, 59, 62]], gain=0.1, low_gain=0.09,
                  wind=0.07, wind_fc=400, rev=0.5, rt=6.5, rms=0.085),
    "dark": dict(step=16.0, chords=[[33, 40, 45, 51, 57], [32, 39, 44, 51, 56], [31, 38, 43, 49, 55], [32, 39, 44, 51, 56]], kind="strings", gain=0.2, low_gain=0.13,
                 wind=0.06, wind_fc=700, pulse=dict(note=28, every=3.2, gain=0.6, dur=1.2),
                 bells=dict(kind="bell", scale=[57, 60, 63, 69, 72], gap=(10.0, 20.0), gain=(0.12, 0.22)), rev=0.5, rt=5.5, rms=0.11),
    "cinematic": dict(step=10.0, chords=[[33, 45, 52, 57, 60, 64], [29, 41, 48, 53, 57, 60], [36, 48, 55, 60, 64, 67], [31, 43, 50, 55, 59, 62]], kind="strings", gain=0.2, low_gain=0.15,
                      pulse=dict(note=26, every=5.0, gain=0.9, dur=1.6), bells=dict(kind="bell", scale=[69, 72, 76, 81], gap=(12.0, 22.0), gain=(0.12, 0.2)), rev=0.45, rt=5.0, rms=0.12),
}
BAND = {
    "jazz": dict(bpm=120, inst="piano", swing=0.62, bpc=1, prog=[(38, "m7"), (43, "7"), (36, "maj7"), (45, "7")],
                 comp=[(0.5, 1.0, 0.8), (2.5, 1.0, 0.7)], comp_gain=0.4, bass=dict(kind="walk", gain=0.38),
                 drums=dict(ride=True, snare=[1.0, 3.0], snare_gain=0.12, kick=[0], kick_gain=0.12),
                 melody=dict(scale=[62, 65, 67, 69, 72, 74, 77], bars=(1, 2, 3, 5, 6), every=8, count=(2, 5), inst="piano", gain=0.34, dur=1.0), rev=0.18, rt=1.8, rms=0.1),
    "happy": dict(bpm=112, inst="marimba", swing=0.5, bpc=1, prog=[(36, "maj"), (43, "maj"), (45, "min"), (41, "maj")],
                  comp=[(0, 0.5, 0.9), (1.5, 0.5, 0.7), (2, 0.5, 0.8), (3.5, 0.5, 0.7)], comp_gain=0.34,
                  bass=dict(kind="pat", gain=0.36, pat=[(0, 0.8, 0), (1.5, 0.4, 7), (2, 0.8, 0), (3, 0.5, 12), (3.5, 0.4, 7)]),
                  drums=dict(kick=[0, 2], snare=[1, 3], hat="8", hat_gain=0.2, kick_gain=0.36, snare_gain=0.2),
                  melody=dict(scale=[72, 74, 76, 79, 81, 84], bars=(0, 1, 2, 3, 4, 5, 6, 7), every=8, count=(3, 6), inst="marimba", gain=0.4, dur=0.5), rev=0.14, rt=1.6, rms=0.1, delay=0.75),
    "sad": dict(bpm=60, inst="piano", bpc=1, prog=[(33, "min"), (41, "maj7"), (36, "maj"), (31, "maj")],
                arp=dict(steps=[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], order=[0, 1, 2, 1, 3, 1, 2, 1], gain=0.42, dur=1.5), pad=dict(kind="strings", gain=0.12),
                bass=dict(kind="pat", gain=0.3, pat=[(0, 3.8, 0)]),
                melody=dict(scale=[69, 72, 76, 79, 81, 77, 74], bars=(1, 3, 5, 7), every=8, count=(1, 3), inst="piano", gain=0.45, dur=2.0, grid=4), rev=0.38, rt=3.8, rms=0.1),
    "romantic": dict(bpm=72, inst="piano", bpc=1, prog=[(36, "maj7"), (45, "m7"), (41, "maj7"), (43, "7")],
                     arp=dict(steps=[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], order=[0, 2, 1, 3, 2, 3, 1, 2], gain=0.36, dur=1.2), pad=dict(kind="strings", gain=0.14),
                     bass=dict(kind="pat", gain=0.3, pat=[(0, 1.8, 0), (2, 1.8, 7)]),
                     melody=dict(scale=[72, 74, 76, 79, 81, 83], bars=(2, 3, 6, 7), every=8, count=(2, 4), inst="rhodes", gain=0.34, dur=2.0, grid=4), rev=0.35, rt=3.2, rms=0.1),
    "piano": dict(bpm=64, inst="piano", bpc=1, prog=[(36, "maj"), (33, "min"), (41, "maj"), (43, "maj"), (40, "min"), (33, "min"), (38, "min"), (43, "7")],
                  arp=dict(steps=[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], order=[0, 2, 1, 2, 3, 2, 1, 2], gain=0.4, dur=1.0),
                  bass=dict(kind="pat", gain=0.28, pat=[(0, 3.8, 0)]),
                  melody=dict(scale=[72, 74, 76, 77, 79, 81, 83], bars=(1, 2, 5, 6), every=8, count=(2, 4), inst="piano", gain=0.38, dur=1.5, grid=8), rev=0.28, rt=2.8, rms=0.1),
    "nostalgic": dict(bpm=68, inst="musicbox", bpc=1, prog=[(36, "maj"), (41, "maj"), (33, "min"), (43, "7")],
                      arp=dict(steps=[0, 1, 1.5, 2, 3, 3.5], order=[0, 2, 1, 3, 2, 1], gain=0.45), pad=dict(kind="pad", gain=0.1), tape=True, dust=0.06,
                      bass=dict(kind="pat", gain=0.22, pat=[(0, 3.8, 0)]),
                      melody=dict(scale=[72, 76, 79, 84, 81], bars=(2, 3, 6, 7), every=8, count=(2, 4), inst="musicbox", gain=0.4, dur=1.0, grid=4), rev=0.3, rt=3.0, rms=0.09),
}


def make_groove(name, rng, bpm, roots, chords, hat_prob, arp_prob, arp_gain, kick_gain, bass_steps, rms=0.1):
    """Four-on-the-floor electronic with a ducked bed (pads, bass, arpeggio)."""
    beat = 60 / bpm
    bars = int(bpm)
    secs = bars * 4 * beat
    m = Mix(secs)
    n = m.n
    bed = Mix(secs)
    for bar in range(bars):
        t0 = bar * 4 * beat
        k = (bar // 2) % 4
        for beat_i in range(4):
            m.add(t0 + beat_i * beat, kick(1.0), gain=kick_gain)
            m.add(t0 + beat_i * beat + beat / 2, hat(rng, 0.9, open_=True), gain=0.16, pan=0.35)
        for e in range(16):
            if e % 2 == 1 and rng.random() < hat_prob:
                m.add(t0 + e * beat / 4, hat(rng, rng.uniform(0.3, 0.6)), gain=0.1, pan=-0.3)
        if bar % 4 >= 1:
            m.add(t0 + beat, snare(rng, 0.5), gain=0.16)
            m.add(t0 + 3 * beat, snare(rng, 0.5), gain=0.16)
        for step in bass_steps[bar % 2]:
            bed.add(t0 + step * beat / 4, sub(mtof(roots[k] + (12 if step in (7, 15) else 0)), beat * 0.5), gain=0.3)
        if bar % 2 == 0:
            for j, note in enumerate(chords[k]):
                bed.add(t0 - 0.2, pad(mtof(note + 12), 8 * beat + 0.8), gain=0.12, pan=(j - 1) * 0.5)
        swell = 0.35 + 0.65 * np.sin(np.pi * ((bar % 32) / 32.0)) ** 2
        pool = [c + 12 for c in chords[k]] + [chords[k][0] + 24, chords[k][1] + 24]
        for e in range(16):
            if rng.random() < arp_prob:
                bed.add(t0 + e * beat / 4, pluck(mtof(pool[(e * 3 + bar) % len(pool)]), 0.28), gain=arp_gain * swell, pan=0.4 * np.sin(e))
    t = np.arange(n) / SR
    m.buf += bed.buf * (1 - 0.6 * np.exp(-((t % beat)) / 0.11))

    def extra(x):
        return lp(circ_delay(x, beat * 0.75, feedback=0.3, taps=3), 14000)

    finish(m, name, rng, rev_mix=0.2, rt=2.2, rms=rms, extra=extra)


def make_energetic(rng):
    make_groove("energetic", rng, 140, [33, 29, 36, 31], [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]],
                hat_prob=0.9, arp_prob=0.85, arp_gain=0.2, kick_gain=0.5, bass_steps=[(0, 2, 3, 6, 8, 10, 11, 14), (0, 3, 4, 7, 8, 11, 12, 15)])


# ============================================================ real recordings (CC0 only)
# Natural sounds are hard to fake, so those tracks use public-domain (CC0) field recordings
# from Wikimedia Commons. The source files are downloaded on demand into tools/.cache/
# (not committed) and listed in audio/focus/CREDITS.md.
SOURCES = {
    "lightrain": "https://upload.wikimedia.org/wikipedia/commons/b/b6/Light_Rain_Distant_Thunder_July_5th_2016.wav",
}
CACHE = Path(__file__).resolve().parent / ".cache"


def source(name):
    """Stereo float array at 44.1 kHz, shape (2, n)."""
    CACHE.mkdir(exist_ok=True)
    path = CACHE / f"{name}.wav"
    if not path.exists():
        req = urllib.request.Request(SOURCES[name], headers={"User-Agent": "padipadi-dev/1.0 (personal project)"})
        path.write_bytes(urllib.request.urlopen(req, timeout=300).read())
    sr, x = wavfile.read(path)
    x = x.astype(np.float64)
    if x.dtype != np.float32 and np.max(np.abs(x)) > 4:
        x /= 32768.0
    if x.ndim == 1:
        x = np.stack([x, x])
    else:
        x = x.T
    if sr != SR:
        g = np.gcd(SR, sr)
        x = resample_poly(x, SR // g, sr // g, axis=1)
    return x


def loop_from(x, start, end, secs, xfade=3.0):
    """Tile x[start:end] to exactly `secs` seconds with equal-power crossfades, and blend the
    end into the start so the result loops with no seam."""
    seg = x[:, int(start * SR):int(end * SR)]
    X = int(xfade * SR)
    n = int(secs * SR)
    fi = np.sin(np.linspace(0, np.pi / 2, X))
    fo = np.cos(np.linspace(0, np.pi / 2, X))
    out = np.zeros((2, n + X))
    pos = 0
    first = True
    while pos < n + X:
        piece = seg.copy()
        if not first:
            piece[:, :X] *= fi
        piece[:, -X:] *= fo
        take = min(piece.shape[1], n + X - pos)
        out[:, pos:pos + take] += piece[:, :take]
        pos += piece.shape[1] - X
        first = False
    res = out[:, :n].copy()
    res[:, :X] = res[:, :X] * fi + out[:, n:n + X] * fo
    return res


# ============================================================ extra instruments
def sawpluck(f, dur=0.3, vel=1.0):
    return pluck(f, max(dur, 0.3), 2800) * vel * 0.8


def harpsichord(f, dur=0.5, vel=1.0):
    t = tvec(1.2)
    y = sum(a * np.sin(2 * np.pi * f * k * t + k * 0.3) for k, a in enumerate((1, 0.8, 0.6, 0.45, 0.3, 0.2, 0.12), start=1))
    y = y * np.exp(-t * (5 + f / 300)) + 0.3 * np.sin(4 * np.pi * f * t) * np.exp(-t * 7)
    return y * np.clip(t / 0.0015, 0, 1) * vel * 0.28


def guitar(f, dur=0.5, vel=1.0):
    t = tvec(max(dur, 0.5) + 1.8)
    y = sum(np.sin(2 * np.pi * f * k * t + k) / k ** 1.05 * np.exp(-t * (1.1 + 0.55 * k) * (1 + f / 1200)) for k in range(1, 11))
    y = y + 0.3 * np.sin(2 * np.pi * 95 * t) * np.exp(-t * 30)
    return y * np.clip(t / 0.002, 0, 1) * vel * 0.45


def harp(f, dur=1.0, vel=1.0):
    t = tvec(max(dur, 1.0) + 2.5)
    y = np.sin(2 * np.pi * f * t) + 0.5 * np.sin(4 * np.pi * f * t) * np.exp(-t * 2) + 0.2 * np.sin(6 * np.pi * f * t) * np.exp(-t * 3.5)
    return y * np.exp(-t * 0.9 * (1 + f / 1500)) * np.clip(t / 0.004, 0, 1) * vel * 0.4


def square(f, dur=0.2, vel=1.0):
    t = tvec(max(dur, 0.12) + 0.1)
    sq = ((f * t) % 1.0 < 0.25) * 2.0 - 1.0
    return sq * np.exp(-t * 14) * np.clip(t / 0.001, 0, 1) * vel * 0.22


INSTR.update({"sawpluck": sawpluck, "harpsichord": harpsichord, "guitar": guitar, "harp": harp, "square": square})


def rain_layer(m, rng, secs, amount=1.0):
    """Rain = a soft pink-ish bed + thousands of tiny drops (short ringing taps at many pitches)
    + a few bigger drops + low rumble. Drops are made by convolving random impulse trains with
    short damped sines, circularly, so the loop joins."""
    n = m.n
    f = np.fft.rfftfreq(n, 1 / SR)
    inten = 1.0 + 0.12 * slow_lfo(secs, 7) * slow_lfo(secs, 3, 1.0)
    fine = np.geomspace(1200, 6500, 18)
    big = [(rng.uniform(700, 1800), 3) for _ in range(3)]

    def tapped(fc, rate, decay):
        imp = np.zeros(n)
        idx = rng.integers(0, n, size=int(secs * rate))
        imp[idx] = rng.exponential(1.0, size=len(idx))
        k = tvec(0.04)
        full = fftconvolve(imp, np.sin(2 * np.pi * fc * k) * np.exp(-k * decay))
        out = full[:n].copy()
        out[: len(full) - n] += full[n:]
        return out

    for ch in range(2):
        X = np.fft.rfft(rng.standard_normal(n))
        X[1:] /= np.sqrt(f[1:])
        X[0] = 0
        bed = lp(hp(np.fft.irfft(X, n), 250), 6500)
        bed /= np.std(bed)
        drops = sum(tapped(fc, 40, 260 + fc * 0.05) * (fc / 1000) ** -0.5 for fc in fine)
        drops = drops / np.std(drops) * 0.9
        plops = sum(tapped(fc, rate, 130) for fc, rate in big)
        plops = plops / np.std(plops) * 0.35
        rumble = lp(rng.standard_normal(n), 150)
        rumble = rumble / np.std(rumble) * 0.3
        m.buf[ch] += (bed * 0.5 + drops * 0.8 + plops + rumble) * inten * amount * 0.35


# ================================================================== more nature
def make_thunder(rng):
    secs = 214.0  # the whole 110 s recording, twice, with crossfaded joins
    m = Mix(secs)
    m.buf[:] = loop_from(source("lightrain"), 0.0, 110.0, secs)[:, : m.n]
    finish(m, "thunder", rng, rev_mix=0.0, rt=1.0, rms=0.09)


def make_wind(rng):
    secs = 240.0
    m = Mix(secs)
    n = m.n
    gust = 0.35 + 0.65 * ((0.5 + 0.5 * slow_lfo(secs, 9)) * (0.5 + 0.5 * slow_lfo(secs, 14, 1.3))) ** 1.5
    for ch in range(2):
        low = band_noise(rng, n, lambda x: lp(x, 260))
        mid = band_noise(rng, n, lambda x: lp(hp(x, 150), 900))
        m.buf[ch] = low * gust * 1.2 + mid * gust ** 2 * 0.7
    finish(m, "wind", rng, rev_mix=0.0, rt=1.0, rms=0.1)


def make_crickets(rng):
    secs = 240.0
    m = Mix(secs)
    n = m.n
    for ch in range(2):
        m.buf[ch] = band_noise(rng, n, lambda x: lp(x, 250)) * 0.05
    for _ in range(14):
        f0 = rng.uniform(3800, 5200)
        pan = rng.uniform(-0.9, 0.9)
        period = rng.uniform(1.2, 2.4)
        rate = rng.uniform(26, 34)
        pulse_len = int(0.014 * SR)
        chirp = np.zeros(int(SR * 4.5 / rate))
        for p in range(3):
            i0 = int(p * SR / rate)
            tt = np.arange(pulse_len) / SR
            chirp[i0:i0 + pulse_len] += np.sin(2 * np.pi * f0 * tt) * np.hanning(pulse_len)
        tcur = rng.uniform(0, period)
        while tcur < secs:
            m.add(tcur, chirp, gain=rng.uniform(0.05, 0.1), pan=pan)
            tcur += period * rng.uniform(0.9, 1.1)
    finish(m, "crickets", rng, rev_mix=0.12, rt=2.0, rms=0.07)


def make_white(rng):
    m = Mix(240.0)
    for ch in range(2):
        m.buf[ch] = lp(rng.standard_normal(m.n), 14000)
    finish(m, "white", rng, rev_mix=0.0, rt=1.0, rms=0.07)


def make_pink(rng):
    m = Mix(240.0)
    f = np.fft.rfftfreq(m.n, 1 / SR)
    for ch in range(2):
        X = np.fft.rfft(rng.standard_normal(m.n))
        X[1:] /= np.sqrt(f[1:])
        X[0] = 0
        m.buf[ch] = np.fft.irfft(X, m.n)
    finish(m, "pink", rng, rev_mix=0.0, rt=1.0, rms=0.09)


# ================================================================ South Indian
def tanpura(f, dur=6.0):
    t = tvec(dur)
    y = np.zeros_like(t)
    for k in range(1, 26):
        y += (1.0 / k ** 0.7) * np.sin(2 * np.pi * f * k * t + k * 1.1) * np.exp(-t * (0.45 + 0.07 * k)) * (0.65 + 0.35 * np.sin(2 * np.pi * (1.1 + 0.07 * k) * t + k))
    return y * np.clip(t / 0.004, 0, 1) * 0.2


def flute_phrase(rng, notes, durs):
    total = sum(durs) + 0.5
    t = tvec(total)
    pts_t, pts_f, pts_a = [0.0], [mtof(notes[0])], [0.0]
    pos = 0.0
    for nt, d in zip(notes, durs):
        pts_t += [pos + 0.12, pos + d - 0.14]
        pts_f += [mtof(nt)] * 2
        pos += d
    pts_t.append(total)
    pts_f.append(pts_f[-1])
    freq = np.interp(t, pts_t, pts_f)
    freq = lp(freq, 9, 1)
    freq = freq * (1 + 0.004 * np.sin(2 * np.pi * 5.4 * t) * np.clip((t - 0.35) / 0.5, 0, 1))
    ph = 2 * np.pi * np.cumsum(freq) / SR
    y = np.sin(ph) + 0.28 * np.sin(2 * ph) + 0.08 * np.sin(3 * ph)
    y += hp(lp(rng.standard_normal(len(t)), 5000), 1500) * 0.07
    at, av = [0.0], [0.0]
    pos = 0.0
    for d in durs:
        at += [pos + 0.05, pos + 0.18, pos + d - 0.25, pos + d - 0.03]
        av += [0.5, 1.0, 0.85, 0.45]
        pos += d
    at += [total]
    av += [0.0]
    return y * np.interp(t, at, av) * 0.28


def make_indian(rng):
    secs = 240.0
    m = Mix(secs)
    for c in range(int(secs / 5.0)):  # tanpura: Pa, Sa, Sa, low Sa, every 5 s
        for i, note in enumerate((45, 50, 50, 38)):
            m.add(c * 5.0 + i * 1.25, tanpura(mtof(note)), gain=0.4, pan=(-0.25 if i % 2 else 0.25))
    for k in range(int(secs / 12.0)):
        for j, note in enumerate((38, 45, 50)):
            m.add(k * 12.0 - 1.5, pad(mtof(note), 15.0), gain=0.07, pan=(j - 1) * 0.3)
    scale = [62, 64, 66, 69, 71, 74]  # Mohanam on D
    tt = 10.0
    while tt < secs - 20:
        deg = int(rng.integers(1, 5))
        notes, durs = [], []
        for _ in range(int(rng.integers(3, 7))):
            deg = int(np.clip(deg + rng.integers(-2, 3), 0, 5))
            notes.append(scale[deg])
            durs.append(rng.uniform(0.9, 2.4))
        notes.append(rng.choice([62, 74]))
        durs.append(rng.uniform(2.5, 4.0))
        m.add(tt, flute_phrase(rng, notes, durs), gain=0.8, pan=0.15)
        tt += sum(durs) + rng.uniform(5.0, 10.0)
    finish(m, "indian", rng, rev_mix=0.3, rt=3.5, rms=0.11)


# ===================================================================== more configs
def _real_rain(m, rng, secs):
    rain = loop_from(source("lightrain"), 35.0, 72.0, secs)[:, : m.n]
    m.buf += rain / (np.std(rain) + 1e-9) * 0.09


S16 = [i * 0.25 for i in range(16)]
S8 = [i * 0.5 for i in range(8)]
BAND.update({
    "synthwave": dict(bpm=104, inst="sawpluck", bpc=2, prog=[(33, "min"), (29, "maj"), (36, "maj"), (31, "maj")],
                      pad=dict(kind="pad", gain=0.13), arp=dict(steps=S16, order=[0, 1, 2, 3, 2, 1, 0, 1], gain=0.26, dur=0.3),
                      bass=dict(kind="pat", gain=0.34, pat=[(0, 0.4, 0), (0.5, 0.4, 0), (1, 0.4, 12), (1.5, 0.4, 0), (2, 0.4, 0), (2.5, 0.4, 0), (3, 0.4, 12), (3.5, 0.4, 7)]),
                      drums=dict(kick=[0, 2], snare=[1, 3], hat="8", hat_gain=0.14, kick_gain=0.4, snare_gain=0.26),
                      melody=dict(scale=[69, 72, 74, 76, 79, 81], bars=(2, 3, 6, 7), every=8, count=(2, 4), inst="sawpluck", gain=0.3, dur=1.5),
                      rev=0.25, rt=2.4, rms=0.1, delay=0.75, lp=12000),
    "baroque": dict(bpm=72, inst="harpsichord", bpc=1, prog=[(36, "maj"), (43, "maj"), (33, "min"), (40, "min"), (41, "maj"), (36, "maj"), (41, "maj"), (43, "maj")],
                    arp=dict(steps=S16, order=[0, 1, 2, 3, 4, 3, 2, 1], gain=0.3, dur=0.5), bass=dict(kind="pat", gain=0.24, pat=[(0, 1.8, 0), (2, 1.8, 7)]),
                    melody=dict(scale=[72, 74, 76, 77, 79, 81, 83], bars=(2, 3, 6, 7), every=8, count=(2, 5), inst="harpsichord", gain=0.34, dur=1.0, grid=8),
                    rev=0.3, rt=2.2, rms=0.1),
    "guitar": dict(bpm=76, inst="guitar", bpc=1, prog=[(40, "min"), (36, "maj"), (43, "maj"), (38, "maj")],
                   arp=dict(steps=S8, order=[0, 2, 1, 3, 2, 3, 1, 2], gain=0.4, dur=1.0), bass=dict(kind="pat", gain=0.24, pat=[(0, 1.5, 0), (2, 1.5, 7)]),
                   melody=dict(scale=[67, 71, 74, 76, 79], bars=(3, 7), every=8, count=(1, 3), inst="guitar", gain=0.4, dur=2.0, grid=4), rev=0.22, rt=2.4, rms=0.1),
    "harp": dict(bpm=60, inst="harp", bpc=1, prog=[(36, "maj9"), (33, "m9"), (41, "maj7"), (43, "sus")],
                 arp=dict(steps=S8, order=[0, 1, 2, 3, 4, 3, 2, 1], gain=0.4, dur=3.0), pad=dict(kind="strings", gain=0.08),
                 rev=0.4, rt=4.0, rms=0.1),
    "morning": dict(bpm=84, inst="piano", bpc=1, prog=[(43, "maj"), (38, "maj"), (40, "min"), (36, "maj")],
                    arp=dict(steps=S8, order=[0, 1, 2, 3, 2, 1, 2, 3], gain=0.34, dur=1.2), pad=dict(kind="strings", gain=0.1),
                    bass=dict(kind="pat", gain=0.24, pat=[(0, 1.8, 0), (2, 1.8, 7)]), drums=dict(hat="8", hat_gain=0.07, hat_prob=0.6),
                    melody=dict(scale=[74, 76, 79, 81, 83, 86], bars=(0, 1, 2, 3, 4, 5, 6, 7), every=8, count=(2, 4), inst="piano", gain=0.36, dur=1.5, grid=4),
                    rev=0.28, rt=2.8, rms=0.1),
    "rainyjazz": dict(bpm=120, inst="piano", swing=0.62, bpc=1, prog=[(38, "m7"), (43, "7"), (36, "maj7"), (45, "7")],
                      comp=[(0.5, 1.0, 0.8), (2.5, 1.0, 0.7)], comp_gain=0.38, bass=dict(kind="walk", gain=0.34),
                      drums=dict(ride=True, snare=[1.0, 3.0], snare_gain=0.1, kick=[0], kick_gain=0.1),
                      melody=dict(scale=[62, 65, 67, 69, 72, 74, 77], bars=(1, 2, 3, 5, 6), every=8, count=(2, 5), inst="piano", gain=0.32, dur=1.0),
                      layer=_real_rain, rev=0.2, rt=2.0, rms=0.1),
    "chiptune": dict(bpm=128, inst="square", bpc=1, prog=[(38, "min"), (34, "maj"), (41, "maj"), (36, "maj")],
                     arp=dict(steps=S16, order=[0, 1, 2, 3, 2, 1, 0, 1], gain=0.34, dur=0.2),
                     bass=dict(kind="pat", gain=0.16, pat=[(0, 0.4, 0), (0.5, 0.4, 0), (1, 0.4, 0), (1.5, 0.4, 12), (2, 0.4, 0), (2.5, 0.4, 0), (3, 0.4, 0), (3.5, 0.4, 7)]),
                     drums=dict(kick=[0, 2], snare=[1, 3], hat="16", hat_prob=0.6, hat_gain=0.1, kick_gain=0.2, snare_gain=0.18),
                     melody=dict(scale=[74, 77, 79, 81, 84], bars=(0, 1, 2, 3), every=4, prob=0.8, count=(3, 6), inst="square", gain=0.38, dur=0.5, grid=8),
                     rev=0.08, rt=1.0, rms=0.09, lp=11000),
    "roadtrip": dict(bpm=100, inst="guitar", bpc=1, strum=0.028, prog=[(43, "maj"), (38, "maj"), (40, "min"), (36, "maj")],
                     comp=[(0, 1.0, 0.9), (1.5, 0.5, 0.7), (2, 1.0, 0.85), (3.5, 0.5, 0.7)], comp_gain=0.3,
                     bass=dict(kind="pat", gain=0.3, pat=[(0, 0.9, 0), (1.5, 0.5, 7), (2, 0.9, 0), (3, 0.5, 12)]),
                     drums=dict(kick=[0, 2], snare=[1, 3], hat="8", hat_gain=0.12, kick_gain=0.28, snare_gain=0.15),
                     melody=dict(scale=[74, 76, 79, 81, 83], bars=(2, 3, 6, 7), every=8, count=(2, 5), inst="guitar", gain=0.3, dur=0.8, grid=8),
                     rev=0.15, rt=1.8, rms=0.1, delay=0.75),
    "winter": dict(bpm=60, inst="rhodes", bpc=1, prog=[(36, "maj7"), (33, "m7"), (41, "maj7"), (43, "sus")],
                   arp=dict(steps=S8, order=[0, 2, 1, 3, 2, 3, 1, 2], gain=0.3, dur=1.5), pad=dict(kind="strings", gain=0.1),
                   bass=dict(kind="pat", gain=0.22, pat=[(0, 3.8, 0)]),
                   melody=dict(scale=[76, 79, 83, 84, 88], bars=(1, 3, 5, 7), every=8, count=(1, 3), inst="musicbox", gain=0.4, dur=1.0, grid=4),
                   rev=0.38, rt=3.5, rms=0.09),
})
AMB["space"] = dict(step=24.0, chords=[[36, 43, 50, 57, 62], [34, 41, 48, 55, 62], [41, 48, 53, 60, 64], [39, 46, 53, 58, 65]], gain=0.09, low_gain=0.08,
                    wind=0.06, wind_fc=600, bells=dict(kind="bell", scale=[74, 79, 81, 86], gap=(14.0, 24.0), gain=(0.1, 0.18)),
                    delay=1.1, rev=0.55, rt=7.5, rms=0.1)
GENRES_EXTRA = {"thunder": make_thunder, "wind": make_wind, "crickets": make_crickets,
                "white": make_white, "pink": make_pink, "indian": make_indian}


# ================================================================ registry
GENRES = {
    "calm": make_calm, "lofi": make_lofi, "electronic": make_electronic,
    "ocean": make_ocean, "noise": make_noise, "energetic": make_energetic,
}
GENRES.update(GENRES_EXTRA)
for _k in AMB:
    GENRES[_k] = (lambda k: lambda rng: make_ambient(k, rng, AMB[k]))(_k)
for _k in BAND:
    GENRES[_k] = (lambda k: lambda rng: make_band(k, rng, BAND[k]))(_k)

if __name__ == "__main__":
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    names = list(GENRES) if "--all" in args else args
    for name in names:
        if name not in GENRES:
            sys.exit(f"unknown genre: {name} (choose from {', '.join(GENRES)})")
        GENRES[name](np.random.default_rng(sum(map(ord, name))))
