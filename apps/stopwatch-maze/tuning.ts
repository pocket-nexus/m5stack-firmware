// Tuning table of the maze: board geometry (it must match the kit's bake,
// bake/maze_kit.py), physics and tilt response, feedback strengths.
import type { f64, i32 } from "@pocketjs/framework/solid/std";

// ---- board -------------------------------------------------------------------
/** Cells per side. */
export const GRID: i32 = 8;
/** Screen position of the grid's top-left vertex, px. */
export const GRID_X: f64 = 49.0;
export const GRID_Y: f64 = 63.0;
/** Cell side, px. */
export const CELL: f64 = 46.0;
/** Half the thickness of a wall bar. */
export const WALL_HALF: f64 = 5.0;
/** Collision radius of a post at a wall joint. */
export const POST_RADIUS: f64 = 7.0;
export const BALL_RADIUS: f64 = 13.0;
/** Opening radius of a hole: the sink pulls a ball whose centre is inside. */
export const HOLE_RADIUS: f64 = 17.0;
/** Radius of the goal zone the ball's centre must enter. */
export const GOAL_RADIUS: f64 = 12.0;

// ---- physics -------------------------------------------------------------------
/** px/s² of gravity per g of tilt. A rolling ball accelerates at 5/7 of g·sinθ;
 *  900 px/s² per g × 5/7 ≈ 640. */
export const TILT_GAIN: f64 = 640.0;
/** g of tilt ignored around level. */
export const TILT_DEADZONE: f64 = 0.03;
/** Low-pass rate of the accelerometer, 1/s. */
export const TILT_SMOOTHING: f64 = 14.0;
/** Most gravity, px/s². */
export const TILT_MAX: f64 = 1100.0;
/** Fastest ball, px/s. */
export const MAX_SPEED: f64 = 900.0;
/** px a ball may move in one substep (adds substeps when it rolls fast). */
export const MAX_TRAVEL: f64 = 5.0;
export const SUBSTEPS: i32 = 2;
export const BALL_RESTITUTION: f64 = 0.38;
export const BALL_FRICTION: f64 = 0.2;
/** Rolling loss, 1/s. */
export const BALL_DAMPING: f64 = 0.45;
/** Contact speed of a hit event, px/s. */
export const HIT_SPEED: f64 = 40.0;
/** Hole pull, px/s² toward its centre while the ball's centre is over it. */
export const HOLE_PULL: f64 = 2600.0;
/** The ball drops in once within this distance of the hole centre... */
export const CAPTURE_RADIUS: f64 = 7.0;
/** ...slower than this; faster, it can roll across. */
export const CAPTURE_SPEED: f64 = 330.0;

// ---- presentation ----------------------------------------------------------------
/** The fall into a hole: seconds, end scale, end brightness. */
export const FALL_SECONDS: f64 = 0.45;
export const FALL_SCALE: f64 = 0.55;
export const FALL_BRIGHTNESS: f64 = 0.22;
/** Ball shadow offset (light from the upper left) and opacity. */
export const SHADOW_X: f64 = 4.0;
export const SHADOW_Y: f64 = 5.0;
export const SHADOW_OPACITY: f64 = 0.75;
/** Seconds the cleared message stays before the next level. */
export const CLEARED_SECONDS: f64 = 2.6;

// ---- feedback ---------------------------------------------------------------------
/** Wall hits: speeds that scale the click and pulse, px/s. */
export const HIT_MIN: f64 = 45.0;
export const HIT_MAX: f64 = 520.0;
/** Sparkles at the goal: the pool and the burst. */
export const SPARKLES: i32 = 16;
