"""Nonsense voices, one neutral speaker. The game pitches them for each character."""

from .dsp import curve, decay, mix, noise, struck, swept_noise, thump, unit, voice
from .registry import sound


def say(id, variants, lufs=-19):
    return sound(id, variants, lufs, "voices")


@say("voice-whoa", 4)
def whoa(v, rng):
    s = (0.62, 0.75, 0.5, 0.95)[v]
    peak = (430, 390, 470, 510)[v]
    pitch = [(0, 235), (s * 0.4, peak), (s, 250)]
    if v == 3:  # a long, wobbling one
        pitch = [(0, 240), (0.2, 480), (0.35, 400), (0.5, 520), (0.65, 420), (0.95, 300)]
    return voice(s, pitch, [(0, "u"), (s * 0.18, "o"), (s * 0.5, "o"), (s * 0.75, "a"), (s, "uh")],
                 [(0, 0), (0.05, 0.6), (s * 0.4, 1), (s * 0.75, 0.7), (s, 0)], rng, 0.05, 0.05)


@say("voice-oof", 4, -18)
def oof(v, rng):
    s = 0.19 + 0.02 * v
    top = (300, 270, 340, 250)[v]
    vowel = ("u", "uh", "o", "uh")[v]
    x = voice(s, [(0, top), (s, top * 0.6)], [(0, "uh"), (s * 0.4, vowel), (s, "u")], [(0, 0), (0.012, 1), (s * 0.5, 0.7), (s, 0)], rng, 0.09, 0.25)
    puff = noise(0.1, rng, 900, 5000) * curve(0.1, [(0, 0), (0.02, 1), (0.1, 0)])
    return mix((0, 1, unit(x)), (s * 0.75, 0.22, puff))


@say("voice-effort", 3)
def effort(v, rng):
    s = 0.27 + 0.04 * v
    base = (215, 240, 200)[v]
    x = voice(s, [(0, base), (s * 0.5, base * 1.25), (s, base * 1.05)], [(0, "m"), (0.05, "uh"), (s * 0.7, ("e", "uh", "a")[v]), (s, "uh")],
              [(0, 0), (0.03, 0.7), (s * 0.55, 1), (s, 0)], rng, 0.08, 0.45)
    return unit(x)


@say("voice-cheer", 3)
def cheer(v, rng):
    if v == 0:  # yay
        return voice(0.7, [(0, 330), (0.18, 560), (0.7, 430)], [(0, "i"), (0.12, "ae"), (0.45, "e"), (0.7, "i")], [(0, 0), (0.05, 0.8), (0.2, 1), (0.7, 0)], rng)
    if v == 1:  # woo-hoo
        a = voice(0.26, [(0, 330), (0.26, 440)], [(0, "u"), (0.26, "u")], [(0, 0), (0.05, 1), (0.26, 0)], rng, 0.05)
        b = voice(0.5, [(0, 560), (0.12, 640), (0.5, 420)], [(0, "u"), (0.5, "u")], [(0, 0), (0.05, 1), (0.5, 0)], rng, 0.07)
        return mix((0, 0.8, a), (0.25, 1, b))
    a = voice(0.2, [(0, 300), (0.2, 340)], [(0, "u"), (0.08, "a"), (0.2, "e")], [(0, 0), (0.03, 1), (0.2, 0)], rng)
    b = voice(0.5, [(0, 430), (0.15, 540), (0.5, 400)], [(0, "i"), (0.1, "a"), (0.5, "a")], [(0, 0), (0.04, 1), (0.5, 0)], rng)
    return mix((0, 0.8, a), (0.19, 1, b))


@say("voice-laugh", 2, -20)
def laugh(v, rng):
    vowel, top, gap, count = (("a", 420, 0.135, 5), ("i", 500, 0.115, 6))[v]
    parts = []
    for k in range(count):
        p = top * (1 - 0.075 * k)
        ha = voice(0.115, [(0, p * 1.05), (0.115, p * 0.86)], [(0, vowel), (0.115, "uh")], [(0, 0), (0.02, 1), (0.115, 0)], rng, 0.12, 0.05)
        h = noise(0.04, rng, 800, 4500) * curve(0.04, [(0, 0), (0.02, 1), (0.04, 0)])
        parts += [(gap * k + 0.018, 0.93**k, unit(ha)), (gap * k, 0.14, h)]
    return mix(*parts)


@say("voice-panic", 2)
def panic(v, rng):
    # "wawawawa", and a rising "nonono"
    s, count = (0.85, 6) if v == 0 else (0.78, 4)
    step = s / count
    mouth, level, pitch = [], [], []
    for k in range(count):
        t = k * step
        mouth += [(t, "u" if v == 0 else "m"), (t + step * 0.55, "a" if v == 0 else "o")]
        level += [(t + 0.001, 0.35), (t + step * 0.5, 1)]
        p = (430 if v == 0 else 300) * (1 + 0.05 * k)
        pitch += [(t, p * 0.88), (t + step * 0.5, p * 1.12)]
    level[0] = (0, 0)
    return voice(s, pitch, mouth, level + [(s, 0)], rng, 0.05, 0.06)


@say("guard-huh", 3, -18)
def guard_huh(v, rng):
    s = (0.34, 0.42, 0.5)[v]
    low = 125
    end = (210, 185, 240)[v]
    x = voice(s, [(0, low * 1.05), (s * 0.4, low), (s, end)], [(0, "uh"), (s * 0.6, "uh"), (s, "a" if v else "uh")],
              [(0, 0), (0.05, 1), (s * 0.7, 0.9), (s, 0)], rng, 0.06, 0.12)
    h = noise(0.06, rng, 500, 2600) * curve(0.06, [(0, 0), (0.02, 1), (0.06, 0)])
    out = [(0, 0.2, h), (0.035, 1, unit(x))]
    if v == 2:  # "hm? huh?"
        hm = voice(0.2, [(0, 130), (0.2, 160)], [(0, "m"), (0.2, "m")], [(0, 0), (0.04, 1), (0.2, 0)], rng, 0.02)
        out = [(0, 0.6, unit(hm))] + [(at + 0.3, g, p) for at, g, p in out]
    return mix(*out)


@say("guard-slip", 2, -18)
def guard_slip(v, rng):
    s = 0.75
    x = voice(s, [(0, 150), (0.15, 270 + 30 * v), (0.4, 230), (s, 130)], [(0, "u"), (0.12, "o"), (0.45, "a"), (s, "uh")],
              [(0, 0), (0.05, 1), (0.55, 0.7), (s, 0)], rng, 0.06, 0.12)
    return mix((0, 1, unit(x)), (s - 0.05, 1.1, thump(66 + 8 * v, 0.3)), (s - 0.05, 0.5, noise(0.09, rng, 300, 2500) * decay(0.09, 0.08)),
               (s + 0.12, 0.35, thump(95, 0.14)))


DUCK = {"q": (900, 1500, 2700), "w": (1150, 2100, 3100), "k": (750, 1300, 2500)}


def quack(s, pitch, rng):
    return unit(voice(s, pitch, [(0, "q"), (s * 0.3, "w"), (s, "k")], [(0, 0), (0.012, 1), (s * 0.7, 0.8), (s, 0)], rng, 0.05, 0.7, DUCK, (260, 320, 500, 600)))


@sound("duck-grab", 1, -17)
def duck_grab(v, rng):
    # The golden duck knows what it is worth: one short quack, one grand one.
    from .instruments import GLOCK, cue
    ring = cue([(0, 0.4, GLOCK, 89, 80), (0.08, 0.4, GLOCK, 93, 80), (0.16, 1.0, GLOCK, 96, 95)], 1.3).mean(axis=1)
    return mix((0, 0.7, quack(0.15, [(0, 300), (0.15, 250)], rng)), (0.2, 1, quack(0.42, [(0, 330), (0.1, 390), (0.42, 255)], rng)), (0.2, 0.5, unit(ring)))


@sound("duck-squeak", 3, -19)
def duck_squeak(v, rng):
    # A rubber reed: up on the squeeze, a smaller breath back in.
    top = (1050, 1180, 930)[v]
    reed = {"r": (1500, 3000, 4600)}
    def toot(s, a, b, c):
        return unit(voice(s, [(0, a), (s * 0.4, b), (s, c)], [(0, "r"), (s, "r")], [(0, 0), (0.015, 1), (s * 0.7, 0.8), (s, 0)], rng, 0.12, 0.15, reed, (900, 1200, 1500, 1500)))
    return mix((0, 1, toot(0.13 + 0.02 * v, top * 0.65, top, top * 0.85)), (0.17 + 0.02 * v, 0.4, toot(0.1, top * 0.8, top * 0.7, top * 0.5)))


@say("guard-oi", 2, -18)
def guard_oi(v, rng):
    s = 0.36 + 0.05 * v
    top = 235 + 25 * v
    x = voice(s, [(0, 165), (s * 0.35, top), (s, 150)], [(0, "o"), (s * 0.35, "o"), (s * 0.68, "i"), (s, "i")],
              [(0, 0), (0.015, 1), (s * 0.6, 0.9), (s, 0)], rng, 0.07, 0.35)
    return unit(x)


@say("guard-dive", 1, -17)
def guard_dive(v, rng):
    s = 0.42
    rush = swept_noise(s, [(0, 420), (0.2, 1600), (s, 600)], 0.7, rng) * curve(s, [(0, 0.15), (0.22, 1), (s, 0.1)], 0.02)
    grunt = voice(0.24, [(0, 175), (0.24, 105)], [(0, "uh"), (0.24, "o")], [(0, 0), (0.012, 1), (0.24, 0)], rng, 0.09, 0.4)
    slap = noise(0.08, rng, 350, 3000) * decay(0.08, 0.07)
    return mix((0, 0.8, rush), (s - 0.03, 1, thump(68, 0.3, 2.0)), (s - 0.03, 0.9, slap), (s, 0.5, unit(grunt)), (s + 0.12, 0.35, thump(105, 0.14)))


@say("guard-down", 1, -18)
def guard_down(v, rng):
    # Feet go, seat lands, and the key ring has the last word.
    yelp = voice(0.42, [(0, 160), (0.12, 285), (0.42, 170)], [(0, "u"), (0.14, "a"), (0.42, "uh")], [(0, 0), (0.04, 1), (0.42, 0)], rng, 0.06, 0.15)
    slap = noise(0.08, rng, 350, 2800) * decay(0.08, 0.07)
    keys = []
    for k in range(26):
        at = 0.42 + 0.75 * rng.beta(1, 2.6)
        keys.append((at, rng.uniform(0.15, 0.5) * (1.3 - at), struck("metal", rng.uniform(2300, 4300), 0.2, rng, 2.2)))
    return mix((0, 0.7, unit(yelp)), (0.4, 1, thump(70, 0.3, 2.0)), (0.4, 0.8, slap), (0.56, 0.4, thump(100, 0.13)), *keys)
