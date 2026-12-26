"""Things hitting things, breaking, and spilling."""
import numpy as np


from .dsp import bubble, curve, decay, grit, loop_noise, loop_wander, mix, noise, ns, scatter, struck, swept_noise, thump, tone
from .moves import cloth, squelch
from .registry import sound


@sound("bump-player", 3, -17)
def bump_player(v, rng):
    # Two padded people: a rubbery, slightly pitched bump.
    s = 0.16
    boing = tone(curve(s, [(0, 330 + 45 * v), (0.05, 190 + 25 * v), (s, 240 + 25 * v)]), (1, 0.4, 0.15)) * decay(s, 0.16)
    return mix((0, 0.9, thump(115 + 12 * v, 0.17)), (0, 0.45, boing), (0, 0.6, cloth(0.1, rng, 400, 2400) * decay(0.1, 0.08)))


@sound("hit-wall", 3, -17)
def hit_wall(v, rng):
    return mix((0, 1, thump(78 + 9 * v, 0.26, 1.6)), (0, 0.8, struck("wood", 210 + 25 * v, 0.2, rng, 1.6)), (0, 0.9, struck("wood", 720 + 70 * v, 0.12, rng, 1.2)),
               (0, 1.7, noise(0.07, rng, 600, 2600) * decay(0.07, 0.06)))


@sound("hit-wood", 4, -17)
def hit_wood(v, rng):
    return mix((0, 0.9, struck("wood", (235, 290, 345, 262)[v], 0.32, rng, 0.8)), (0, 0.3, thump(120, 0.1)))


@sound("hit-metal", 4, -18)
def hit_metal(v, rng):
    return mix((0, 0.8, struck("metal", (430, 540, 660, 490)[v], 0.9, rng, 1.3)), (0, 0.25, thump(150, 0.08)))


@sound("hit-ceramic", 4, -18)
def hit_ceramic(v, rng):
    hz = (1350, 1620, 1890, 1480)[v]
    return mix((0, 0.8, struck("ceramic", hz, 0.42, rng)), (0, 0.5, noise(0.015, rng, 1200, 7000) * decay(0.015, 0.015)), (0.045 + 0.01 * v, 0.3, struck("ceramic", hz * 1.04, 0.3, rng)))


@sound("hit-glass", 2, -19)
def hit_glass(v, rng):
    return mix((0, 0.8, struck("glass", 2050 + 420 * v, 0.75, rng)), (0, 0.3, struck("glass", 3900, 0.2, rng, 3)), (0, 0.4, noise(0.012, rng, 2500) * decay(0.012, 0.012)))


@sound("hit-soft", 3, -18)
def hit_soft(v, rng):
    return mix((0, 1, thump(92 + 12 * v, 0.17, 1.4)), (0, 1.5, noise(0.15, rng, 200, 1500 + 200 * v) * decay(0.15, 0.13, 0.002)))


@sound("hit-can", 4, -17)
def hit_can(v, rng):
    hz = (720, 860, 980, 790)[v]
    out = [(0, 0.8, struck("can", hz, 0.28, rng)), (0, 0.25, thump(210, 0.07))]
    if v % 2:  # these two rattle to a stop
        out += [(0.09 + 0.05 * k, 0.32 * 0.65**k, struck("can", hz * 1.05, 0.12, rng, 1.6)) for k in range(4)]
    return mix(*out)


@sound("hit-trolley", 3, -17)
def hit_trolley(v, rng):
    bars = [(rng.uniform(0, 0.12) ** 1.2, rng.uniform(0.12, 0.35), struck("metal", rng.uniform(900, 2300), 0.4, rng, 3)) for _ in range(12)]
    return mix((0, 0.7, struck("metal", 310 + 45 * v, 0.7, rng, 1.8)), (0, 0.5, thump(110, 0.14)), *bars)


def shards(material, rng, count, spread, low, high):
    out = []
    for _ in range(count):
        at = rng.exponential(spread)
        if at < 0.75:
            out.append((at, 0.45 * np.exp(-at * 3.2) * rng.uniform(0.3, 1), struck(material, rng.uniform(low, high), 0.22, rng, rng.uniform(1.2, 2.6))))
    return out


@sound("break-plate", 3, -16)
def break_plate(v, rng):
    crack = noise(0.05, rng, 1200) * decay(0.05, 0.04)
    return mix((0, 0.8, struck("ceramic", 1150 + 160 * v, 0.2, rng, 1.6)), (0, 0.6, crack), (0, 0.3, thump(160, 0.08)),
               *shards("ceramic", rng, 34, 0.15, 1500, 4200))


@sound("break-glass", 2, -17)
def break_glass(v, rng):
    crack = noise(0.06, rng, 2500) * decay(0.06, 0.05)
    return mix((0, 0.5, struck("glass", 2100 + 300 * v, 0.25, rng, 2)), (0, 0.7, crack), *shards("glass", rng, 48, 0.17, 2600, 6500))


@sound("plates-wobble", 1, -26, loop=True)
def plates_wobble(v, rng):
    # A leaning stack: china tapping china in uneven little rushes.
    n = ns(4.0)
    ticks = scatter(n, rng, 15, lambda: (struck("ceramic", rng.uniform(1500, 2500), 0.2, rng, 1.7), rng.uniform(0.04, 0.4)))
    return ticks * loop_wander(n, rng, 2.5, 0.3)


@sound("spill-butter", 2, -19)
def spill_butter(v, rng):
    return mix((0, 0.8, thump(125 + 15 * v, 0.14)), (0, 1, squelch(0.5, rng, 420, 1000 + 150 * v)),
               (0.16, 0.45, squelch(0.34, rng, 700, 1500)))


def splat(rng, seconds, low, high, count):
    drops = [(rng.exponential(seconds * 0.3), rng.uniform(0.12, 0.45), bubble(np.exp(rng.uniform(np.log(low), np.log(high))), rng, 0.9, rng.uniform(0.02, 0.07)))
             for _ in range(count)]
    return [d for d in drops if d[0] < seconds]


@sound("spill-suds", 2, -20)
def spill_suds(v, rng):
    wash = swept_noise(0.7, [(0, 1500), (0.2, 3200 + 400 * v), (0.7, 6500)], 0.8, rng) * curve(0.7, [(0, 0.8), (0.05, 1), (0.3, 0.4), (0.7, 0)])
    return mix((0, 0.9, wash), *splat(rng, 0.7, 900, 6500, 90))


@sound("spill-honey", 2, -19)
def spill_honey(v, rng):
    glugs = [(0.02 + k * (0.15 - 0.012 * k), 0.5 * 0.85**k, bubble(150 + 22 * k + 14 * v, rng, 1.0, 0.15)) for k in range(5)]
    return mix((0, 0.8, squelch(0.75, rng, 230, 430 + 50 * v, 1.4)), *glugs)


@sound("spill-food", 3, -18)
def spill_food(v, rng):
    wet = squelch(0.3, rng, 550 + 120 * v, 1300)
    return mix((0, 0.7, thump(145 + 15 * v, 0.1)), (0, 0.8, noise(0.05, rng, 500, 4500) * decay(0.05, 0.05)), (0.01, 0.9, wet),
               *splat(rng, 0.35, 600, 2600, 14))


@sound("extinguisher", 1, -24, loop=True)
def extinguisher(v, rng):
    n = ns(3.0)
    jet = loop_noise(n, rng, [(120, -20), (500, -7), (1800, -2), (4500, 0), (9000, -5), (16000, -18)])
    return jet * loop_wander(n, rng, 24, 0.22) * loop_wander(n, rng, 3, 0.1)


@sound("extinguisher-end", 1, -20)
def extinguisher_end(v, rng):
    s = 0.55
    fade = swept_noise(s, [(0, 4500), (s, 700)], 1.1, rng) * curve(s, [(0, 1), (0.12, 0.6), (s, 0)])
    sputter = [(0.2 + 0.09 * k, 0.4 * 0.8**k, swept_noise(0.05, [(0, 1600), (0.05, 700)], 0.7, rng) * decay(0.05, 0.05)) for k in range(4)]
    return mix((0, 1, fade), *sputter, (0.6, 0.35, struck("metal", 900, 0.2, rng, 4)))


@sound("splash", 3, -17)
def splash(v, rng):
    s = 0.95
    sheet = swept_noise(s, [(0, 900), (0.08, 2300 + 300 * v), (s, 3600)], 1.1, rng) * curve(s, [(0, 0.7), (0.03, 1), (0.25, 0.35), (s, 0)])
    plunge = bubble(95 + 14 * v, rng, 1.6, 0.3)
    return mix((0, 0.9, thump(75 + 8 * v, 0.2)), (0, 0.8, sheet), (0.07, 0.6, plunge), *splat(rng, 0.9, 380, 2600, 60))


@sound("rug-lurch", 2, -18)
def rug_lurch(v, rng):
    s = 0.6
    drag = grit(swept_noise(s, [(0, 350), (0.2, 900 + 120 * v), (s, 380)], 0.8, rng), rng, 70, 0.75) * curve(s, [(0, 0.7), (0.12, 1), (s, 0)], 0.03)
    return mix((0, 1, thump(62 + 8 * v, 0.3)), (0, 1, drag))


@sound("fringe-grab", 2, -20)
def fringe_grab(v, rng):
    threads = [(0.012 * k + rng.uniform(0, 0.006), 0.4, noise(0.03, rng, 1200, 5000) * decay(0.03, 0.025)) for k in range(7)]
    return mix((0, 0.5, thump(170 + 20 * v, 0.08)), *threads, (0.06, 0.6, cloth(0.16, rng, 500, 2600, 50) * decay(0.16, 0.16)))


@sound("fringe-climb", 1, -21)
def fringe_climb(v, rng):
    hauls = [(0.24 * k, 1, cloth(0.2, rng, 350 + 90 * k, 2400, 40) * curve(0.2, [(0, 0.3), (0.07, 1), (0.2, 0)], 0.02)) for k in range(3)]
    return mix((0, 0.3, thump(110, 0.1)), *hauls, (0.72, 0.8, thump(105, 0.14)))


@sound("vase-smash", 2, -17)
def vase_smash(v, rng):
    # Thick, hollow and expensive: a deep pot note, then heavy pieces and a few that rock to rest.
    crack = noise(0.09, rng, 500, 6000) * decay(0.09, 0.08)
    rocking = [(0.62 + 0.085 * k * (1 - 0.04 * k), 0.16 * 0.8**k, struck("ceramic", 980 + 60 * v, 0.1, rng, 2)) for k in range(6)]
    return mix((0, 0.9, struck("ceramic", 430 + 60 * v, 0.35, rng, 0.9)), (0, 0.8, thump(98 + 10 * v, 0.2)), (0, 0.8, crack),
               *shards("ceramic", rng, 26, 0.12, 620, 1700), *shards("ceramic", rng, 22, 0.24, 1500, 3400), *rocking)


@sound("foam-up", 2, -22)
def foam_up(v, rng):
    s = 1.5
    swell = [(0, 0.35), (0.5, 0.8), (0.85, 1), (s, 0)]
    fizz = swept_noise(s, [(0, 2400), (0.8, 4800 + 500 * v), (s, 6500)], 0.7, rng) * curve(s, swell, 0.04)
    blobs = []
    for _ in range(150):
        at = s * rng.beta(1.7, 1.7)
        big = rng.random() < 0.22
        hz = rng.uniform(320, 800) if big else rng.uniform(1100, 5500)
        blobs.append((at, rng.uniform(0.2, 0.45) if big else rng.uniform(0.1, 0.35), bubble(hz * (1 + 0.3 * at), rng, 0.8, 0.07 if big else rng.uniform(0.01, 0.03))))
    return mix((0, 0.4, fizz), *[b for b in blobs if b[0] < s - 0.1])
