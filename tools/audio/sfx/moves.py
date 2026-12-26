"""The four moves, socks, and what your feet do when the floor changes."""
import numpy as np

from .dsp import bubble, curve, decay, grit, mix, noise, struck, swept_noise, thump, times, tone, unit, voice, whistle
from .registry import sound


def cloth(seconds, rng, low=500, high=4500, rate=60):
    """Fabric moving against fabric."""
    return grit(noise(seconds, rng, low, high), rng, rate, 0.7)


def whoosh(seconds, rng, a, b, c, octaves=0.8):
    s = seconds
    return swept_noise(s, [(0, a), (s * 0.45, b), (s, c)], octaves, rng) * curve(s, [(0, 0), (s * 0.4, 1), (s, 0)], 0.03)


def squelch(seconds, rng, a, b, wet=1.0):
    """Something soft and wet being pressed: a sliding resonance with bubbles in it."""
    s = seconds
    body = swept_noise(s, [(0, a), (s * 0.5, b), (s, b * 1.15)], 0.5, rng) * curve(s, [(0, 0.9), (0.02, 1), (s * 0.5, 0.45), (s, 0)])
    body = grit(body, rng, 90, 0.75)
    pops = [(rng.uniform(0, s * 0.7), wet * rng.uniform(0.15, 0.5), bubble(rng.uniform(a, b * 1.6), rng, 0.8, rng.uniform(0.02, 0.06)))
            for _ in range(int(16 * s / 0.2))]
    return mix((0, 1, body), *pops)


def squeak(seconds, rng, points, rough=0.35):
    """Bare skin on polish: sticking and slipping, with the sole ringing along."""
    skin = {"x": (1150, 2300, 3600)}
    s = seconds
    flutter = curve(s, [(0, 0.2), (0.012, 1), (s * 0.6, 0.8), (s, 0)], 0.006)
    x = voice(s, points, [(0, "x"), (s, "x")], [(0, 1), (s, 1)], rng, 0.05, rough, skin, (500, 700, 900, 900))
    return unit(x) * flutter


@sound("shuffle", 4, -24)
def shuffle(v, rng):
    s = 0.17 + 0.02 * v
    x = swept_noise(s, [(0, 1300 + 200 * v), (s, 2500 - 250 * v)], 0.75, rng) * curve(s, [(0, 0.5), (0.02, 1), (s * 0.5, 0.5), (s, 0)])
    return mix((0, 1, grit(x, rng, 110, 0.6)), (0, 0.12, thump(130, 0.07)))


@sound("shove", 3, -17)
def shove(v, rng):
    return mix((0, 0.75, thump(105 + 14 * v, 0.2)), (0, 0.55, cloth(0.09, rng, 300, 2600) * decay(0.09, 0.09)),
               (0.015, 0.5, whoosh(0.26, rng, 500, 1700 + 250 * v, 700)))


@sound("shove-heavy", 2, -16)
def shove_heavy(v, rng):
    return mix((0, 1, thump(66 + 10 * v, 0.34, 2.3)), (0, 0.6, cloth(0.14, rng, 200, 2000) * decay(0.14, 0.14)),
               (0, 0.25, struck("wood", 150 + 30 * v, 0.3, rng)), (0.02, 0.55, whoosh(0.42, rng, 300, 1100, 380)))


@sound("throw", 3, -19)
def throw(v, rng):
    s = 0.27 + 0.03 * v
    return mix((0, 0.3, cloth(0.05, rng) * decay(0.05, 0.05)), (0, 1, whoosh(s, rng, 650, 2400 + 350 * v, 1100, 0.55)),
               (0.01, 0.1, tone(curve(s, [(0, 260), (s * 0.5, 620 + 60 * v), (s, 420)])) * curve(s, [(0, 0), (s * 0.4, 1), (s, 0)], 0.03)))


@sound("grab", 3, -19)
def grab(v, rng):
    return mix((0, 0.8, noise(0.05, rng, 700, 3800) * decay(0.05, 0.035)), (0, 0.5, thump(190 + 22 * v, 0.09, 1.5)),
               (0.028 + 0.006 * v, 0.55, cloth(0.13, rng, 500, 3500, 45) * decay(0.13, 0.12)))


@sound("release", 2, -23)
def release(v, rng):
    s = 0.12
    return mix((0, 1, swept_noise(s, [(0, 900), (s, 2600 + 400 * v)], 0.6, rng) * decay(s, 0.12)),
               (0, 0.25, bubble(420 + 60 * v, rng, 0.9, 0.05)))


@sound("swing", 2, -20)
def swing(v, rng):
    s = 0.5
    x = whoosh(s, rng, 380, 1500 + 200 * v, 480, 0.6)
    creak = voice(0.22, [(0, 210), (0.22, 290)], [(0, "o"), (0.22, "a")], [(0, 0), (0.05, 1), (0.22, 0)], rng, 0, 0.6)
    return mix((0, 1, x), (0.08, 0.05, unit(creak)))


@sound("flop", 3, -17)
def flop(v, rng):
    slap = noise(0.06, rng, 500, 3200) * decay(0.06, 0.05)
    return mix((0, 1, thump(82 + 9 * v, 0.24, 1.9)), (0, 1.1, slap), (0.05 + 0.012 * v, 0.35, thump(120, 0.12)),
               (0.04, 0.4, cloth(0.24, rng, 300, 2600) * decay(0.24, 0.24)))


@sound("get-up", 2, -21)
def get_up(v, rng):
    s = 0.42
    rub = cloth(s, rng, 400, 3400, 25) * curve(s, [(0, 0.35), (0.12, 1), (0.2, 0.3), (0.31, 0.9), (s, 0)], 0.03)
    boing = tone(curve(0.2, [(0, 190), (0.2, 430 + 50 * v)]), (1, 0.3, 0.1)) * curve(0.2, [(0, 0), (0.08, 1), (0.2, 0)], 0.02)
    return mix((0, 1, rub), (0.24, 0.12, boing))


@sound("sock-off", 2, -19)
def sock_off(v, rng):
    s = 0.24
    stretch = grit(swept_noise(s, [(0, 700), (s, 2300 + 300 * v)], 0.5, rng), rng, 45, 0.9) * curve(s, [(0, 0.3), (s * 0.9, 1), (s, 0.4)])
    pop = mix((0, 1, bubble(480 + 70 * v, rng, 1.5, 0.07)), (0, 0.5, noise(0.03, rng, 900) * decay(0.03, 0.02)))
    return mix((0, 0.7, stretch), (s - 0.005, 0.8, pop))


@sound("sock-throw", 2, -21)
def sock_throw(v, rng):
    s = 0.34
    flap = 0.55 + 0.45 * np.sin(2 * np.pi * (15 + 3 * v) * times(s)) ** 2
    return whoosh(s, rng, 700, 2100, 900, 0.7) * flap


@sound("bare-squeak", 4, -21)
def bare_squeak(v, rng):
    s = (0.16, 0.12, 0.2, 0.14)[v]
    a, b, c = ((560, 760, 690), (820, 640, 700), (500, 690, 860), (700, 930, 820))[v]
    return squeak(s, rng, [(0, a), (s * 0.5, b), (s, c)])


@sound("enter-butter", 3, -19)
def enter_butter(v, rng):
    return mix((0, 1, squelch(0.26 + 0.03 * v, rng, 480 + 90 * v, 1250)), (0, 0.35, thump(140, 0.09)))


@sound("enter-suds", 3, -21)
def enter_suds(v, rng):
    fizz = [(rng.uniform(0, 0.3) ** 1.3, rng.uniform(0.1, 0.35), bubble(rng.uniform(1800, 7000), rng, 0.4, rng.uniform(0.008, 0.03))) for _ in range(70)]
    puff = swept_noise(0.3, [(0, 2600), (0.3, 6000)], 0.7, rng) * decay(0.3, 0.32, 0.008)
    return mix((0, 0.8, puff), (0, 0.2, bubble(700 + 120 * v, rng, 1, 0.08)), *fizz)


@sound("enter-honey", 3, -18)
def enter_honey(v, rng):
    s = 0.36
    gloop = tone(curve(s, [(0, 210 + 20 * v), (0.07, 105 + 10 * v), (s, 170 + 20 * v)]), (1, 0.45, 0.25, 0.1)) * curve(s, [(0, 1), (0.05, 1), (0.2, 0.35), (s, 0)])
    return mix((0, 0.45, gloop), (0, 0.9, squelch(s, rng, 260, 480 + 60 * v, 1.6)))


@sound("leave-honey", 2, -20)
def leave_honey(v, rng):
    s = 0.3
    peel = grit(swept_noise(s, [(0, 420), (s, 1500 + 200 * v)], 0.45, rng), rng, 38, 1.0) * curve(s, [(0, 0.4), (s * 0.85, 1), (s, 0)])
    return mix((0, 1, peel), (s - 0.03, 0.45, bubble(330 + 60 * v, rng, 1.6, 0.09)))


@sound("enter-rug", 2, -21)
def enter_rug(v, rng):
    return mix((0, 0.8, thump(105 + 14 * v, 0.13)), (0, 0.8, cloth(0.16, rng, 350, 1900, 70) * decay(0.16, 0.16)),
               (0.07, 0.4, cloth(0.12, rng, 400, 2200, 70) * decay(0.12, 0.12)))


@sound("sock-grip", 2, -18)
def sock_grip(v, rng):
    # A cartoon handbrake: the one proper stop in the game.
    s = 0.34
    x = squeak(s, rng, [(0, 980 + 80 * v), (0.1, 860), (0.26, 610), (s, 540)], 0.5)
    scrub = grit(swept_noise(s, [(0, 2300), (s, 800)], 0.6, rng), rng, 70, 0.8) * curve(s, [(0, 1), (0.25, 0.7), (s, 0)])
    return mix((0, 0.45, x), (0, 0.7, scrub), (s - 0.03, 0.8, thump(120, 0.15)))


@sound("sock-worn-out", 1, -20)
def sock_worn_out(v, rng):
    rip = grit(swept_noise(0.26, [(0, 1100), (0.26, 3200)], 0.6, rng), rng, 34, 1.0) * curve(0.26, [(0, 0.5), (0.2, 1), (0.26, 0)])
    sad = whistle(0.55, [(0, 900), (0.12, 860), (0.55, 380)], [(0, 0), (0.03, 1), (0.4, 0.7), (0.55, 0)], rng)
    return mix((0, 0.8, rip), (0.24, 0.35, sad), (0.8, 0.5, thump(150, 0.09)))
