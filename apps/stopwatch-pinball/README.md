# apps/stopwatch-pinball

A pinball table for the M5Stack StopWatch (466 × 466 AMOLED with rounded
corners and a notch, ESP32-S3, two keys, BMI270). The StopWatch program
embeds it in place of the factory demo when it is configured with
`-DSTOPWATCH_APP=pinball`
([programs/stopwatch](../../programs/stopwatch/README.md#applications)). It
is not a factory recreation.

The table, *Moon Garden*, is a portrait playfield in pastel colours: a
lilac-to-mint-to-peach sky with a crescent moon under three pink pop
bumpers, a moon-rabbit, lilac slingshots, a lemon target bank, a saucer, a
wire ramp over the top, a shooter lane on the right, a dot-matrix score
window in the middle, a walnut cabinet and steel rails. Every lit surface is
a picture baked with Blender Cycles (`bake/`); the board composes and shades
the pictures and draws no triangles. The game uses PocketJS dioramas
([`@pocketjs/framework/diorama`](../../third_party/pocketjs/site/content/docs/diorama.md)):
this directory holds the rules, the table geometry, the tuning table and the
HUD, and the native engine runs the flippers, the plunger, the physics, the
steel ball, the lamps, the score readout, the sounds, the motor pulses and
the sparks every tick.

## Controls

| Input | Effect |
| --- | --- |
| KEYA (yellow, left) | Left flipper, while held |
| KEYB (blue, right) | Right flipper, while held; on the title or game-over card, a new game |
| KEYB with a ball in the shooter lane | Pulls the plunger (22 px at 30 px/s); releasing it fires the ball, faster the farther it was pulled (62 /s × pull, at most 1,700 px/s) |
| Touch with a ball in the shooter lane | Pulls the plunger while the finger is down and lets go at the up edge; a touch shorter than 180 ms pulls it all the way (0.74 s) and lets go |
| Touch during play | Holds the flipper on that half of the screen (x < 233: left, else right) up until the finger lifts; none while TILT |
| Tap on the title or game-over card | A new game |
| A shove of the watch | A nudge: the ball gets −280 px/s per g of jolt past 0.5 g, at most one per 0.35 s |
| Both keys held 2 s with no ball on the playfield | The game ends and the title shows |

**The flippers and the plunger do not wait for the application.** The keys
reach the runtime's input frame, and the runtime sends the held button bits
to the diorama engine before every frame's ticks; the flippers and the
plunger are drives bound to those bits (`dio.flipper(..., BUTTON_A, ...)`).
The model only binds and unbinds them (the plunger answers KEYB only while a
ball waits in the lane; TILT unbinds the flippers). A touch reaches the
model through the device bridge, so a touch-held flipper or plunger starts
one frame later than a key: the model sends `dio.drive` at the touch's down
and up edges, and the engine ORs that hold with the bound button bits.

**The factory's home gesture.** The factory application returns to its home
screen when A and B are held together for 500 ms. Holding both flippers up
to trap the ball is a normal move here, so the table does not take that
gesture during play: both keys held for 2 s end the game and show the title
only while no ball is on the playfield (the title, the game-over card, or a
ball waiting on the plunger). With a ball in play both keys only hold the
flippers. There is no launcher to return to in this firmware; the title is
the application's home.

## Rules

- Three balls a game. A ball drains between the flippers or down an outlane,
  under the apron.
- Pop bumpers 100 points, slingshots 10, targets 500, the saucer 2,500, a
  ramp 1,000; all but the slingshots multiply by the multiplier.
- The three targets on the right light their lamps; the third gives 5,000
  and the next multiplier (2×, 3×, 5×, lit on the inserts above the
  flippers); the bank resets.
- Three ramps light the saucer (its ring blinks): the saucer then gives an
  extra ball, lit on the *+1* insert; the next drain shoots again with the
  same ball number.
- The saucer holds the ball 1.1 s and kicks it out toward the left flipper.
- Nudges: two within 6 s show WARNING, three TILT: the flippers stop, the
  lamps go out and nothing scores until the ball drains.
- The multiplier, the ramp count and the lit extra ball reset each ball. The
  high score is kept until power-off.

## Feedback

All of it runs natively from rules `scene.ts` declares; the factory Settings
switches `buttonSfx` and `buttonVibrate` turn the tones and the pulses off.
Nothing moves the whole stage (that would repaint the whole screen); every
effect is local.

| Event | Tone (MIDI) | Motor | Other |
| --- | --- | --- | --- |
| Pop bumper kick | 76–89 by bumper, 50 ms | 16–26 ms, strength 55–90 | the cap's lamp flashes, 6 sparks |
| Slingshot kick | 64–67, 40 ms | 12–18 ms | the plastic's lamp flashes |
| Target | 88, 30 ms | 10 ms | the target lamp flashes, then stays lit |
| Flipper up | 43 / 45, 18 ms | 9 ms | |
| Plunger release | 50–57 by pull, 50 ms | 14–40 ms by pull | |
| Rail and post hits, 160–1,400 px/s | 94–100, 6 ms | 5–12 ms | |
| Saucer | 48, 80 ms | 40 ms | the saucer ring flashes |
| Ramp made | 84, 70 ms | 20 ms | 14 sparks, the ramp arrow flashes |
| Drain | 38, 250 ms | 110 ms, strength 100 | |
| Nudge | | 25–45 ms | |

## Files

| File | Contents |
| --- | --- |
| `app.ts` | Root model: game flow, scoring, multiplier, target bank, ramps and the extra ball, TILT, the high score, the quit gesture, HUD signals |
| `app.tsx`, `KitImages.tsx` | HUD (one row on the apron: the ball number, a notice or the status, the multiplier; the title and game-over card); one hidden image that names every kit picture so both builds embed them |
| `scene.ts` | The table as diorama records: rails, guides, slingshots, bumpers, targets, the saucer, the ramp and its layer zones, the gate, the flippers, the plunger, the ball, the plate, lamps, the counter, overlays, sparks, feedback rules |
| `layout.ts` | Table geometry, shared with the bake through `bake/layout.json` |
| `tuning.ts` | Physics, part strengths, rules and presentation numbers |
| `device.ts` | Device bridge fields (keys, touch, clock, settings) and requests |
| `kit/` | Baked pictures, `kit.json`, `camera.json`, the generated `kit.ts` and `ramp_tiles.ts` |
| `bake/` | The Blender recipe, the layout export and the `KitImages.tsx` generator |
| `tools/sim.ts`, `tools/scripts.ts` | Simulator driver: scripted keys, taps, jolts, an autopilot, a shot search, PNG frames, the presenter's repaint per frame |

## Screen

The playfield runs from x 66 to the shooter lane's outer wall at x 414 under
an arch that peaks at y 40, below the notch. The flipper pivots are at
(165, 400) and (285, 400), 46 px flippers; the ball is 18 px across. The
score window is in the middle of the playfield at (225, 300), seven
dot-matrix digits 15 px apart; a changed digit steps through the digits
between, one every 45 ms, as a reel readout does. One text row sits on the
apron at y 446, inside the rounded corners: the ball number, a notice for
1.4 s (RAMP 2, 3x MULTIPLIER, EXTRA BALL IS LIT, WARNING, TILT, SHOOT
AGAIN) or the status (RAMPS 1/3, SAUCER: EXTRA BALL, PRESS B), and the
multiplier (or the high score between games).

## What draws each frame

The table is one 512 × 512 RGB565 plate composed at boot and drawn 1:1 (the
cover glass's reflection is baked into it). Over it: lamps (32 or 64 px),
the counter's digits (16 × 32), two flipper actors (128 × 64 frames, 11 per
flipper, chosen by angle), the plunger (32 × 64), the 32 px mirror ball and
its shadow, the wire ramp as 12 tiles of 64 px (15 % of their area covered,
the rest transparent), the apron (512 × 64) and a pool of 24 sparks.

The board's presenter repaints the boxes of the draw operations that
changed and repaints the whole screen when operations appear, vanish or
reorder. Nothing in play does that: unlit lamps, blank digits and idle
sparks stay drawn at opacity 1/256, digits change by texture swaps, the
ball on the ramp swaps to a second node above it, sparks are unturned at a
constant scale, no effect moves the stage, and the apron row only changes
text. A lamp changes opacity when it toggles or steps through a fade (four
steps); a flipper repaints while it moves; the ball's picture is shaded
again only when it has rolled or moved a quarter pixel.

The simulator's tour (`tools/sim.ts ... tour`, 4,165 frames) renders each
frame through the core's damage tracker as the presenter does and counts
what it repaints: **3 full-screen repaints** (the first frame, the title
card leaving at the start and the game-over card arriving); the other
frames repaint 47.4 rows on average (95th percentile 116, at most 199) and
2,047 pixels (95th percentile 7,315, at most 17,765); 628 frames repaint
nothing. The maze measures 37–80 rows in steady play.

## Building and checking

```sh
bun run pocket compile --config apps/stopwatch-pinball/pocket.host.config.ts \
  --outdir "$PWD/.pocket-build/pinball/js" --output "$PWD/.pocket-build/pinball/js/app.pkb"
bun apps/stopwatch-pinball/tools/sim.ts .pocket-build/pinball/js .pocket-build/validation/pinball/tour tour --mask
bun apps/stopwatch-pinball/tools/sim.ts .pocket-build/pinball/js .pocket-build/validation/pinball/search search
```

The run prints the presenter's repaint per frame (rows, area, the frames
that repaint the whole screen) beside the rows and pixels that changed;
shots and sequences are taken from the incremental render, because a full
render resets the tracker. `tour` plays a game: the title, a plunge,
autopilot play, three ramps and
the saucer's extra ball from left-flipper shots, two nudges and the warning,
a drain, the shoot-again ball and the last balls to GAME OVER. The ramp and
saucer shots put the ball on the left flipper's inlane side with a script
step and press KEYA at a timing `search` found; the flipper makes the shot.
`--frames A:B` writes frames A to B-1 for a video; `--mask` paints the
panel's outline (corner radius 100 px and a 34 px notch, estimated from
photos). The simulator runs the guest with the ESP-IDF binding profile and
the same engine, but it is not device validation: it has no timing, no motor
and no sound.

## On the board

The profiler build (`sdkconfig.profile`) takes console lines on the USB
Serial/JTAG port (`platforms/esp-idf/m5_pocket_app/src/profile_tools.c`):
`k <mask> [frames]` holds button bits (`100` KEYA, `200` KEYB, hex), which
reach both the bridge keys and the runtime's buttons, so the flippers and the
plunger move as with the real keys; `i <ax> <ay> <az> [frames]` replaces the
accelerometer sample for some frames (a jolt is a nudge); `s` dumps the next
frame. One game, from the repository root:

```sh
python tools/profile.py run /dev/ttyACM0 .pocket-build/validation/pinball/board/game.log \
  "@title" 3s shot \
  "@start" "k 200 2" 2s shot \
  "@plunge" "k 200 50" 0.5s shot 2s shot \
  "@flippers" "k 100 12" 1s "k 200 12" 1s "k 300 40" 1s shot \
  "@play" "k 100 10" 2s "k 200 10" 2s "k 100 10" 2s "k 200 10" 2s shot \
  "@nudge" "i 0.7 0 1 1" 1s "i -0.7 0 1 1" 0.3s shot 3s \
  "@drain" 12s shot \
  "@ball2" "k 200 45" 15s shot "k 200 45" 15s shot \
  "@over" 3s shot "c 3000" 5s
python tools/profile.py table .pocket-build/validation/pinball/board/game.log
```

## Known differences and limits

- The high score is not saved across power-off.
- The flipper's collision shape is a capsule of half-thickness 5.6 px; the
  picture tapers from 6.5 px at the pivot to 4.2 px at the tip.
- The ball's mirror reads the plate only: lit lamps, the flippers and the
  ramp do not appear in it.
- The panel outline used by `--mask` is an estimate.
