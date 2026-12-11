# Tennis kit bake

Regenerate the kit (from the repository root; 350 s on an M3 Max with Metal,
of which 342 s in Cycles: court 65 s, net 7 s, ball 16 s, near racket 203 s,
far racket 52 s):

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python apps/stopwatch-tennis/bake/tennis_kit.py && bun third_party/pocketjs/tools/diorama/pack.ts apps/stopwatch-tennis/kit/kit.json --quantize && /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python apps/stopwatch-tennis/bake/preview.py
```

- `tennis_kit.py` renders every PNG of `kit/` with Blender Cycles
  (procedural geometry and materials,
  `third_party/pocketjs/tools/diorama/blender/diorama_bake.py`) and writes
  `kit/kit.json` and `kit/camera.json`. `-- --only court,net,...` renders
  some steps (`court`, `net`, `ball`, `shadows`, `racket_near`,
  `racket_far`, `particles`) and keeps the other manifest entries;
  `-- --fast` renders with 1/8 of the samples and half the supersampling for
  previews. It never deletes files. The first run on a machine spends about
  two extra minutes while Metal compiles the motion-blur kernels.
- `pack.ts` checks the images, quantises the psm 5 images to 256 colours in
  place and writes `images.json`, the normalised `kit/kit.json` and
  `kit/kit.ts`. Format reference: `third_party/pocketjs/tools/diorama/README.md`.
- `preview.py` reads the packed kit and writes
  `.pocket-build/validation/tennis/kit-preview/composite.png` (and
  `composite_x2.png`), `racket_sheet.png` and `ball_sheet.png`. It renders
  nothing.

## Space and camera

Kit space is metres: x right, y toward the near side (down on a top-down
map), z up, ground at z = 0; Blender world is (x, -y, z). The court is the
ITF court centred on the origin, the net along y = 0.

Every projected piece is rendered through the game camera:
`perspective_camera((466, 466), eye=(0, 24.5, 8.6), target=(0, -3, 0),
fov_y=40, up=(0, 0, 1), near=0.1, far=3000)`, exported to `kit/camera.json`
(its `space` string is rewritten to name metres). A piece whose canvas is a
window of the 466 x 466 view uses a second camera with the same pose, the
vertical field of view scaled to the window height and a lens shift to the
window centre (sensor fit vertical), so the window's pixels are the game
view's pixels; the origin of the window may be fractional, which puts the
pin on an integer canvas pixel. The window cameras agree with the game
camera to 2e-4 px.

| Kit point | Screen (px, y down) | w (clip w) |
|---|---|---|
| far baseline centre (0, -11.885, 0) | (233.00, 187.48) | 37.293 |
| net base centre (0, 0, 0) | (233.00, 255.09) | 25.950 |
| net top centre (0, 0, 0.914) | (233.00, 233.58) | 25.677 |
| near service line centre (0, 6.4, 0) | (233.00, 323.52) | 19.842 |
| near baseline left singles corner (-4.115, 11.885, 0) | (52.66, 427.71) | 14.607 |
| horizon (vanishing line of z = const planes) | y = 32.80 | |

The sea horizon is drawn 0.0039 (tan) below the vanishing line, the dip of
a horizon seen from 48.6 m above the sea: y = 35.3.

## Light

One rig for every piece (`light_rig`, recorded in `kit.json` `light`).
Directions point toward the light, kit space.

| Light | Direction | Strength | Colour | Other |
|---|---|---|---|---|
| Key sun | (-0.8713, -0.3171, 0.3746): 22 degrees high, from -x, 20 degrees toward the far end | 2.0 | (1.0, 0.77, 0.52) | 2 degree disc, casts shadows |
| Fill sun | normalize(0.55, 0.6, 0.58) | 0.06 | (0.65, 0.75, 1.0) | 30 degree disc, no shadows |
| Sky | zenith 1, horizon 0.85, ground 0.25 | 0.38 | (0.6, 0.72, 1.0) | |

A ground plane facing up receives 0.75 x key colour from the key and
0.36 x sky colour from the sky; shadowed clay is lit by the blue sky only.
Surfaces facing the camera (+y) face away from the sun: the ball, the net
tape and the rackets are lit from the left and behind.

**Display transform.** Linear values up to 0.8 are encoded with the sRGB
curve (the `Standard` view); above 0.8 they roll off as
0.8 + 0.2 (1 - exp(-(x - 0.8) / 0.2)), so sunlit highlights keep a
gradient instead of clipping. The recipe applies it to the linear output of
`render_piece`.

**Backdrop.** The sky, sea and headland are painted in the world shader and
reach camera rays only (Light Path `Is Camera Ray` selects between the
painting and the rig's world), so they light nothing. The painting is a
function of the view direction (elevation tangent v, azimuth a): a sky ramp
over v = 0..0.05 above the horizon (peach-gold in the lowest 0.003, rose,
mauve, lavender-blue, darker toward the top edge), a warm glow toward the
sun's azimuth, low cloud streaks; a sea plane 48.6 m below the camera whose
sky reflection fades over 0.01 below the horizon into deep blue water with
wave streaks and warm glints on the sun side; a hazy headland on the right
up to 0.0125 above the horizon.

## Pieces

`anchor` is the pin: the canvas pixel (continuous coordinates, origin at
the canvas's top-left corner) that lands on the projected world point.
`depth` is the camera clip w of that point for each size level, in the
order the frames are grouped. All psm 5 images are quantised by `pack.ts`.

| Piece | Files | Canvas | Pin | World point | Depth | Role, psm |
|---|---|---|---|---|---|---|
| `court` | `court.png` | 512 x 512 | (0, 0) | screen origin; the view is the top-left 466 x 466, the right and bottom 46 px repeat the edge pixels | | base, 0 |
| `net` | `net.png` | 512 x 32 | (256, 29) | (0, 0, 0) | 25.9501 | overlay, 5 |
| `ball` | `ball_L<level>_<spin>.png`, 5 x 4 | 32 x 32 | (16, 16) | ball centre | 10, 14, 19.5, 27, 38 | frames, 5 |
| `ball_shadow` | `ball_shadow.png` | 32 x 16 | (16, 8) | ground point (0, 12.6, 0) | 13.9244 | shadow, 5 |
| `player_shadow` | `player_shadow.png` | 64 x 32 | (32, 16) | ground point (0, 12.6, 0) | 13.9244 | shadow, 5 |
| `racket_near` | `racket_near_L<level>_<frame>.png`, 3 x 19 | 256 x 128 | (128, 146) | player ground point | 12.3974, 13.9244, 15.8333 | frames, 5 |
| `racket_far` | `racket_far_L<level>_<frame>.png`, 2 x 19 | 64 x 64 | (32, 61) | player ground point | 38.7393, 36.8305 | frames, 5 |
| `dust_a`, `dust_b` | `dust_a.png`, `dust_b.png` | 16 x 16 | (8, 8) | particle centre | | particle, 5 |
| `spark` | `spark.png` | 16 x 16 | (8, 8) | particle centre | | particle, 5 |

- **Court.** The whole static view at 466 x 466, rendered at 6 x
  supersampling (2796 x 2796) with 256 samples and OpenImageDenoise. The net assembly is
  in the scene for shadows only (invisible to the camera). Terracotta clay
  with grain, sweep arcs (Voronoi-centred rings, period 0.5 m) and dusty
  scuffs within about 1.5 m of the baseline centres; cream lines 0.08 m
  wide (baselines 0.12 m), boundary lines drawn inward from their
  coordinate; run-off to x = +-11 and y = -19.5. Far fence at y = -19.5,
  3 m posts and rails, dark-green windscreen to 2.2 m, chain-link above;
  side hedges at x = +-11.35, 1.15 m high on a stone plinth; a whitewashed
  terrace and balustrade behind (y = -24 to -37, top 1.4 m), Italian
  cypresses on both flanks outside the HUD columns, stone pines below the
  cliff edge with canopy tops below y = 62 between x = 60 and 406; umpire
  chair at x = 7.3, bench and towel box at the far fence (x = 6.1 to 9.1).
  The display values are ordered-dithered (8 x 8 Bayer) to RGB565 levels
  and stored as the 8-bit values whose top 5/6/5 bits are those levels, so
  the build's truncation to PSM_5650 reproduces the PNG.
- **Net.** Posts (0.08 m, dark green, a winder on the right post), a white
  tape 0.07 m deep over the cord, cord height 1.07 m at the posts to
  0.914 m at the centre (z = 0.914 + 0.156 (x / 6.4)^2), dark mesh with
  coverage 0.40 rising to 0.60 on a 0.09 m strand grid, dark binding along
  the bottom and the posts, white centre strap. The court scene stays in
  the render for light and shadow. The tape and strap carry an emission of
  0.25 so they read white with the sun behind the net.
- **Ball.** Visual diameter 0.26 m, optic-yellow felt (sheen, a 0.16
  emission for the fluorescent dye) and a white seam tube on the curve
  (a cos t + b cos 3t, a sin t - b sin 3t, 2 sqrt(ab) sin 2t), a = 0.64.
  Level k puts the centre at (0, y, 1.0) with y = 16.3991, 12.2081, 6.4454,
  -1.4128, -12.9381 (w = 10, 14, 19.5, 27, 38); spin frame s rotates the
  ball by 45 s degrees about the world x axis. No shadow in the frames.
  Frame index = 4 x level + spin.
- **Shadows.** Computed from the camera matrix, no render: each of 8 x 8
  sub-pixel rays is intersected with z = 0 and the darkness profile is
  evaluated at that ground point; RGB = 0, A = mean darkness. Ball: radial,
  0.55 x (1 - smoothstep(0.0675, 0.2175, r)) (half darkness at r = 0.14 m).
  Player: elliptic with semi-axes 0.45 m (x) and 0.33 m (y),
  0.45 x (1 - smoothstep(0.5, 1.35, rho)), rho the elliptic radius.
- **Particles.** Procedural (numpy): two clay-dust puffs of five gaussian
  blobs lit from the upper left, and a warm-white four-point glint.

### Rackets

A modern racket (0.686 m, head 0.33 x 0.25 m) at 1.8 x: oval head on an
open throat, shaft, grip, string bed. Material: translucent acrylic, alpha
0.62 facing the camera rising toward 0.95 at grazing angles (a brighter
rim), back faces transparent so a tube shows one layer, an emission term in
the tint; the string bed has coverage 0.18 plus 0.40 on a 0.045 m string
grid (about 0.35 on average). Near: cream-white with a cyan tint
(alpha 0.62 at the face). Far: salmon-pink (alpha 0.78, more emission) so
it separates from the clay at 10 px. No body is drawn.

The poses are defined in the player's frame (r to the player's right, f
toward the opponent, u up, metres from the ground point between the feet):
the near player faces -y with r = +x, the far player faces +y with r = -x
(forehand on the screen's left). Frame order, the same for every level:

| Frames | Clip | Contact |
|---|---|---|
| 0 | ready: grip 0.9 m high in front, head up toward the forehand side | |
| 1-6 | forehand: backswing, forward swing, approach, contact, follow-through, finish over the left shoulder | 4: head centre (0.8, 0.2, 1.0), face square to the net |
| 7-12 | backhand: frames 1-6 mirrored in r | 10: head centre (-0.8, 0.2, 1.0) |
| 13-18 | serve: trophy, racket drop, upward swing, contact, follow-through, finish low on the left | 16: head centre (0.3, 0.3, 2.6) |

With the racket at 1.8 x the contact frames keep the head centre at the
listed point; the hand is 0.794 m from it along the shaft (at the contact
of a forehand it is near the body's centre line). Frames 2, 3, 5, 8, 9, 11,
15 and 17 carry Cycles motion blur: the racket is keyed at 40 % of the way
toward the previous and next poses and rendered with a 1-frame shutter, so
the blur spans 20 % of each interval. The contact frames have no blur.

Levels: the player's ground point at (0, y, 0) with y = 14.2, 12.6, 10.6
(near, w = 12.3974, 13.9244, 15.8333) and y = -13.4, -11.4 (far,
w = 38.7393, 36.8305). Frame index = 19 x level + frame. The canvas is the
smallest power-of-two box holding every pose and its blur span at every
level with 2 px of margin; the pin is the projected ground point, the same
canvas pixel in all frames. The near pin (128, 146) lies 18 px below the
128 px canvas: the serve contact puts the head's top 143 px above the
ground point at the nearest level, and the lowest racket point of any pose
stays 21 px above it. Near: 6 x supersampling, 128 samples; far: 8 x, 128.

## Composite order

Court; then, sorted far to near by the camera depth of their ground points,
each object's shadow followed by its sprite, with the net a sprite at
(0, 0, 0) (w = 25.95): a ball beyond the net is drawn before the net. A
sprite at depth w uses the level whose depth is nearest in ratio and is
scaled by depth(level) / w about its pin; a shadow is scaled by its own
depth / w of its ground point. `preview.py` draws the net, seven balls
(two beyond the net), the player shadows, the near racket's frame 4 at
(1.5, 12.6), the far racket's frame 4 at (-1, -12.6) and a ball on each
contact point.
