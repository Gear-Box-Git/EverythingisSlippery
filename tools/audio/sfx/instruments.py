"""Short cues played on real sampled instruments, through fluidsynth."""
from __future__ import annotations

import struct
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import soundfile

from common import SR, reverb, reverb_ir

FONT = "/usr/share/sounds/sf2/FluidR3_GM.sf2"

GLOCK, VIBES, MARIMBA, XYLO, BELLS = 9, 11, 12, 13, 14
PIZZ, HARP, TIMPANI, STRINGS = 45, 46, 47, 48
TRUMPET, TROMBONE, TUBA, MUTED, HORN, BRASS = 56, 57, 58, 59, 60, 61
BASSOON, CLARINET, PICCOLO, WOODBLOCK = 70, 71, 72, 115
DRUMS = -1

# Notes on the drum channel
KICK, SNARE, CLAP, TOM_LOW, TOM_HIGH, CRASH, TAMBOURINE, SPLASH, COWBELL = 36, 38, 39, 45, 50, 49, 54, 55, 56
VIBRASLAP, AGOGO_HIGH, AGOGO_LOW, CLAVES, BLOCK_HIGH, BLOCK_LOW, TRIANGLE = 58, 67, 68, 75, 76, 77, 81


def _varlen(n: int) -> bytes:
    out = [n & 127]
    while n := n >> 7:
        out.insert(0, (n & 127) | 128)
    return bytes(out)


def cue(notes, seconds: float, bends=(), room: float = 0.0) -> np.ndarray:
    """Play (start, length, instrument, key, velocity) notes, in stereo.

    bends are (time, instrument, semitones), up to 12 either way. room is how much
    small-room echo to add.
    """
    channels: dict[int, int] = {}
    for _, _, inst, _, _ in notes:
        if inst != DRUMS and inst not in channels:
            c = len(channels)
            channels[inst] = c if c < 9 else c + 1
    ev: list[tuple[float, int, bytes]] = []
    for inst, c in channels.items():
        ev += [(0, 0, bytes([0xC0 | c, inst])), (0, 0, bytes([0xB0 | c, 101, 0])), (0, 0, bytes([0xB0 | c, 100, 0])),
               (0, 0, bytes([0xB0 | c, 6, 12]))]
    for t, inst, semis in bends:
        v = int(np.clip(8192 + semis / 12 * 8191, 0, 16383))
        ev.append((t, 1, bytes([0xE0 | channels[inst], v & 127, v >> 7])))
    for t, length, inst, key, vel in notes:
        c = 9 if inst == DRUMS else channels[inst]
        ev += [(t, 2, bytes([0x90 | c, key, vel])), (t + length, 1, bytes([0x80 | c, key, 0]))]
    ev.sort(key=lambda e: e[:2])
    body, last = b"", 0
    for t, _, data in ev:  # 1000 ticks a second
        tick = round(t * 1000)
        body += _varlen(tick - last) + data
        last = tick
    body += _varlen(max(0, round(seconds * 1000) - last)) + b"\xff\x2f\x00"
    midi = b"MThd" + struct.pack(">IHHH", 6, 0, 1, 500) + b"MTrk" + struct.pack(">I", len(body) + 7) + b"\x00\xff\x51\x03\x07\xa1\x20" + body
    with tempfile.TemporaryDirectory() as d:
        mid, wav = Path(d) / "a.mid", Path(d) / "a.wav"
        mid.write_bytes(midi)
        subprocess.run(["fluidsynth", "-ni", "-q", "-R", "0", "-C", "0", "-g", "0.6", "-r", str(SR), "-O", "float", "-T", "wav",
                        "-o", "synth.dynamic-sample-loading=1", "-F", str(wav), FONT, str(mid)], check=True, capture_output=True)
        x, _ = soundfile.read(wav)
    n = int(seconds * SR)
    x = np.vstack([x, np.zeros((max(0, n - len(x)), 2))])[:n]
    # The synth takes a moment to start: line the first sound up with zero again.
    loud = np.abs(x).max(axis=1) > 0.004
    first = max(0, int(np.argmax(loud)) - 40 - int(min(t for t, *_ in notes) * SR))
    x = np.vstack([x[first:], np.zeros((first, 2))])
    if room:
        x = x + room * reverb(x, reverb_ir(0.8, 7, damp=5500))[:n]
    return x


def glide(inst: int, start: float, end: float, a: float, b: float, steps: int = 24):
    """Bends that slide an instrument from a to b semitones."""
    return [(start + (end - start) * k / steps, inst, a + (b - a) * k / steps) for k in range(steps + 1)]
