// Geometry of the pinball table in screen pixels (466 × 466, x right, y
// down). The physics scene (scene.ts) and the Blender recipe (bake/
// pinball_kit.py, through bake/layout.ts → bake/layout.json) both read these
// numbers, so the colliders and the baked pictures line up. Left-side parts
// are listed once; the right side mirrors them about x = MIRROR_X.
import type { f64, i32 } from "@pocketjs/framework/solid/std";

export const SCREEN: f64 = 466.0;
/** x' = MIRROR_X − x maps a left-side part to its right-side twin. */
export const MIRROR_X: f64 = 450.0;

// ---- collision layers ------------------------------------------------------
/** The playfield. */
export const LAYER_PLAY: i32 = 1;
/** The wire ramp above it. */
export const LAYER_RAMP: i32 = 2;
/** The one-way gate at the top of the shooter lane. */
export const LAYER_GATE: i32 = 4;

// ---- ball -----------------------------------------------------------------------
export const BALL_R: f64 = 9.0;

// ---- outer walls --------------------------------------------------------------
/** Thickness radius of the steel guide rails. */
export const RAIL_R: f64 = 3.0;
export const LEFT_X: f64 = 66.0;
/** The shooter lane: inner wall (the playfield's right edge) and outer wall. */
export const LANE_INNER_X: f64 = 384.0;
export const LANE_OUTER_X: f64 = 414.0;
/** Top of the lane's inner wall; above it the ball leaves along the arch. */
export const LANE_TOP_Y: f64 = 168.0;
/** The top arch: half an ellipse from (LEFT_X, ARCH_CY) to (LANE_OUTER_X, ARCH_CY). */
export const ARCH_CX: f64 = 240.0;
export const ARCH_CY: f64 = 190.0;
export const ARCH_RX: f64 = 174.0;
export const ARCH_RY: f64 = 150.0;
/** The bottom funnel: from the left wall at FUNNEL_Y to the drain gap. */
export const FUNNEL_Y: f64 = 404.0;
export const DRAIN_X0: f64 = 208.0;
export const DRAIN_Y: f64 = 458.0;
/** The drain zone under the apron, and the floor that holds a drained ball. */
export const DRAIN_ZONE_Y: f64 = 462.0;
export const FLOOR_Y: f64 = 478.0;
/** Top of the apron overlay. */
export const APRON_Y: f64 = 416.0;

// ---- flippers (left; the right one mirrors it) -----------------------------
export const FLIP_X: f64 = 165.0;
export const FLIP_Y: f64 = 400.0;
export const FLIP_LEN: f64 = 46.0;
/** Half thickness of the flipper's capsule. */
export const FLIP_R: f64 = 6.5;
/** Angles of the left flipper, degrees (0 points right, positive turns down). */
export const FLIP_REST: f64 = 26.0;
export const FLIP_ACTIVE: f64 = -24.0;
/** Frames baked over the stroke. */
export const FLIP_FRAMES: i32 = 11;

// ---- guides: outlane/inlane separator and inlane guide (left) --------------
export const GUIDE: f64[] = [92.0, 296.0, 92.0, 368.0, 157.0, 396.0];
/** Thickness radius of the separator. */
export const GUIDE_R: f64 = 2.5;

// ---- the deflector where the arch meets the left wall: a rubber band that
// turns a ball coming round the arch back onto the playfield ----------------
export const DEFLECTOR: f64[] = [68.0, 168.0, 108.0, 200.0];
export const DEFLECTOR_R: f64 = 3.0;

// ---- slingshots (left): body triangle; the kicking face is points 0 → 2 ---
export const SLING: f64[] = [118.0, 300.0, 118.0, 348.0, 148.0, 366.0];
export const SLING_R: f64 = 3.0;

// ---- pop bumpers ------------------------------------------------------------------
export const BUMPERS: f64[] = [198.0, 140.0, 282.0, 140.0, 240.0, 190.0];
export const BUMPER_R: f64 = 15.0;

// ---- stand-up targets on the right wall, and their lamps ------------------
export const TARGET_X: f64 = 373.0;
export const TARGET_YS: f64[] = [204.0, 230.0, 256.0];
export const TARGET_HW: f64 = 3.0;
export const TARGET_HH: f64 = 10.0;
export const TARGET_LAMP_X: f64 = 350.0;

// ---- the saucer (kick-out hole) ---------------------------------------------
export const SAUCER_X: f64 = 166.0;
export const SAUCER_Y: f64 = 254.0;
export const SAUCER_R: f64 = 11.0;

// ---- the ramp: centre line from the mouth to the exit, rails at ±RAMP_HALF ----
export const RAMP: f64[] = [
  124.0, 238.0, 108.0, 200.0, 102.0, 160.0, 110.0, 122.0, 132.0, 92.0, 166.0, 72.0,
  208.0, 62.0, 252.0, 62.0, 294.0, 72.0, 326.0, 92.0, 346.0, 118.0, 354.0, 146.0,
];
export const RAMP_HALF: f64 = 13.0;
export const RAMP_RAIL_R: f64 = 2.0;
/** Centre-line points whose rails also stand on the playfield (the mouth). */
export const RAMP_MOUTH_POINTS: i32 = 2;
/** Height of the ramp at its top, px (for the bake). */
export const RAMP_HEIGHT: f64 = 24.0;

// ---- plunger ----------------------------------------------------------------------
export const PLUNGER_X: f64 = 399.0;
/** Centre of the plunger tip at rest. */
export const PLUNGER_Y: f64 = 434.0;
export const PLUNGER_HW: f64 = 10.0;
export const PLUNGER_HH: f64 = 4.0;
export const PLUNGER_PULL: f64 = 22.0;

// ---- lamps (centres) ------------------------------------------------------------
/** Score display window centre and digit pitch. */
export const DISPLAY_X: f64 = 225.0;
export const DISPLAY_Y: f64 = 300.0;
export const DIGITS: i32 = 7;
export const DIGIT_STEP: f64 = 15.0;
/** Multiplier inserts ×2, ×3, ×5. */
export const MULT_LAMPS: f64[] = [197.0, 344.0, 225.0, 337.0, 253.0, 344.0];
export const SHOOT_AGAIN_X: f64 = 225.0;
export const SHOOT_AGAIN_Y: f64 = 374.0;
export const RAMP_LAMP_X: f64 = 142.0;
export const RAMP_LAMP_Y: f64 = 272.0;
/** Slingshot lamp centres (left; the right mirrors). */
export const SLING_LAMP_X: f64 = 128.0;
export const SLING_LAMP_Y: f64 = 338.0;
