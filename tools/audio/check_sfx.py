"""Check the built sound effects by decoding them: python3 tools/audio/check_sfx.py [--table]"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import soundfile

from common import LOOP_PAD, MANIFESTS, PUBLIC, SR, loudness, true_peak
from sfx import SOUNDS

OUT = PUBLIC / "sfx"


def centroid(x: np.ndarray) -> float:
    p = np.abs(np.fft.rfft(x)) ** 2
    return float((np.fft.rfftfreq(len(x), 1 / SR) * p).sum() / p.sum())


def bands(x: np.ndarray) -> np.ndarray:
    """Level in thirds of an octave, as a unit vector: what a sound's colour is."""
    p = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / SR)
    edges = 60 * 2 ** (np.arange(0, 25) / 3)
    v = np.sqrt([p[(f >= a) & (f < b)].sum() for a, b in zip(edges, edges[1:])])
    return v / np.linalg.norm(v)


def check(name: str, id: str):
    s = SOUNDS[id]
    x, sr = soundfile.read(OUT / name)
    bad = []
    mono = x if x.ndim == 1 else x.mean(axis=1)
    peak, lufs = true_peak(x), loudness(x)
    if sr != SR:
        bad.append(f"sample rate {sr}")
    if peak > 0.891:
        bad.append(f"true peak {20 * np.log10(peak):.1f} dB")
    if abs(mono.mean()) > 0.01:
        bad.append("DC offset")
    if s.loop:
        entry = MANIFEST[id]["loop"]
        a, b = round(entry["start"] * SR), round(entry["end"] * SR)
        if len(x) < b + LOOP_PAD * SR * 0.9:
            bad.append("loop runs past the end")
        # The audio after the loop end must be what plays from the loop start.
        k = int(0.05 * SR)
        same = np.corrcoef(x[b - k : b + k].ravel(), x[a - k : a + k].ravel())[0, 1]
        if same < 0.9:
            bad.append(f"loop does not join (match {same:.2f})")
        step = np.abs(x[a] - x[b - 1]).max()
        if step > np.quantile(np.abs(np.diff(x, axis=0)), 0.9995):
            bad.append(f"loop clicks ({step:.3f})")
        if abs(lufs - s.lufs) > 1.5:
            bad.append(f"loudness {lufs:.1f}, wanted {s.lufs}")
    else:
        lead = np.argmax(np.abs(mono) > 0.05 * np.abs(mono).max()) / SR
        slow = s.group == "voices" or id in SOFT_START
        if lead > (0.03 if slow else 0.005):
            bad.append(f"starts {lead * 1000:.0f} ms late")
        if np.abs(x[-200:]).max() > 0.003:
            bad.append("tail is cut off")
        if abs(lufs - s.lufs) > 2.5:
            bad.append(f"loudness {lufs:.1f}, wanted {s.lufs}")
    return id, name, len(mono) / SR, centroid(mono), lufs, 20 * np.log10(peak), bands(mono), mono[: SR // 2], bad


# These swell in on purpose.
SOFT_START = {"swing", "sock-throw", "guard-whistle", "time-up", "get-up", "furniture-drift", "duck-squeak"}
MANIFEST = json.loads((MANIFESTS / "sfx.json").read_text())


def main() -> int:
    problems = [f"{id}: missing from sfx.json" for id in SOUNDS if id not in MANIFEST]
    jobs = [(f, id) for id, e in MANIFEST.items() for f in e["files"]]
    with ProcessPoolExecutor(4) as pool:
        rows = list(pool.map(check, *zip(*jobs), chunksize=8))
    if "--table" in sys.argv:
        for id, name, s, c, lufs, peak, *_ in rows:
            print(f"{name:26} {s:6.2f} s {c:6.0f} Hz {lufs:6.1f} LUFS {peak:5.1f} dB")
    problems += [f"{r[1]}: {b}" for r in rows for b in r[-1]]
    for i, a in enumerate(rows):  # variants must not be copies of each other
        for b in rows[i + 1 :]:
            n = min(len(a[7]), len(b[7]))
            if a[0] == b[0] and np.corrcoef(a[7][:n], b[7][:n])[0, 1] > 0.95:
                problems.append(f"{a[1]} and {b[1]} are nearly the same")
    floors = [r for r in rows if r[0].startswith("slide-")]
    for i, a in enumerate(floors):
        for b in floors[i + 1 :]:
            if a[6] @ b[6] > 0.97:
                problems.append(f"{a[0]} and {b[0]} sound alike ({a[6] @ b[6]:.2f})")
    print("\n".join(problems) if problems else f"{len(rows)} sound files are fine")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
