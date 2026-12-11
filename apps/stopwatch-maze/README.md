# apps/stopwatch-maze

A tilt maze for the M5Stack StopWatch (466 × 466 AMOLED with rounded corners
and a notch, ESP32-S3, BMI270). The StopWatch program embeds it in place of
the factory demo when it is configured with `-DSTOPWATCH_APP=maze`
([programs/stopwatch](../../programs/stopwatch/README.md#applications)). It is
not a factory recreation.

The scene is a walnut tray with a maple floor, walnut walls on brass posts,
recessed holes and a jade goal cup, under a glass cover, with an agate marble
that rolls. Every lit surface is a picture baked with Blender Cycles
(`bake/`); the board composes and shades the pictures and draws no
triangles. The game uses PocketJS dioramas
([`@pocketjs/framework/diorama`](../../third_party/pocketjs/site/content/docs/diorama.md)):
this directory holds the rules, the levels, the tuning table and the HUD,
and the native diorama engine runs the tilt, the physics, the ball, the falls,
the sounds, the motor pulses and the sparkles every tick.

## Controls

| Input | Effect |
| --- | --- |
| Tilt the watch | The ball rolls downhill: gravity follows the BMI270 sample, 640 px/s² per g of tilt beyond a 0.03 g dead zone, at most 1,100 px/s² |
| Tap, or KEYB (blue) on the level card | The current pose becomes level and the clock starts |
| KEYA (yellow) | The current pose becomes level (recalibrate) |
| KEYB during a run | Restart the level |
| Tap, or KEYB, on the cleared card | The next level (it also follows after 2.6 s) |

## Rules

- Roll from the start ring to the goal cup. The clock runs from the first
  tap until the ball's centre enters the goal (12 px around its centre). It
  shows tenths while it runs (it changes 10 times a second); the cleared
  card and the best time show hundredths.
- A hole pulls a ball whose centre is over its 17 px opening toward its
  centre (2,600 px/s²) and takes it once it is within 7 px slower than
  330 px/s; a faster ball can roll across. The ball then falls for 0.45 s
  (it moves to the centre, shrinks to 0.55, darkens to 0.22, the hole's rim
  shows over it), restarts on the start ring and the clock keeps running.
  The HUD counts the falls.
- The best time of each level is kept until power-off.
- Levels 1–3 are hand-made ([levels.ts](levels.ts)): *Walnut Run* (wide
  lanes), *Switchbacks* (chicanes with holes in the pockets) and *Pinfield*
  (an open field of holes). From level 4 a seeded generator
  ([maze.ts](maze.ts) `generate`) makes an endless series: a recursive
  backtracker maze braided to 22 % into loops and rooms, the goal at the
  farthest cell, 2 + depth (at most 10) holes off the shortest path,
  preferring dead ends, and joint holes in open 2 × 2 rooms. A generated
  level whose path is shorter than 14 cells is generated again from the
  next seed.

## Feedback

All three run natively from rules `scene.ts` declares; the factory Settings
switches `buttonSfx` and `buttonVibrate` turn the tones and the pulses off.

| Event | Tone | Motor | Other |
| --- | --- | --- | --- |
| Wall hit, 45–520 px/s | MIDI 91–98, 12 ms | 8–26 ms, strength 25–85 | – |
| Fall into a hole | MIDI 40, 90 ms | 70 ms, strength 100 | – |
| Goal | MIDI 84, then MIDI 91 (from app.ts) | 30 ms, strength 70 | 16 sparkles |

Nothing shakes the screen: a moving stage repaints all 466 × 466 pixels on
every frame of the shake, so the motor carries the impacts.

The board's presenter repaints the whole screen whenever the draw list
gains or loses an operation, so nothing enters or leaves it during play:
the message card stays mounted and draws at alpha 1/255 when hidden, dead
sparkles rest at an opacity of 1/256, unturned and at a constant scale, and
fly at most 45 px so they stay on the screen, and the hole's rim stays drawn
at 1/256 between falls. The goal gem's body is on no collision layer, so the
goal zone does not report it at a level start.

## Files

| File | Contents |
| --- | --- |
| `app.ts` | Root model: level flow, timer, best times, events, keys, HUD signals |
| `app.tsx`, `KitImages.tsx` | HUD view; one hidden image that names every kit picture so both builds embed them |
| `scene.ts` | A level as diorama records: walls, posts, holes, goal, ball, the plate's pieces, actors, particles, feedback rules |
| `maze.ts` | The map parser and the generator |
| `levels.ts` | The hand-made maps |
| `tuning.ts` | Geometry (it must match the bake), physics, tilt, fall and feedback numbers |
| `device.ts` | Device bridge fields (keys, touch, clock, settings) and requests |
| `kit/` | Baked pictures, `kit.json`, `camera.json`, the generated `kit.ts` |
| `bake/` | The Blender recipe and the marble pattern generator |
| `tools/sim.ts`, `tools/scripts.ts` | Simulator driver: scripted tilt, taps, keys, an autopilot, PNG frames |

The accelerometer does not pass through the device bridge: the program sends
each sample to the engine (`m5_pocket_app_set_motion`), so the model never
reads it.

## Screen

The board is an 8 × 8 grid of 46 px cells whose top-left joint is at
(49, 63); walls are 10 px bars, posts 14 px, the ball 26 px across. Level and
time sit in the walnut band beside the notch, the level name, best time and
falls under the board, inside the rounded corners.

## Building and checking

```sh
bun run pocket compile --config apps/stopwatch-maze/pocket.host.config.ts \
  --outdir "$PWD/.pocket-build/maze/js" --output "$PWD/.pocket-build/maze/js/app.pkb"
bun apps/stopwatch-maze/tools/sim.ts .pocket-build/maze/js .pocket-build/validation/maze/run tour --mask
bun apps/stopwatch-maze/tools/sim.ts .pocket-build/maze/js .pocket-build/validation/maze/solve solve
```

`tour` plays level 1 with wall hits, a fall and the goal, then levels 2, 3
and the first endless level with the autopilot; `solve` drives the first five
levels. Every frame is rendered through the core's damage tracker, as the
board's presenter renders it; the run prints the rows and the area each frame
repainted (mean, 95th percentile, maximum), the frames that repainted the
whole screen and the frames at which a level was built, and writes them to
`damage.json`. A level build repaints the whole screen once; no other frame
does. The guest sees the ESP-IDF binding profile, the board's QuickJS op
set and byte-argument rule (`--binding canonical` for the browser set): a
bundle that calls an op the board does not bind fails here, not only on the
board. `--frames A:B` writes frames A to B-1 for a video; `--mask` paints the
panel's outline (corner radius 100 px and a 34 px notch, estimated from
photos) over them. The simulator runs the JS bundle on the same engine, but
it is not device validation: it has no timing, no motor and no sound.

## Known differences and limits

- Best times are not saved across power-off.
- The panel outline used by `--mask` is an estimate.
- The fall is drawn top-down: the hole's rim covers the ball's edge, and the
  floor around the opening hides it as it drops; there is no perspective.
- The glass cover's reflections are composed into the floor plate, so the
  ball, its shadow and the goal gem draw over them. A glass sprite above the
  ball would blend its partly transparent texels again in every box that
  repaints, and over the whole screen on a full repaint.
