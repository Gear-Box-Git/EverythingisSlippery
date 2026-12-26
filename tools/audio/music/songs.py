"""The score. Each function returns a finished Song.

One idea runs through all of them: a tune sets off confidently, then slips down
by semitones and lands on its feet. Listen for it at the end of each A section.
"""
from __future__ import annotations

from .engine import Song


def menu() -> Song:
    """Main menu: a stroll across a waxed floor in new socks. F major, swung."""
    a = "F | D7 | Gm7 | C7 | F F7 | Bb Bdim | F C7 | F C7"
    b = "A7 | A7 | Dm | Dm | G7 | G7 | C7 | C7"
    s = Song("Socks On", 126, {"A": a, "B": b, "C": a}, "A A B A C A", swing=0.3, seed=11)
    tune_a = """C5:.5/ A4 C5:1 D5:.5 C5 A4:1 | F#4:.5 A4 C5:1 D5:.5 C5 A4:1 | Bb4:.5 D5 F5:1 E5:.5 Eb5 D5:1 | C5:.5 Bb4 G4:1 E4:1' r:1
        C5:.5/ A4 C5:1 Eb5:.5 C5 A4:1 | Bb4:.5 D5 F5:1 F5:.5 D5 B4:1 | C5:.5 D5 C5 A4 G4 A4 Bb4 E4 | F4:1' r:1 C5:1' F5:1'"""
    tune_b = """E5:1.5/ C#5:.5 A4:1 C#5 | E5:.5 F5 E5 D5 C#5:1 A4 | F5:1.5/ D5:.5 A4:1 D5 | F5:.5 G5 F5 E5 D5:1 A4
        B4:1.5 D5:.5 F5:1 D5 | B4:.5 C5 D5 E5 F5:1 D5 | E5:.5 Eb5 D5 Db5 C5:1 G4 | C5:.5 D5 E5 G5 Bb5:1! r"""
    answer = """r:4 | r:3 A3:1/ | r:4 | r:2 C4:.5 Bb3 G3:1\\ | r:4 | r:3 D4:1/ | r:4 | F3:1' r:1 C3:1' F3:1'"""
    solo = """r:2 F3:.5/ A3 C4:1 | D4:1.5/ C4:.5 A3:1 F#3:1 | G3:.5 Bb3 D4:1 F4:1/ D4:1 | E4:.5 Eb4 D4 Db4 C4:2\\
        r:1 C4:1/ A3:.5 F3 Eb4:1 | D4:1.5/ Bb3:.5 B3:1 F4:1 | C4:.5 D4 F4:1 E4:.5 D4 C4 Bb3 | A3:1 F3:1 r:2"""
    clarinet = s.part("clarinet", 71, level=0, pan=-0.12, lead=True)
    whistle = s.part("whistle", 78, level=-6, pan=0.18, room=-9, lead=True)
    trombone = s.part("trombone", 57, level=-3, pan=0.3)
    ukulele = s.part("ukulele", 24, level=-6, pan=-0.4, high=220)
    pizz = s.part("pizzicato", 45, level=-9, pan=0.42)
    tuba = s.part("tuba", 58, level=-5, room=-20)
    bells = s.part("glockenspiel", 9, level=-9, pan=0.5, room=-8)
    kit = s.part("brushes", 40, level=-5, pan=0.05, drums=True)
    toys = s.part("toys", 0, level=-12, pan=-0.3, drums=True)
    for i, name in enumerate(s.sections):
        bars, at = s.span(i), s.starts[i]
        s.comp(ukulele, bars, ".x.x.x.x" if name != "B" else ".xx..xx.", 60, 78, length=0.22)
        s.bass(tuba, bars, "two" if name != "C" else "walk", 29, 88)
        s.beat(kit, bars, kick="x...x...", snare="..x...x.", pedal=".." + "x." * 3)
        if name == "A":
            s.tune(clarinet, at, tune_a, 90)
            if i:
                s.tune(trombone, at, answer, 86)
            if i > 1:
                s.tune(whistle, at, tune_a, 84, shift=12)
            s.beat(toys, [bars[3], bars[7]], block1="....x...", block2="......x.")
        elif name == "B":
            s.tune(clarinet, at, tune_b, 92)
            s.comp(pizz, bars, "x.x.x.x.", 57, 74, size=3, length=0.3)
            s.beat(toys, bars, tri="x.......")
        else:
            s.tune(trombone, at, solo, 96)
            s.comp(pizz, bars, "x...x...", 57, 70, size=3, length=0.3)
            s.tune(bells, at, "r:4 | r | r | C6:.5 Bb5 G5 E5 r:2 | r:4 | r | r | r:2 C6:.5 A5 F6:1")
    return s


def office() -> Song:
    """Tutorial: the lift music has escaped into the office. A polite bossa in C."""
    a = "Cmaj7 | Cmaj7 | Dm7 | G7 | Em7 | A7 | Dm7 | G7"
    b = "Fmaj7 | Fm6 | Em7 | A7 | Dm7 | G7 | Cmaj7 | G7"
    s = Song("Casual Friday", 112, {"A": a, "B": b}, "A A B A", seed=22, room=1.8)
    tune_a = """G5:1.5 E5:.5 B4:2 | r:.5 C5 D5 E5 G5:1.5 E5:.5 | F5:1.5 D5:.5 A4:2 | r:.5 B4 C5 D5 F5:1.5 D5:.5
        E5:1.5 D5:.5 B4:1 G4 | C#5:.5 E5 G5:1 Bb5:.5 A5 G5:1 | F5:1 A5:.5 F5 D5:1 C5 | B4:.5 Bb4 A4 Ab4 G4:2"""
    tune_b = """A5:2 G5:1 E5 | Ab5:2 F5:1 D5 | G5:1.5 B5:.5 G5:1 E5 | C#5:1 E5 A5:2
        F5:.5 E5 D5 F5 A5:1 C5 | B4:1 D5 F5 A5 | G5:3 r:1 | r:2 D5:.5 F5 B4:1"""
    vibes = s.part("vibraphone", 11, level=0, pan=0.15, room=-9, lead=True)
    flute = s.part("flute", 73, level=-3, pan=-0.2, room=-10, lead=True)
    guitar = s.part("nylon", 24, level=-5, pan=-0.35)
    keys = s.part("electric-piano", 4, level=-10, pan=0.4)
    bass = s.part("upright", 32, level=-6, room=-24)
    strings = s.part("strings", 48, level=-12, pan=0, room=-8)
    kit = s.part("kit", 32, level=-9, drums=True)
    shaker = s.part("shaker", 0, level=-15, pan=0.35, drums=True)
    desk = s.part("desk", 0, level=-14, pan=-0.45, drums=True)
    for i, name in enumerate(s.sections):
        bars, at = s.span(i), s.starts[i]
        s.comp(guitar, bars[::2], "x..x..x.", 55, 74, length=0.4)
        s.comp(guitar, bars[1::2], ".x..x.x.", 55, 74, length=0.4)
        s.bass(bass, bars, "bossa", 28, 86)
        s.beat(kit, bars, kick="x..xx..x", stick="x..x..x." if i % 2 == 0 else "..x..x..")
        s.beat(shaker, bars, shaker="xoxoxoxoxoxoxoxo")
        if name == "A":
            s.tune(vibes, at, tune_a, 84)
            if i == 1:
                s.tune(flute, at, "r:4 | r | r | r:2 A5:.5 G5 F5 D5 | r:4 | r | r | G5:.5 Gb5 F5 E5 D5:2", 74)
            if i == 3:
                s.tune(flute, at, tune_a, 78)
            s.beat(desk, [bars[7]], bell="....x...", claves=".....x.x")
        else:
            s.tune(flute, at, tune_b, 84)
            s.comp(strings, bars, "x-------", 60, 70)
        s.comp(keys, bars, "x------.", 60, 60)
    return s


def dinner() -> Song:
    """Dinner Rush: a gypsy-jazz dash with nine plates up. D minor, quick swing."""
    a = "Dm | Dm | Gm | Gm | A7 | A7 | Dm | A7"
    a2 = "Dm | Dm | Gm | Gm | A7 | A7 | Dm A7 | Dm"
    b = "F | C7 | C7 | F | Gm | Dm | E7 | A7"
    s = Song("Nine Plates", 162, {"A": a, "Z": a2, "B": b, "C": a, "D": a2}, "A Z B Z C D", swing=0.22, seed=33)
    head = """D5:.5! E5 F5 E5 D5 C#5 D5:1' | A5:1! F5:.5 D5 A4:1' r | G4:.5! A4 Bb4 A4 G4 F#4 G4:1' | D5:1! Bb4:.5 G4 D4:1' r
        E5:.5! F5 G5 F5 E5 D5 C#5:1' | Bb5:.5! A5 G5 F5 E5 D5 C#5:1' |"""
    end_1 = " D5:.5 C#5 D5 F5 A5:1 D5' | G#5:.5 A5:.5' r:1 A4:.5 B4 C#5 E5"
    end_2 = " F5:.5 E5 Eb5 D5 C#5 E5 G5 C#5 | D5:1'! A4:1' D4:1' r"
    bridge = """A5:1 A5:.5 G5 F5:1 C5 | E5:.5 F5 G5 A5 Bb5:1 G5' | Bb5:1 Bb5:.5 A5 G5:1 E5 | A5:.5 G5 F5 E5 F5:1' r
        D5:.5 G5 Bb5:1! A5:.5 G5 D5:1 | F5:.5 A5 D6:1! C6:.5 A5 F5:1 | E5:.5 G#5 B5:1! D6:.5 B5 G#5:1 | A5:.5! G#5 G5 F#5 F5 E5 D5 C#5"""
    solo_1 = """D5:.5 F5 A5 D6 C#6 D6 A5 F5 | E5 F5 A5 F5 D5:1 A4 | Bb4:.5 D5 G5 Bb5 A5 G5 D5 Bb4 | G4:1 Bb4:.5 D5 G5:2/
        A5:.5 G5 E5 C#5 A4 C#5 E5 G5 | Bb5:1!/ A5:.5 G5 E5:1 C#5 | D5:.5 A4 D5 F5 E5 D5 A5 F5 | E5:.5 F5 E5 C#5 A4:2"""
    solo_2 = """D6:1!/ A5:.5 F5 D5 F5 A5:1 | D6:.5 C#6 C6 B5 Bb5 A5 F5 D5 | G5:.5 Bb5 D6 Bb5 G5:1 D5 | Bb5:.5 A5 G5 F#5 G5:2
        E5:.5 G5 Bb5 A5 G5 E5 C#5 E5 | A5:1!/ G5:.5 E5 C#5:1 A4 | D5:.5 F5 A5 F5 E5 C#5 A4 C#5 | D5:1!' r D5' r"""
    accordion = s.part("accordion", 21, level=-1, pan=-0.15, lead=True)
    violin = s.part("violin", 40, level=0, pan=0.22, lead=True)
    clarinet = s.part("clarinet", 71, level=-6, pan=-0.35)
    guitar = s.part("rhythm-guitar", 25, level=-6, pan=-0.45, high=160)
    guitar2 = s.part("rhythm-guitar-2", 24, level=-9, pan=0.45, high=160)
    bass = s.part("upright", 32, level=-6, room=-24)
    kit = s.part("brushes", 40, level=-6, drums=True)
    pans = s.part("kitchen", 0, level=-13, pan=0.35, drums=True)
    xylophone = s.part("xylophone", 13, level=-7, pan=0.4, rush=True)
    brass = s.part("trumpets", 56, level=-6, pan=-0.2, rush=True)
    rush = s.part("rush-kit", 0, level=-5, drums=True, rush=True)
    for i, name in enumerate(s.sections):
        bars, at = s.span(i), s.starts[i]
        s.comp(guitar, bars, "x.X.x.X.", 53, 74, length=0.28)
        s.comp(guitar2, bars, "..x...x.", 57, 72, length=0.2)
        s.bass(bass, bars, "walk" if name in "BCD" else "two", 28, 94)
        s.beat(kit, bars, kick="x...x...", snare="o.x.o.xo", pedal="..x...x.")
        if name == "A":
            s.tune(accordion, at, head + end_1, 92)
        elif name == "Z":
            s.tune(accordion, at, head + end_2, 92)
            s.tune(violin, at, head + end_2, 84, shift=0 if i == 1 else 12)
        elif name == "B":
            s.tune(violin, at, bridge, 94)
            s.comp(clarinet, bars, "x--.x--.", 60, 70, size=3)
        elif name == "C":
            s.tune(violin, at, solo_1, 98)
            s.comp(accordion, bars, ".x..x...", 57, 66, size=3, length=0.25)
        else:
            s.tune(clarinet, at, solo_2, 104)
            s.comp(accordion, bars, "x-----..", 57, 62, size=3)
        s.beat(pans, bars[1::2], tri="....x...", block1="......x.", block2=".......x")
        s.beat(pans, [bars[7]], splash="x.......")
        s.beat(rush, bars, snare="xoxxxoxxxoxxxoxX", block1="x.x.x.x.x.x.x.x.", tamb="....x.......x...")
        s.comp(brass, bars, "X.....x." if i % 2 else "...X..X.", 62, 92, size=3, length=0.3)
        s.comp(xylophone, bars, ".x.x.x.x", 76, 82, size=2, length=0.2)
    return s


def trolley() -> Song:
    """Trolley Derby: surf ska with a wonky wheel. E minor, flat out."""
    a = "Em | Em | C | D | Em | G | C B7 | Em"
    b = "G | D | Em | C | G | D | C | B7"
    c = "Em | Em | A | A | Em | Em | C | B7"
    s = Song("Clean-up on Aisle Five", 170, {"A": a, "B": b, "C": c}, "A A B A C B", seed=44, room=1.2)
    head = """E4:.5! E4 G4 A4 B4:1 B4:.5 A4 | G4 A4 G4 F#4 E4:1.5 r:.5 | G4:.5! G4 C5 D5 E5:1 E5:.5 D5 | C5 D5 C5 A4 F#4:1.5 r:.5
        E5:.5! E5 D5 B4 E5:1/ D5:.5 B4 | D5 B4 G4 B4 D5:1.5 B4:.5 | C5 B4 A4 G4 F#4 A4 B4 D#5 | E5:1!/ r:.5 E4 E4:1' r"""
    horns = """B4:1.5 D5:.5 G5:2! | F#5:1 E5:.5 D5 A4:2 | G5:1.5! F#5:.5 E5:1 B4 | E5:1 D5:.5 C5 G4:2
        B4:1.5 D5:.5 G5:1! B5 | A5:1! F#5:.5 D5 F#5:2 | G5:.5 F#5 E5 D5 C5:1 E5 | D#5:1' F#5' B5:1!\\ r"""
    riff = """E5:.5 r G5:.5' E5' r D5:.5 E5:1 | r:.5 B4 D5 E5' r:.5 G5 F#5 E5 | E5:.5 r A5:.5' E5' r C#5 E5:1 | A5:.5 G#5 G5 F#5 E5:1 C#5
        E5:.5 r G5:.5' E5' r D5:.5 E5:1 | r:.5 B4 D5 E5' G5 B5 A5 G5 | G5:1 E5:.5 C5 E5:1 G5 | B5:.5! Bb5 A5 G#5 G5 F#5 F5 D#5"""
    guitar = s.part("surf-guitar", 27, level=0, pan=-0.12, room=-7, lead=True)
    brass = s.part("brass", 61, level=-1, pan=0.15, lead=True)
    organ = s.part("organ", 17, level=-2, pan=0.3, lead=True)
    skank = s.part("skank", 28, level=-7, pan=-0.45, high=250)
    chop = s.part("organ-chop", 16, level=-13, pan=0.45, high=250)
    bass = s.part("bass", 34, level=-5, room=-26)
    kit = s.part("kit", 0, level=-3, drums=True)
    claps = s.part("claps", 0, level=-11, pan=0.25, drums=True)
    rush = s.part("rush-kit", 0, level=-6, drums=True, rush=True)
    stabs = s.part("rush-brass", 61, level=-6, pan=-0.25, rush=True)
    piano = s.part("rush-piano", 3, level=-9, pan=0.35, rush=True)
    for i, name in enumerate(s.sections):
        bars, at = s.span(i), s.starts[i]
        s.comp(skank, bars, ".x.x.x.x", 59, 84, size=3, length=0.2)
        s.comp(chop, bars, ".x.x.x.x", 64, 76, size=3, length=0.18)
        s.bass(bass, bars, "walk" if name == "B" else "drive", 28, 92)
        s.beat(kit, bars[:-1], kick="x..xx...", snare="..X...X.", hat="xoxoxoxo" if name != "B" else "........",
               ride="........" if name != "B" else "x.xxx.xx")
        s.beat(kit, bars[-1:], kick="x...x...x...x...", snare="....X...xx......", tom1="..........xx....", tom2="............xx..",
               tom3="..............XX")
        s.beat(kit, bars[:1], crash="X.......")
        if name == "A":
            s.tune(guitar, at, head, 100)
            if i:
                s.tune(brass, at, "r:4 | r:2 B4+E5:.5'! r:1.5 | r:4 | r:2 A4+D5:.5'! r:1.5 | r:4 | r:4 | r:4 | r:2 G4+B4+E5:1'! r", 92)
        elif name == "B":
            s.tune(brass, at, horns, 100)
            if i == 5:
                s.tune(guitar, at, horns, 90, shift=-12)
        else:
            s.tune(organ, at, riff, 98)
            s.beat(claps, bars, clap="..x...xx")
            s.beat(claps, bars, cowbell="x.x.x.x.")
        s.beat(rush, bars, tamb="xoxoxoxoxoxoxoxo", snare="....X..x....X.xx", cowbell="x...x...x...x...")
        s.comp(stabs, bars, "X.....X." if i % 2 else "X..X....", 64, 98, size=3, length=0.3)
        s.comp(piano, bars, "xxxxxxxx", 71, 84, size=3, length=0.35)
    return s


def night() -> Song:
    """Night Shift: tiptoeing on polish. C minor, with the duck's own dreamy tune in the middle."""
    a = "Cm6 | Cm6 | Fm6 | Cm6 | Ab7 | G7 | Cm6 | G7"
    b = "Ab | Bb7 | Eb | Cm | Fm7 | Bb7 | Eb | G7"
    s = Song("Duck, Duck, Loot", 106, {"A": a, "B": b}, "A A B A", swing=0.32, seed=55, room=2.4)
    creep = """r:1 G4:.5' Ab4' G4 F#4 G4:1' | r:1 Eb4:.5' F4' Eb4 D4 C4:1' | r:1 C5:.5' Db5' C5 B4 C5:1' | G4:1' Eb4' C4:2
        r:1 Eb5:.5' C5' Ab4 Gb4 Eb4:1' | D4:.5 F4 Ab4 B4 D5:1' r | Eb5:.5 D5 Db5 C5 B4 Bb4 A4 Ab4 | G4:1' r G3' r"""
    duck = """C5:1 Eb5 G5:1.5 F5:.5 | D5:1 F5 Ab5:2 | G5:1.5 Bb5:.5 G5:1 Eb5 | C5:1 Eb5 G5:2
        Ab5:1.5 G5:.5 F5:1 C5 | D5:1 F5 Bb5 Ab5 | G5:3 r:1 | B4:1 D5 F5' r"""
    bassoon = s.part("bassoon", 70, level=0, pan=-0.2, room=-11, lead=True)
    pizz = s.part("pizzicato", 45, level=-7, pan=0.25, room=-10)
    vibes = s.part("vibraphone", 11, level=-5, pan=0.35, room=-8, lead=True)
    celesta = s.part("celesta", 8, level=-1, pan=-0.3, room=-7, lead=True)
    trumpet = s.part("muted-trumpet", 59, level=-6, pan=0.3, room=-9)
    bass = s.part("upright", 32, level=-5, room=-20)
    strings = s.part("strings", 48, level=-13, room=-7)
    kit = s.part("brushes", 40, level=-9, drums=True)
    clock = s.part("clock", 0, level=-14, pan=-0.4, room=-8, drums=True)
    bongos = s.part("bongos", 0, level=-5, pan=0.25, drums=True, rush=True)
    alarm = s.part("alert-brass", 61, level=-6, pan=-0.15, rush=True)
    tremolo = s.part("tremolo", 44, level=-9, pan=0.2, rush=True)
    low = s.part("low-piano", 0, level=-7, pan=-0.1, rush=True)
    for i, name in enumerate(s.sections):
        bars, at = s.span(i), s.starts[i]
        s.bass(bass, bars, "walk" if name == "A" else "two", 28, 92)
        s.beat(clock, bars, claves="x.......", block2="....x...")
        if name == "A":
            s.tune(bassoon, at, creep, 92)
            s.comp(pizz, bars, "...x...x", 60, 76, size=3, length=0.25)
            s.beat(kit, bars, pedal="..x...x.", ride="x..xx..x" if i else "........", stick="......x.")
            if i:
                s.tune(vibes, at, "r:4 | r:3 G5:.5 C6 | r:4 | r:3 Eb5:1 | r:4 | r:3 F5:1 | r:4 | B5:.5' r D5' r:2.5", 78)
            if i == 3:
                s.tune(trumpet, at, creep, 88)
        else:
            s.tune(celesta, at, duck, 92)
            s.tune(vibes, at, duck, 70, shift=-12)
            s.comp(strings, bars, "x-------", 58, 72)
            s.comp(pizz, bars, "x.x.x.x.", 60, 66, size=2, length=0.25)
            s.beat(kit, bars, tri="x.......")
        s.beat(bongos, bars, bongo1="x..x..x.x..x.xx.", bongo2="..x..x.x..x.x..x", kick="x.......x.......", pedal="....x.......x...")
        s.comp(alarm, bars, "X..x...." if i % 2 else "...X...X", 60, 96, size=3, length=0.3)
        s.comp(tremolo, bars, "x-------", 67, 80, size=3)
        s.bass(low, bars, "drive", 28, 84)
    return s


def rug() -> Song:
    """Last One on the Rug: the hotel band plays on as the carpet leaves. G minor cha-cha."""
    a = "Gm | C7 | Gm | D7 | Gm | C7 | Cm D7 | Gm"
    b = "Eb | F7 | Bb | Gm | Cm7 | F7 | Bb | D7"
    c = "Gm | C7 | Gm | C7 | Gm | C7 | Cm | D7"
    s = Song("The Rug Has Left the Lobby", 128, {"A": a, "B": b, "C": c}, "A A B A C", seed=66, room=1.6)
    head = """r:.5 D5' D5 Eb5 D5 Bb4' r G4 | r E5' E5 F5 E5 C5' r:1 | r:.5 G5' G5 F5 D5 Bb4' r D5 | C5 A4 F#4:1' r D5
        r:.5 D5 G5 A5 Bb5:1! G5:.5 D5 | r E5 G5 Bb5 A5:1! G5:.5 E5 | Eb5 G5 C5 Eb5 D5 C5 A4 F#4 | G4:1' r G5:.5 F#5 F5 E5"""
    horns = """G5:1.5! Eb5:.5' r Eb5 F5 G5 | A5:1.5! F5:.5 C5:2 | Bb5:1! A5:.5 F5:1 D5:.5 F5:1 | D5:3 r:1
        Eb5:1.5! C5:.5' r C5 D5 Eb5 | F5:1.5 C5:.5 A4:2 | D5:.5 F5 Bb5:2!\\ r:1 | A5:.5' F#5' D5' r D5' r F#5' r"""
    call = """r:2 D5+G5:.5'! r D5+G5' r | r:.5 E5+Bb5' r E5+Bb5' r:2 | r:2 D5+G5:.5'! r Bb4+F5' r | E5+Bb5:1.5!\\ r:2.5
        r:2 D5+G5:.5'! r D5+G5' r | r:.5 E5+Bb5' r E5+Bb5' r:2 | Eb5+G5:.5' r Eb5+G5' r C5+Eb5:2 | D5+F#5:.5'! r D5+F#5' r A5:.5 Ab5 G5 F#5"""
    flute = s.part("flute", 73, level=0, pan=-0.15, room=-10, lead=True)
    marimba = s.part("marimba", 12, level=-4, pan=0.3, lead=True)
    trumpets = s.part("trumpets", 56, level=-1, pan=0.2, room=-10, lead=True)
    piano = s.part("piano", 0, level=-7, pan=-0.35)
    bass = s.part("upright", 32, level=-6, room=-24)
    congas = s.part("congas", 0, level=-7, pan=0.25, drums=True)
    metal = s.part("timbales", 0, level=-14, pan=-0.3, drums=True)
    guiro = s.part("guiro", 0, level=-15, pan=0.45, drums=True)
    timbales = s.part("rush-timbales", 0, level=-6, pan=-0.2, drums=True, rush=True)
    trombones = s.part("rush-trombones", 57, level=-6, pan=0.3, rush=True)
    high = s.part("rush-piano", 0, level=-9, pan=-0.3, rush=True)
    for i, name in enumerate(s.sections):
        bars, at = s.span(i), s.starts[i]
        s.comp(piano, bars[::2], "x.xx.x.x", 58, 78, size=3, length=0.35)
        s.comp(piano, bars[1::2], ".x.x.xx.", 58, 78, size=3, length=0.35)
        s.bass(bass, bars, "tumbao", 28, 94)
        s.beat(congas, bars, mute="x.x...x.", conga2="......xx", conga1="...x....", bongo1="....x...")
        s.beat(guiro, bars, guiro2="x...x...", guiro="..xx..xx")
        s.beat(metal, bars, cowbell="x.x.x.x." if name in "BC" else "x...x...")
        s.beat(metal, bars[-1:], timbale1="....x.xx", timbale2="......x.")
        if name == "A":
            s.tune(flute, at, head, 92)
            if i:
                s.tune(marimba, at, head, 88, shift=-12 if i == 1 else 0)
        elif name == "B":
            s.tune(trumpets, at, horns, 98)
        else:
            s.tune(trumpets, at, call, 98)
            s.tune(marimba, at, """G4:.5 Bb4 D5 Bb4 G4 Bb4 D5 F5 | E5 C5 Bb4 C5 E5 G5 E5 C5 | D5 Bb4 G4 Bb4 D5 F5 D5 Bb4 | C5 E5 G5 E5 C5 Bb4 G4 Bb4
                G4 Bb4 D5 Bb4 G4 Bb4 D5 F5 | E5 C5 Bb4 C5 E5 G5 E5 C5 | Eb5 C5 G4 C5 Eb5 G5 Eb5 C5 | D5 A4 F#4 A4 D5 F#5 D5 C5""", 90)
        s.beat(timbales, bars, timbale1="x..x..x.x.x.x.xx", timbale2="....x.......x...", maracas="xoxoxoxoxoxoxoxo", bell="x...x...x...x...")
        s.comp(trombones, bars, "..X..X.." if i % 2 else "X.....xX", 55, 96, size=3, length=0.35)
        s.comp(high, bars, "x.xx.xx.", 74, 86, size=3, length=0.3)
    return s


def results() -> Song:
    """Final scores: a slow, smug strut for whoever stayed upright. F major."""
    a = "F | F7 | Bb | Bdim | F | D7 | Gm7 | C7"
    s = Song("Mop-up", 104, {"A": a, "B": a}, "A B", swing=0.34, seed=77)
    strut = """F4:1.5/ A4:.5 C5:1 A4 | Eb5:1.5/ C5:.5 A4:1' r | D5:1.5/ Bb4:.5 F4:1 Bb4 | B4:1 D5 F5' r
        C5:1.5/ A4:.5 F4:1 A4 | C5:.5 D5 F#4:1 A4' r | Bb4:.5 A4 G4 F#4 G4:1 Bb4 | G4:1' E4' C4:1\\ r"""
    reply = """r:2 C5:.5 A4 C5:1 | r:2 Eb5:.5 C5 A4:1 | r:2 D5:.5 F5 D5:1 | r:2 F5:.5 D5 Ab4:1
        r:2 A4:.5 C5 F5:1 | r:2 F#5:.5 D5 C5:1 | Bb4:.5 D5 F5 E5 Eb5 D5 Bb4 G4 | C5:1' Bb4' G4:.5 Gb4 F4 E4"""
    trombone = s.part("trombone", 57, level=0, pan=-0.2, lead=True)
    clarinet = s.part("clarinet", 71, level=-3, pan=0.2, lead=True)
    piano = s.part("honky-tonk", 3, level=-7, pan=0.35)
    organ = s.part("organ", 17, level=-12, pan=-0.35, room=-9)
    tuba = s.part("tuba", 58, level=-5, room=-20)
    kit = s.part("kit", 32, level=-5, drums=True)
    claps = s.part("claps", 0, level=-11, pan=0.2, drums=True)
    # The podium: the same strut with the whole band behind it.
    brass = s.part("podium-brass", 61, level=-3, pan=0.1, rush=True)
    bells = s.part("podium-bells", 9, level=-10, pan=0.4, room=-8, rush=True)
    party = s.part("podium-kit", 0, level=-5, drums=True, rush=True)
    for i, _ in enumerate(s.sections):
        bars, at = s.span(i), s.starts[i]
        s.comp(piano, bars, "..x...x.", 60, 82, length=0.3)
        s.comp(organ, bars, "x-------", 57, 66)
        s.bass(tuba, bars, "walk" if i else "two", 29, 92)
        s.beat(kit, bars, kick="x...x..x", snare="..x...x.", hat="xxxxxxxx")
        s.beat(claps, bars, clap="..x...x.", tamb=".x.x.x.x")
        s.tune(trombone, at, strut, 94)
        s.comp(brass, bars, "X..X..x." if i else "X.....X.", 60, 98, size=4, length=0.45)
        s.comp(bells, bars, "x.x.x.x.", 84, 78, size=1, length=0.4)
        s.beat(party, bars, snare="..X.o.Xo", tamb="xoxoxoxo", crash="X.......")
        if i:
            s.tune(clarinet, at, reply, 90)
    return s


SONGS = {"menu": menu, "office": office, "dinner": dinner, "trolley": trolley, "night": night, "rug": rug, "results": results}
