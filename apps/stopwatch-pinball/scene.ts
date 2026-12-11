// The table as a diorama: physics (rails, guides, slingshots, bumpers,
// targets, the saucer, the ramp, the gate, flippers, the plunger, the ball)
// and the layers (the baked table plate, lamps, the score counter, flipper
// and plunger frames, the mirror ball, the wire ramp and apron overlays,
// sparks) plus the feedback rules that play every hit natively. All
// of it is tape data for the native engine, sent once at boot; nothing here
// runs per frame. Geometry comes from layout.ts, strengths from tuning.ts.
import { cos, f64, idiv, len, push, sin, sqrt, type i32 } from "@pocketjs/framework/solid/std";
import * as dio from "@pocketjs/framework/diorama";
import {
  EVENT_DRIVE,
  EVENT_ENTER,
  EVENT_HIT,
  EVENT_KICK,
  EVENT_NUDGE,
  EVENT_RELEASE,
  EVENT_SINK,
  KEY_ALPHA_CURVE,
  KEY_DRAG,
  KEY_HIT_SPEED,
  KEY_LIFE_MAX,
  KEY_LIFE_MIN,
  KEY_MASK,
  KEY_MAX_SPEED,
  KEY_RESTITUTION,
  KEY_SCALE_CURVE,
  KEY_SIZE_MAX,
  KEY_SIZE_MIN,
  KEY_SPEED_MAX,
  KEY_SPEED_MIN,
  KEY_ANGLE,
  KEY_MIN_OPACITY,
  KEY_OFFSET_X,
  KEY_OFFSET_Y,
  KEY_GRAVITY_Y,
  STAMP_BASE,
  ALPHA_CURVE_FADE,
  SCALE_CURVE_CONSTANT,
} from "@pocketjs/framework/diorama/constants";
import {
  ARCH_CX,
  ARCH_CY,
  ARCH_RX,
  ARCH_RY,
  BALL_R,
  BUMPERS,
  BUMPER_R,
  DEFLECTOR,
  DEFLECTOR_R,
  DIGITS,
  DIGIT_STEP,
  DISPLAY_X,
  DISPLAY_Y,
  DRAIN_X0,
  DRAIN_Y,
  DRAIN_ZONE_Y,
  FLIP_ACTIVE,
  FLIP_LEN,
  FLIP_REST,
  FLIP_X,
  FLIP_Y,
  FLOOR_Y,
  FUNNEL_Y,
  GUIDE,
  GUIDE_R,
  LANE_INNER_X,
  LANE_OUTER_X,
  LANE_TOP_Y,
  LAYER_GATE,
  LAYER_PLAY,
  LAYER_RAMP,
  LEFT_X,
  MIRROR_X,
  MULT_LAMPS,
  PLUNGER_HH,
  PLUNGER_HW,
  PLUNGER_PULL,
  PLUNGER_X,
  PLUNGER_Y,
  RAIL_R,
  RAMP,
  RAMP_HALF,
  RAMP_LAMP_X,
  RAMP_LAMP_Y,
  RAMP_MOUTH_POINTS,
  RAMP_RAIL_R,
  SAUCER_R,
  SAUCER_X,
  SAUCER_Y,
  SHOOT_AGAIN_X,
  SHOOT_AGAIN_Y,
  SLING,
  SLING_LAMP_X,
  SLING_LAMP_Y,
  SLING_R,
  TARGET_HH,
  TARGET_HW,
  TARGET_LAMP_X,
  TARGET_X,
  TARGET_YS,
  APRON_Y,
} from "./layout";
import {
  BALL_DAMPING,
  BALL_FRICTION,
  BALL_HIT_SPEED,
  BALL_REFLECTIVITY,
  BALL_REFLECT_EDGE,
  BALL_RESTITUTION,
  BALL_SHADOW_OPACITY,
  BUMPER_COOLDOWN,
  BUMPER_KICK,
  BUMPER_KICK_SPEED,
  BUMPER_RESTITUTION,
  BUTTON_A,
  BUTTON_B,
  FLIP_FRICTION,
  FLIP_HALF,
  FLIP_RESTITUTION,
  FLIP_RETURN,
  FLIP_SPEED,
  FLIP_TIME,
  GRAVITY,
  LAMP_DECAY,
  MAX_SPEED,
  MAX_TRAVEL,
  NUDGE_COOLDOWN,
  NUDGE_GAIN,
  NUDGE_THRESHOLD,
  PLUNGER_MAX_SPEED,
  PLUNGER_PULL_SPEED,
  PLUNGER_STIFFNESS,
  RAIL_RESTITUTION,
  RAMP_SCALE,
  RAMP_SHADOW,
  RUBBER_RESTITUTION,
  SAUCER_CAPTURE,
  SAUCER_PULL,
  SAUCER_SPEED,
  SLING_COOLDOWN,
  SLING_KICK,
  SLING_KICK_SPEED,
  SUBSTEPS,
  TARGET_COOLDOWN,
  TARGET_KICK,
  TARGET_KICK_SPEED,
} from "./tuning";
import { RAMP_TILE_CORNERS, RAMP_TILE_IMAGES, RAMP_TILE_SIZE } from "./kit/ramp_tiles";

/** The flipper frames' canvas: 128 × 64 with the pivot at (24, 28) (left)
 *  or (104, 28) (right), drawn centred on the pivot plus this offset. */
const FLIP_OFFSET_X: f64 = 40.0;
const FLIP_OFFSET_Y: f64 = 4.0;
/** The plunger picture: 32 × 64, tip centre at (16, 6). */
const PLUNGER_OFFSET_Y: f64 = 26.0;

export let world: i32 = 0;
export let plate: i32 = 0;
export let ball: i32 = 0;
export let ballActor: i32 = 0;
export let flipperL: i32 = 0;
export let flipperR: i32 = 0;
export let plunger: i32 = 0;
export let saucer: i32 = 0;
export let drain: i32 = 0;
export let laneExit: i32 = 0;
export let rampMade: i32 = 0;
export let feedbackRules: i32 = 0;
export let sparks: i32 = 0;
export let score: i32 = 0;
/** Collider ids of the bumpers, the slingshot faces and the targets. */
export let bumpers: i32[] = [];
export let slings: i32[] = [];
export let targets: i32[] = [];
/** Lamp ids. */
export let bumperLamps: i32[] = [];
export let slingLamps: i32[] = [];
export let targetLamps: i32[] = [];
export let multLamps: i32[] = [];
export let againLamp: i32 = 0;
export let rampLamp: i32 = 0;
export let saucerLamp: i32 = 0;

/** Where a served ball rests on the plunger. */
export const SERVE_X: f64 = PLUNGER_X;
export const SERVE_Y: f64 = PLUNGER_Y - PLUNGER_HH - BALL_R - 0.5;

function mx(x: f64): f64 {
  return MIRROR_X - x;
}

/** A steel rail through the points of `flat` (x, y pairs). */
function rail(flat: f64[], radius: f64, restitution: f64): i32 {
  const id = dio.chain(world, radius, false);
  for (let i: i32 = 0; i + 1 < len(flat); i = i + 2) {
    dio.point(flat[i], flat[i + 1]);
  }
  dio.key(KEY_RESTITUTION, restitution);
  return id;
}

function mirrored(flat: f64[]): f64[] {
  const out: f64[] = [];
  for (let i: i32 = 0; i + 1 < len(flat); i = i + 2) {
    push(out, mx(flat[i]));
    push(out, flat[i + 1]);
  }
  return out;
}

/** `head`, then the arch from angle index `from` to `to` of `steps` (0 = left
 *  end), then `tail`, as a new array. The function builds and returns its own
 *  array: an AOT build copies an array argument, so pushing into a parameter
 *  would leave the caller's array empty there. */
function archChain(head: f64[], from: i32, to: i32, steps: i32, tail: f64[]): f64[] {
  const out: f64[] = [];
  for (let i: i32 = 0; i < len(head); i++) {
    push(out, head[i]);
  }
  for (let i: i32 = from; i <= to; i++) {
    const t = 3.141592653589793 * f64(i) / f64(steps);
    push(out, ARCH_CX - ARCH_RX * cos(t));
    push(out, ARCH_CY - ARCH_RY * sin(t));
  }
  for (let i: i32 = 0; i < len(tail); i++) {
    push(out, tail[i]);
  }
  return out;
}

/** The ramp centre line offset by `d` to its left, mitred (layout.ts RAMP). */
function rampSide(d: f64, count: i32): f64[] {
  const out: f64[] = [];
  const n = idiv(len(RAMP), 2);
  for (let i: i32 = 0; i < count; i++) {
    let nx: f64 = 0.0;
    let ny: f64 = 0.0;
    for (let j: i32 = i - 1; j <= i; j++) {
      if (j >= 0 && j < n - 1) {
        const dx = RAMP[j * 2 + 2] - RAMP[j * 2];
        const dy = RAMP[j * 2 + 3] - RAMP[j * 2 + 1];
        const l = sqrt(dx * dx + dy * dy);
        nx = nx + dy / l;
        ny = ny - dx / l;
      }
    }
    const l = sqrt(nx * nx + ny * ny);
    nx = nx / l;
    ny = ny / l;
    // The mitre: the offset grows where the line bends.
    const j = i < n - 1 ? i : i - 1;
    const dx = RAMP[j * 2 + 2] - RAMP[j * 2];
    const dy = RAMP[j * 2 + 3] - RAMP[j * 2 + 1];
    const seg = sqrt(dx * dx + dy * dy);
    const cos = (nx * dy - ny * dx) / seg;
    const k = 1.0 / (cos > 0.3 ? cos : 0.3);
    push(out, RAMP[i * 2] + nx * d * k);
    push(out, RAMP[i * 2 + 1] + ny * d * k);
  }
  return out;
}

function stampFull(id: i32, name: string): void {
  dio.stamp(id, dio.image(name), 0.0, 0.0, STAMP_BASE, 1.0);
}

function lampAt(name: string, x: f64, y: f64): i32 {
  return dio.lamp(dio.image(name), x, y, 5.0, LAMP_DECAY);
}

/** Build the whole table once; the ball waits asleep at the plunger. */
export function build(): void {
  // ---- world --------------------------------------------------------------
  world = dio.world(0.0, GRAVITY, SUBSTEPS, MAX_TRAVEL);
  dio.key(KEY_MAX_SPEED, MAX_SPEED);
  dio.nudges(NUDGE_GAIN, NUDGE_THRESHOLD, NUDGE_COOLDOWN);

  // ---- walls: the arch in two chains, the lane, the funnel, the floor -------
  const none: f64[] = [];
  rail(archChain([LEFT_X, FLOOR_Y + 4.0], 0, 24, 48, none), RAIL_R, RAIL_RESTITUTION);
  rail(archChain(none, 24, 48, 48, [LANE_OUTER_X, FLOOR_Y + 4.0]), RAIL_R, RAIL_RESTITUTION);
  rail([LANE_INNER_X, LANE_TOP_Y, LANE_INNER_X, FLOOR_Y + 4.0], 2.5, RAIL_RESTITUTION);
  rail([LEFT_X, FUNNEL_Y, DRAIN_X0, DRAIN_Y], 2.5, RAIL_RESTITUTION);
  rail([mx(LEFT_X), FUNNEL_Y, mx(DRAIN_X0), DRAIN_Y], 2.5, RAIL_RESTITUTION);
  rail([150.0, FLOOR_Y, 300.0, FLOOR_Y], 3.0, 0.1);
  // The one-way gate over the lane's mouth: only bodies whose mask has
  // LAYER_GATE meet it, and the lane exit zone gives the ball that bit.
  rail([LANE_INNER_X, LANE_TOP_Y, LANE_INNER_X, 100.0], 2.5, RAIL_RESTITUTION);
  dio.layers(LAYER_GATE, 0xffff);

  // ---- the deflector, guides and slingshots ------------------------------------
  rail(DEFLECTOR, DEFLECTOR_R, RUBBER_RESTITUTION);
  rail(GUIDE, GUIDE_R, RUBBER_RESTITUTION);
  rail(mirrored(GUIDE), GUIDE_R, RUBBER_RESTITUTION);
  // The passive sides of a slingshot (inlane side and bottom), then its face.
  rail([SLING[0], SLING[1], SLING[2], SLING[3], SLING[4], SLING[5]], SLING_R, RUBBER_RESTITUTION);
  rail(mirrored([SLING[0], SLING[1], SLING[2], SLING[3], SLING[4], SLING[5]]), SLING_R, RUBBER_RESTITUTION);
  bumpers = [];
  slings = [];
  targets = [];
  push(slings, rail([SLING[0], SLING[1], SLING[4], SLING[5]], SLING_R, RUBBER_RESTITUTION));
  dio.kicker(SLING_KICK, SLING_KICK_SPEED, SLING_COOLDOWN);
  push(slings, rail([mx(SLING[0]), SLING[1], mx(SLING[4]), SLING[5]], SLING_R, RUBBER_RESTITUTION));
  dio.kicker(SLING_KICK, SLING_KICK_SPEED, SLING_COOLDOWN);

  // ---- bumpers, targets, the saucer ----------------------------------------------
  for (let i: i32 = 0; i < 3; i++) {
    push(bumpers, dio.post(world, BUMPERS[i * 2], BUMPERS[i * 2 + 1], BUMPER_R));
    dio.key(KEY_RESTITUTION, BUMPER_RESTITUTION);
    dio.kicker(BUMPER_KICK, BUMPER_KICK_SPEED, BUMPER_COOLDOWN);
  }
  for (let i: i32 = 0; i < len(TARGET_YS); i++) {
    push(targets, dio.wall(world, TARGET_X, TARGET_YS[i], TARGET_HW, TARGET_HH));
    dio.key(KEY_RESTITUTION, 0.4);
    dio.kicker(TARGET_KICK, TARGET_KICK_SPEED, TARGET_COOLDOWN);
  }
  saucer = dio.sink(world, SAUCER_X, SAUCER_Y, SAUCER_R, SAUCER_PULL, SAUCER_CAPTURE, SAUCER_SPEED);
  dio.key(KEY_MASK, f64(LAYER_PLAY));

  // ---- the ramp: rails on the ramp layer, the mouth also on the playfield ----
  const n = idiv(len(RAMP), 2);
  const railL = rampSide(RAMP_HALF, n);
  const railR = rampSide(-RAMP_HALF, n);
  rail(railL, RAMP_RAIL_R, RAIL_RESTITUTION);
  dio.layers(LAYER_RAMP, 0xffff);
  rail(railR, RAMP_RAIL_R, RAIL_RESTITUTION);
  dio.layers(LAYER_RAMP, 0xffff);
  const mouthL = rampSide(RAMP_HALF, RAMP_MOUTH_POINTS);
  const mouthR = rampSide(-RAMP_HALF, RAMP_MOUTH_POINTS);
  rail(mouthL, RAMP_RAIL_R, RAIL_RESTITUTION);
  rail(mouthR, RAMP_RAIL_R, RAIL_RESTITUTION);
  // In at the mouth (playfield balls only), back to the playfield just below
  // it for a ball that rolls back down (ramp balls only).
  dio.zone(world, RAMP[0] - 1.0, RAMP[1] - 4.0, 7.0);
  dio.key(KEY_MASK, f64(LAYER_PLAY));
  dio.toLayer(LAYER_RAMP, LAYER_RAMP);
  dio.zone(world, RAMP[0] + 4.0, RAMP[1] + 14.0, 9.0);
  dio.key(KEY_MASK, f64(LAYER_RAMP));
  dio.toLayer(LAYER_PLAY, LAYER_PLAY | LAYER_GATE);
  // Near the top end a ramp ball counts as a made ramp; at the end it drops
  // back to the playfield.
  rampMade = dio.zone(world, RAMP[(n - 2) * 2], RAMP[(n - 2) * 2 + 1], 10.0);
  dio.key(KEY_MASK, f64(LAYER_RAMP));
  dio.zone(world, RAMP[(n - 1) * 2], RAMP[(n - 1) * 2 + 1] + 2.0, 9.0);
  dio.key(KEY_MASK, f64(LAYER_RAMP));
  dio.toLayer(LAYER_PLAY, LAYER_PLAY | LAYER_GATE);

  // ---- the lane exit and the drain ------------------------------------------
  laneExit = dio.area(world, 362.0, 110.0, 14.0, 30.0);
  dio.key(KEY_MASK, f64(LAYER_PLAY));
  dio.toLayer(LAYER_PLAY, LAYER_PLAY | LAYER_GATE);
  drain = dio.area(world, 225.0, DRAIN_ZONE_Y + 4.0, 44.0, 6.0);

  // ---- flippers and the plunger ---------------------------------------------
  flipperL = dio.flipper(world, FLIP_X, FLIP_Y, FLIP_LEN, FLIP_HALF, FLIP_REST, FLIP_ACTIVE, BUTTON_A, FLIP_SPEED, FLIP_RETURN);
  dio.material(FLIP_RESTITUTION, FLIP_FRICTION);
  flipperR = dio.flipper(world, mx(FLIP_X), FLIP_Y, FLIP_LEN, FLIP_HALF, 180.0 - FLIP_REST, 180.0 - FLIP_ACTIVE, BUTTON_B, FLIP_SPEED, FLIP_RETURN);
  dio.material(FLIP_RESTITUTION, FLIP_FRICTION);
  // The plunger answers KEYB only while a ball waits in the lane (app.ts
  // binds it).
  plunger = dio.plunger(world, PLUNGER_X, PLUNGER_Y, PLUNGER_HW, PLUNGER_HH, 90.0, PLUNGER_PULL, 0, PLUNGER_PULL_SPEED, PLUNGER_STIFFNESS, PLUNGER_MAX_SPEED);
  dio.material(0.0, 0.6);

  // ---- the ball -----------------------------------------------------------------
  ball = dio.ball(world, SERVE_X, SERVE_Y, BALL_R);
  dio.material(BALL_RESTITUTION, BALL_FRICTION);
  dio.damping(BALL_DAMPING);
  dio.key(KEY_HIT_SPEED, BALL_HIT_SPEED);
  dio.layers(LAYER_PLAY, LAYER_PLAY);

  // ---- the plate ---------------------------------------------------------------
  plate = dio.plate(512, 512, 0.0, 0.0, 0.0);
  stampFull(plate, "kit/table.png");
  dio.commit(plate);

  // ---- lamps ------------------------------------------------------------------------
  bumperLamps = [];
  slingLamps = [];
  targetLamps = [];
  multLamps = [];
  for (let i: i32 = 0; i < 3; i++) {
    push(bumperLamps, lampAt("kit/lamp_bumper.png", BUMPERS[i * 2], BUMPERS[i * 2 + 1]));
  }
  push(slingLamps, lampAt("kit/lamp_sling_l.png", SLING_LAMP_X, SLING_LAMP_Y));
  push(slingLamps, lampAt("kit/lamp_sling_r.png", mx(SLING_LAMP_X), SLING_LAMP_Y));
  for (let i: i32 = 0; i < len(TARGET_YS); i++) {
    push(targetLamps, lampAt("kit/lamp_target.png", TARGET_LAMP_X, TARGET_YS[i]));
  }
  push(multLamps, lampAt("kit/lamp_x2.png", MULT_LAMPS[0], MULT_LAMPS[1]));
  push(multLamps, lampAt("kit/lamp_x3.png", MULT_LAMPS[2], MULT_LAMPS[3]));
  push(multLamps, lampAt("kit/lamp_x5.png", MULT_LAMPS[4], MULT_LAMPS[5]));
  againLamp = lampAt("kit/lamp_again.png", SHOOT_AGAIN_X, SHOOT_AGAIN_Y);
  rampLamp = lampAt("kit/lamp_ramp.png", RAMP_LAMP_X, RAMP_LAMP_Y);
  saucerLamp = lampAt("kit/lamp_saucer.png", SAUCER_X, SAUCER_Y);

  // ---- the score readout --------------------------------------------------------
  score = dio.counter(DISPLAY_X, DISPLAY_Y, 6.0, DIGITS, DIGIT_STEP, FLIP_TIME, false);
  for (let d: i32 = 0; d < 10; d++) {
    dio.frame(dio.image(`kit/digit_${d}.png`));
  }

  // ---- flippers, plunger and ball layers -------------------------------------
  dio.actor(flipperL, 10.0);
  for (let f: i32 = 0; f < 11; f++) {
    dio.frame(dio.image(f < 10 ? `kit/flip_l_0${f}.png` : `kit/flip_l_${f}.png`));
  }
  dio.rangeFrames(FLIP_REST, FLIP_ACTIVE);
  dio.key(KEY_OFFSET_X, FLIP_OFFSET_X);
  dio.key(KEY_OFFSET_Y, FLIP_OFFSET_Y);
  dio.actor(flipperR, 10.0);
  for (let f: i32 = 0; f < 11; f++) {
    dio.frame(dio.image(f < 10 ? `kit/flip_r_0${f}.png` : `kit/flip_r_${f}.png`));
  }
  dio.rangeFrames(180.0 - FLIP_REST, 180.0 - FLIP_ACTIVE);
  dio.key(KEY_OFFSET_X, -FLIP_OFFSET_X);
  dio.key(KEY_OFFSET_Y, FLIP_OFFSET_Y);
  dio.actor(plunger, 10.0);
  dio.frame(dio.image("kit/plunger.png"));
  dio.key(KEY_OFFSET_Y, PLUNGER_OFFSET_Y);
  ballActor = dio.impostor(ball, 32, dio.image("kit/ball_normal.png"), dio.image("kit/ball_diffuse.png"), dio.image("kit/ball_spec.png"), dio.image("kit/ball_albedo.png"), BALL_R, 20.0);
  dio.shadow(dio.image("kit/ball_shadow.png"), 0.0, 0.0, BALL_SHADOW_OPACITY);
  dio.mirror(plate, BALL_REFLECTIVITY, BALL_REFLECT_EDGE);
  dio.raise(LAYER_RAMP, 45.0, RAMP_SCALE, RAMP_SHADOW);
  // The saucer takes the ball a little way down.
  dio.fall(0.22, 0.86, 0.55, -1);

  // ---- overlays: the wire ramp's tiles and the apron ----------------------------
  // Both cover the ball only where they have wire or plastic; the glass's
  // reflection is baked into the plate.
  const half = RAMP_TILE_SIZE * 0.5;
  for (let i: i32 = 0; i < len(RAMP_TILE_IMAGES); i++) {
    dio.sprite(dio.image(RAMP_TILE_IMAGES[i]), RAMP_TILE_CORNERS[i * 2] + half, RAMP_TILE_CORNERS[i * 2 + 1] + half, 40.0);
  }
  dio.sprite(dio.image("kit/apron.png"), 256.0, APRON_Y + 32.0, 50.0);

  // ---- sparks and feedback ---------------------------------------------------------
  sparks = dio.particles(world, 24, 55.0);
  dio.particleImage(dio.image("kit/spark_pink.png"));
  dio.particleImage(dio.image("kit/spark_lemon.png"));
  dio.particleImage(dio.image("kit/spark_mint.png"));
  dio.key(KEY_LIFE_MIN, 0.3);
  dio.key(KEY_LIFE_MAX, 0.7);
  dio.key(KEY_SPEED_MIN, 70.0);
  dio.key(KEY_SPEED_MAX, 230.0);
  dio.key(KEY_SIZE_MIN, 0.6);
  dio.key(KEY_SIZE_MAX, 1.2);
  dio.key(KEY_DRAG, 2.6);
  dio.key(KEY_GRAVITY_Y, 0.0);
  // Idle sparks stay drawn at 1/256, unturned and at a constant scale, so a
  // burst repaints the sparks' boxes, not the screen (diorama.md, frame
  // budget).
  dio.key(KEY_MIN_OPACITY, 1.0 / 256.0);
  dio.key(KEY_ANGLE, 0.0);
  dio.key(KEY_SCALE_CURVE, f64(SCALE_CURVE_CONSTANT));
  dio.key(KEY_ALPHA_CURVE, f64(ALPHA_CURVE_FADE));
  feedbackRules = dio.feedback();
  // Bumpers: a bright pop, a pulse, sparks, the cap flashes. Nothing moves
  // the stage: that would repaint the whole screen.
  for (let i: i32 = 0; i < 3; i++) {
    dio.rule(EVENT_KICK, bumpers[i], 0.0, 900.0);
    dio.vibrate(16.0, 26.0, 55.0, 90.0);
    dio.tone(f64(76 + i * 3), f64(80 + i * 3), 0.05);
    dio.burst(sparks, 6.0);
    dio.flashLamp(bumperLamps[i], 1.0);
    dio.cooldown(0.05);
  }
  // Slingshots: a lower snap and their plastic flashes.
  for (let i: i32 = 0; i < 2; i++) {
    dio.rule(EVENT_KICK, slings[i], 0.0, 900.0);
    dio.vibrate(12.0, 18.0, 45.0, 75.0);
    dio.tone(64.0, 67.0, 0.04);
    dio.flashLamp(slingLamps[i], 1.0);
  }
  // Targets: a click and the target lamp flashes (app.ts keeps it lit).
  for (let i: i32 = 0; i < len(targets); i++) {
    dio.rule(EVENT_KICK, targets[i], 0.0, 900.0);
    dio.vibrate(10.0, 10.0, 40.0, 40.0);
    dio.tone(88.0, 88.0, 0.03);
    dio.flashLamp(targetLamps[i], 1.0);
  }
  // Flippers: a short solenoid thump on the up stroke.
  dio.rule(EVENT_DRIVE, flipperL, 0.5, 1.0);
  dio.vibrate(9.0, 9.0, 45.0, 45.0);
  dio.tone(43.0, 43.0, 0.018);
  dio.rule(EVENT_DRIVE, flipperR, 0.5, 1.0);
  dio.vibrate(9.0, 9.0, 45.0, 45.0);
  dio.tone(45.0, 45.0, 0.018);
  // The plunger: stronger with the pull.
  dio.rule(EVENT_RELEASE, plunger, 0.1, 1.0);
  dio.vibrate(14.0, 40.0, 40.0, 90.0);
  dio.tone(50.0, 57.0, 0.05);
  // Rail and post clicks from the ball.
  dio.rule(EVENT_HIT, ball, 160.0, 1400.0);
  dio.vibrate(5.0, 12.0, 20.0, 55.0);
  dio.tone(94.0, 100.0, 0.006);
  dio.cooldown(0.05);
  // The saucer: a deep clunk.
  dio.rule(EVENT_SINK, saucer, 0.0, 1.0);
  dio.vibrate(40.0, 40.0, 80.0, 80.0);
  dio.tone(48.0, 48.0, 0.08);
  dio.flashLamp(saucerLamp, 1.0);
  // A made ramp: sparks at the exit and the ramp arrow flashes.
  dio.rule(EVENT_ENTER, rampMade, 0.0, 1.0);
  dio.vibrate(20.0, 20.0, 60.0, 60.0);
  dio.tone(84.0, 84.0, 0.07);
  dio.burst(sparks, 14.0);
  dio.flashLamp(rampLamp, 1.0);
  // The drain: a long low buzz.
  dio.rule(EVENT_ENTER, drain, 0.0, 1.0);
  dio.vibrate(110.0, 110.0, 100.0, 100.0);
  dio.tone(38.0, 38.0, 0.25);
  // A nudge: a pulse (app.ts counts nudges toward TILT).
  dio.rule(EVENT_NUDGE, 0, 0.0, 1.5);
  dio.vibrate(25.0, 45.0, 60.0, 100.0);
}

/** Put the ball on the plunger, on the lane's layers (no gate), at rest. */
export function serve(): void {
  dio.teleport(ball, SERVE_X, SERVE_Y);
  dio.layer(ball, LAYER_PLAY, LAYER_PLAY);
  dio.restore(ballActor);
}

/** Release the ball from the saucer toward the left flipper. */
export function kickOut(vx: f64, vy: f64): void {
  dio.velocity(ball, vx, vy);
}

/** The plunger answers KEYB, or nothing. */
export function armPlunger(on: boolean): void {
  dio.bind(plunger, on ? BUTTON_B : 0);
}

/** The flippers answer their keys, or nothing (TILT). */
export function armFlippers(on: boolean): void {
  dio.bind(flipperL, on ? BUTTON_A : 0);
  dio.bind(flipperR, on ? BUTTON_B : 0);
}
