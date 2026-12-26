"""Slide loops. The game turns them up and pitches them with speed, so each is steady."""
import numpy as np


from .dsp import bubble, loop_noise, loop_wander, ns, scatter, struck, voice, unit
from .registry import sound

LEN = 5.0


def slide(id, lufs=-26.0):
    return sound(id, 1, lufs, loop=True)


def fibres(n, rng, rate, depth):
    return loop_wander(n, rng, rate, depth)


def pops(rng, low, high, t60=(0.01, 0.03), gain=(0.02, 0.1), rise=0.6):
    return lambda: (bubble(np.exp(rng.uniform(np.log(low), np.log(high))), rng, rise, rng.uniform(*t60)), rng.uniform(*gain))


@slide("slide-wax")
def wax(v, rng):
    n = ns(LEN)
    hiss = loop_noise(n, rng, [(200, -40), (900, -14), (2300, 0), (3800, -5), (7000, -22), (14000, -45)])
    return hiss * fibres(n, rng, 45, 0.2) * loop_wander(n, rng, 1.2, 0.12)


@slide("slide-butter")
def butter(v, rng):
    n = ns(LEN)
    wet = loop_noise(n, rng, [(120, -26), (350, -3), (700, 0), (1300, -10), (3000, -30), (9000, -55)])
    return wet * fibres(n, rng, 22, 0.35) + scatter(n, rng, 38, pops(rng, 450, 1500, (0.015, 0.05), (0.01, 0.07)))


@slide("slide-suds", -27)
def suds(v, rng):
    n = ns(LEN)
    foam = loop_noise(n, rng, [(800, -45), (2500, -16), (6000, 0), (9000, -3), (13000, -18)])
    return foam * loop_wander(n, rng, 3, 0.2) * 0.6 + scatter(n, rng, 170, pops(rng, 2200, 8000, (0.005, 0.02), (0.02, 0.16), 0.3))


@slide("slide-honey")
def honey(v, rng):
    n = ns(LEN)
    goo = loop_noise(n, rng, [(60, -10), (150, 0), (320, -4), (600, -20), (1500, -42), (8000, -60)])
    strands = loop_noise(n, rng, [(400, -40), (900, -6), (1600, 0), (2600, -20), (9000, -50)]) * loop_wander(n, rng, 28, 1.3) ** 2
    return goo * loop_wander(n, rng, 7, 0.4) + 0.12 * strands + scatter(n, rng, 13, pops(rng, 170, 520, (0.05, 0.12), (0.04, 0.16), 1.0))


@slide("slide-rug")
def rug(v, rng):
    n = ns(LEN)
    wool = loop_noise(n, rng, [(80, -14), (250, -4), (900, 0), (1500, -3), (2600, -18), (8000, -48)])
    return wool * np.clip(fibres(n, rng, 75, 0.75), 0, 3) * loop_wander(n, rng, 2, 0.12)


@slide("slide-belly")
def belly(v, rng):
    n = ns(LEN)
    body = loop_noise(n, rng, [(60, -8), (180, 0), (500, -5), (900, -16), (3000, -38), (10000, -60)])
    shirt = loop_noise(n, rng, [(400, -40), (1500, -4), (2800, 0), (5000, -14), (12000, -45)])
    return body * loop_wander(n, rng, 9, 0.35) + 0.3 * shirt * loop_wander(n, rng, 14, 0.5)


@slide("slide-furniture")
def furniture(v, rng):
    n = ns(LEN)
    # Four legs, each chattering at its own unsteady rate, heard through the wood.
    legs = loop_noise(n, rng, [(80, -18), (190, 0), (260, -12), (430, -2), (560, -14), (820, -5), (1100, -18), (3500, -34), (9000, -60)])
    knocks = scatter(n, rng, 34, lambda: (struck("wood", rng.uniform(170, 330), 0.09, rng, 1.6), rng.uniform(0.01, 0.09)))
    return legs * np.clip(fibres(n, rng, 38, 0.6), 0, 3) + knocks


@slide("slide-trolley")
def trolley(v, rng):
    n = ns(LEN)
    wheels = loop_noise(n, rng, [(60, -12), (140, 0), (380, -6), (900, -22), (4000, -40), (12000, -60)]) * loop_wander(n, rng, 16, 0.35)
    basket = scatter(n, rng, 46, lambda: (struck("metal", rng.uniform(1300, 2600), 0.16, rng, 6), rng.uniform(0.01, 0.16)))
    hiss = loop_noise(n, rng, [(1000, -30), (3500, 0), (6000, -6), (12000, -30)])
    return 0.6 * wheels + basket + 0.2 * hiss


@slide("slide-chair")
def chair(v, rng):
    n = ns(LEN)
    castors = loop_noise(n, rng, [(80, -20), (250, -3), (520, 0), (950, -9), (2000, -20), (7000, -38), (12000, -60)]) * fibres(n, rng, 55, 0.45)
    clicks = scatter(n, rng, 55, lambda: (struck("wood", rng.uniform(850, 1700), 0.04, rng, 2), rng.uniform(0.008, 0.05)))
    return castors + clicks


@slide("slide-barefoot", -27)
def barefoot(v, rng):
    n = ns(LEN)
    skin = loop_noise(n, rng, [(150, -28), (500, -10), (1050, 0), (1500, -6), (2300, -3), (3400, -16), (9000, -45)])
    out = skin * np.clip(loop_wander(n, rng, 17, 0.8), 0, 3)

    def chirp():
        s = rng.uniform(0.04, 0.09)
        f = rng.uniform(520, 900)
        x = voice(s, [(0, f), (s, f * rng.uniform(0.85, 1.25))], [(0, "x"), (s, "x")], [(0, 0), (s * 0.3, 1), (s, 0)], rng, 0.1, 0.5,
                  {"x": (1150, 2300, 3600)}, (600, 800, 900, 900))
        return unit(x), rng.uniform(0.02, 0.09)

    return out + scatter(n, rng, 5, chirp)
