// Tuning table of the tennis game. World units are metres: x right, y toward
// the near (camera) side, z up; the net lies along y = 0. Court geometry must
// match the bake (bake/tennis_kit.py); the rest is play feel.
import type { f64, i32 } from "@pocketjs/framework/solid/std";

// ---- court (ITF singles) ---------------------------------------------------------
export const BASELINE: f64 = 11.885;
export const SINGLES: f64 = 4.115;
export const SERVICE_LINE: f64 = 6.4;
/** Net height at the centre strap; the engine treats the net as level. */
export const NET_TOP: f64 = 0.914;
export const NET_HALF_WIDTH: f64 = 6.4;
/** Collision half thickness of the net: wider than the mesh so a ball at
 *  30 m/s meets it inside one substep. */
export const NET_THICKNESS: f64 = 0.12;
/** Share of the horizontal speed a ball keeps when it clips the tape. */
export const NET_CORD_KEEP: f64 = 0.55;
/** A ball touching a line is in: zones grow by the ball's radius. */
export const LINE_SLACK: f64 = 0.035;

// ---- ball -------------------------------------------------------------------------
export const BALL_RADIUS: f64 = 0.035;
export const GRAVITY: f64 = 9.81;
/** Clay: a slower, higher-friction bounce than a hard court. */
export const BALL_RESTITUTION: f64 = 0.72;
export const BALL_FRICTION: f64 = 0.55;
/** Air drag on every axis, 1/s. */
export const BALL_DRAG: f64 = 0.06;
/** Magnus dip per (rad/s of topspin × m/s). */
export const BALL_MAGNUS: f64 = 0.0005;
export const BALL_SPIN_DAMPING: f64 = 0.25;
/** Rolling loss on clay, 1/s. */
export const BALL_ROLL_DAMPING: f64 = 1.4;
/** Height of the ball in the server's hand, and the toss. */
export const HAND_HEIGHT: f64 = 1.0;
export const TOSS_SPEED: f64 = 5.8;

// ---- players ------------------------------------------------------------------------
/** Where the players wait: behind the baselines. */
export const NEAR_Y: f64 = 12.6;
export const FAR_Y: f64 = -12.6;
/** Serving stance across from the centre mark. */
export const SERVE_X: f64 = 1.1;
export const RECEIVE_X: f64 = 2.4;
/** The near player's run: speed, acceleration. */
export const NEAR_SPEED: f64 = 4.6;
export const NEAR_ACCEL: f64 = 15.0;
/** Metres the near player's stance moves per g of tilt (x across, y in and
 *  out), and where it can stand. */
export const TILT_ACROSS: f64 = 2.4;
export const TILT_ALONG: f64 = 1.6;
export const NEAR_MIN_X: f64 = -4.4;
export const NEAR_MAX_X: f64 = 4.4;
export const NEAR_MIN_Y: f64 = 9.0;
export const NEAR_MAX_Y: f64 = 14.6;
export const FAR_MIN_X: f64 = -4.8;
export const FAR_MAX_X: f64 = 4.8;
export const FAR_MIN_Y: f64 = -14.6;
export const FAR_MAX_Y: f64 = -9.5;
/** Tilt gravity: 1 unit per g (only the stance reads it), dead zone, smoothing. */
export const TILT_DEADZONE: f64 = 0.05;
export const TILT_SMOOTHING: f64 = 8.0;
export const TILT_MAX: f64 = 1.0;

// ---- strikes ------------------------------------------------------------------------
/** Forehand reach point beside the player, and its radius. */
export const REACH_X: f64 = 0.75;
export const REACH_Z: f64 = 1.0;
export const REACH_RADIUS: f64 = 0.75;
/** Serve contact above the head. */
export const SERVE_REACH_X: f64 = 0.3;
export const SERVE_REACH_Z: f64 = 2.65;
export const SERVE_RADIUS: f64 = 0.5;
/** A swing can strike for WINDOW seconds; the ideal contact comes SWEET
 *  seconds after the swipe (the racket clip's contact frame, 3/24 s). */
export const WINDOW: f64 = 0.32;
export const SWEET: f64 = 0.125;
/** Timing error (s) at which a stroke has lost all its quality. */
export const TIMING_SPAN: f64 = 0.18;
/** The opponent swings by itself within this distance of a reach point. */
export const AUTO_RANGE: f64 = 1.1;
/** Racket clip frames (per size level) and rates. */
export const CLIP_FPS: f64 = 24.0;
export const SERVE_FPS: f64 = 20.0;

// ---- shots ----------------------------------------------------------------------------
/** Flight time of a groundstroke from the softest to the hardest swipe, s. */
export const DRIVE_SLOW: f64 = 1.45;
export const DRIVE_FAST: f64 = 0.95;
/** A lob (downward swipe). */
export const LOB_TIME: f64 = 2.0;
/** Topspin of a drive, a lob (backspin), °/s. */
export const DRIVE_SPIN: f64 = 1800.0;
export const LOB_SPIN: f64 = -500.0;
/** A swipe slower than this share of SWIPE_FAST plays a drop shot: it lands
 *  DROP_DEPTH beyond the net (more with the swipe's speed) with backspin. */
export const DROP_POWER: f64 = 0.18;
export const DROP_DEPTH: f64 = 2.2;
export const DROP_TIME: f64 = 1.25;
export const DROP_SPIN: f64 = -900.0;
/** Depth of a drive from the softest to the hardest swipe (|y| of the target). */
export const DEPTH_SHORT: f64 = 6.2;
export const DEPTH_LONG: f64 = 10.4;
/** Across: the target's |x| at a full sideways swipe. */
export const AIM_ACROSS: f64 = 3.7;
/** Lowest clearance over the tape a shot is planned with, m. */
export const NET_MARGIN: f64 = 0.35;
/** Swipe: px before it counts, px/ms of a hard swipe. */
export const SWIPE_MIN: f64 = 26.0;
export const SWIPE_FAST: f64 = 1.6;
/** Largest aim error of the worst-timed stroke, m. */
export const MISS_ACROSS: f64 = 3.2;
export const MISS_DEPTH: f64 = 3.0;
/** Serve: flight time from the softest to the hardest swipe; aim. */
export const SERVE_SLOW: f64 = 1.05;
export const SERVE_FAST: f64 = 0.78;
export const SERVE_DEPTH: f64 = 5.3;
export const SERVE_SPIN: f64 = 900.0;
/** Height of the best serve contact; the serve quality falls over SERVE_SPAN. */
export const SERVE_BEST: f64 = 2.72;
export const SERVE_SPAN: f64 = 0.55;

// ---- match ------------------------------------------------------------------------------
/** Games that win the set. */
export const GAMES_TO_WIN: i32 = 3;
/** Seconds the call stays on screen after a point, and after a game. */
export const POINT_PAUSE: f64 = 1.5;
export const GAME_PAUSE: f64 = 2.2;
/** Seconds before the opponent tosses, and from its toss to its swing. */
export const AI_SERVE_DELAY: f64 = 1.1;
export const AI_TOSS_TO_SWING: f64 = 0.48;

// ---- feedback (native rules, scene.ts) -----------------------------------------------------
/** Ball speeds that scale the strike feedback, m/s. */
export const STRIKE_MIN: f64 = 4.0;
export const STRIKE_MAX: f64 = 30.0;
/** Impact speeds that scale the bounce feedback, m/s. */
export const BOUNCE_MIN: f64 = 1.0;
export const BOUNCE_MAX: f64 = 9.0;
/** Application cues (feedback rules of events 1000 and up). */
export const CUE_WON: i32 = 1001;
export const CUE_LOST: i32 = 1002;
export const CUE_GAME: i32 = 1003;

// ---- opponent ------------------------------------------------------------------------------
/** Difficulty levels: index 0 easy, 1 normal, 2 hard. */
export const LEVEL_NAMES: string[] = ["Easy", "Normal", "Hard"];
/** Seconds from the player's strike to the opponent's first step. */
export const AI_REACTION: f64[] = [0.42, 0.28, 0.16];
/** Run speed, m/s, and acceleration. */
export const AI_SPEED: f64[] = [4.0, 5.0, 6.0];
export const AI_ACCEL: f64[] = [12.0, 16.0, 22.0];
/** Spread of the opponent's aim, m (one standard step of the pseudo-random
 *  error), and the share of its shots that go out or into the net. */
export const AI_SPREAD: f64[] = [1.4, 0.9, 0.5];
export const AI_ERRORS: f64[] = [0.22, 0.14, 0.07];
/** How far from the lines it aims (|x| at most SINGLES − margin). */
export const AI_MARGIN: f64[] = [1.6, 0.9, 0.6];
/** Flight time of its drives, s. */
export const AI_PACE: f64[] = [1.5, 1.15, 1.0];
/** Share of first serves it puts in. */
export const AI_FIRST_SERVE: f64[] = [0.7, 0.75, 0.8];
