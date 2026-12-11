// Tuning table of the pinball table: physics, part strengths, rules and
// feedback. Geometry lives in layout.ts (shared with the bake).
import type { f64, i32 } from "@pocketjs/framework/solid/std";

// ---- input --------------------------------------------------------------------
/** Button bits of the runtime's input frame on the StopWatch
 *  (contracts/spec/spec.ts BTN.LTRIGGER and BTN.RTRIGGER, which
 *  programs/stopwatch/main/services.c reports for KEYA and KEYB). Drives
 *  read them natively before every tick. */
export const BUTTON_A: i32 = 0x0100;
export const BUTTON_B: i32 = 0x0200;
/** Both keys held this long with no ball on the playfield end the game and
 *  show the title. */
export const QUIT_HOLD_MS: f64 = 2000.0;

// ---- world --------------------------------------------------------------------------
/** The table's slope: gravity toward the bottom of the screen, px/s². */
export const GRAVITY: f64 = 640.0;
export const SUBSTEPS: i32 = 2;
/** px a body may move in one substep; a swinging flipper counts its tip. */
export const MAX_TRAVEL: f64 = 4.0;
export const MAX_SPEED: f64 = 2200.0;

// ---- ball ---------------------------------------------------------------------------
export const BALL_RESTITUTION: f64 = 0.8;
export const BALL_FRICTION: f64 = 0.12;
export const BALL_DAMPING: f64 = 0.06;
/** Contact speed of a hit event (wall clicks), px/s. */
export const BALL_HIT_SPEED: f64 = 140.0;

// ---- parts ----------------------------------------------------------------------------
/** Steel rails and walls: a dead bounce. */
export const RAIL_RESTITUTION: f64 = 0.35;
/** Rubber bands and posts. */
export const RUBBER_RESTITUTION: f64 = 0.72;
/** Flippers: deg/s up and back, rubber bounce. */
export const FLIP_SPEED: f64 = 1500.0;
export const FLIP_RETURN: f64 = 900.0;
export const FLIP_RESTITUTION: f64 = 0.38;
export const FLIP_FRICTION: f64 = 0.45;
/** Collision half-thickness of a flipper (the art tapers from 6.5 to 4.2). */
export const FLIP_HALF: f64 = 5.6;
/** Pop bumpers: kick px/s along the normal, least approach speed, cooldown. */
export const BUMPER_KICK: f64 = 470.0;
export const BUMPER_KICK_SPEED: f64 = 25.0;
export const BUMPER_COOLDOWN: f64 = 0.1;
export const BUMPER_RESTITUTION: f64 = 0.5;
/** Slingshot faces. */
export const SLING_KICK: f64 = 360.0;
export const SLING_KICK_SPEED: f64 = 90.0;
export const SLING_COOLDOWN: f64 = 0.15;
/** Stand-up targets: a small spring back. */
export const TARGET_KICK: f64 = 60.0;
export const TARGET_KICK_SPEED: f64 = 60.0;
export const TARGET_COOLDOWN: f64 = 0.3;
/** Plunger: pull px/s while KEYB is held, spring rate 1/s, fastest return px/s. */
export const PLUNGER_PULL_SPEED: f64 = 30.0;
export const PLUNGER_STIFFNESS: f64 = 62.0;
export const PLUNGER_MAX_SPEED: f64 = 1700.0;
/** Saucer: pull toward the cup, capture distance and speed, hold time and
 *  the kick-out velocity (toward the left flipper). */
export const SAUCER_PULL: f64 = 1500.0;
export const SAUCER_CAPTURE: f64 = 5.0;
export const SAUCER_SPEED: f64 = 300.0;
export const SAUCER_HOLD_MS: f64 = 1100.0;
export const SAUCER_KICK_X: f64 = 40.0;
export const SAUCER_KICK_Y: f64 = 300.0;
/** Nudges: px/s per g of jolt, jolt threshold g, cooldown s; TILT after
 *  TILT_NUDGES nudges within TILT_WINDOW_MS. */
export const NUDGE_GAIN: f64 = 280.0;
export const NUDGE_THRESHOLD: f64 = 0.5;
export const NUDGE_COOLDOWN: f64 = 0.35;
export const TILT_NUDGES: i32 = 3;
export const TILT_WINDOW_MS: f64 = 6000.0;

// ---- rules --------------------------------------------------------------------------
export const BALLS: i32 = 3;
export const SCORE_BUMPER: i32 = 100;
export const SCORE_SLING: i32 = 10;
export const SCORE_TARGET: i32 = 500;
export const SCORE_BANK: i32 = 5000;
export const SCORE_SAUCER: i32 = 2500;
export const SCORE_RAMP: i32 = 1000;
/** Ramps that light the saucer for an extra ball. */
export const RAMPS_FOR_EXTRA: i32 = 3;
/** Milliseconds between a drain and the next ball. */
export const DRAIN_MS: f64 = 1400.0;
/** Game over card before the title returns. */
export const OVER_MS: f64 = 5000.0;

// ---- presentation ---------------------------------------------------------------------
export const BALL_SHADOW_OPACITY: f64 = 0.7;
/** The mirror: share of the reflected playfield where the ball faces the
 *  viewer, and at its rim. */
export const BALL_REFLECTIVITY: f64 = 0.38;
export const BALL_REFLECT_EDGE: f64 = 0.95;
/** On the ramp the ball draws above it, 12 % larger, its shadow 2.2 times
 *  farther. */
export const RAMP_SCALE: f64 = 1.12;
export const RAMP_SHADOW: f64 = 2.2;
/** A flash's fade, s. */
export const LAMP_DECAY: f64 = 0.28;
/** Seconds per step of a changing score digit (it steps through the digits
 *  between, as a reel readout does). */
export const FLIP_TIME: f64 = 0.045;
