"""Round events and the moments that belong to one mode."""
import numpy as np

from common import SR, stereo

from .dsp import bubble, creak, curve, decay, grit, loop_add, loop_noise, loop_wander, mix, noise, ns, struck, swept_noise, thump, times, tone, unit, whistle
from .instruments import (BASSOON, BLOCK_HIGH, COWBELL, CRASH, DRUMS, GLOCK, HARP, MARIMBA, MUTED, PIZZ,
                          SPLASH, TAMBOURINE, TIMPANI, TROMBONE, TRUMPET, TUBA, VIBES, VIBRASLAP, XYLO, cue, glide)
from .moves import cloth, squeak
from .registry import sound


def motor(freq, harmonics=(1, 0.7, 0.55, 0.3, 0.32, 0.15, 0.12, 0.1, 0.06, 0.05)):
    return tone(freq, harmonics)


@sound("event-warning", 1, -17)
def event_warning(v, rng):
    notes = []
    for k in range(2):
        t = 0.3 * k
        notes += [(t, 0.12, MUTED, 65, 105), (t, 0.12, MUTED, 71, 100), (t + 0.15, 0.13, MUTED, 64, 100), (t + 0.15, 0.13, MUTED, 70, 95),
                  (t, 0.1, DRUMS, COWBELL, 90), (t + 0.15, 0.1, DRUMS, BLOCK_HIGH, 90)]
    return cue(notes + [(0.6, 0.6, DRUMS, VIBRASLAP, 100), (0.6, 0.3, TUBA, 41, 105)], 1.5, room=0.12)


@sound("furniture-drift", 2, -21)
def furniture_drift(v, rng):
    s = 0.95
    groan = {"g": (260, 620, 1250)}
    from .dsp import voice
    p = 78 + 12 * v
    x = voice(s, [(0, p), (0.3, p * 1.35), (0.6, p * 1.1), (s, p * 1.5)], [(0, "g"), (s, "g")], [(0, 0), (0.1, 0.9), (0.45, 0.5), (0.7, 1), (s, 0)], rng, 0.05, 0.5,
              groan, (120, 200, 400, 600))
    drag = grit(noise(s, rng, 150, 1300), rng, 35, 0.8) * curve(s, [(0, 0), (0.1, 1), (0.5, 0.5), (0.75, 1), (s, 0)], 0.04)
    return mix((0, 0.6, struck("wood", 190 + 30 * v, 0.2, rng)), (0, 0.45, unit(x)), (0, 0.8, drag))


# The runaway floor polisher: a cheerful, badly behaved machine.

@sound("polisher-start", 1, -19)
def polisher_start(v, rng):
    s = 1.3
    f = curve(s, [(0, 14), (0.18, 22), (0.24, 17), (0.42, 30), (0.5, 24), (s, 58)], 0.03)
    wheeze = motor(f) * curve(s, [(0, 0.5), (0.2, 0.9), (0.3, 0.5), (s, 1)], 0.03) * 0.28
    brush = swept_noise(s, [(0, 500), (0.5, 700), (s, 2300)], 0.9, rng) * curve(s, [(0, 0), (0.4, 0.15), (s, 0.8)], 0.04)
    end = curve(s, [(0, 1), (s - 0.12, 1), (s, 0)], 0.02)
    return mix((0, 0.7, struck("metal", 520, 0.2, rng, 5)), (0.01, 1, (wheeze + brush) * end))


@sound("polisher", 1, -24, loop=True)
def polisher(v, rng):
    n = ns(4.0)
    t = np.arange(n) / SR
    # Every rate here fits the loop a whole number of times.
    phase = 2 * np.pi * (58 * t + 0.35 * np.sin(2 * np.pi * 0.75 * t))
    hum = sum(a * np.sin(h * phase) for h, a in enumerate((0.7, 0.8, 0.6, 0.35, 0.3, 0.14, 0.1, 0.06), 1)) * 0.055
    spin = 0.6 + 0.4 * np.sin(2 * np.pi * 4.75 * t) ** 2
    bristles = loop_noise(n, rng, [(200, -26), (900, -8), (2100, 0), (4200, -8), (11000, -34)]) * spin * loop_wander(n, rng, 40, 0.25)
    rattle = np.zeros(n)
    for k in range(38):
        loop_add(rattle, struck("can", rng.uniform(700, 1300), 0.08, rng, 2), int((k + rng.uniform(-0.1, 0.1)) * n / 38), rng.uniform(0.01, 0.05))
    return hum * loop_wander(n, rng, 4, 0.08) + bristles + rattle


@sound("polisher-hit", 2, -16)
def polisher_hit(v, rng):
    up = whistle(0.42, [(0, 520 + 80 * v), (0.42, 1750 + 200 * v)], [(0, 0), (0.05, 1), (0.42, 0)], rng)
    return mix((0, 0.8, struck("metal", 360 + 50 * v, 0.5, rng, 2.2)), (0, 1, thump(80, 0.25, 2.2)), (0, 0.5, noise(0.07, rng, 400, 5000) * decay(0.07, 0.06)), (0.05, 0.28, up))


@sound("polisher-stop", 1, -20)
def polisher_stop(v, rng):
    s = 1.1
    f = curve(s, [(0, 58), (0.6, 24), (s, 8)], 0.03)
    x = motor(f) * 0.26 + swept_noise(s, [(0, 2200), (s, 350)], 0.9, rng) * 0.7
    clunk = mix((0, 0.8, struck("metal", 430, 0.25, rng, 4)), (0, 0.6, thump(95, 0.12)), (0.13, 0.35, struck("can", 700, 0.1, rng)))
    return mix((0, 1, x * curve(s, [(0, 0), (0.02, 1), (s, 0)], 0.03)), (s - 0.03, 0.5, clunk))


@sound("sock-award", 1, -18)
def sock_award(v, rng):
    # A tiny golden sock descends. Harp, glockenspiel, and a stretchy boing.
    up = [(0.045 * k, 0.5, HARP, key, 75 + 3 * k) for k, key in enumerate((65, 69, 72, 77, 81, 84, 89))]
    shine = [(0.33, 0.8, GLOCK, 89, 95), (0.42, 0.9, GLOCK, 93, 90), (0.33, 0.7, TRUMPET, 77, 70), (0.33, 0.7, TRUMPET, 81, 65)]
    x = cue(up + shine, 1.6, room=0.15)
    pop = stereo(unit(squeak(0.14, rng, [(0, 520), (0.14, 980)], 0.3)))
    return mix((0, 1, x), (0.62, 0.05, pop))


# Dinner Rush

@sound("order-new", 2, -19)
def order_new(v, rng):
    # The brass bell on the kitchen hatch.
    t = times(0.9)
    f = 2093 if v == 0 else 2349
    ding = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-k * t) for r, a, k in ((1, 1, 5), (1.003, 0.5, 5.4), (2.71, 0.4, 11), (5.15, 0.22, 26)))
    tap = mix((0, 0.3, noise(0.012, rng, 2000) * decay(0.012, 0.012)), (0, 0.25, struck("wood", 500, 0.06, rng, 2)))
    if v == 0:
        return mix((0, 0.5, ding), (0, 1, tap))
    return mix((0, 0.45, ding), (0, 1, tap), (0.14, 0.5, ding), (0.14, 1, tap))


@sound("order-served", 2, -18)
def order_served(v, rng):
    root = (65, 67)[v]
    till = mix((0, 0.5, struck("metal", 1250, 0.25, rng, 4)), (0.05, 0.4, struck("can", 620, 0.14, rng)))
    x = cue([(0, 0.12, PIZZ, root, 100), (0.09, 0.12, PIZZ, root + 4, 100), (0.18, 0.2, PIZZ, root + 7, 110), (0.18, 0.6, GLOCK, root + 19, 95),
             (0.27, 0.8, GLOCK, root + 24, 100), (0.27, 0.1, DRUMS, TAMBOURINE, 70)], 1.2, room=0.1)
    return mix((0, 1, x), (0.18, 0.07, stereo(till)))


@sound("order-hurry", 1, -19)
def order_hurry(v, rng):
    notes = []
    for k in range(4):
        notes += [(0.11 * k, 0.08, XYLO, 77 if k % 2 == 0 else 80, 88 + 6 * k), (0.11 * k, 0.05, DRUMS, BLOCK_HIGH, 75 + 5 * k)]
    return cue(notes, 0.8, room=0.08)


@sound("order-lost", 1, -19)
def order_lost(v, rng):
    # A plate of food nobody will eat: two sagging trombone notes.
    notes = [(0, 0.22, TROMBONE, 60, 95), (0.26, 0.6, TROMBONE, 58, 98), (0.26, 0.4, TUBA, 41, 80)]
    return cue(notes, 1.2, glide(TROMBONE, 0.42, 0.84, 0, -4), room=0.1)


# Trolley Derby

@sound("item-pickup", 3, -20)
def item_pickup(v, rng):
    box = cloth(0.07, rng, 900, 4500, 80) * decay(0.07, 0.06)
    key = (69, 72, 77)[v]
    x = cue([(0, 0.15, MARIMBA, key, 100), (0.06, 0.2, MARIMBA, key + 5, 95)], 0.5).mean(axis=1)
    return mix((0, 0.35, box), (0, 0.3, struck("can", 900 + 140 * v, 0.12, rng)), (0, 1, unit(x)))


def scanner(seconds, hz, rng):
    """A till's little piezo speaker, heard through its plastic case."""
    x = tone(np.full(ns(seconds), hz), (1, 0.05, 0.3, 0.02, 0.1)) * curve(seconds, [(0, 0), (0.004, 1), (seconds - 0.012, 0.9), (seconds, 0)], 0.003)
    case = struck("wood", 700, 0.12, rng, 1.5)
    return mix((0, 0.5, x), (0, 0.18, case), (seconds, 0.12, unit(np.convolve(x[-ns(0.03):], decay(0.06, 0.06))[: ns(0.08)])))


@sound("checkout-beep", 1, -20)
def checkout_beep(v, rng):
    return mix((0, 1, scanner(0.11, 1397, rng)), (0.03, 0.12, cloth(0.1, rng, 800, 4000)*decay(0.1, 0.1)))


@sound("checkout-short", 1, -18)
def checkout_short(v, rng):
    # The till refuses you, and the barrier drops.
    x = cue([(0, 0.13, BASSOON, 53, 110), (0, 0.13, MUTED, 59, 90), (0.17, 0.34, BASSOON, 52, 112), (0.17, 0.34, MUTED, 58, 92)], 0.8, room=0.08).mean(axis=1)
    bar = mix((0, 0.7, struck("metal", 480, 0.35, rng, 3)), (0, 0.5, thump(120, 0.1)))
    return mix((0, 0.5, scanner(0.1, 523, rng)), (0, 1, unit(x)), (0.17, 0.5, bar))


@sound("trolley-boost", 2, -17)
def trolley_boost(v, rng):
    s = 0.7
    rush = swept_noise(s, [(0, 500), (0.25, 2100 + 300 * v), (s, 1200)], 0.8, rng) * curve(s, [(0, 0.6), (0.15, 1), (s, 0)], 0.02)
    up = whistle(0.4, [(0, 440 + 60 * v), (0.4, 1250 + 150 * v)], [(0, 0), (0.06, 1), (0.4, 0)], rng)
    rattle = [(0.05 * k + rng.uniform(0, 0.02), rng.uniform(0.08, 0.2), struck("metal", rng.uniform(1200, 2400), 0.14, rng, 5)) for k in range(9)]
    return mix((0, 0.7, thump(95, 0.16)), (0, 0.9, rush), (0.03, 0.22, up), *rattle)


@sound("finish-line", 1, -17)
def finish_line(v, rng):
    notes = [(0, 0.1, DRUMS, CRASH, 90), (0, 0.13, TRUMPET, 72, 105), (0.15, 0.13, TRUMPET, 72, 100), (0.3, 0.7, TRUMPET, 77, 112), (0.3, 0.7, TRUMPET, 81, 105),
             (0.3, 0.7, TROMBONE, 60, 100), (0.3, 0.7, TROMBONE, 65, 100), (0.3, 0.5, TUBA, 41, 105), (0.3, 0.1, DRUMS, CRASH, 105), (0.3, 0.6, GLOCK, 89, 90)]
    return mix((0, 1, cue(notes, 1.9, room=0.15)), (0, 0.10, stereo(scanner(0.1, 1397, rng))), (0.15, 0.10, stereo(scanner(0.1, 1397, rng))))


# Night Shift

@sound("laser", 1, -28, loop=True)
def laser(v, rng):
    n = ns(4.0)
    t = np.arange(n) / SR
    # Slightly detuned pairs drift against each other, so it shimmers rather than whines.
    x = sum(a * np.sin(2 * np.pi * f * t + p) for f, a, p in
            ((110, 1, 0), (110.5, 0.8, 1), (165, 0.5, 2), (165.75, 0.45, 0.5), (220.25, 0.4, 1.5), (330, 0.2, 2.2), (331, 0.2, 0.1), (495.5, 0.08, 1), (661, 0.06, 2)))
    air = loop_noise(n, rng, [(400, -40), (1800, -10), (3200, 0), (5200, -8), (12000, -40)]) * loop_wander(n, rng, 6, 0.4)
    return 0.05 * x * loop_wander(n, rng, 1.5, 0.12) + 0.22 * air


@sound("laser-trip", 1, -17)
def laser_trip(v, rng):
    s = 0.42
    zap = tone(curve(s, [(0, 1500), (0.05, 820), (0.12, 1050), (s, 170)], 0.01), (1, 0.5, 0.4, 0.25, 0.2, 0.1)) * curve(s, [(0, 1), (0.1, 0.8), (s, 0)])
    zap = grit(zap, rng, 55, 0.5)
    x = cue([(0.12, 0.3, XYLO, 89, 105), (0.12, 0.3, XYLO, 83, 105), (0.12, 0.5, DRUMS, VIBRASLAP, 95)], 1.0).mean(axis=1)
    return mix((0, 0.32, zap), (0, 0.8, unit(x)), (0, 0.4, noise(0.05, rng, 1500) * decay(0.05, 0.05)))


@sound("alarm", 1, -22, loop=True)
def alarm(v, rng):
    # An old hammer bell on the wall. It rings and rests, so it can run for a while.
    n = ns(3.2)
    out = np.zeros(n)
    for burst in (0, 1.6):
        for k in range(17):
            hit = struck("metal", 1180, 0.5, np.random.default_rng(5), 1.1) + 0.5 * struck("metal", 1187, 0.5, np.random.default_rng(6), 1.1)
            loop_add(out, hit, ns(burst + k / 15 + rng.uniform(-0.003, 0.003)), 0.3 * rng.uniform(0.8, 1))
            loop_add(out, struck("wood", 420, 0.05, rng, 2), ns(burst + k / 15), 0.12)
    return out


@sound("guard-whistle", 1, -18)
def guard_whistle(v, rng):
    # A pea whistle: two close tones chopped by the rattling pea.
    s = 0.62
    f = curve(s, [(0, 2050), (0.05, 2380), (0.5, 2360), (s, 2100)], 0.02)
    pea = 0.55 + 0.45 * np.sin(2 * np.pi * np.cumsum(curve(s, [(0, 24), (0.3, 36), (s, 28)])) / SR)
    x = (tone(f * (1 + 0.018 * pea)) + 0.55 * tone(f * 1.085) + 0.12 * tone(f * 2.03)) * pea
    air = swept_noise(s, [(0, 2400), (s, 2400)], 0.7, rng)
    level = curve(s, [(0, 0), (0.02, 1), (0.13, 1), (0.16, 0), (0.2, 0), (0.22, 1), (0.52, 0.95), (s, 0)], 0.01)
    return (0.4 * x + 0.35 * air) * level


@sound("chain-link", 2, -19)
def chain_link(v, rng):
    clap = mix((0, 0.8, noise(0.05, rng, 700, 3600) * decay(0.05, 0.04)), (0, 0.5, thump(185 + 20 * v, 0.09)))
    x = cue([(0.02, 0.2, PIZZ, 60 + 5 * v, 100), (0.09, 0.4, VIBES, 72 + 5 * v, 85)], 0.8).mean(axis=1)
    return mix((0, 0.8, clap), (0, 0.8, unit(x)), (0.03, 0.4, cloth(0.1, rng) * decay(0.1, 0.1)))


@sound("chain-snap", 2, -17)
def chain_snap(v, rng):
    twang = tone(curve(0.5, [(0, 330 + 50 * v), (0.05, 220 + 30 * v), (0.5, 150)], 0.01) * (1 + 0.12 * np.sin(2 * np.pi * 19 * times(0.5)) * decay(0.5, 0.6)),
                 (1, 0.6, 0.45, 0.3, 0.2, 0.12)) * decay(0.5, 0.5)
    fall = whistle(0.55, [(0, 1500), (0.55, 480 - 60 * v)], [(0, 0), (0.04, 1), (0.55, 0)], rng)
    return mix((0, 0.7, noise(0.03, rng, 1200) * decay(0.03, 0.025)), (0, 0.4, twang), (0.08, 0.25, fall))


# Last One on the Rug

@sound("knocked-out", 2, -18)
def knocked_out(v, rng):
    fall = whistle(0.6, [(0, 1650 - 200 * v), (0.6, 420)], [(0, 0), (0.05, 1), (0.6, 0)], rng, wobble=0.012)
    end = cue([(0, 0.2, TIMPANI, 41, 105), (0, 0.2, TUBA, 41 - v, 105), (0, 0.1, DRUMS, SPLASH, 80), (0.03, 0.3, XYLO, 65, 75)], 0.9).mean(axis=1)
    return mix((0, 0.35, fall), (0.56, 0.9, unit(end)))


@sound("item-burn", 2, -17)
def item_burn(v, rng):
    # A tin of beans pressed into service as rocket fuel.
    s = 0.62
    flame = grit(swept_noise(s, [(0, 1500), (0.08, 850 + 120 * v), (s, 320)], 1.0, rng), rng, 60, 0.6) * curve(s, [(0, 0.9), (0.03, 1), (0.25, 0.5), (s, 0)])
    fling = swept_noise(0.4, [(0, 900), (0.15, 2800 + 300 * v), (0.4, 1000)], 0.5, rng) * curve(0.4, [(0, 0.2), (0.14, 1), (0.4, 0)], 0.02)
    away = whistle(0.42, [(0, 1250 + 150 * v), (0.42, 460)], [(0, 0), (0.05, 1), (0.42, 0)], rng)
    return mix((0, 0.9, thump(88 + 10 * v, 0.2, 2.6)), (0, 1, flame), (0.02, 0.7, fling), (0, 0.3, struck("can", 780 + 110 * v, 0.14, rng)), (0.06, 0.16, away))


# Dishes going on and off a carried pile

@sound("plate-up", 3, -20)
def plate_up(v, rng):
    hz = (1500, 1560, 1450)[v]
    return mix((0, 0.8, struck("ceramic", hz, 0.3, rng, 1.2)), (0.004, 0.45, struck("ceramic", hz * 1.27, 0.2, rng, 1.6)),
               (0, 0.35, noise(0.012, rng, 1500, 7000) * decay(0.012, 0.012)), (0.05 + 0.008 * v, 0.14, struck("ceramic", hz * 1.02, 0.14, rng, 2)))


@sound("plate-off", 2, -20)
def plate_off(v, rng):
    s = 0.24
    glaze = struck("ceramic", 1750 + 150 * v, 0.05, rng, 4)
    scrape = creak(s, [(0, 90), (s, 230)], glaze, rng) * curve(s, [(0, 0.5), (s * 0.7, 1), (s, 0)])
    rush = swept_noise(0.3, [(0, 1100), (0.3, 2800)], 0.5, rng) * curve(0.3, [(0, 0), (0.2, 1), (0.3, 0)])
    return mix((0, 0.35, struck("ceramic", 1600 + 150 * v, 0.12, rng, 2)), (0, 0.6, scrape), (0.1, 0.6, rush), (s, 0.5, struck("ceramic", 1380 + 130 * v, 0.25, rng, 1.4)))


# The golden duck on its plinth

@sound("duck-creak", 3, -20)
def duck_creak(v, rng):
    s = 0.35
    stone = struck("wood", 330 + 40 * v, 0.06, rng, 1.6)
    gold = struck("metal", 820 + 110 * v, 0.06, rng, 7)
    a, b, c = ((55, 130, 90), (120, 70, 150), (70, 95, 190))[v]
    rate = [(0, a), (s * 0.55, b), (s, c)]
    grind = grit(noise(s, rng, 250, 1600), rng, 45, 0.9)
    level = curve(s, [(0, 0.5), (0.02, 0.8), (s * 0.7, 1), (s, 0)])
    return mix((0, 0.8, creak(s, rate, stone + 0.8 * gold, rng) * level), (0, 0.35, grind * level))


@sound("duck-loose", 1, -17)
def duck_loose(v, rng):
    pop = mix((0, 1, bubble(430, rng, 1.7, 0.08)), (0, 0.6, thump(170, 0.08)), (0, 0.6, noise(0.025, rng, 800, 6000) * decay(0.025, 0.02)))
    ring = cue([(0, 0.9, GLOCK, 89, 95), (0.07, 0.9, GLOCK, 96, 90), (0, 0.9, VIBES, 77, 80)], 1.4).mean(axis=1)
    return mix((0, 0.9, pop), (0.05, 0.25, struck("metal", 1046, 0.9, rng, 0.9)), (0.05, 0.65, unit(ring)))


@sound("lift-arrive", 1, -21)
def lift_arrive(v, rng):
    # A brass lobby bell, then two old doors trundling apart.
    s = 1.15
    bell = cue([(0, 1.2, GLOCK, 89, 95), (0.24, 1.4, GLOCK, 84, 95), (0, 0.8, VIBES, 77, 80), (0.24, 1.2, VIBES, 72, 85)], 1.9, room=0.12).mean(axis=1)
    go = curve(s, [(0, 0), (0.12, 1), (0.8, 0.8), (s, 0.25)], 0.05)
    roll = grit(noise(s, rng, 90, 900), rng, 28, 0.6) * go
    slide = swept_noise(s, [(0, 900), (0.3, 1900), (s, 1200)], 0.7, rng) * go
    track = [(0.8 + 0.11 * k, rng.uniform(0.05, 0.12), struck("metal", rng.uniform(600, 900), 0.12, rng, 6)) for k in range(9)]
    clunk = mix((0, 0.8, thump(100, 0.14)), (0, 0.5, struck("metal", 390, 0.25, rng, 4)))
    return mix((0, 0.8, unit(bell)), (0.72, 0.3, clunk), (0.76, 0.6, roll), (0.76, 0.35, slide), *track, (1.88, 0.45, clunk))
