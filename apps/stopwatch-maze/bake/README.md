# Maze kit bake

Regenerate the kit (from the repository root; about 90 s on an M3 Max with
Metal):

```sh
bun apps/stopwatch-maze/bake/albedo.ts && /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python apps/stopwatch-maze/bake/maze_kit.py && bun third_party/pocketjs/tools/diorama/pack.ts apps/stopwatch-maze/kit/kit.json --quantize
```

- `albedo.ts` writes `kit/ball_albedo.png`, the ball's surface cube map.
- `maze_kit.py` renders every other PNG of `kit/` with Blender Cycles
  (procedural geometry and materials, `third_party/pocketjs/tools/diorama/blender/diorama_bake.py`)
  and writes `kit/kit.json` and `kit/camera.json`. `-- --only tray,walls,...`
  renders some steps (`tray`, `walls`, `hole`, `goal`, `start`, `gems`,
  `ball`, `ballspec`, `glass`, `sparks`) and keeps the other manifest
  entries; `-- --fast` renders with 1/8 of the samples and half the
  supersampling for previews. It never deletes files.
- `pack.ts` checks the images and writes `images.json`, the normalised
  `kit/kit.json` and `kit/kit.ts`. Format reference:
  `third_party/pocketjs/tools/diorama/README.md`.

## Space and light

Kit space is screen space: 1 unit = 1 px, x right, y down, z up toward the
viewer, floor at z = 0. Every piece is rendered by a straight top-down
orthographic camera under one light rig:

| Light | Direction (toward the light) | Strength | Colour | Other |
|---|---|---|---|---|
| Key sun | normalize(-0.5, -0.5, 0.71) | 0.78 | (1.0, 0.9, 0.76) | 5 degree disc, casts shadows |
| Fill sun | normalize(0.55, 0.45, 0.70) | 0.10 | (0.70, 0.83, 1.0) | 30 degree disc, no shadows |
| Sky | zenith 1, horizon 0.5, ground 0.2 | 0.42 | (1.0, 0.97, 0.92) | |

Strength S gives a white diffuse surface facing the light the linear value
S. A white floor receives about 0.97. View transform: Standard (sRGB curve).

Board geometry: 8 x 8 cells of 46 px from the grid vertex (49, 63); walls
10 px thick and 12 px high on the grid lines; brass posts of radius 7 and
height 14 at the vertices; ball radius 13; hole opening radius 17; goal cup
radius 18. The frame's inner edge is (41, 55)-(425, 439), its top 16 px high.

## Pieces

The anchor is the canvas point drawn at the piece's position.

| Piece | Canvas | Anchor | Position | Role, psm |
|---|---|---|---|---|
| `tray.png` | 512 x 512 | (0, 0) | screen origin; the screen is the top-left 466 x 466 | base, 0 |
| `wall_h_top.png` | 64 x 16 | (32, 8) | wall centre (midpoint between two posts) | over, 3 |
| `wall_h_shadow.png` | 64 x 64 | (32, 24) | wall centre | shadow, 3 |
| `wall_v_top.png` | 16 x 64 | (8, 32) | wall centre | over, 3 |
| `wall_v_shadow.png` | 64 x 64 | (24, 32) | wall centre | shadow, 3 |
| `post_top.png` | 16 x 16 | (8, 8) | grid vertex | over, 3 |
| `post_shadow.png` | 64 x 64 | (24, 24) | grid vertex | shadow, 3 |
| `hole.png`, `hole_rim.png` | 64 x 64 | (32, 32) | hole centre | over, 3 |
| `goal.png` | 64 x 64 | (32, 32) | goal centre | over, 3 |
| `start.png` | 64 x 64 | (32, 32) | start centre | over, 3 |
| `gem_00.png` .. `gem_15.png` | 32 x 32 | (16, 16) | gem centre | frames, 3 |
| `ball_normal.png`, `ball_diffuse.png`, `ball_spec.png` | 32 x 32 | (16, 16) | ball centre (sphere centre at the pixel corner (16, 16)) | lut, 3 |
| `ball_shadow.png` | 64 x 64 | (32, 32) | the ball's ground point | shadow, 3 |
| `ball_albedo.png` | 128 x 64 | (0, 0) | written by `albedo.ts` | lut, 3 |
| `glass.png` | 512 x 512 | (0, 0) | screen origin | overlay, 5 |
| `spark_gold.png`, `spark_white.png`, `spark_teal.png` | 16 x 16 | (8, 8) | particle centre | particle, 3 |

Composite order: tray; floor pieces (start, goal, holes); every shadow
(`floor *= 1 - A`); wall tops; post tops; gems; ball shadow; ball; glass.

- **Tray.** Maple floor inside the frame's inner edge, the frame's cast
  shadow and occlusion baked on it; a mitred walnut frame whose outer edge
  is the 466 px square with 100 px corner radius (black outside); brass
  corner guards over the inner lip; the bands above and below the
  playfield and the notch (80 x 30 px at the top centre) are plain walnut.
- **Wall shadows.** Each segment carries the shadow of a 7-cell straight run
  with weight w(t) = S(t + 23) - S(t - 23) along the wall, S a smoothstep
  over +-8 px; darkness = 1 - (1 - d)^w. Neighbouring segments of a run
  multiply back to the run's shadow without seams; at a run's end the
  shadow fades over 16 px around the end post. Wall and post shadows include
  a contact occlusion term (0.35 x (1 - AO), rays of 7 px).
- **Holes.** `hole.png` is the recess: a maple lip rounding into a cone
  (radius 17 at depth 2.6 to radius 11 at depth 17) and a black shaft; the
  lower-right side of the cone is lit. Alpha fades from radius 19.2 to 22.
  `hole_rim.png` is the same render with alpha from radius 15.6 outward:
  the lip ring to draw over a ball that sinks into the hole.
- **Start.** A light/dark overlay of an engraved ring (radius 14 to 16.8)
  and a centre dimple, from the ratio of the engraved and the flat floor
  renders: black with alpha where the engraving darkens the floor, warm
  white with alpha where it brightens it. The tray's grain shows through.
- **Gems.** An octagonal step-cut emerald (girdle radius 10.5) turning about
  the vertical axis; its facets repeat every 45 degrees, so frame i shows
  the angle 45 x i / 16 degrees. Camera-invisible emitter cards on the key
  and fill directions light the facets.
- **Glass.** A reflection of a soft window band across the playfield and of
  the glass edge bevel: colour (0.93, 0.97, 1.0), alpha 0 to 44/255 (band
  crest 28/255).

## Ball LUT encodings

The ball is a sphere of radius 13 standing on the maple floor; the floor
shadows, occludes and lights it but is not in the images. A = antialiased
coverage in all three. No colour management on write.

| Image | RGB |
|---|---|
| `ball_normal.png` | n x 0.5 + 0.5, n = unit camera-space normal, x right, y down, z toward the viewer |
| `ball_diffuse.png` | diffuse irradiance for white albedo, linear, value / 2 (255 means 2.0) |
| `ball_spec.png` | clear-coat specular light in sRGB display values, to add to the shaded ball: the key highlight (peak 255 at pixel (12, 12), about 3 px across), the fill highlight near (19, 19) (about 57) and the sky and floor reflection, scaled by 0.18 and soft-capped at 45 (linear 0.026) |
