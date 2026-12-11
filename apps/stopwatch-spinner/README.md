# apps/stopwatch-spinner

A fidget spinner for the M5Stack StopWatch (466 × 466 round AMOLED, ESP32-S3).
The StopWatch program embeds it in place of the factory demo when it is
configured with `-DSTOPWATCH_APP=spinner`
([programs/stopwatch](../../programs/stopwatch/README.md#applications)). It is
not a factory recreation. The model was generated with Meshy and its lighting
is baked into the frames with Blender, so the board only draws pictures.

| At rest | 1,291 rpm | 413 rpm |
| :---: | :---: | :---: |
| <img src="../../docs/images/stopwatch-spinner-rest.png" alt="The spinner at rest" width="220"> | <img src="../../docs/images/stopwatch-spinner-ring.png" alt="The spinner at 1,291 rpm, three smeared lobes" width="220"> | <img src="../../docs/images/stopwatch-spinner-blur.png" alt="The spinner at 413 rpm, blurred lobes" width="220"> |

The PocketJS simulator renders these from the JS bundle (`bun
tools/screenshots.ts stopwatch-spinner`).

## Controls

| Input | Effect |
| --- | --- |
| Finger on the body, moving | Pulls the spin towards the finger's angular speed, with a gain that grows with the stroke's speed: a slow drag turns the spinner with the finger, a flick throws it faster than the finger moved |
| Finger on the body, still | Brakes the spinner |
| Finger on the hub (within 44 px of the centre) | Holds the bearing: the body keeps spinning |
| KEYA (yellow) / KEYB (blue) | Adds 100 rpm counter-clockwise / clockwise |

The spinner slows with a constant torque (55 °/s²) and a torque proportional to
its speed (0.045 /s), and turns at most at 3,000 rpm: from 1,300 rpm it stops
after about 45 s. A stroke or key press that sped it up vibrates the board
(18 ms) and plays a click. When a spin passes the best speed by 5 % and
then slows, two tones play, the board vibrates for 40 ms and the best-speed
label reads NEW BEST for 1.5 s. Both follow the
factory Settings app's button sound and vibration switches (`buttonSfx`,
`buttonVibrate`).

The screen shows the speed (rpm, updated 10 times a second), the turns since
the spinner last started from rest, the best speed since boot and a
tachometer of 60 ticks around the rim, 50 rpm each.

## Frames

`frame` in app.ts picks one baked frame per frame: the level from the
spinner's turn in that frame, and the level's frame nearest the display
phase:

| Level | Speed per 60 Hz frame | Turn averaged into a frame | Frames, degrees apart | Size (T8) |
| --- | --- | --- | --- | --- |
| 0 | below 3° | none | 48, 2.5° | 256 × 256 |
| 1 | from 3° | 6° | 40, 3° | 256 × 256 |
| 2 | from 6° | 12° | 30, 4° | 128 × 128, drawn at 256 × 256 |
| 3 | from 12° | 24° | 15, 8° | 256 × 256 |
| 4 | from 24° | 48° | 12, 10° | 256 × 256 |
| 5 | from 36° (360 rpm) | 72° | 12, 10° | 256 × 256 |

A level is left when the speed drops 15 % below the speed that enters it. The
three lobes repeat every 120°, so 120° of frames cover a turn.

**The display phase follows the spinner's angle up to 20° a frame
(200 rpm); faster, it advances by `20 + 26 × (1 − e^((20 − turn) / 50))`
degrees a frame, which is 34° at 600 rpm, 42.5° at 1,200 rpm and 46° at the
3,000 rpm limit.** The picture therefore turns forwards in every frame at
every speed. Sampling the angle itself would show a turn of 120° a frame
(1,200 and 2,400 rpm) as a still picture and a turn between 60° and 120° as a
backward one, because the three lobes repeat every 120°. The top level
averages 72° of turn, not the whole 120°: its frames keep half the contrast of
the lobes, so the smeared lobes and their highlights visibly sweep round. The centre
bearing is a separate 128 × 128 picture (`images/hub.png`) over the frames:
it does not turn, and level 2's half-size frames leave it sharp.

Each frame is a 256-colour (`"psm": 5`) image, 64 KiB at 256 × 256 plus a
1 KiB palette: the 157 frames and the hub take 9.0 MB of the bundle's 9.3 MB
asset pack. A frame redraws a
256 × 256 box; the readouts change a few small boxes. The program's texture
budget (`main.c`, `aot-spinner/src/lib.rs`) is 4 MiB, the 48 frames of level 0
and more, so at a steady speed a frame is copied from flash once.

PocketJS draws a nearest-sampled T8 image into an RGB565 frame with a table of
its palette's 256 pixels (pocket-nexus/pocketjs `perf(raster)`, `engine/raster`
`tex_quad_nearest_rgb565`).

## Baking

`scripts/bake.py` runs in Blender 5.1 (Cycles, Metal on a Mac) with the
settings of `scripts/bake.json`:

1. **Model.** `scripts/meshy.ts` generated the spinner with Meshy's text-to-3D
   API (a preview task for the geometry, a refine task for PBR textures).
   `bake.py import` re-exported it as `model/spinner.glb` with 1,024 px JPEG
   textures (1.2 MB).
2. **Scene.** The model lies flat under an orthographic camera on the spin
   axis. The generated mesh is mirror-symmetric but its lobes differ by 4 % in
   length, so the body is rebuilt from the top lobe's 120° wedge and two
   rotated copies. The bearing (faces within 0.33 of the axis) stays still and
   the body (faces beyond 0.29) turns. Four area lights stay fixed (a warm key
   at the upper left, a cool fill at the right, a low strip at the bottom, a
   weak light above), and the body gets a clear coat over a darker base colour,
   so its highlights move over it as it turns.
3. **Renders.** `bake.py render <dir>` renders the body every 0.5° over 120°
   (240 renders, 512 × 512, 64 samples, denoised) and the hub alone: 13 min on
   an M-series Mac.
4. **Frames.** `bake.py compose <dir>` averages, for each frame, the renders
   of the turn its level averages (a 360° shutter at the level's speed),
   reduces them to 256 or 128 px, quantizes all frames to one 230-colour
   palette on the RGB565 grid (the CLI keeps a T8 image with at most 256
   colours exact) and writes `images/`, `images.json`, `frames.ts` and
   `SpinnerFrame.tsx`. The hub is cut to a circle of 37 px just outside the
   bearing's outer race.

```sh
MESHY_API_KEY=... bun apps/stopwatch-spinner/scripts/meshy.ts /tmp/spinner.glb   # new model, 30 credits
blender -b --factory-startup -P apps/stopwatch-spinner/scripts/bake.py -- import /tmp/spinner.glb
blender -b --factory-startup -P apps/stopwatch-spinner/scripts/bake.py -- render /tmp/spinner-renders
blender -b --factory-startup -P apps/stopwatch-spinner/scripts/bake.py -- compose /tmp/spinner-renders
```

A new model needs `center` (the bearing's axis in the imported model) and
`hub_cut` in `bake.json` measured again.

## Asset provenance

- **Model.** `model/spinner.glb` was generated with Meshy's text-to-3D API
  on 2026-12-11, with the repository owner's paid Meshy account (30 credits):
  the preview task `01a262d9-e143-76d2-a9da-f67d869dbe2e` made the geometry
  and the refine task `01a262da-8f0d-7582-9d6e-34d3563695a7` the PBR
  textures. `bake.py import` re-exported it with 1,024 px JPEG textures.
- **Prompts** (`scripts/meshy.ts`): preview, "a premium three-lobed fidget
  spinner toy, flat and perfectly symmetrical, glossy enamel body with smooth
  rounded edges, a polished chrome steel ball bearing ring in the center and
  a chrome weight ring in each of the three lobes"; refine texture,
  "anodized aluminum fidget spinner, glossy cobalt blue metallic body with
  smooth bevelled edges, polished mirror chrome steel ball bearing with
  silver balls in the center, polished chrome rings lining the three lobe
  holes".
- **Derived files.** The pictures in `images/` are rendered from that model
  in Blender (`bake.py render` and `compose`, see Baking), and
  `docs/images/stopwatch-spinner-*.png` are simulator screenshots of the app
  drawing them.

## Device bridge

| Field | From |
| --- | --- |
| `uptimeMs` | the program, every frame: the physics' time step |
| `pointerDown`, `pointerX`, `pointerY` | the application host, every frame |
| `keyA`, `keyB` | the program, every frame |
| `buttonSfx`, `buttonVibrate` | the program, at boot (NVS `system`) |

| Request | Effect |
| --- | --- |
| `vibrate <ms> <strength>` | vibration motor |
| `tone <midi> <seconds>` | sine tone on the speaker |

The program publishes the factory application's other values (clock,
battery, settings, badge); `device.ts` ignores them. A spinner build does not
publish the IMU values.

## Preview

```sh
bun run pocket compile --config apps/stopwatch-spinner/pocket.host.config.ts \
  --outdir .pocket-build/spinner --output .pocket-build/spinner/app.pkb
bun apps/stopwatch-spinner/tools/preview.ts apps/stopwatch-spinner/.pocket-build/spinner \
  third_party/pocketjs/platforms/web/pocketjs.wasm .pocket-build/validation/spinner/sim
```

The tool runs the bundle in the PocketJS simulator at 60 frames a second,
drags and flicks the spinner, presses KEYA three times and writes PNGs of the
spin-up and the spin-down; `--frames A:B` also writes every frame of a range
for a video. It is a check of the frames and the layout, not device
validation.

## Limits

- The best speed is not stored: it starts at 0 at every boot.
- Below 3° a frame (30 rpm) the spinner moves in steps of 2.5°: 5.4 px at the
  tips.
- Level 2's frames are half size and drawn at twice their size.
- The bearing does not turn: its balls and races stay still at every speed.
