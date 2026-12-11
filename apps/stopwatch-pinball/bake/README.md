# Pinball kit bake

Regenerate the kit (from the repository root; about 110 s on an M3 Max with
Metal):

```sh
bun apps/stopwatch-pinball/bake/layout.ts && \
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python apps/stopwatch-pinball/bake/pinball_kit.py && \
bun third_party/pocketjs/tools/diorama/pack.ts apps/stopwatch-pinball/kit/kit.json --quantize && \
bun apps/stopwatch-pinball/bake/kit-images.ts
```

- `layout.ts` writes `bake/layout.json` from `../layout.ts`, the geometry the
  physics scene uses.
- `pinball_kit.py` renders every PNG of `kit/` with Blender Cycles
  (procedural geometry and materials, a numpy-painted playfield print,
  `third_party/pocketjs/tools/diorama/blender/diorama_bake.py`) and writes
  `kit/kit.json`, `kit/camera.json` and `kit/ramp_tiles.ts`.
  `-- --only table,ramp,...` renders some steps (`table`, `ramp`, `apron`,
  `flippers`, `plunger`, `ball`, `lamps`, `digits`, `sparks`) and keeps the
  other manifest entries; `-- --fast` renders with 1/8 of the samples and
  half the supersampling for previews. It never deletes files.
- `pack.ts` checks the images and writes `images.json`, the normalised
  `kit/kit.json` and `kit/kit.ts`.
- `kit-images.ts` writes `../KitImages.tsx`, the hidden image that names
  every kit picture.

## Space and light

Kit space is screen space: 1 unit = 1 px, x right, y down, z up toward the
viewer, the playfield at z = 0. Every piece is rendered by a straight
top-down orthographic camera under one light rig:

| Light | Direction (toward the light) | Strength | Colour |
|---|---|---|---|
| Key sun | normalize(-0.45, -0.55, 0.70) | 0.72 | (1.0, 0.93, 0.84), 6 degree disc, casts shadows |
| Fill sun | normalize(0.55, 0.40, 0.73) | 0.16 | (0.78, 0.85, 1.0), no shadows |
| Sky | zenith 1, horizon 0.55, ground 0.2 | 0.5 | (1.0, 0.97, 0.95) |

## Pieces

| Piece | Canvas | Anchor | Position | Role, psm |
|---|---|---|---|---|
| `table.png` | 512 × 512 | (0, 0) | screen origin | base, 0 |
| `ramp_<col>_<row>.png` (12) | 64 × 64 | (0, 0) | the corners in `ramp_tiles.ts` | overlay, 5 |
| `apron.png` | 512 × 64 | (0, 0) | (0, 416) | overlay, 5 |
| `flip_l_00..10.png`, `flip_r_00..10.png` | 128 × 64 | (24, 28), (104, 28) | the pivot | frames, 5 |
| `plunger.png` | 32 × 64 | (16, 6) | the tip centre | over, 5 |
| `ball_normal.png`, `ball_diffuse.png`, `ball_spec.png` | 32 × 32 | (16, 16) | the ball centre | lut, 3 |
| `ball_albedo.png` | 128 × 64 | (0, 0) | cube map | lut, 3 |
| `ball_shadow.png` | 32 × 32 | (16, 16) | the ball's ground point | shadow, 3 |
| `lamp_bumper.png`, `lamp_sling_l.png`, `lamp_sling_r.png`, `lamp_saucer.png` | 64 × 64 | centre | the part | over, 3 |
| `lamp_target.png`, `lamp_x2/x3/x5.png`, `lamp_again.png`, `lamp_ramp.png` | 32 × 32 | centre | the insert | over, 3 |
| `digit_0..9.png` | 16 × 32 | (8, 16) | digit centre | frames, 3 |
| `spark_pink/lemon/mint.png` | 16 × 16 | (8, 8) | particle centre | particle, 3 |

- **Table.** One opaque render of every static part: the printed playfield
  under a clear coat, the walnut cabinet around it, steel rails along the
  arch, the lane and the funnel, the separators and the deflector with their
  posts, slingshots (posts, pink rubber band, lilac plastic), pop bumpers
  (white base and body, pink cap), lemon stand-up targets, the steel saucer,
  the unlit inserts with their labels and the display bezel. The wire ramp
  and the apron are in the scene for shadows but invisible to the camera, so
  their shadows are in the plate. The cover glass's reflection (a soft band,
  at most 34/255 white) is mixed into the plate after the render.
- **Wire ramp.** Two bottom wires 6 px either side of the centre line, two
  side wires 7 px higher at ±13 px, U hoops at every centre-line point, a
  mint flap at the mouth and two posts; the ramp rises to 24 px over its
  first four points and drops to 8 px over its last three. It is rendered
  once on a 512 × 256 canvas and cut into 64 px tiles; empty tiles are
  dropped.
- **Flippers.** A tapered white bat (radius 6.5 at the pivot, 4.2 at the tip,
  46 px long) with a pink rubber edge and a steel cap, rendered at 11 angles
  over the stroke (26 to -24 degrees for the left flipper, mirrored for the
  right one, each rendered under the same light) with its cast shadow and
  contact occlusion under it.
- **Lamps.** The lit part (an emissive insert, the bumper cap or the
  slingshot plastic lit from below) over a soft halo of its colour. Drawn
  over the plate, the opacity crossfades between the unlit and the lit bake.
- **Ball.** The diffuse and normal lookups of a white sphere of radius 9 on
  the playfield; the specular lookup is the reflection, on a mirror sphere,
  of the two suns and two long lamp cards, without the room or the floor,
  which the runtime mirrors from the plate; the albedo is brushed steel with
  scratches.
- **Digits.** 5 × 7 amber dots at a 2.5 px pitch with a glow, drawn with
  numpy; the plate's display window has the same grid of unlit dots.
