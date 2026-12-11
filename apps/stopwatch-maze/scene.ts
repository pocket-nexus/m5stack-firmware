// A level as a diorama: physics (walls, posts, holes, goal, ball) and the
// layers (the plate composed from kit pieces, the rolling ball, its shadow,
// the goal gem, the glass, sparkles) plus the feedback rules. Everything is
// tape data for the native engine (@pocketjs/framework/diorama); nothing here
// runs per frame.
import { f64, imod, idiv, len, push, clear, type i32 } from "@pocketjs/framework/solid/std";
import * as dio from "@pocketjs/framework/diorama";
import {
  EVENT_ENTER,
  EVENT_HIT,
  EVENT_SINK,
  KEY_ALPHA_CURVE,
  KEY_ANGLE,
  KEY_ANGULAR_DAMPING,
  KEY_DRAG,
  KEY_HIT_SPEED,
  KEY_LAYER,
  KEY_LIFE_MAX,
  KEY_LIFE_MIN,
  KEY_MASS,
  KEY_MAX_SPEED,
  KEY_MIN_OPACITY,
  KEY_SCALE_CURVE,
  KEY_SIZE_MAX,
  KEY_SIZE_MIN,
  KEY_SPEED_MAX,
  KEY_SPEED_MIN,
  KEY_SPIN,
  KEY_SPIN_MAX,
  KEY_SPIN_MIN,
  KEY_WORLD,
  KEY_X,
  KEY_Y,
  KIND_BODY,
  SCALE_CURVE_CONSTANT,
  STAMP_BASE,
  STAMP_OVER,
  STAMP_SHADOW,
} from "@pocketjs/framework/diorama/constants";
import { half, type Level } from "./maze";
import {
  BALL_DAMPING,
  BALL_FRICTION,
  BALL_RADIUS,
  BALL_RESTITUTION,
  CAPTURE_RADIUS,
  CAPTURE_SPEED,
  CELL,
  FALL_BRIGHTNESS,
  FALL_SCALE,
  FALL_SECONDS,
  GOAL_RADIUS,
  GRID,
  GRID_X,
  GRID_Y,
  HIT_MAX,
  HIT_MIN,
  HIT_SPEED,
  HOLE_PULL,
  HOLE_RADIUS,
  MAX_SPEED,
  MAX_TRAVEL,
  POST_RADIUS,
  SHADOW_OPACITY,
  SHADOW_X,
  SHADOW_Y,
  SPARKLES,
  SUBSTEPS,
  TILT_DEADZONE,
  TILT_GAIN,
  TILT_MAX,
  TILT_SMOOTHING,
  WALL_HALF,
} from "./tuning";

// Kit pieces (kit/kit.json): image and anchor, the canvas pixel that lands on
// the piece's board position.
const WALL_H_TOP = "kit/wall_h_top.png";
const WALL_H_SHADOW = "kit/wall_h_shadow.png";
const WALL_V_TOP = "kit/wall_v_top.png";
const WALL_V_SHADOW = "kit/wall_v_shadow.png";
const POST_TOP = "kit/post_top.png";
const POST_SHADOW = "kit/post_shadow.png";

/** The goal gem's frames, 0..45° in 16 steps. */
const GEMS: string[] = [
  "kit/gem_00.png", "kit/gem_01.png", "kit/gem_02.png", "kit/gem_03.png",
  "kit/gem_04.png", "kit/gem_05.png", "kit/gem_06.png", "kit/gem_07.png",
  "kit/gem_08.png", "kit/gem_09.png", "kit/gem_10.png", "kit/gem_11.png",
  "kit/gem_12.png", "kit/gem_13.png", "kit/gem_14.png", "kit/gem_15.png",
];

/** Every object of the current level, destroyed before the next one. */
export let owned: i32[] = [];
export let world: i32 = 0;
export let ball: i32 = 0;
export let ballActor: i32 = 0;
export let goalZone: i32 = 0;
export let feedbackRules: i32 = 0;
export let sparkles: i32 = 0;
/** Screen position of the start and goal cell centres. */
export let startX: f64 = 0.0;
export let startY: f64 = 0.0;
export let goalX: f64 = 0.0;
export let goalY: f64 = 0.0;

function own(id: i32): i32 {
  push(owned, id);
  return id;
}

function cellX(cell: i32): f64 {
  return GRID_X + (f64(imod(cell, GRID)) + 0.5) * CELL;
}

function cellY(cell: i32): f64 {
  return GRID_Y + (f64(idiv(cell, GRID)) + 0.5) * CELL;
}

/** Queue a piece whose anchor lands at (x, y). */
function put(plate: i32, name: string, anchorX: f64, anchorY: f64, x: f64, y: f64, mode: i32): void {
  dio.stamp(plate, dio.image(name), x - anchorX, y - anchorY, mode, 1.0);
}

/** Whether joint (i, j) touches a wall. */
function jointUsed(level: Level, i: i32, j: i32): boolean {
  if (i > 0 && level.h[j * GRID + i - 1]) {
    return true;
  }
  if (i < GRID && level.h[j * GRID + i]) {
    return true;
  }
  if (j > 0 && level.v[(j - 1) * (GRID + 1) + i]) {
    return true;
  }
  return j < GRID && level.v[j * (GRID + 1) + i];
}

/** Destroy the previous level's objects. */
export function clearLevel(): void {
  for (let i: i32 = 0; i < len(owned); i++) {
    dio.destroy(owned[i]);
  }
  clear(owned);
}

/** Build `level`. The ball rests at the start with tilt off. */
export function build(level: Level): void {
  clearLevel();
  // ---- physics ----
  world = own(dio.world(0.0, 0.0, SUBSTEPS, MAX_TRAVEL));
  dio.tiltGravity(TILT_GAIN, TILT_DEADZONE, TILT_SMOOTHING, TILT_MAX);
  dio.key(KEY_MAX_SPEED, MAX_SPEED);
  dio.tilt(world, false);
  // Walls: one box per run of wall segments on a grid line.
  for (let j: i32 = 0; j <= GRID; j++) {
    let run: i32 = -1;
    for (let c: i32 = 0; c <= GRID; c++) {
      const up = c < GRID && level.h[j * GRID + c];
      if (up && run < 0) {
        run = c;
      } else if (!up && run >= 0) {
        const x0 = GRID_X + f64(run) * CELL;
        const x1 = GRID_X + f64(c) * CELL;
        own(dio.wall(world, (x0 + x1) * 0.5, GRID_Y + f64(j) * CELL, (x1 - x0) * 0.5, WALL_HALF));
        run = -1;
      }
    }
  }
  for (let i: i32 = 0; i <= GRID; i++) {
    let run: i32 = -1;
    for (let r: i32 = 0; r <= GRID; r++) {
      const up = r < GRID && level.v[r * (GRID + 1) + i];
      if (up && run < 0) {
        run = r;
      } else if (!up && run >= 0) {
        const y0 = GRID_Y + f64(run) * CELL;
        const y1 = GRID_Y + f64(r) * CELL;
        own(dio.wall(world, GRID_X + f64(i) * CELL, (y0 + y1) * 0.5, WALL_HALF, (y1 - y0) * 0.5));
        run = -1;
      }
    }
  }
  for (let j: i32 = 0; j <= GRID; j++) {
    for (let i: i32 = 0; i <= GRID; i++) {
      if (jointUsed(level, i, j)) {
        own(dio.post(world, GRID_X + f64(i) * CELL, GRID_Y + f64(j) * CELL, POST_RADIUS));
      }
    }
  }
  for (let k: i32 = 0; k < len(level.holes); k = k + 2) {
    own(dio.sink(world, half(level.holes[k], GRID_X, CELL), half(level.holes[k + 1], GRID_Y, CELL), HOLE_RADIUS, HOLE_PULL, CAPTURE_RADIUS, CAPTURE_SPEED));
  }
  startX = cellX(level.start);
  startY = cellY(level.start);
  goalX = cellX(level.goal);
  goalY = cellY(level.goal);
  goalZone = own(dio.zone(world, goalX, goalY, GOAL_RADIUS));
  ball = own(dio.ball(world, startX, startY, BALL_RADIUS));
  dio.material(BALL_RESTITUTION, BALL_FRICTION);
  dio.damping(BALL_DAMPING);
  dio.key(KEY_HIT_SPEED, HIT_SPEED);

  // ---- the plate: tray, then every shadow, then wall tops, posts, holes,
  // and the glass cover last: a static translucent layer belongs in the
  // plate, which the board copies row by row, not in a sprite blended over
  // the whole screen every time something under it moves. ----
  const plate = own(dio.plate(512, 512, 0.0, 0.0, 0.0));
  dio.stamp(plate, dio.image("kit/tray.png"), 0.0, 0.0, STAMP_BASE, 1.0);
  for (let j: i32 = 0; j <= GRID; j++) {
    for (let c: i32 = 0; c < GRID; c++) {
      if (level.h[j * GRID + c]) {
        const x = GRID_X + (f64(c) + 0.5) * CELL;
        const y = GRID_Y + f64(j) * CELL;
        put(plate, WALL_H_SHADOW, 32.0, 24.0, x, y, STAMP_SHADOW);
        put(plate, WALL_H_TOP, 32.0, 8.0, x, y, STAMP_OVER);
      }
    }
  }
  for (let r: i32 = 0; r < GRID; r++) {
    for (let i: i32 = 0; i <= GRID; i++) {
      if (level.v[r * (GRID + 1) + i]) {
        const x = GRID_X + f64(i) * CELL;
        const y = GRID_Y + (f64(r) + 0.5) * CELL;
        put(plate, WALL_V_SHADOW, 24.0, 32.0, x, y, STAMP_SHADOW);
        put(plate, WALL_V_TOP, 8.0, 32.0, x, y, STAMP_OVER);
      }
    }
  }
  for (let j: i32 = 0; j <= GRID; j++) {
    for (let i: i32 = 0; i <= GRID; i++) {
      if (jointUsed(level, i, j)) {
        const x = GRID_X + f64(i) * CELL;
        const y = GRID_Y + f64(j) * CELL;
        put(plate, POST_SHADOW, 24.0, 24.0, x, y, STAMP_SHADOW);
        put(plate, POST_TOP, 8.0, 8.0, x, y, STAMP_OVER);
      }
    }
  }
  for (let k: i32 = 0; k < len(level.holes); k = k + 2) {
    put(plate, "kit/hole.png", 32.0, 32.0, half(level.holes[k], GRID_X, CELL), half(level.holes[k + 1], GRID_Y, CELL), STAMP_OVER);
  }
  put(plate, "kit/start.png", 32.0, 32.0, startX, startY, STAMP_OVER);
  put(plate, "kit/goal.png", 32.0, 32.0, goalX, goalY, STAMP_OVER);
  dio.stamp(plate, dio.image("kit/glass.png"), 0.0, 0.0, STAMP_OVER, 1.0);
  dio.commit(plate);

  // ---- actors ----
  // The goal gem turns slowly; its frames repeat every 45°. Its body is on
  // no collision layer: zones do not see it (inside the goal zone it would
  // fire the goal rule at every level start) and the ball does not meet it.
  const gemBody = own(dio.create(dio.newId(), KIND_BODY));
  dio.key(KEY_WORLD, f64(world));
  dio.key(KEY_X, goalX);
  dio.key(KEY_Y, goalY);
  dio.key(KEY_LAYER, 0.0);
  dio.key(KEY_MASS, 0.0);
  dio.key(KEY_ANGULAR_DAMPING, 0.0);
  dio.key(KEY_SPIN, 24.0);
  own(dio.actor(gemBody, 8.0));
  for (let f: i32 = 0; f < 16; f++) {
    dio.frame(dio.image(GEMS[f]));
  }
  dio.angleFrames(45.0);
  ballActor = own(
    dio.impostor(ball, 32, dio.image("kit/ball_normal.png"), dio.image("kit/ball_diffuse.png"), dio.image("kit/ball_spec.png"), dio.image("kit/ball_albedo.png"), BALL_RADIUS, 30.0),
  );
  dio.shadow(dio.image("kit/ball_shadow.png"), SHADOW_X, SHADOW_Y, SHADOW_OPACITY);
  dio.fall(FALL_SECONDS, FALL_SCALE, FALL_BRIGHTNESS, dio.image("kit/hole_rim.png"));

  // ---- sparkles and feedback ----
  // The pool stays in the draw list: dead sparkles rest at an opacity of
  // 1/256, and every sparkle is drawn unturned at a constant scale (a turned
  // image or a scale of 0 draws as other operations or none, and a presenter
  // that diffs draw lists repaints the whole screen when they change).
  sparkles = own(dio.particles(world, SPARKLES, 60.0));
  dio.particleImage(dio.image("kit/spark_gold.png"));
  dio.particleImage(dio.image("kit/spark_white.png"));
  dio.particleImage(dio.image("kit/spark_teal.png"));
  dio.key(KEY_LIFE_MIN, 0.5);
  dio.key(KEY_LIFE_MAX, 1.1);
  // At most 100 px/s with a drag of 2.2/s a sparkle travels 45 px: from the
  // lowest cell centre (y 408) it stays on the screen, where it keeps its
  // draw.
  dio.key(KEY_SPEED_MIN, 40.0);
  dio.key(KEY_SPEED_MAX, 100.0);
  dio.key(KEY_SIZE_MIN, 0.6);
  dio.key(KEY_SIZE_MAX, 1.3);
  dio.key(KEY_ANGLE, 0.0);
  dio.key(KEY_SPIN_MIN, 0.0);
  dio.key(KEY_SPIN_MAX, 0.0);
  dio.key(KEY_DRAG, 2.2);
  dio.key(KEY_SCALE_CURVE, f64(SCALE_CURVE_CONSTANT));
  dio.key(KEY_ALPHA_CURVE, 2.0);
  dio.key(KEY_MIN_OPACITY, 1.0 / 256.0);
  feedbackRules = own(dio.feedback());
  // Nothing shakes: the motor carries the impacts, and a moving stage would
  // repaint the whole screen for every frame of the shake.
  // Wall clicks: a short high tone and a pulse that grow with the impact.
  dio.rule(EVENT_HIT, ball, HIT_MIN, HIT_MAX);
  dio.vibrate(8.0, 26.0, 25.0, 85.0);
  dio.tone(91.0, 98.0, 0.012);
  dio.cooldown(0.07);
  // A fall: a low thud and a long pulse.
  dio.rule(EVENT_SINK, 0, 0.0, 1.0);
  dio.vibrate(70.0, 70.0, 100.0, 100.0);
  dio.tone(40.0, 40.0, 0.09);
  // The goal: sparkles and a chime (the second note comes from app.ts).
  dio.rule(EVENT_ENTER, goalZone, 0.0, 1.0);
  dio.vibrate(30.0, 30.0, 70.0, 70.0);
  dio.tone(84.0, 84.0, 0.08);
  dio.burst(sparkles, f64(SPARKLES));
}


/** Put the ball back on the start cell, at rest. */
export function respawn(): void {
  dio.teleport(ball, startX, startY);
}
