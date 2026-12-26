# Making the sound and music

The game plays the finished files in `public/audio`, so you only need this to change them.

```
sudo apt install ffmpeg fluidsynth musescore-general-soundfont fluid-soundfont-gm
pip install -r tools/audio/requirements.txt
python3 tools/audio/make_sfx.py [ids...]      # effects, about 10 seconds for all
python3 tools/audio/check_sfx.py              # levels, clipping and loop joins
python3 tools/audio/make_music.py [names...]  # music, about a minute for all
```

- `music/songs.py` is the score: tunes, chords and who plays them. `level` is how loud a part is against the tune, in dB.
- `sfx/` holds the effects. Each registers itself with an id, which becomes a row in `src/audio/sfx.json`.
- `npm run dev`, then open `/sounds.html` to hear everything.

## Where the sounds come from

All tunes and effects were made for this game. Instruments are played from two free soundfonts, both of which allow use in games:

- **MuseScore_General**: MIT, with parts in the public domain or CC0. Copyright 2018-2021 S. Christian Collins, with samples by Amir Oosman, Sam Gossner, Simon Dalzell and Elan Hickler.
- **Fluid (R3) GM**: MIT. Copyright 2000-2002, 2008 Frank Wen; mono version copyright 2014-2017 Michael Cowgill; temple blocks copyright 2002 Ethan Winer; drumline cymbals copyright 2016 Michael Schorsch.

The soundfonts themselves are not in this repository.
