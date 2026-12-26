"""Room beds, one per map. Quiet, wide, and long enough not to sound like loops."""
import numpy as np

from common import SR, filt, fold_loop, pan, reverb, reverb_ir

from .dsp import bubble, loop_noise, loop_wander, noise, decay, ns, struck, thump, unit, voice
from .registry import sound

LEN = 16.0


def bed(id, lufs=-34):
    return sound(id, 1, lufs, "ambience", loop=True)


def wide(n, rng, points):
    return np.column_stack([loop_noise(n, rng, points), loop_noise(n, rng, points)])


def room(dry, seconds, seed, wet, damp=4000):
    """Echo a whole loop, wrapping the tail back to the start."""
    return dry + wet * fold_loop(reverb(dry, reverb_ir(seconds, seed, damp)), len(dry))


def events(n, rng, per_second, make):
    """Small sounds placed around the room and around the loop."""
    out = np.zeros((n, 2))
    count = max(1, round(per_second * n / SR))
    for k in range(count):
        x, gain = make()
        x = pan(x, rng.uniform(-0.9, 0.9))
        at = int((k + rng.uniform(0, 1)) * n / count)
        i = (at + np.arange(len(x))) % n
        np.add.at(out, i, x * gain)
    return out


def chatter(n, rng, people, level=1.0):
    """A crowd at the far tables: real syllables, too many to follow."""
    out = np.zeros((n, 2))
    vowels = ["a", "ae", "uh", "o", "u", "e", "i"]
    for _ in range(people):
        base = rng.choice([115, 130, 150, 195, 215, 240]) * rng.uniform(0.92, 1.08)
        side, near = rng.uniform(-0.9, 0.9), rng.uniform(0.5, 1)
        at = rng.uniform(0, LEN)
        end = at + LEN - 1.5
        while at < end:
            syllables = int(rng.integers(3, 9))
            step = rng.uniform(0.13, 0.2)
            s = syllables * step
            pitch = [(k * step, base * rng.uniform(0.88, 1.18)) for k in range(syllables)] + [(s, base * 0.85)]
            mouth = [(k * step, rng.choice(vowels)) for k in range(syllables)] + [(s, "uh")]
            loud = [(0, 0)]
            for k in range(syllables):
                loud += [(k * step + step * 0.4, rng.uniform(0.6, 1)), ((k + 1) * step - 0.001, 0.12 if k < syllables - 1 else 0)]
            x = pan(voice(s, pitch, mouth, loud, rng, 0.06, 0.05), side)
            i = (ns(at) + np.arange(len(x))) % n
            np.add.at(out, i, x * near * level)
            at += s + rng.exponential(0.7)
    return filt(np.vstack([out, out]), "low", 2300)[n:]


@bed("amb-office")
def office(v, rng):
    n = ns(LEN)
    air = wide(n, rng, [(50, -6), (120, 0), (400, -10), (1500, -24), (6000, -42), (12000, -60)])
    out = 0.22 * air * loop_wander(n, rng, 0.5, 0.08)[:, None]
    # Someone types in bursts; someone else files things.
    keys = np.zeros((n, 2))
    for burst in (0.6, 3.1, 5.0, 9.2, 11.4, 13.6):
        t = burst + rng.uniform(0, 0.4)
        side = -0.5 if burst < 6 else 0.55
        for _ in range(int(rng.integers(7, 15))):
            x = pan(struck("wood", rng.uniform(900, 1500), 0.05, rng, 2.2) + 0.5 * noise(0.05, rng, 1500, 5000) * decay(0.05, 0.015), side)
            i = (ns(t) + np.arange(len(x))) % n
            np.add.at(keys, i, x * rng.uniform(0.02, 0.06))
            t += rng.uniform(0.08, 0.19)
    paper = events(n, rng, 0.25, lambda: (noise(0.4, rng, 1500, 7000) * np.hanning(ns(0.4)), 0.007))
    drawer = events(n, rng, 0.13, lambda: (thump(120, 0.15) + 0.6 * struck("metal", 420, 0.15, rng, 5), 0.05))
    return room(out + keys + paper + drawer + 0.03 * chatter(n, rng, 2), 0.5, 21, 0.25)


@bed("amb-restaurant")
def restaurant(v, rng):
    n = ns(LEN)
    air = wide(n, rng, [(50, -8), (150, 0), (500, -8), (2000, -22), (9000, -50)])
    sizzle = loop_noise(n, rng, [(1500, -40), (4000, -6), (7000, 0), (12000, -12)]) * np.clip(loop_wander(n, rng, 1.0, 0.45), 0.1, 2.5) * loop_wander(n, rng, 50, 0.3)
    cutlery = events(n, rng, 2.4, lambda: (struck(rng.choice(["ceramic", "glass", "metal"], p=[0.5, 0.2, 0.3]), rng.uniform(1700, 3200), 0.3, rng, 2.5), rng.uniform(0.01, 0.06)))
    return room(0.2 * air + 0.1 * chatter(n, rng, 9) + pan(0.07 * sizzle, -0.45) + cutlery, 0.9, 22, 0.35)


@bed("amb-supermarket")
def supermarket(v, rng):
    n = ns(LEN)
    t = np.arange(n) / SR
    fridge = sum(a * np.sin(2 * np.pi * f * t + p) for f, a, p in ((50, 1, 0), (100, 0.7, 1), (100.25, 0.5, 2), (150, 0.25, 0.4), (200, 0.12, 1.1)))
    air = wide(n, rng, [(50, -8), (180, 0), (700, -9), (2500, -22), (8000, -40), (14000, -60)])
    far_till = events(n, rng, 0.32, lambda: (np.sin(2 * np.pi * 1397 * np.arange(ns(0.09)) / SR) * np.hanning(ns(0.09)) ** 0.3, rng.uniform(0.008, 0.02)))
    rattle = events(n, rng, 1.4, lambda: (struck("metal", rng.uniform(1100, 2200), 0.25, rng, 4), rng.uniform(0.01, 0.05)))
    dry = 0.25 * air + 0.012 * np.column_stack([fridge, np.roll(fridge, 300)]) + far_till + rattle + 0.09 * chatter(n, rng, 5)
    return room(dry, 1.5, 23, 0.45)


@bed("amb-museum", -35)
def museum(v, rng):
    n = ns(LEN)
    air = wide(n, rng, [(40, -2), (90, 0), (250, -9), (900, -24), (3000, -38), (9000, -60)])
    out = 0.2 * air * loop_wander(n, rng, 0.3, 0.12)[:, None]
    # A long-case clock, slightly uneven, sixteen seconds of it.
    for k in range(16):
        x = pan(struck("wood", 610 if k % 2 else 760, 0.12, rng, 1.2) + 0.25 * struck("metal", 1900, 0.12, rng, 5), 0.4)
        i = (ns(k + (0.02 if k % 2 else 0)) + np.arange(len(x))) % n
        np.add.at(out, i, x * 0.06)
    boards = events(n, rng, 0.2, lambda: (unit(voice(0.35, [(0, 95), (0.35, 140)], [(0, "o"), (0.35, "uh")], [(0, 0), (0.1, 1), (0.35, 0)], rng, 0.02, 0.6)), 0.012))
    return room(out + boards, 2.8, 24, 0.6, 3200)


@bed("amb-lobby", -33)
def lobby(v, rng):
    n = ns(LEN)
    air = wide(n, rng, [(50, -8), (140, 0), (500, -12), (2000, -28), (9000, -55)])
    water = wide(n, rng, [(200, -30), (600, -10), (1500, -2), (3200, 0), (6500, -8), (13000, -30)]) * loop_wander(n, rng, 5, 0.16)[:, None]
    drops = events(n, rng, 95, lambda: (bubble(np.exp(rng.uniform(np.log(450), np.log(2600))), rng, 0.7, rng.uniform(0.02, 0.08)), rng.uniform(0.02, 0.13)))
    return room(0.25 * air + 0.33 * water + drops + 0.04 * chatter(n, rng, 4), 1.6, 25, 0.35)
