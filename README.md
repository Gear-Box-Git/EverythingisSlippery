# Everything Is Slippery

A physics party game for 2 to 5 players in socks, on floors with almost no grip.
It runs in a web browser, on keyboards and gamepads.

```
npm install
npm run dev      # play at the address it prints
npm test         # slide lengths, moves, repeatability
npm run build    # a folder you can host anywhere: dist/
```

## How it is put together

| Folder | What it does | Rule |
| --- | --- | --- |
| `src/sim` | Sliding, bumps, floors, the four moves, the slide line | Pure data and maths. Never touches the screen, the clock or `Math.random`. |
| `src/maps` | What is in each room | Uses `src/sim` only |
| `src/modes` | Rules and scoring for each mode | Uses `src/sim` and `src/maps` only |
| `src/render` | Rooms, props, characters, effects | Reads the simulation, never changes it |
| `src/audio` | Sound and music. `index.ts` is all that the game calls | Reads the simulation, never changes it |
| `src/input`, `src/ui` | Keyboards, gamepads, on-screen cards | |

The simulation runs 60 ticks a second and gives exactly the same result for the
same controls on every machine. The slide line depends on that (it runs the real
simulation ahead on a copy), and so will online play: machines only have to send
each other `Input`s, and can rewind with `cloneWorld` and compare with `hashWorld`.

Everything that decides the feel is in `src/sim/tuning.ts`.

## Adding things

**A prop:** add a row to `src/sim/kinds.ts` (size, weight, what it spills), then a
model in the file for its room in `src/render/props`. TypeScript complains until both exist.
Run `npm run dev` and open `/gallery.html` to see every model, character and room by itself.

**A map:** add a `GameMap` in `src/maps`, and give its `theme` a room in `src/render`.
Sim `x` runs left to right, `y` runs towards the camera, `z` is height.

**A mode:** make a `GameMode` in `src/modes/<name>/`. `setup` runs once and `step`
runs after every tick. Keep all its numbers in `world.mode`, use `src/sim/math.ts`
for sin, cos and atan2, and don't import another mode. `result` returns null until
the round is over, then everyone's score; places, match points and the screens round
it are done for you. Then add `src/ui/modes/<name>.ts` with a default export of
`{ mode, show }` (see `src/game/registry.ts`). That puts it in the menu, and `show`
adds its own cards and scenery. `practice` is the smallest example of both.

**A sound:** push a `cue` event from the mode and give its name a row in
`src/audio/cues.ts`. Bumps, slides, spills and the moves are heard without one. A new
prop gets its material in `src/audio/materials.ts`. `/sounds.html` plays everything,
and `tools/audio/README.md` says how the files are made and where they come from.

**An effect:** `world.events` lists what happened in each tick (bumps with their speed,
shoves, throws, spills, landings, knock-downs). Read it after each tick, as
`GameView.react` does.
