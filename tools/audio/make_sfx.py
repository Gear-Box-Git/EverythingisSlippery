"""Build the sound effects: python3 tools/audio/make_sfx.py [ids...]

Writes public/audio/sfx/<id>-<n>.mp3 and src/audio/sfx.json. With no ids it rebuilds everything.
"""
import json
import sys
import time
import zlib
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import soundfile

from common import LOOP_PAD, MANIFESTS, PUBLIC, SR, db, filt, limit, loudness, true_peak, write_manifest, write_mp3
from sfx import SOUNDS

OUT = PUBLIC / "sfx"
CEILING = 0.8  # leaves room for the MP3 encoder's overshoot


def trim(x: np.ndarray) -> np.ndarray:
    """Cut the silence off both ends, and fade what is left to nothing."""
    level = np.abs(x) if x.ndim == 1 else np.abs(x).max(axis=1)
    first = max(0, int(np.argmax(level > level.max() * 0.04)) - int(0.002 * SR))
    x, level = x[first:].copy(), level[first:]
    rise = np.linspace(0, 1, int(0.001 * SR))
    x[: len(rise)] *= rise if x.ndim == 1 else rise[:, None]
    last = np.nonzero(level > level.max() * 0.0015)[0][-1]
    n = min(len(x), last + int(0.02 * SR))
    fade = min(n, int(0.04 * SR))
    x = x[:n].copy()
    ramp = np.linspace(1, 0, fade) ** 1.5
    x[-fade:] *= ramp if x.ndim == 1 else ramp[:, None]
    return np.concatenate([x, np.zeros((int(0.01 * SR),) + x.shape[1:])])


def level(x: np.ndarray, target: float, loop: bool) -> np.ndarray:
    """Bring a sound to its loudness. Peaks in the way are rounded off, then held under the ceiling."""
    x = x / np.abs(x).max()
    y = x
    gain = 1.0
    for _ in range(5):
        gain = min(gain * db(target - loudness(y)), 4.0 / CEILING)
        y = CEILING * np.tanh(gain * x / CEILING)
    return limit(y, CEILING, 0.01, periodic=loop)


def build(job: tuple[str, int]) -> tuple[str, int, float]:
    id, v = job
    s = SOUNDS[id]
    x = s.make(v, np.random.default_rng(zlib.crc32(f"{id}-{v}".encode())))
    if s.loop:
        x = x - x.mean(axis=0)
    else:
        x = trim(filt(x, "high", 35))
    x = level(x, s.lufs, s.loop)
    path = OUT / f"{id}-{v + 1}.mp3"
    write_mp3(path, x, loop=s.loop)
    # Encoding can push a sharp attack over full scale. Turn those few down to fit.
    if (peak := true_peak(soundfile.read(path)[0])) > db(-1.2):
        x = x * db(-1.5) / peak
        write_mp3(path, x, loop=s.loop)
    return id, v, len(x) / SR


def main(ids: list[str]) -> None:
    if unknown := set(ids) - set(SOUNDS):
        sys.exit(f"No such sound: {', '.join(sorted(unknown))}")
    start = time.time()
    chosen = ids or list(SOUNDS)
    OUT.mkdir(parents=True, exist_ok=True)
    if not ids:
        for old in OUT.glob("*.mp3"):
            old.unlink()
    lengths: dict[str, list[float]] = {i: [] for i in chosen}
    jobs = [(i, v) for i in chosen for v in range(SOUNDS[i].variants)]
    with ProcessPoolExecutor(4) as pool:
        for id, _, seconds in pool.map(build, jobs):
            lengths[id].append(seconds)

    path = MANIFESTS / "sfx.json"
    manifest = json.loads(path.read_text()) if ids and path.exists() else {}
    for id in chosen:
        s = SOUNDS[id]
        entry: dict = {"files": [f"{id}-{v + 1}.mp3" for v in range(s.variants)]}
        if s.loop:
            entry["loop"] = {"start": LOOP_PAD, "end": round(LOOP_PAD + lengths[id][0], 5)}
        entry |= {"group": s.group, "length": round(max(lengths[id]), 3)}
        manifest[id] = entry
    write_manifest("sfx.json", {i: manifest[i] for i in SOUNDS if i in manifest})
    print(f"{len(jobs)} files for {len(chosen)} sounds in {time.time() - start:.0f} s")


if __name__ == "__main__":
    main(sys.argv[1:])
