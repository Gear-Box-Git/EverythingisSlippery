"""Shared helpers for building the game's audio.

Everything works on float64 arrays at SR, shaped (n,) for mono or (n, 2) for stereo.
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np
import pyloudnorm
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

SR = 44100
ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "public" / "audio"
MANIFESTS = ROOT / "src" / "audio"

# A looping file carries this much of its own loop again on each side. The player
# loops between LOOP_PAD and LOOP_PAD + length, so the silence that MP3 encoding
# adds at the ends is never heard, whichever browser decodes it.
LOOP_PAD = 0.15


def db(x: float) -> float:
    return 10 ** (x / 20)


def stereo(x: np.ndarray) -> np.ndarray:
    return x if x.ndim == 2 else np.column_stack([x, x])


def pan(x: np.ndarray, p: float) -> np.ndarray:
    """Equal-power pan of a mono or stereo signal, p from -1 (left) to 1 (right)."""
    a = (p + 1) * np.pi / 4
    return stereo(x) * np.array([np.cos(a), np.sin(a)]) * np.sqrt(2)


def filt(x: np.ndarray, kind: str, freq, order: int = 2) -> np.ndarray:
    """kind is 'low', 'high' or 'band' (freq is then a pair)."""
    return sosfilt(butter(order, freq, kind, fs=SR, output="sos"), x, axis=0)


def reverb_ir(seconds: float, seed: int, damp: float = 5000, predelay: float = 0.012) -> np.ndarray:
    """A stereo room: decaying noise that loses its treble as it fades."""
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal((n, 2))
    dark = filt(noise, "low", damp * 0.35)
    bright = filt(noise, "low", damp)
    k = np.exp(-t / (seconds * 0.12))[:, None]
    ir = (bright * k + dark * (1 - k)) * (10 ** (-3 * t / seconds))[:, None]
    ir = filt(ir, "high", 180)
    ir = np.vstack([np.zeros((int(predelay * SR), 2)), ir])
    return ir / np.sqrt((ir**2).sum(axis=0).mean())


def reverb(x: np.ndarray, ir: np.ndarray) -> np.ndarray:
    """The wet signal only, including its tail."""
    x = stereo(x)
    return np.column_stack([fftconvolve(x[:, c], ir[:, c]) for c in (0, 1)])


def fold_loop(x: np.ndarray, n: int) -> np.ndarray:
    """Wrap everything after n samples back onto the start, so tails cross the loop."""
    out = x[:n].copy()
    rest = x[n:]
    while len(rest):
        out[: len(rest[:n])] += rest[:n]
        rest = rest[n:]
    return out


def loudness(x: np.ndarray) -> float:
    """Integrated LUFS. Short sounds are repeated so that the meter has enough to read."""
    reps = int(np.ceil(1.0 * SR / len(x)))
    y = np.concatenate([x] * reps) if reps > 1 else x
    return pyloudnorm.Meter(SR).integrated_loudness(y)


def true_peak(x: np.ndarray) -> float:
    return float(np.abs(resample_poly(x, 4, 1, axis=0)).max())


def limit(x: np.ndarray, ceiling: float = 0.84, release: float = 0.08, periodic: bool = False) -> np.ndarray:
    """Look-ahead peak limiter. With periodic, the gain also joins up across the loop."""
    from scipy.ndimage import minimum_filter1d, uniform_filter1d

    mode = "wrap" if periodic else "nearest"
    level = np.abs(x) if x.ndim == 1 else np.abs(x).max(axis=1)
    need = np.minimum(1, ceiling / np.maximum(level, 1e-9))
    w = int(release * SR) | 1
    gain = uniform_filter1d(minimum_filter1d(need, w, mode=mode), w, mode=mode)
    return x * (gain if x.ndim == 1 else gain[:, None])


def write_mp3(path: Path, x: np.ndarray, loop: bool = False, quality: int = 4) -> None:
    """Encode to MP3. For a loop, x is exactly one pass and must already join up."""
    if loop:
        p = int(LOOP_PAD * SR)
        x = np.concatenate([x[-p:], x, x[:p]])
    path.parent.mkdir(parents=True, exist_ok=True)
    ch = 1 if x.ndim == 1 else 2
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", str(ch), "-i", "-",
         "-map_metadata", "-1", "-c:a", "libmp3lame", "-q:a", str(quality), str(path)],
        input=np.ascontiguousarray(x, dtype="<f4").tobytes(), check=True,
    )


def write_manifest(name: str, data: dict) -> None:
    MANIFESTS.mkdir(parents=True, exist_ok=True)
    (MANIFESTS / name).write_text(json.dumps(data, indent=2) + "\n")
