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

## Online play

`npm run dev` includes the game server, so two browser windows can play each other
straight away. For real use, one program hands out the page and runs the rooms:

```
npm run build && npm run build:server
npm start        # PORT=8787 unless you set it
```

| Where | What it does |
| --- | --- |
| `server/room.ts` | One room: who is in it, and which controls count for each tick. Never runs the simulation. |
| `server/attach.ts`, `server/node.ts` | Sockets and files |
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

To check a server, near or far: `npx tsx tools/online/smoke.ts wss://address`. To play
every mode between real browsers and compare the results: `npx tsx tools/online/check.ts`.

**Hosting.** The rooms run in two places without changes. On Cloudflare, `npm run build`
and then `npx wrangler deploy` puts everything online (`server/cloudflare.ts`,
`wrangler.jsonc`). Anywhere else, use the `Dockerfile`. Run only one copy of it, because
a room lives in the memory of one program.

A page built somewhere else can point at a server with `VITE_GAME_SERVER=wss://...`.
**A sound:** push a `cue` event from the mode and give its name a row in
`src/audio/cues.ts`. Bumps, slides, spills and the moves are heard without one. A new
prop gets its material in `src/audio/materials.ts`. `/sounds.html` plays everything,
and `tools/audio/README.md` says how the files are made and where they come from.

**An effect:** `world.events` lists what happened in each tick (bumps with their speed,
shoves, throws, spills, landings, knock-downs). Read it after each tick, as
`GameView.react` does.
