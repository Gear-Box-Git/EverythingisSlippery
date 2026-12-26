"""Menus, countdowns and scoring. All tuned to F major, to sit with the menu music."""

from common import stereo

from .dsp import bubble, curve, mix, struck, swept_noise, thump, unit, whistle
from .instruments import (BASSOON, BLOCK_HIGH, BLOCK_LOW, CLAP, CLARINET, CRASH, DRUMS, GLOCK, HORN, KICK, MARIMBA, MUTED, PIZZ, SNARE,
                          TAMBOURINE, TIMPANI, TRIANGLE, TROMBONE, TRUMPET, TUBA, VIBES, VIBRASLAP, XYLO, cue, glide)
from .registry import sound


def ui(id, lufs=-22):
    return sound(id, 1, lufs, "interface")


def mono(x):
    return unit(x.mean(axis=1))


def slip(seconds, rng, a, b):
    """The menu's own sock-on-wax flick."""
    return swept_noise(seconds, [(0, a), (seconds, b)], 0.6, rng) * curve(seconds, [(0, 0.2), (seconds * 0.4, 1), (seconds, 0)])


@ui("ui-move", -24)
def ui_move(v, rng):
    return mix((0, 0.9, mono(cue([(0, 0.06, MARIMBA, 77, 80)], 0.22))), (0, 0.25, slip(0.08, rng, 1500, 2600)))


@ui("ui-select", -20)
def ui_select(v, rng):
    x = mono(cue([(0, 0.08, PIZZ, 72, 100), (0.07, 0.25, PIZZ, 77, 110), (0.07, 0.25, MARIMBA, 77, 95), (0.07, 0.3, GLOCK, 89, 60)], 0.7))
    return mix((0, 1, x), (0, 0.35, slip(0.12, rng, 1200, 3000)), (0.07, 0.25, bubble(500, rng, 1, 0.05)))


@ui("ui-back", -21)
def ui_back(v, rng):
    x = mono(cue([(0, 0.08, PIZZ, 77, 95), (0.07, 0.25, PIZZ, 72, 100), (0.07, 0.25, MARIMBA, 60, 90)], 0.6))
    return mix((0, 1, x), (0, 0.35, slip(0.13, rng, 2800, 1100)))


@ui("ui-toggle", -22)
def ui_toggle(v, rng):
    return mix((0, 0.8, struck("wood", 620, 0.07, rng, 1.5)), (0.035, 0.7, struck("wood", 880, 0.08, rng, 1.3)), (0.035, 0.5, mono(cue([(0, 0.1, XYLO, 84, 80)], 0.3))))


@ui("ui-slider", -24)
def ui_slider(v, rng):
    return mix((0, 0.5, struck("wood", 980, 0.05, rng, 2)), (0, 0.5, mono(cue([(0, 0.05, XYLO, 89, 60)], 0.12)) * curve(0.12, [(0, 1), (0.05, 0.8), (0.12, 0)])))


@ui("ui-error", -20)
def ui_error(v, rng):
    return mono(cue([(0, 0.11, BASSOON, 48, 110), (0.13, 0.24, BASSOON, 47, 112), (0, 0.1, PIZZ, 48, 90), (0.13, 0.1, PIZZ, 47, 95), (0.13, 0.05, DRUMS, BLOCK_LOW, 90)], 0.7))


@ui("ui-join", -20)
def ui_join(v, rng):
    # Someone skids in and stops on a high note.
    up = whistle(0.3, [(0, 420), (0.3, 1397)], [(0, 0), (0.05, 1), (0.25, 0.9), (0.3, 0)], rng)
    x = mono(cue([(0.28, 0.3, XYLO, 77, 105), (0.36, 0.3, XYLO, 84, 105), (0.28, 0.4, PIZZ, 65, 100), (0.36, 0.05, DRUMS, TAMBOURINE, 70)], 0.9))
    return mix((0, 0.3, slip(0.3, rng, 900, 3000)), (0, 0.4, up), (0, 0.9, x))


@ui("ui-leave", -21)
def ui_leave(v, rng):
    down = whistle(0.42, [(0, 1397), (0.42, 370)], [(0, 0), (0.04, 1), (0.3, 0.8), (0.42, 0)], rng)
    return mix((0, 0.4, down), (0.4, 0.8, thump(150, 0.1)), (0.4, 0.5, mono(cue([(0, 0.2, PIZZ, 53, 95)], 0.4))))


@ui("ui-ready", -19)
def ui_ready(v, rng):
    return cue([(0, 0.1, TRUMPET, 72, 95), (0.11, 0.35, TRUMPET, 77, 105), (0.11, 0.35, TRUMPET, 81, 95), (0.11, 0.35, TROMBONE, 65, 95), (0, 0.1, DRUMS, SNARE, 70),
                (0.11, 0.1, DRUMS, CLAP, 85), (0.11, 0.1, DRUMS, TAMBOURINE, 80), (0.11, 0.5, GLOCK, 89, 85)], 1.0, room=0.12)


@ui("ui-pause", -21)
def ui_pause(v, rng):
    return cue([(0, 0.3, VIBES, 81, 90), (0.08, 0.3, VIBES, 77, 88), (0.16, 0.6, VIBES, 72, 90), (0.16, 0.2, PIZZ, 53, 90)], 0.95, room=0.1)


@ui("ui-resume", -21)
def ui_resume(v, rng):
    return cue([(0, 0.2, VIBES, 72, 88), (0.07, 0.2, VIBES, 77, 90), (0.14, 0.5, VIBES, 81, 95), (0.14, 0.2, PIZZ, 65, 95), (0.14, 0.05, DRUMS, BLOCK_HIGH, 65)], 0.85, room=0.1)


@ui("countdown-tick", -19)
def countdown_tick(v, rng):
    return cue([(0, 0.15, PIZZ, 53, 112), (0, 0.15, PIZZ, 65, 105), (0, 0.15, TIMPANI, 41, 90), (0, 0.05, DRUMS, BLOCK_HIGH, 105), (0, 0.15, XYLO, 77, 85)], 0.6, room=0.08)


@ui("countdown-go", -16)
def countdown_go(v, rng):
    chord = [(0, 0.5, TRUMPET, k, 112) for k in (77, 81, 84)] + [(0, 0.5, TROMBONE, k, 108) for k in (60, 65, 69)]
    x = cue(chord + [(0, 0.4, TUBA, 41, 112), (0, 0.1, DRUMS, CRASH, 100), (0, 0.1, DRUMS, KICK, 115), (0, 0.1, DRUMS, SNARE, 105)], 1.5, room=0.15)
    up = whistle(0.45, [(0, 600), (0.45, 2100)], [(0, 0), (0.05, 1), (0.45, 0)], rng)
    return mix((0, 1, x), (0.02, 0.09, stereo(up)))


@ui("hurry", -18)
def hurry(v, rng):
    # Half a minute left: a scurrying run up in semitones.
    notes = [(0.055 * k, 0.05, XYLO, 72 + k, 85 + 2 * k) for k in range(10)] + [(0.055 * k, 0.05, PIZZ, 60 + k, 85 + 2 * k) for k in range(10)]
    notes += [(0.55, 0.12, MUTED, 77, 105), (0.55, 0.12, MUTED, 81, 100), (0.7, 0.25, MUTED, 77, 108), (0.7, 0.25, MUTED, 81, 104), (0.55, 0.1, DRUMS, SNARE, 95), (0.7, 0.1, DRUMS, SNARE, 100)]
    return cue(notes, 1.4, room=0.12)


@ui("last-seconds", -19)
def last_seconds(v, rng):
    # One for each of the last few seconds.
    return cue([(0, 0.1, XYLO, 84, 105), (0, 0.1, XYLO, 77, 100), (0, 0.15, TIMPANI, 48, 105), (0, 0.05, DRUMS, BLOCK_HIGH, 110), (0.12, 0.05, DRUMS, BLOCK_LOW, 75)], 0.55, room=0.06)


@ui("time-up", -17)
def time_up(v, rng):
    from .events import guard_whistle
    x = cue([(0.55, 0.6, DRUMS, VIBRASLAP, 100), (0.55, 0.45, TROMBONE, 53, 108), (0.55, 0.45, TUBA, 41, 108), (0.55, 0.45, TRUMPET, 72, 100), (0.55, 0.1, DRUMS, CRASH, 85)], 1.8, room=0.15)
    return mix((0, 0.35, stereo(guard_whistle(0, rng))), (0, 1, x))


@ui("score-tick", -24)
def score_tick(v, rng):
    return mix((0, 1, mono(cue([(0, 0.05, MARIMBA, 84, 90)], 0.16)) * curve(0.16, [(0, 1), (0.08, 0.7), (0.16, 0)])), (0, 0.2, struck("wood", 1100, 0.04, rng, 2)))


@ui("score-gain", -20)
def score_gain(v, rng):
    notes = [(0.06 * k, 0.15, XYLO, key, 90 + 4 * k) for k, key in enumerate((77, 81, 84))]
    return cue(notes + [(0.18, 0.5, GLOCK, 89, 95), (0.18, 0.2, PIZZ, 65, 95)], 0.9, room=0.1)


@ui("score-loss", -20)
def score_loss(v, rng):
    return cue([(0, 0.5, TROMBONE, 60, 98), (0, 0.15, PIZZ, 48, 90)], 0.85, glide(TROMBONE, 0.1, 0.5, 0, -5), room=0.1)


@ui("rank-up", -19)
def rank_up(v, rng):
    up = whistle(0.42, [(0, 500), (0.42, 1397)], [(0, 0), (0.05, 1), (0.42, 0)], rng)
    notes = [(0.08 * k, 0.12, CLARINET, key, 95) for k, key in enumerate((65, 69, 72, 77))]
    return mix((0, 1, cue(notes + [(0.36, 0.4, XYLO, 89, 100), (0.36, 0.4, TRUMPET, 77, 95), (0.36, 0.4, TRUMPET, 81, 90), (0.36, 0.1, DRUMS, TAMBOURINE, 80)], 1.1, room=0.12)),
               (0, 0.06, stereo(up)))


def brass(at, length, keys, vel=105):
    """A chord spread over the band: low keys to trombones, high ones to trumpets."""
    return [(at, length, TROMBONE if k < 67 else TRUMPET, k, vel) for k in keys]


def hit(at, *drums, vel=100):
    return [(at, 0.1, DRUMS, d, vel) for d in drums]


@ui("round-win", -17)
def round_win(v, rng):
    b = 0.13
    notes = brass(0, 0.1, (72,)) + brass(b, 0.1, (72,)) + brass(2 * b, 0.1, (72,)) + brass(3 * b, 0.32, (60, 65, 69, 77)) + brass(6 * b, 0.2, (62, 65, 70, 74)) + brass(8 * b, 0.9, (60, 65, 69, 77, 81), 112)
    notes += [(3 * b, 0.3, TUBA, 41, 105), (6 * b, 0.2, TUBA, 46, 105), (8 * b, 0.8, TUBA, 41, 112), (8 * b, 1, GLOCK, 89, 90), (8 * b + 0.07, 1, GLOCK, 93, 88), (8 * b + 0.14, 1, GLOCK, 96, 90)]
    notes += hit(0, SNARE, vel=75) + hit(b, SNARE, vel=75) + hit(2 * b, SNARE, vel=80) + hit(3 * b, KICK, TAMBOURINE) + hit(6 * b, SNARE, KICK) + hit(8 * b, CRASH, KICK)
    return cue(notes, 2.7, room=0.18)


@ui("match-win", -16)
def match_win(v, rng):
    b = 0.145
    notes = []
    # Fanfare, a cheeky chromatic slip, then the big landing.
    tune = [(0, 1, 72), (1, 1, 72), (2, 1, 72), (3, 3, 77), (6, 1, 76), (7, 1, 77), (8, 3, 81), (11, 1, 79), (12, 1, 80), (13, 1, 81), (14, 2, 82), (16, 2, 79), (18, 8, 84)]
    notes += [(b * t, b * l * 0.92, TRUMPET, k, 108) for t, l, k in tune]
    for t, l, keys, bass in ((3, 3, (60, 65, 69), 41), (6, 2, (60, 64, 67), 48), (8, 3, (60, 65, 69), 45), (11, 3, (59, 62, 65), 43), (14, 2, (62, 65, 70), 46), (16, 2, (60, 64, 70), 48), (18, 8, (60, 65, 69), 41)):
        notes += [(b * t, b * l * 0.85, TROMBONE, k, 98) for k in keys] + [(b * t, b * l * 0.8, TUBA, bass, 108), (b * t, b, TIMPANI, bass, 95)]
        notes += hit(b * t, KICK, vel=105)
    notes += [(b * 18, b * 8, TRUMPET, 77, 100), (b * 18, b * 8, TRUMPET, 81, 100)]
    notes += [(b * (18 + 0.5 * k), 0.5, GLOCK, key, 85) for k, key in enumerate((77, 81, 84, 89, 93, 96, 101))]
    for t in (0, 1, 2, 5, 7, 10, 12, 13, 15, 16, 16.5, 17, 17.5):
        notes += hit(b * t, SNARE, vel=80 + int(t))
    notes += hit(b * 3, CRASH, vel=90) + hit(b * 18, CRASH, KICK, vel=115) + hit(b * 24, KICK, SNARE, vel=100) + [(b * 24, 0.3, TUBA, 41, 112)]
    up = whistle(0.5, [(0, 500), (0.5, 1760)], [(0, 0), (0.06, 1), (0.5, 0)], rng)
    return mix((0, 1, cue(notes, 5.0, room=0.2)), (b * 14.5, 0.06, stereo(up)))


@ui("draw", -19)
def draw(v, rng):
    # A musical shrug.
    notes = [(0, 0.18, CLARINET, 72, 95), (0, 0.18, BASSOON, 53, 95), (0.2, 0.18, CLARINET, 74, 95), (0.2, 0.18, BASSOON, 50, 95), (0.45, 0.2, CLARINET, 72, 90), (0.45, 0.2, BASSOON, 48, 95),
             (0.7, 0.5, CLARINET, 71, 92), (0.7, 0.5, BASSOON, 55, 95), (1.35, 0.15, PIZZ, 65, 90), (1.35, 0.05, DRUMS, TRIANGLE, 80)]
    return cue(notes, 2.0, room=0.15)


@ui("tutorial-step", -20)
def tutorial_step(v, rng):
    return cue([(0, 0.12, VIBES, 77, 90), (0.09, 0.4, VIBES, 84, 95), (0, 0.1, PIZZ, 60, 90), (0.09, 0.2, PIZZ, 65, 95), (0.09, 0.3, GLOCK, 96, 50)], 0.9, room=0.1)


@ui("tutorial-done", -18)
def tutorial_done(v, rng):
    b = 0.12
    notes = [(b * k, 0.1, CLARINET, key, 98) for k, key in enumerate((65, 67, 69, 72))] + [(b * k, 0.1, PIZZ, key - 12, 90) for k, key in enumerate((65, 67, 69, 72))]
    notes += brass(4 * b, 0.13, (65, 69, 77)) + brass(6 * b, 0.7, (60, 65, 69, 77, 81), 105) + [(6 * b, 0.6, TUBA, 41, 105), (6 * b, 0.8, GLOCK, 89, 90)]
    notes += hit(4 * b, SNARE) + hit(6 * b, CRASH, KICK, vel=90)
    # The office signs you off with a rubber stamp.
    stamp = mix((0, 0.8, thump(120, 0.12)), (0, 0.4, struck("wood", 260, 0.12, rng)))
    return mix((0, 1, cue(notes, 2.2, room=0.15)), (6 * b, 0.12, stereo(stamp)))


@ui("podium-place", -18)
def podium_place(v, rng):
    x = cue([(0, 0.4, TUBA, 41, 110), (0, 0.4, TROMBONE, 53, 92), (0, 0.4, TROMBONE, 60, 84), (0, 0.4, HORN, 65, 80), (0, 0.2, TIMPANI, 41, 95)], 1.0, room=0.12)
    land = mix((0, 0.8, thump(87, 0.2)), (0, 0.4, struck("wood", 230, 0.16, rng)))
    return mix((0, 1, x), (0, 0.2, stereo(land)))


@ui("ticker", -20)
def ticker(v, rng):
    # Plain and dry on purpose: the last three seconds need no music.
    return mix((0, 0.9, struck("wood", 760, 0.09, rng, 1.3)), (0, 0.35, struck("wood", 1700, 0.04, rng, 2)), (0, 0.25, thump(210, 0.05)))
