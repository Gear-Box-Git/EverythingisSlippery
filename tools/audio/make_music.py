"""Builds the music: python3 tools/audio/make_music.py [names...]"""
from __future__ import annotations

import json
import sys
from concurrent.futures import ProcessPoolExecutor

from common import LOOP_PAD, MANIFESTS, PUBLIC, SR, write_manifest, write_mp3
from music.songs import SONGS


def build(name: str) -> tuple[str, dict]:
    song = SONGS[name]()
    entry: dict = {"title": song.title, "bpm": song.bpm}
    for layer, audio in song.mix().items():
        file = f"{name}.mp3" if layer == "main" else f"{name}-{layer}.mp3"
        write_mp3(PUBLIC / "music" / file, audio, loop=True, quality=5)
        entry[layer] = file
        entry["loop"] = {"start": LOOP_PAD, "end": round(LOOP_PAD + len(audio) / SR, 6)}
    return name, entry


if __name__ == "__main__":
    names = sys.argv[1:] or list(SONGS)
    path = MANIFESTS / "music.json"
    known = json.loads(path.read_text()) if path.exists() else {}
    with ProcessPoolExecutor(4) as pool:
        known.update(pool.map(build, names))
    write_manifest("music.json", {n: known[n] for n in SONGS if n in known})
