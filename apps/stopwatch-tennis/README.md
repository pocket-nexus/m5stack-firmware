# apps/stopwatch-tennis

A tennis game for the M5Stack StopWatch (466 × 466 AMOLED with rounded
corners and a notch, ESP32-S3, BMI270). The StopWatch program embeds it in
place of the factory demo when it is configured with
`-DSTOPWATCH_APP=tennis`
([programs/stopwatch](../../programs/stopwatch/README.md#applications)). It
is not a factory recreation.

The scene is a clay court on a clifftop club above the sea at golden hour,
seen from behind the near baseline. The court, the surroundings, the sky and
the shadows of the net are one picture baked with Blender Cycles through a
perspective camera (`bake/`); the net, the ball, its shadow and the two
translucent rackets are pictures the native diorama engine places through
the same camera every tick, scaled by depth and sorted against the net. The
board draws no triangles. The game uses PocketJS dioramas
([`@pocketjs/framework/diorama`](../../third_party/pocketjs/site/content/docs/diorama.md)):
this directory holds the rules, the score, the opponent, the tuning table and
the HUD; the flight of the ball, its bounces, the line calls, the players'
runs, the swings and strikes, the sounds, the motor pulses and the dust run
natively.

## Controls

The screen is 466 px square and the player's thumb covers part of it, so no
control needs a precise target: the near player runs to the ball by itself,
and a stroke is a swipe anywhere on the screen.

| Input | Effect |
| --- | --- |
| Swipe up | A drive. The swipe's direction aims across the court (straight up: through the middle; at 45°: about 3.7 m to that side); its speed sets the power (a swipe at 1.6 px/ms or faster: the deepest and fastest drive) |
| Swipe down | A lob with backspin |
| A slow swipe up (under 0.29 px/ms) | A drop shot: it lands 2.2–3.7 m beyond the net with backspin |
| Swipe timing | The swing starts when the swipe has covered 26 px. The racket meets the ball at its sweet time (0.125 s into the swing) if the ball is within reach then; a late or early swing is reported by the engine and costs accuracy: up to 2.6 m across and 2.4 m in depth at 0.2 s off |
| Tap, or KEYB (blue), while serving | Toss the ball |
| Swipe up, or KEYB, during the toss | Serve. The serve's quality follows the contact height (best at 2.72 m, the top of the toss); the swipe aims across the service box |
| KEYB in a rally | A stroke through the middle at medium power |
| Tilt the watch | Moves the player's stance: 2.4 m across and 1.6 m forward or back per g of tilt beyond a 0.05 g dead zone, inside the court's run-off |
| KEYA (yellow) | Title: change the level. In a match: the current pose becomes level |

Why these controls: a virtual joystick and stroke buttons do not fit beside
a court on a 466 px screen; a swipe has no target to miss and carries three
values at once (direction, speed, moment); the automatic run keeps the game
playable with one thumb, and the tilt adds positioning for a player who
wants it without covering the court.

## Rules

- Singles on an ITF court in metres (baselines at ±11.885 m, singles
  sidelines at ±4.115 m, service lines at ±6.40 m, the net 0.914 m high).
  A ball touching a line is in: the landing zones are grown by the ball's
  radius (35 mm).
- Scoring: 0, 15, 30, 40, Deuce, Advantage, Game. A short set: the first to
  3 games wins the match. The server changes every game and serves from the
  deuce court (their right) when the points of the game are even, into the
  diagonal service box. Two serves per point; a serve that clips the tape
  and lands in the box is a let and is played again.
- A shot must land in the other half before the other player strikes it,
  and the other player must strike it before its second bounce. A ball that
  does not land in the other half (into the net, long, wide) loses the
  point for its hitter. The return of a serve must bounce first.
- The call stays on screen 1.5 s after a point and 2.2 s after a game.

## Opponent

The opponent decides at the player's strike and at the ball's bounce only;
the engine runs it to its stance and swings its racket when the ball comes
within 1.1 m of its reach point.

| Level | Reaction | Speed | Aim spread | Errors | Margin from the lines | Drive time | First serves in |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Easy | 0.42 s | 4.0 m/s | 1.4 m | 22 % | 1.6 m | 1.5 s | 70 % |
| Normal | 0.28 s | 5.0 m/s | 0.9 m | 12 % | 1.1 m | 1.25 s | 75 % |
| Hard | 0.16 s | 6.0 m/s | 0.5 m | 6 % | 0.7 m | 1.05 s | 80 % |

An error is a shot long, wide or into the net. A ball it reads as going out
it lets go; it strikes it again if the ball lands in.

## Feedback

All of it runs natively from rules `scene.ts` declares; the factory Settings
switches `buttonSfx` and `buttonVibrate` turn the tones and the pulses off.
There is no stage shake: it would repaint the whole screen every frame.

| Event | Tone | Motor | Particles |
| --- | --- | --- | --- |
| Player's strike, 4–30 m/s | MIDI 74–81, 35 ms | 16–34 ms, strength 45–90 | 5 sparks at the contact |
| Opponent's strike | MIDI 67–72, 30 ms | 6–10 ms, strength 20–35 | 3 sparks |
| Bounce, impact 1–9 m/s | MIDI 52–57, 20 ms | — | 6 rising clay puffs |
| The tape | MIDI 90, 50 ms | 30 ms, strength 60 | 4 sparks |
| Into the net | MIDI 43, 80 ms | 40–60 ms, strength 60–90 | — |
| Point won / lost (cues) | MIDI 84, 90 ms / MIDI 50, 160 ms | 50 ms, 70 / 90 ms, 100 | 6 sparks / — |
| Game (cue) | MIDI 88, 100 ms | 60 ms, strength 90 | 8 sparks |

A burst stays within about 20 px of its point, so its particles' boxes
touch and repaint as one region; the pools keep every node drawn (opacity
at least 1/256, upright, constant scale), so a burst never changes the
number of draw operations.

## Files

| File | Contents |
| --- | --- |
| `app.ts` | Root model: match flow, the rules of a point, the score, swipes and keys, the opponent's decisions, HUD signals |
| `app.tsx`, `KitImages.tsx` | HUD view; one hidden image that names every kit picture so both builds embed them (`tools/kit-images.ts` writes it) |
| `scene.ts` | The court as diorama records: world, landing zones, net, ball, players, layers, strikers, particles, feedback rules |
| `shot.ts` | Shot planning (launch velocity to a target over the net) and flight prediction, the engine's ball model in closed form |
| `score.ts` | Tennis scoring |
| `tuning.ts` | Court geometry (it must match the bake), ball, players, strikes, shots, match, opponent and feedback numbers |
| `device.ts` | Device bridge fields (keys, touch, clock, settings) and requests |
| `kit/` | Baked pictures, `kit.json`, `camera.json`, the generated `kit.ts` |
| `bake/` | The Blender recipe |
| `tools/sim.ts`, `tools/scripts.ts` | Simulator driver: scripted touches, keys and tilt, an autopilot, PNG frames, changed rows per frame |

The accelerometer does not pass through the device bridge: the program sends
each sample to the engine (`m5_pocket_app_set_motion`); the world's tilt
gravity moves the near player's stance target natively.

## Screen and redraw

Every frame redraws only the boxes that changed: the ball and its shadow,
the two rackets while they move or change frame, the net where the ball
crosses it, dust and sparks. The HUD's score boxes have fixed sizes and
change at points only; the call card stays mounted and is recoloured to
alpha 1/255 when hidden, and the hint line is never empty, because the
damage tracker repaints the whole screen when the number of draw
operations changes.

`tools/sim.ts` counts, per frame, the rows and pixels the core's damage
tracker repaints (the regions the board's presenter repaints) and writes
`damage.json`. A 3-minute match at Normal (`normal` script, 11,159 frames):

| Measure | Mean | Median | 95th percentile | Whole screen |
| --- | --- | --- | --- | --- |
| Damaged rows | 105 | 69 | 244 | 23 frames (0.2 %) |
| Damaged pixels | 16,052 | 2,826 | 41,472 | |
| Rows whose pixels changed | 55 | 40 | 128 | 0 |

Rows count every row any region touches; the near racket's 256 × 128 box,
redrawn while the player runs or swings, is most of them. The serve-ready
screen repaints nothing. Two of the whole-screen frames are the match's
start; the others come from a picture leaving or entering the draw list at
the screen's edge.

## Building and checking

```sh
bun run pocket compile --config apps/stopwatch-tennis/pocket.host.config.ts \
  --outdir "$PWD/.pocket-build/tennis/js" --output "$PWD/.pocket-build/tennis/js/app.pkb"
bun apps/stopwatch-tennis/tools/sim.ts .pocket-build/tennis/js .pocket-build/validation/tennis/match match --mask
bun apps/stopwatch-tennis/tools/sim.ts .pocket-build/tennis/js .pocket-build/validation/tennis/idle idle
```

`match` shows the title, sets the level to Easy and hands the near player to
an autopilot for 2 minutes: it tosses and serves near the top of the toss,
and swipes at each ball on time or deliberately late or early, from a list
of aims. `idle` holds the serve-ready screen for 4 s. `--frames A:B` writes
frames A to B-1 for a video; `--mask` paints the panel's outline (corner
radius 100 px and a 34 px notch, estimated from photos) over them. The
simulator runs the JS bundle with the board's ESP-IDF binding profile on
the same engine, but it is not device validation: it has no timing, no
motor and no sound.

## Known differences and limits

- The near player is a racket and a ground shadow, not a figure: at this
  scale a far figure would be about 30 px tall, and a racket shows the swing
  that matters for timing.
- The net is level at 0.914 m for the physics; the picture sags from 1.07 m
  at the posts.
- Ball-player contacts do not exist: the ball meets the net only.
- Racket frames are baked with the player on the centre line; at the
  sidelines the racket's perspective differs by a few degrees.
- The match is not saved across power-off.
