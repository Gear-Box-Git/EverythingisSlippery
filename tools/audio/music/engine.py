"""A small band: turns written notes and chord charts into a mixed, seamless loop.

Every part is played on its own by FluidSynth, dry, and then mixed here. That
gives each instrument its own level, place and room.
"""
from __future__ import annotations

import re
import subprocess
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

import mido
import numpy as np
import soundfile as sf

from common import SR, db, filt, fold_loop, limit, loudness, pan, reverb, reverb_ir

SOUNDFONT = "/usr/share/sounds/sf3/MuseScore_General_Full.sf3"
TAIL = 4.0
TICKS = 1920  # per second, because the MIDI files run at 60 beats a minute

STEPS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
CHORDS = {
    "": (0, 4, 7), "m": (0, 3, 7), "7": (0, 4, 7, 10), "m7": (0, 3, 7, 10), "maj7": (0, 4, 7, 11),
    "6": (0, 4, 7, 9), "m6": (0, 3, 7, 9), "dim": (0, 3, 6, 9), "9": (0, 4, 7, 10, 14),
}
DRUMS = {
    "kick": 36, "stick": 37, "snare": 38, "clap": 39, "hat": 42, "pedal": 44, "open": 46, "tom1": 50, "tom2": 47,
    "tom3": 43, "crash": 49, "ride": 51, "bell": 53, "tamb": 54, "splash": 55, "cowbell": 56, "vibraslap": 58,
    "bongo1": 60, "bongo2": 61, "mute": 62, "conga1": 63, "conga2": 64, "timbale1": 65, "timbale2": 66,
    "maracas": 70, "guiro": 73, "guiro2": 74, "claves": 75, "block1": 76, "block2": 77, "tri": 81, "shaker": 82,
}


def pitch(name: str) -> int:
    m = re.fullmatch(r"([A-G])([#b]?)(-?\d)", name)
    if not m:
        raise ValueError(f"not a note: {name}")
    return STEPS[m[1]] + {"": 0, "#": 1, "b": -1}[m[2]] + 12 * (int(m[3]) + 1)


def chord(name: str) -> tuple[int, tuple[int, ...]]:
    m = re.fullmatch(r"([A-G])([#b]?)(.*)", name)
    if not m or m[3] not in CHORDS:
        raise ValueError(f"not a chord: {name}")
    return (STEPS[m[1]] + {"": 0, "#": 1, "b": -1}[m[2]]) % 12, CHORDS[m[3]]


@dataclass
class Note:
    beat: float
    length: float
    pitch: int
    velocity: float
    bend: float = 0  # semitones it slides in from (scoop) or falls away to (fall)
    fall: bool = False


@dataclass
class Part:
    name: str
    program: int
    level: float = 0  # loudness while it plays, in dB against the tune
    pan: float = 0
    room: float = -14  # reverb send in dB
    low: float | None = None  # low-pass, Hz
    high: float | None = None  # high-pass, Hz
    drums: bool = False
    rush: bool = False  # plays only in the last stretch of a round, or during an alarm
    lead: bool = False
    notes: list[Note] = field(default_factory=list)


class Song:
    def __init__(self, title: str, bpm: float, chart: dict[str, str], form: str, swing: float = 0, room: float = 1.4,
                 seed: int = 1, level: float = -18):
        self.title, self.bpm, self.swing, self.room, self.seed, self.level = title, bpm, swing, room, seed, level
        self.sections = form.split()
        self.parts: list[Part] = []
        self.bars: list[list[str]] = []
        self.starts: list[int] = []
        for s in self.sections:
            self.starts.append(len(self.bars))
            self.bars += [bar.split() for bar in chart[s].split("|")]
        self.beats = 4 * len(self.bars)
        self.rng = np.random.default_rng(seed)

    @property
    def seconds(self) -> float:
        return self.beats * 60 / self.bpm

    def part(self, name: str, program: int, **k) -> Part:
        p = Part(name, program, **k)
        self.parts.append(p)
        return p

    def span(self, index: int) -> range:
        end = self.starts[index + 1] if index + 1 < len(self.starts) else len(self.bars)
        return range(self.starts[index], end)

    def chord_at(self, beat: float) -> tuple[int, tuple[int, ...]]:
        bar = self.bars[int(beat // 4) % len(self.bars)]
        return chord(bar[int((beat % 4) * len(bar) / 4)])

    # --- Writing ---------------------------------------------------------

    def tune(self, part: Part, bar: int, text: str, velocity: float = 92, shift: int = 0) -> None:
        """Notes such as `C5:1 r:.5 D5+F5`. A length carries on until the next one.

        After the length: ' short, ! loud, / slides up into the note, \\ falls off it.
        """
        beat, length = bar * 4.0, 1.0
        for token in text.replace("|", " ").split():
            m = re.fullmatch(r"([^:'!/\\]+)(?::([\d.]+))?(['!/\\]*)", token)
            if not m:
                raise ValueError(token)
            if m[2]:
                length = float(m[2])
            marks = m[3]
            if m[1] != "r":
                for n in m[1].split("+"):
                    self.add(part, beat, length * (0.45 if "'" in marks else 0.92), pitch(n) + shift,
                             velocity + (16 if "!" in marks else 0),
                             bend=-2 if "/" in marks else -5 if "\\" in marks else 0, fall="\\" in marks)
            beat += length
        if (beat / 4) % 1:
            raise ValueError(f"{self.title}: {part.name} bar {bar} ends off the barline ({beat / 4 - bar} bars)")

    def add(self, part: Part, beat: float, length: float, note: int, velocity: float, bend: float = 0,
            fall: bool = False) -> None:
        part.notes.append(Note(beat, length, note, velocity, bend, fall))

    def comp(self, part: Part, bars, rhythm: str, low: int, velocity: float = 74, size: int = 4, length: float = 0) -> None:
        """Chords in a rhythm of equal steps per bar. x plays, X plays louder, - holds, . rests."""
        rhythm = rhythm.replace(" ", "")
        step = 4 / len(rhythm)
        last: list[int] = []
        for bar in bars:
            for i, c in enumerate(rhythm):
                if c not in "xX":
                    continue
                hold = 1
                while i + hold < len(rhythm) and rhythm[i + hold] == "-":
                    hold += 1
                beat = bar * 4 + i * step
                last = self.voicing(beat, low, size, last)
                for n in last:
                    self.add(part, beat, length or hold * step * 0.9, n, velocity + (14 if c == "X" else 0))

    def voicing(self, beat: float, low: int, size: int, last: list[int]) -> list[int]:
        """The inversion that moves least from the chord before it."""
        root, steps = self.chord_at(beat)
        tones = [(root + s) % 12 for s in steps]
        if len(tones) > size:
            tones.remove((root + steps[2]) % 12)
        if len(tones) > size:
            tones.remove(root)
        options = []
        for start in range(low - 5, low + 7):
            if start % 12 not in tones:
                continue
            notes, n = [], start
            while len(notes) < size:
                if n % 12 in tones:
                    notes.append(n)
                n += 1
            centre = sum(notes) / size
            aim = sum(last) / len(last) if last else low + 5
            options.append((abs(centre - aim) + 0.3 * abs(start - low), notes))
        return min(options)[1]

    def bass(self, part: Part, bars, style: str, low: int = 28, velocity: float = 88) -> None:
        def near(pc: int, to: int) -> int:
            return min((n for n in range(low, low + 20) if n % 12 == pc % 12), key=lambda n: abs(n - to))

        at = low + 7
        for bar in bars:
            t = bar * 4
            root, steps = self.chord_at(t)
            half, half_steps = self.chord_at(t + 2)
            nxt, _ = self.chord_at((t + 4) % self.beats)
            fifth = steps[2]
            r = near(root, at)
            h = near(half, r) if half != root else near(root + fifth, r - 3)
            if style == "two":
                hits = [(0, 0.8, r), (2, 0.8, h)]
            elif style == "walk":
                third = near(half + half_steps[1], h) if half != root else near(root + steps[1], r + 3)
                goal = near(nxt, h)
                lead = goal - 1 if goal > h else goal + 1
                hits = [(0, 0.95, r), (1, 0.95, third if half == root else near(root + fifth, r)), (2, 0.95, h), (3, 0.95, lead)]
            elif style == "bossa":
                hits = [(0, 1.4, r), (1.5, 0.45, h), (2, 1.4, h), (3.5, 0.45, near(nxt, h))]
            elif style == "tumbao":
                hits = [(1.5, 1.3, h), (3, 0.95, near(nxt, h))]
                if bar == bars[0]:
                    hits.insert(0, (0, 1.2, r))
            elif style == "drive":
                hits = [(i / 2, 0.42, (r if i < 4 or half == root else h) + (12 if i % 4 == 3 else 0)) for i in range(8)]
            else:
                raise ValueError(style)
            for beat, length, n in hits:
                self.add(part, t + beat, length, n, velocity + (8 if beat == 0 else 0))
            at = hits[-1][2]

    def beat(self, part: Part, bars, **lines: str) -> None:
        """Drum lines of equal steps per bar: x hit, X loud, o soft."""
        for name, line in lines.items():
            line = line.replace(" ", "")
            for bar in bars:
                for i, c in enumerate(line):
                    if c in "xXo":
                        v = {"x": 84, "X": 110, "o": 48}[c]
                        self.add(part, bar * 4 + i * 4 / len(line), 0.2, DRUMS[name], v)

    # --- Playing ---------------------------------------------------------

    def time_of(self, beat: float) -> float:
        whole, frac = divmod(beat, 1)
        mid = 0.5 + self.swing / 2  # where the off-beat falls
        frac = frac * mid / 0.5 if frac < 0.5 else mid + (frac - 0.5) * (1 - mid) / 0.5
        return (whole + frac) * 60 / self.bpm

    def play(self, part: Part, folder: Path) -> np.ndarray:
        rng = np.random.default_rng([self.seed, sum(part.name.encode())])
        channel = 9 if part.drums else 0
        events: list[tuple[float, int, mido.Message]] = []
        drift = 0.004 if part.drums else 0.008
        for n in part.notes:
            start = max(0, self.time_of(n.beat) + float(np.clip(rng.normal(0, drift), -0.02, 0.02)))
            end = max(start + 0.04, self.time_of(n.beat + n.length))
            v = int(np.clip(n.velocity + rng.normal(0, 4), 12, 127))
            events.append((start, 2, mido.Message("note_on", channel=channel, note=n.pitch, velocity=v)))
            events.append((end, 0, mido.Message("note_off", channel=channel, note=n.pitch)))
            if n.bend:
                slide = min(0.13, (end - start) * 0.6)
                a = end - slide if n.fall else start
                for i in range(13):
                    k = i / 12
                    semis = n.bend * (k if n.fall else (1 - k) ** 1.5)
                    events.append((a + slide * k, 1, self.bend(semis, channel)))
                if n.fall:
                    events.append((end + 0.03, 1, self.bend(0, channel)))
        track = mido.MidiTrack()
        for number, value in ((101, 0), (100, 0), (6, 12)):  # bends reach an octave
            track.append(mido.Message("control_change", channel=channel, control=number, value=value))
        track.append(mido.Message("program_change", channel=channel, program=part.program))
        now = 0
        for t, _, message in sorted(events, key=lambda e: (e[0], e[1])):
            tick = round(t * TICKS)
            track.append(message.copy(time=tick - now))
            now = tick
        tail = round((self.seconds + TAIL) * TICKS)
        track.append(mido.MetaMessage("end_of_track", time=max(0, tail - now)))
        file = mido.MidiFile(ticks_per_beat=TICKS)
        file.tracks.append(mido.MidiTrack([mido.MetaMessage("set_tempo", tempo=1_000_000)]))
        file.tracks.append(track)
        midi, wav = folder / f"{part.name}.mid", folder / f"{part.name}.wav"
        file.save(midi)
        subprocess.run(
            ["fluidsynth", "-ni", "-q", "-R0", "-C0", "-g", "0.6", "-o", "synth.dynamic-sample-loading=1", "-r", str(SR),
             "-O", "float", "-T", "wav", "-F", str(wav), SOUNDFONT, str(midi)],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        audio, _ = sf.read(wav, always_2d=True)
        return audio

    @staticmethod
    def bend(semitones: float, channel: int) -> mido.Message:
        return mido.Message("pitchwheel", channel=channel, pitch=int(np.clip(semitones / 12 * 8191, -8192, 8191)))

    def mix(self) -> dict[str, np.ndarray]:
        """One pass of the loop as `main`, and `rush` for the layer that joins it late in a round."""
        n = round(self.seconds * SR)
        ir = reverb_ir(self.room, self.seed)
        buses = {"main": (np.zeros((n, 2)), np.zeros((n, 2)))}
        if any(p.rush for p in self.parts):
            buses["rush"] = (np.zeros((n, 2)), np.zeros((n, 2)))
        with tempfile.TemporaryDirectory() as folder:
            for p in self.parts:
                x = self.play(p, Path(folder))
                if p.high:
                    x = filt(x, "high", p.high)
                if p.low:
                    x = filt(x, "low", p.low)
                x = pan(x, p.pan)
                x = fold_loop(x * db(p.level - 20 - loudness(x)), n)
                dry, send = buses["rush" if p.rush else "main"]
                dry += x
                send += x * db(p.room)
        out = {}
        for name, (dry, send) in buses.items():
            out[name] = filt_loop(dry + fold_loop(reverb(send, ir), n), 35)
        gain = db(self.level - loudness(out["main"]))
        return {name: limit(x * gain, 0.8, periodic=True) for name, x in out.items()}


def filt_loop(x: np.ndarray, high: float) -> np.ndarray:
    """High-pass that starts already settled, so the loop still joins up."""
    lead = min(len(x), SR)
    return filt(np.vstack([x[-lead:], x]), "high", high)[lead:]
