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

**Dinner Rush:** its numbers are in `src/modes/dinnerRush/tuning.ts`. After changing one, run
`npx tsx tools/playtestRush.ts <players> <rounds> <first seed>`, which plays whole rounds
with clumsy test players and prints scores, spills and knock-downs.

**A sound or an effect:** `world.events` lists what happened in each tick (bumps with
their speed, shoves, throws, spills, landings, knock-downs). Read it after each tick,
as `GameView.react` does. For sounds that last, such as a slide, read a player's body
speed and `surfaceUnder`.

## The Windows app

`npm run build:windows` makes a single exe and a zip in `release/`, on Linux, macOS or Windows.
Neither needs the internet or anything installed. `desktop/` holds what the app adds: a window,
and the game server from `server/` on port 8787. When someone types the code of a room that isn't
on their computer, the app asks the home network who has it (UDP port 8788) and passes the
connection on, so nobody has to type an address.

## Online play

The game never needs the internet. One computer hosts, and others on the same home
network open its address in a browser:

```
npm install
npm run host     # builds the game, starts it and prints the address for the others
```

After the first time, `npm start` is enough. The host starts a game from the menu, and
the others type its four letters. `npm run dev` includes the rooms too, so two browser
windows can play each other while you work on the game.

| Where | What it does |
| --- | --- |
| `server/room.ts` | One room: who is in it, and which controls count for each tick. Never runs the simulation. |
| `server/attach.ts`, `server/serve.ts` | Sockets, files and this computer's address |
| `src/net/index.ts` | `createRoom`, `joinRoom` and `resumeRoom`, which is all the screens need |
| `src/net/rollback.ts` | Plays ahead with your own controls, and replays when a guess was wrong |
| `src/net/round.ts` | Keeps the clock just far enough ahead of the server |

The server settles everyone's controls 60 times a second and never waits for a slow
player. Each computer shows its own controls after 2 ticks, guesses that the others
carry on as they were, and replays from the last settled tick when they didn't.
`play.confirmed` is the settled world. Read results from there, never from `play.world`.

Every two seconds each computer sends a fingerprint of the settled world. One that
differs plays the round again from the start. The server prints a line when that
happens, and it always means a bug: something in a mode depends on more than the
world and the controls.

To check a running server: `npx tsx tools/online/smoke.ts ws://address:8787`. To play
every mode between real browsers and compare the results: `npx tsx tools/online/check.ts`.

**A sound:** push a `cue` event from the mode and give its name a row in
`src/audio/cues.ts`. Bumps, slides, spills and the moves are heard without one. A new
prop gets its material in `src/audio/materials.ts`. `/sounds.html` plays everything,
and `tools/audio/README.md` says how the files are made and where they come from.

**An effect:** `world.events` lists what happened in each tick (bumps with their speed,
shoves, throws, spills, landings, knock-downs). Read it after each tick, as
`GameView.react` does.
