// The court as a diorama, built once per match: the physics world in metres
// (the ball, the two players, the net, the landing zones), the layers drawn
// through the baked camera (the court picture, the net, the ball and its
// shadow, the two rackets and their ground shadows), the two strikers,
// particles and the feedback rules. Everything here is tape data for the
// native engine (@pocketjs/framework/diorama); nothing runs per frame.
import { f64, len, push, clear, type i32 } from "@pocketjs/framework/solid/std";
import * as dio from "@pocketjs/framework/diorama";
import {
  EVENT_BOUNCE,
  EVENT_GRAZE,
  EVENT_HIT,
  EVENT_STRIKE,
  KEY_ALPHA_CURVE,
  KEY_ANGLE,
  KEY_ASLEEP,
  KEY_BOUNCE_SPEED,
  KEY_DRAG,
  KEY_GRAVITY_SCALE,
  KEY_GRAVITY_Y,
  KEY_HIT_SPEED,
  KEY_LAYER,
  KEY_LIFE_MAX,
  KEY_LIFE_MIN,
  KEY_LINEAR_DAMPING,
  KEY_MASK,
  KEY_MIN_OPACITY,
  KEY_RADIUS,
  KEY_SCALE_CURVE,
  KEY_SHAPE,
  KEY_SIZE_MAX,
  KEY_SIZE_MIN,
  KEY_SPEED_MAX,
  KEY_SPEED_MIN,
  KEY_WORLD,
  KEY_X,
  KEY_Y,
  KIND_BODY,
  SHAPE_CIRCLE,
} from "@pocketjs/framework/diorama/constants";
import * as kit from "./kit/kit";
import {
  AUTO_RANGE,
  BALL_DRAG,
  BALL_FRICTION,
  BALL_MAGNUS,
  BALL_RADIUS,
  BALL_RESTITUTION,
  BALL_ROLL_DAMPING,
  BALL_SPIN_DAMPING,
  BASELINE,
  BOUNCE_MAX,
  BOUNCE_MIN,
  CLIP_FPS,
  CUE_GAME,
  CUE_LOST,
  CUE_WON,
  FAR_MAX_X,
  FAR_MAX_Y,
  FAR_MIN_X,
  FAR_MIN_Y,
  FAR_Y,
  GRAVITY,
  HAND_HEIGHT,
  LINE_SLACK,
  NEAR_ACCEL,
  NEAR_MAX_X,
  NEAR_MAX_Y,
  NEAR_MIN_X,
  NEAR_MIN_Y,
  NEAR_SPEED,
  NEAR_Y,
  NET_CORD_KEEP,
  NET_HALF_WIDTH,
  NET_THICKNESS,
  NET_TOP,
  REACH_RADIUS,
  REACH_X,
  REACH_Z,
  SERVE_FPS,
  SERVE_REACH_X,
  SERVE_REACH_Z,
  SERVICE_LINE,
  SINGLES,
  STRIKE_MAX,
  STRIKE_MIN,
  SWEET,
  TILT_ACROSS,
  TILT_ALONG,
  TILT_DEADZONE,
  TILT_MAX,
  TILT_SMOOTHING,
  WINDOW,
} from "./tuning";

/** Draw order of the depth-sorted band (net, ball, rackets and shadows sort
 *  inside it by ground depth) and of the layers around it. */
const Z_COURT: f64 = 0.0;
const Z_SORTED: f64 = 100.0;
const Z_PARTICLES: f64 = 120.0;
/** Racket clips: ready, forehand, backhand, serve (frames within a level). */
const CLIP_READY: i32 = 0;
export const CLIP_FORE: i32 = 1;
export const CLIP_BACK: i32 = 2;
export const CLIP_SERVE: i32 = 3;
/** Collision layers: the ball meets the net; the players meet nothing. */
const LAYER_BALL: f64 = 1.0;
const LAYER_PLAYER: f64 = 2.0;

export let owned: i32[] = [];
export let camera: i32 = 0;
export let world: i32 = 0;
export let fx: i32 = 0;
export let ball: i32 = 0;
export let near: i32 = 0;
export let far: i32 = 0;
export let net: i32 = 0;
export let nearStriker: i32 = 0;
export let farStriker: i32 = 0;
export let nearRacket: i32 = 0;
export let farRacket: i32 = 0;
export let ballActor: i32 = 0;
export let dust: i32 = 0;
export let sparks: i32 = 0;
export let rules: i32 = 0;
/** Landing zones: the halves (priority 1) and the service boxes (2). The
 *  deuce box of a side is on that player's right. */
export let nearHalf: i32 = 0;
export let farHalf: i32 = 0;
export let nearDeuce: i32 = 0;
export let nearAd: i32 = 0;
export let farDeuce: i32 = 0;
export let farAd: i32 = 0;

function own(id: i32): i32 {
  push(owned, id);
  return id;
}

/** A box landing zone grown by the ball's radius (a ball on the line is in). */
function landingZone(x0: f64, x1: f64, y0: f64, y1: f64, priority: f64): i32 {
  const id = own(dio.area(world, (x0 + x1) * 0.5, (y0 + y1) * 0.5, (x1 - x0) * 0.5 + LINE_SLACK, (y1 - y0) * 0.5 + LINE_SLACK));
  dio.landing(priority);
  return id;
}

/** A player: a seeking body that meets nothing. */
function player(x: f64, y: f64, speed: f64, accel: f64): i32 {
  const id = own(dio.create(dio.newId(), KIND_BODY));
  dio.key(KEY_WORLD, f64(world));
  dio.key(KEY_SHAPE, f64(SHAPE_CIRCLE));
  dio.key(KEY_RADIUS, 0.3);
  dio.key(KEY_X, x);
  dio.key(KEY_Y, y);
  dio.key(KEY_GRAVITY_SCALE, 0.0);
  dio.key(KEY_LINEAR_DAMPING, 0.0);
  dio.key(KEY_LAYER, LAYER_PLAYER);
  dio.key(KEY_MASK, 0.0);
  dio.seeker(speed, accel);
  return id;
}

/** A racket actor over `body`: frames grouped by size level, the four clips,
 *  a ground shadow. */
function racket(body: i32, frames: string[], depths: f64[], pinX: f64, pinY: f64): i32 {
  const id = own(dio.actor(body, Z_SORTED));
  for (let f: i32 = 0; f < len(frames); f++) {
    dio.frame(dio.image(frames[f]));
  }
  dio.project(camera, 0.0, pinX, pinY);
  for (let l: i32 = 0; l < len(depths); l++) {
    dio.depth(depths[l]);
  }
  dio.depthSort();
  dio.clip(0, 1, 1.0, true, CLIP_READY);
  dio.clip(1, 6, CLIP_FPS, false, CLIP_READY);
  dio.clip(7, 6, CLIP_FPS, false, CLIP_READY);
  dio.clip(13, 6, SERVE_FPS, false, CLIP_READY);
  dio.shadow(dio.image(kit.PLAYER_SHADOW_IMAGE), 0.0, 0.0, 0.55);
  dio.shadowHeight(kit.PLAYER_SHADOW_DEPTH[0], 0.0, 0.0);
  return id;
}

/** A pool of projected particles in the screen-space effects world. Its
 *  nodes stay in the draw list (opacity at least 1/256, upright, constant
 *  scale), so a burst repaints the particles' boxes, not the screen. */
function pool(count: i32, z: f64, a: string, b: string): i32 {
  const id = own(dio.particles(fx, count, z));
  dio.particleImage(dio.image(a));
  dio.particleImage(dio.image(b));
  dio.project(camera, 0.0, 0.0, 0.0);
  dio.depth(kit.BALL_DEPTH[2]);
  dio.key(KEY_MIN_OPACITY, 1.0 / 256.0);
  dio.key(KEY_ANGLE, 0.0);
  dio.key(KEY_SCALE_CURVE, 0.0);
  return id;
}

/** Destroy the previous match's objects. */
export function clearScene(): void {
  for (let i: i32 = 0; i < len(owned); i++) {
    dio.destroy(owned[i]);
  }
  clear(owned);
}

/** Build the court; the opponent runs at `aiSpeed` m/s, accelerating at
 *  `aiAccel`. The ball rests parked; tilt drives the near stance. In a
 *  `demo` the near racket swings by itself too. */
export function build(aiSpeed: f64, aiAccel: f64, demo: boolean): void {
  clearScene();
  camera = own(dio.camera(kit.KIT_CAMERA_VIEW_PROJECTION, 466.0, 466.0));

  // ---- physics, in metres ----
  world = own(dio.world(0.0, 0.0, 2, 0.12));
  dio.tiltGravity(1.0, TILT_DEADZONE, TILT_SMOOTHING, TILT_MAX);
  dio.gravityZ(GRAVITY);
  nearHalf = landingZone(-SINGLES, SINGLES, 0.0, BASELINE, 1.0);
  farHalf = landingZone(-SINGLES, SINGLES, -BASELINE, 0.0, 1.0);
  nearDeuce = landingZone(0.0, SINGLES, 0.0, SERVICE_LINE, 2.0);
  nearAd = landingZone(-SINGLES, 0.0, 0.0, SERVICE_LINE, 2.0);
  farDeuce = landingZone(-SINGLES, 0.0, -SERVICE_LINE, 0.0, 2.0);
  farAd = landingZone(0.0, SINGLES, -SERVICE_LINE, 0.0, 2.0);
  net = own(dio.wall(world, 0.0, 0.0, NET_HALF_WIDTH, NET_THICKNESS));
  dio.top(NET_TOP, NET_CORD_KEEP);
  dio.material(0.05, 0.3);
  dio.key(KEY_LAYER, LAYER_BALL);

  ball = own(dio.ball(world, 0.0, NEAR_Y, BALL_RADIUS));
  dio.ballistic(HAND_HEIGHT, BALL_RESTITUTION, BALL_FRICTION);
  dio.spin(BALL_MAGNUS, BALL_SPIN_DAMPING, BALL_ROLL_DAMPING);
  dio.damping(BALL_DRAG);
  dio.material(0.1, 0.3);
  dio.key(KEY_HIT_SPEED, 1.0);
  dio.key(KEY_BOUNCE_SPEED, 0.3);
  dio.key(KEY_GRAVITY_SCALE, 0.0);
  dio.key(KEY_LAYER, LAYER_BALL);
  dio.key(KEY_MASK, LAYER_BALL);
  dio.key(KEY_ASLEEP, 1.0);

  near = player(0.0, NEAR_Y, NEAR_SPEED, NEAR_ACCEL);
  dio.seekTilt(TILT_ACROSS, TILT_ALONG, NEAR_MIN_X, NEAR_MAX_X, NEAR_MIN_Y, NEAR_MAX_Y);
  far = player(0.0, FAR_Y, aiSpeed, aiAccel);
  dio.seekTilt(0.0, 0.0, FAR_MIN_X, FAR_MAX_X, FAR_MIN_Y, FAR_MAX_Y);

  // ---- layers ----
  own(dio.sprite(dio.image(kit.COURT_IMAGE), 256.0, 256.0, Z_COURT));
  own(dio.sprite(dio.image(kit.NET_IMAGE), 0.0, 0.0, Z_SORTED));
  dio.project(camera, 0.0, f64(kit.NET_ANCHOR[0]), f64(kit.NET_ANCHOR[1]));
  dio.depth(kit.NET_DEPTH[0]);
  dio.depthSort();

  ballActor = own(dio.actor(ball, Z_SORTED));
  for (let f: i32 = 0; f < len(kit.BALL_FRAMES); f++) {
    dio.frame(dio.image(kit.BALL_FRAMES[f]));
  }
  // The seam frames repeat every 180°; they turn with the topspin.
  dio.angleFrames(180.0);
  dio.project(camera, 0.0, f64(kit.BALL_ANCHOR[0]), f64(kit.BALL_ANCHOR[1]));
  for (let l: i32 = 0; l < len(kit.BALL_DEPTH); l++) {
    dio.depth(kit.BALL_DEPTH[l]);
  }
  dio.depthSort();
  dio.shadow(dio.image(kit.BALL_SHADOW_IMAGE), 0.0, 0.0, 0.8);
  dio.shadowHeight(kit.BALL_SHADOW_DEPTH[0], 0.3, 0.22);

  nearRacket = racket(near, kit.RACKET_NEAR_FRAMES, kit.RACKET_NEAR_DEPTH, f64(kit.RACKET_NEAR_ANCHOR[0]), f64(kit.RACKET_NEAR_ANCHOR[1]));
  farRacket = racket(far, kit.RACKET_FAR_FRAMES, kit.RACKET_FAR_DEPTH, f64(kit.RACKET_FAR_ANCHOR[0]), f64(kit.RACKET_FAR_ANCHOR[1]));

  // ---- strikers: the near one swings on swipes, the far one by itself ----
  nearStriker = own(dio.striker(near, ball, nearRacket));
  dio.reach(REACH_X, 0.0, REACH_Z, REACH_RADIUS, SERVE_REACH_X, SERVE_REACH_Z);
  dio.facing(1.0, -1.0, WINDOW, SWEET);
  dio.swingClips(CLIP_FORE, CLIP_BACK, CLIP_SERVE);
  if (demo) {
    dio.autoSwing(AUTO_RANGE);
  }
  farStriker = own(dio.striker(far, ball, farRacket));
  dio.reach(REACH_X, 0.0, REACH_Z, REACH_RADIUS, SERVE_REACH_X, SERVE_REACH_Z);
  dio.facing(-1.0, 1.0, WINDOW, SWEET);
  dio.swingClips(CLIP_FORE, CLIP_BACK, CLIP_SERVE);
  dio.autoSwing(AUTO_RANGE);

  // ---- particles: screen-space px, burst where the camera shows an event.
  // A burst stays within about 20 px of its point, so its particles' boxes
  // touch and the damage tracker repaints them as one region.
  fx = own(dio.world(0.0, 0.0, 1, 0.0));
  dust = pool(8, Z_PARTICLES, kit.DUST_A_IMAGE, kit.DUST_B_IMAGE);
  dio.key(KEY_LIFE_MIN, 0.3);
  dio.key(KEY_LIFE_MAX, 0.5);
  dio.key(KEY_SPEED_MIN, 8.0);
  dio.key(KEY_SPEED_MAX, 26.0);
  dio.key(KEY_SIZE_MIN, 0.6);
  dio.key(KEY_SIZE_MAX, 1.2);
  dio.key(KEY_DRAG, 3.0);
  // Puffs rise, which keeps those of a bounce at the bottom edge on screen.
  dio.key(KEY_GRAVITY_Y, -60.0);
  dio.key(KEY_ALPHA_CURVE, 1.0);
  sparks = pool(8, Z_PARTICLES, kit.SPARK_IMAGE, kit.SPARK_IMAGE);
  dio.key(KEY_LIFE_MIN, 0.2);
  dio.key(KEY_LIFE_MAX, 0.35);
  dio.key(KEY_SPEED_MIN, 20.0);
  dio.key(KEY_SPEED_MAX, 55.0);
  dio.key(KEY_SIZE_MIN, 0.5);
  dio.key(KEY_SIZE_MAX, 1.1);
  dio.key(KEY_DRAG, 2.5);
  dio.key(KEY_ALPHA_CURVE, 1.0);

  // ---- feedback: no stage shake (it would repaint the whole screen) ----
  rules = own(dio.feedback());
  // The player's strike: a click that rises with the ball's speed.
  dio.rule(EVENT_STRIKE, nearStriker, STRIKE_MIN, STRIKE_MAX);
  dio.vibrate(16.0, 34.0, 45.0, 90.0);
  dio.tone(74.0, 81.0, 0.035);
  dio.burst(sparks, 5.0);
  // The opponent's strike: softer.
  dio.rule(EVENT_STRIKE, farStriker, STRIKE_MIN, STRIKE_MAX);
  dio.vibrate(6.0, 10.0, 20.0, 35.0);
  dio.tone(67.0, 72.0, 0.03);
  dio.burst(sparks, 3.0);
  // A bounce: a dull tick and clay dust.
  dio.rule(EVENT_BOUNCE, ball, BOUNCE_MIN, BOUNCE_MAX);
  dio.tone(52.0, 57.0, 0.02);
  dio.burst(dust, 6.0);
  dio.cooldown(0.08);
  // The tape: a high ping and a pulse.
  dio.rule(EVENT_GRAZE, ball, 0.0, 20.0);
  dio.vibrate(30.0, 30.0, 60.0, 60.0);
  dio.tone(90.0, 90.0, 0.05);
  dio.burst(sparks, 4.0);
  // Into the net.
  dio.rule(EVENT_HIT, ball, 1.0, 20.0);
  dio.vibrate(40.0, 60.0, 60.0, 90.0);
  dio.tone(43.0, 43.0, 0.08);
  // Points and games (cues from app.ts).
  dio.rule(CUE_WON, 0, 0.0, 1.0);
  dio.vibrate(50.0, 50.0, 70.0, 70.0);
  dio.tone(84.0, 84.0, 0.09);
  dio.burst(sparks, 6.0);
  dio.rule(CUE_LOST, 0, 0.0, 1.0);
  dio.vibrate(90.0, 90.0, 100.0, 100.0);
  dio.tone(50.0, 50.0, 0.16);
  dio.rule(CUE_GAME, 0, 0.0, 1.0);
  dio.vibrate(60.0, 60.0, 90.0, 90.0);
  dio.tone(88.0, 88.0, 0.1);
  dio.burst(sparks, 8.0);
}

/** Put a player at (x, y) at rest, waiting there. */
export function place(body: i32, x: f64, y: f64): void {
  dio.teleport(body, x, y);
  dio.seek(body, x, y);
}

/** The ball in a hand at (x, y), parked. */
export function hold(x: f64, y: f64): void {
  dio.teleport(ball, x, y);
  dio.loft(ball, HAND_HEIGHT, 0.0, 0.0);
  dio.park(ball);
}
