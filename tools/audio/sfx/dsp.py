"""Building blocks for made-up physical sounds.

One-shot helpers take seconds. Loop helpers take a sample count and wrap round, so
whatever they return already joins up end to start.
"""
from __future__ import annotations

import numpy as np
from scipy.ndimage import uniform_filter1d
from scipy.signal import fftconvolve, istft, stft

from common import SR, filt


def ns(seconds: float) -> int:
    return int(round(seconds * SR))


def times(seconds: float) -> np.ndarray:
    return np.arange(ns(seconds)) / SR


def curve(seconds: float, points, smooth: float = 0.008) -> np.ndarray:
    """Straight lines through (time, value) points, with the corners rounded off."""
    ts, vs = zip(*points)
    y = np.interp(times(seconds), ts, vs)
    w = ns(smooth) | 1
    return uniform_filter1d(y, w, mode="nearest") if w > 1 else y


def decay(seconds: float, t60: float, attack: float = 0.0008) -> np.ndarray:
    t = times(seconds)
    return np.minimum(1, t / attack) * 10 ** (-3 * t / t60)


def mix(*parts) -> np.ndarray:
    """Add (start seconds, gain, signal) parts together."""
    n = max(ns(at) + len(x) for at, _, x in parts)
    out = np.zeros((n,) + parts[0][2].shape[1:])
    for at, gain, x in parts:
        i = ns(at)
        out[i : i + len(x)] += gain * x
    return out


def unit(x: np.ndarray) -> np.ndarray:
    return x / (np.abs(x).max() + 1e-12)


def noise(seconds: float, rng, low: float | None = None, high: float | None = None, order: int = 2) -> np.ndarray:
    x = rng.standard_normal(ns(seconds))
    if low:
        x = filt(x, "high", low, order)
    if high:
        x = filt(x, "low", high, order)
    return x / (x.std() + 1e-12) * 0.3


def swept_noise(seconds: float, centre, octaves: float, rng) -> np.ndarray:
    """Noise in a band whose centre moves along (time, Hz) points."""
    n = ns(seconds)
    f, t, z = stft(rng.standard_normal(n + 1024), SR, nperseg=512, noverlap=384)
    ts, fs = zip(*centre)
    c = np.exp(np.interp(t, ts, np.log(fs)))
    away = np.log2(np.maximum(f, 20)[:, None] / c[None, :]) / octaves
    _, x = istft(z * np.exp(-2 * away**2), SR, nperseg=512, noverlap=384)
    x = x[:n]
    return x / (x.std() + 1e-12) * 0.3


def grit(x: np.ndarray, rng, rate: float, depth: float = 0.8) -> np.ndarray:
    """Break a smooth noise into an irregular, fibrous one."""
    m = np.abs(filt(rng.standard_normal(len(x)), "low", rate))
    m /= m.mean() + 1e-12
    return x * (1 - depth + depth * m)


def tone(freq: np.ndarray, harmonics=(1.0,)) -> np.ndarray:
    phase = 2 * np.pi * np.cumsum(freq) / SR
    return sum(a * np.sin(h * phase) for h, a in enumerate(harmonics, 1))


def thump(hz: float, seconds: float, drop: float = 1.8, t60: float | None = None) -> np.ndarray:
    """A dull body hit: a low tone that falls quickly to hz."""
    t = times(seconds)
    f = hz * (1 + (drop - 1) * np.exp(-t / 0.018))
    return tone(f, (1, 0.35, 0.12)) * decay(seconds, t60 or seconds, 0.0012)


# --- struck objects ---------------------------------------------------------

# base: how fast even the low modes die, treble: how much faster the high ones do,
# contact: length of the blow in seconds (a longer, softer blow is duller).
MATERIALS = {
    "wood": dict(ratios=(1, 1.58, 2.24, 2.92, 3.7, 4.55, 5.8, 7.1), base=26, treble=26, contact=0.0009, tilt=0.75),
    "metal": dict(ratios=(1, 1.47, 2.09, 2.56, 3.39, 4.08, 5.03, 6.21, 7.3, 9.1), base=4.5, treble=1.2, contact=0.0003, tilt=0.45),
    "can": dict(ratios=(1, 1.23, 1.71, 2.35, 2.9, 3.62, 4.9, 6.3), base=24, treble=5, contact=0.0004, tilt=0.4),
    "ceramic": dict(ratios=(1, 1.013, 2.31, 2.33, 3.87, 5.6, 7.4), base=13, treble=3.2, contact=0.00015, tilt=0.12),
    "glass": dict(ratios=(1, 1.006, 2.08, 2.77, 3.95, 5.4), base=7, treble=0.9, contact=0.00012, tilt=0.2),
}


def struck(material: str, hz: float, seconds: float, rng, damp: float = 1.0) -> np.ndarray:
    """Ring an object's natural modes with one short blow."""
    m = MATERIALS[material]
    t = times(seconds)
    out = np.zeros_like(t)
    for r in m["ratios"]:
        f = hz * r * rng.uniform(0.975, 1.025)
        if f > 16000:
            continue
        rate = damp * (m["base"] + m["treble"] * (f / 1000) ** 1.4)
        out += r ** -m["tilt"] * rng.uniform(0.45, 1) * np.sin(2 * np.pi * f * t + rng.uniform(-0.4, 0.4)) * np.exp(-rate * t)
    k = max(3, ns(m["contact"]))
    blow = np.sin(np.pi * np.arange(1, k + 1) / (k + 1))
    return unit(fftconvolve(out, blow / blow.sum())[: len(t)])


def bubble(hz: float, rng, rise: float = 0.6, t60: float = 0.09) -> np.ndarray:
    """An air bubble popping in liquid: a small ringing tone that rises as it goes."""
    s = t60 * 1.3
    t = times(s)
    return tone(hz * (1 + rise * (t / s) ** 1.5)) * decay(s, t60, 0.002)


def creak(seconds: float, rate, body: np.ndarray, rng) -> np.ndarray:
    """Stick-slip under strain: a stuttering run of tiny slips, each ringing the body.

    rate is (time, slips a second) points.
    """
    r = curve(seconds, rate, 0.02)
    slips = np.zeros(ns(seconds))
    t = 0.0
    while t < seconds - 0.002:
        i = ns(t)
        slips[i] = rng.uniform(0.5, 1)
        t += rng.uniform(0.8, 1.2) / r[i]
    return unit(fftconvolve(slips, body)[: len(r)])


# --- voices -----------------------------------------------------------------

VOWELS = {
    "a": (850, 1300, 2800), "ae": (800, 1850, 2800), "uh": (650, 1250, 2700), "o": (520, 920, 2700),
    "u": (350, 820, 2500), "e": (560, 2050, 2900), "i": (320, 2500, 3300), "m": (280, 1000, 2300),
}


def voice(seconds: float, pitch, mouth, level, rng, breath: float = 0.05, rough: float = 0.0,
          formants: dict | None = None, widths=(110, 140, 200, 320)) -> np.ndarray:
    """A small singing-mouth model. pitch, mouth and level are lists of (time, value) points."""
    n = ns(seconds)
    table = formants or VOWELS
    f0 = np.exp(curve(seconds, [(t, np.log(p)) for t, p in pitch], 0.02))
    wander = uniform_filter1d(rng.standard_normal(n), 700) * 26
    f0 = f0 * (1 + 0.012 * wander + 0.009 * np.sin(2 * np.pi * 5.6 * times(seconds) + rng.uniform(0, 6)))
    amp = curve(seconds, level, 0.012)
    tracks = [curve(seconds, [(t, table[v][k]) for t, v in mouth], 0.035) for k in range(3)] + [np.full(n, 3900.0)]
    strength = (1, 0.62, 0.34, 0.16)

    def shape(f):
        return sum(a / np.sqrt(1 + ((f - F) / (w / 2)) ** 2) for a, F, w in zip(strength, tracks, widths))

    phase = 2 * np.pi * np.cumsum(f0) / SR
    out = np.zeros(n)
    for h in range(1, int(min(60, 9000 / f0.min())) + 1):
        f = h * f0
        out += np.where(f < 9500, h**-0.75 * shape(f), 0) * np.sin(h * phase)
    if rough:
        out *= 1 + rough * np.sin(phase / 2 + 0.6 * wander)
    if breath:
        fr, tt, z = stft(rng.standard_normal(n + 1024), SR, nperseg=512, noverlap=384)
        i = np.minimum((tt * SR).astype(int), n - 1)
        body = sum(a / np.sqrt(1 + ((fr[:, None] - F[i][None, :]) / w) ** 2) for a, F, w in zip((0.6, 0.8, 0.8, 0.6), tracks, widths))
        _, air = istft(z * body, SR, nperseg=512, noverlap=384)
        out += breath * air[:n] / (air.std() + 1e-12)
    return out * amp


def whistle(seconds: float, pitch, level, rng, breath: float = 0.05, wobble: float = 0.006) -> np.ndarray:
    """A slide whistle."""
    f = np.exp(curve(seconds, [(t, np.log(p)) for t, p in pitch], 0.015))
    f = f * (1 + wobble * np.sin(2 * np.pi * 6.5 * times(seconds)))
    air = swept_noise(seconds, [(t, p * 1.02) for t, p in pitch], 0.45, rng)
    return (tone(f, (1, 0.1, 0.16, 0.02, 0.03)) + breath * 3 * air) * curve(seconds, level, 0.01)


# --- loops ------------------------------------------------------------------

def loop_noise(n: int, rng, points) -> np.ndarray:
    """Noise that repeats every n samples, with its spectrum drawn as (Hz, dB) points."""
    f = np.fft.rfftfreq(n, 1 / SR)
    hz, level = zip(*points)
    gain = 10 ** (np.interp(np.log(np.maximum(f, 1)), np.log(hz), level) / 20)
    z = gain * (rng.standard_normal(len(f)) + 1j * rng.standard_normal(len(f)))
    z[f < 25] = 0
    x = np.fft.irfft(z, n)
    return x / x.std() * 0.1


def loop_wander(n: int, rng, rate: float, depth: float) -> np.ndarray:
    """A gain that drifts around 1, no faster than rate Hz, and repeats every n samples."""
    f = np.fft.rfftfreq(n, 1 / SR)
    z = np.exp(-((f / rate) ** 2)) * (rng.standard_normal(len(f)) + 1j * rng.standard_normal(len(f)))
    z[0] = 0
    m = np.fft.irfft(z, n)
    return np.clip(1 + depth * m / m.std(), 0.05, 3)


def loop_add(out: np.ndarray, x: np.ndarray, at: int, gain=1.0) -> None:
    """Drop x into a loop at a sample position, wrapping past the end."""
    i = (at + np.arange(len(x))) % len(out)
    np.add.at(out, i, x * gain)


def scatter(n: int, rng, per_second: float, make) -> np.ndarray:
    """Many small sounds at even-ish random places round a loop. make() gives (sound, gain)."""
    out = np.zeros(n)
    count = max(1, int(per_second * n / SR))
    for k in range(count):
        x, gain = make()
        loop_add(out, x, int((k + rng.uniform(0, 1)) * n / count), gain)
    return out
