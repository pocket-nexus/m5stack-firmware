// The pond: three koi that swim after the finger, ripples, and the frog of
// the poem. Each koi is a chain of eight joints; the head steers and every
// joint follows the one before it. The pond stands still when nobody has
// touched it for a while, so that the panel can rest and show its grays.
import { abs, atan2, clamp, copy, cos, exp, f64, fill, hypot, max, min, push, round, sin, type Color, type i32 } from "@pocketjs/framework/solid/std";
import * as device from "./device";
import * as input from "./input";
import * as rng from "./rng";
import { capsule, disc } from "./shape";
import type { Shape } from "./types";

const INK: Color = "#000000";
const PAPER: Color = "#ffffff";
const PI: f64 = 3.141592653589793;

const KOI: i32 = 3;
const JOINTS: i32 = 8;
const RADII: f64[] = [8.5, 11.5, 13.5, 13.5, 12.0, 9.5, 7.0, 5.0];
const SIZES: f64[] = [1.55, 1.4, 0.95];
const SPACING: f64 = 9.5;

/** The water, page pixels. */
const LEFT: f64 = 28.0;
const RIGHT: f64 = 452.0;
const TOP: f64 = 280.0;
const BOTTOM: f64 = 728.0;
const REST_MS: f64 = 45000.0;

const RIPPLES: i32 = 4;
const RIPPLE_S: f64 = 1.9;

/** The two large lily pads, where the frog sits: its top left corner. */
const SEAT_X: f64[] = [56.0, 352.0];
const SEAT_Y: f64[] = [566.0, 314.0];
/** Where it dives in between. */
const DIVE_X: f64[] = [196.0, 238.0];
const DIVE_Y: f64[] = [560.0, 420.0];

export const SITTING: i32 = 0;
const JUMPING: i32 = 1;
const DIVING: i32 = 2;

export let frogX: i32 = 56;
export let frogY: i32 = 566;
export let frogShown: boolean = true;
export let resting: boolean = false;

let jointX: f64[] = [];
let jointY: f64[] = [];
let angle: f64[] = [];
let speed: f64[] = [];
let stroke: f64[] = [];
let goalX: f64[] = [];
let goalY: f64[] = [];
let goalUntil: f64[] = [];

let rippleX: f64[] = [];
let rippleY: f64[] = [];
let rippleAge: f64[] = [];
let nextRipple: i32 = 0;
let trailMs: f64 = 0.0;

let frogState: i32 = 0;
let frogMs: f64 = 0.0;
let seat: i32 = 0;
let activeMs: f64 = 0.0;
let out: Shape[] = [];

export function open(now: f64): void {
  jointX = [];
  jointY = [];
  angle = [];
  speed = [];
  stroke = [];
  goalX = [];
  goalY = [];
  goalUntil = [];
  for (let k = 0; k < KOI; k++) {
    const a: f64 = -0.6 + 2.2 * f64(k);
    const x: f64 = 150.0 + 90.0 * f64(k);
    const y: f64 = 430.0 + 70.0 * f64(k);
    push(angle, a);
    push(speed, 40.0);
    push(stroke, f64(k) * 1.7);
    push(goalX, x + 100.0 * cos(a));
    push(goalY, y + 100.0 * sin(a));
    push(goalUntil, now + 2500.0);
    for (let j = 0; j < JOINTS; j++) {
      push(jointX, x - cos(a) * SPACING * SIZES[k] * f64(j));
      push(jointY, y - sin(a) * SPACING * SIZES[k] * f64(j));
    }
  }
  rippleX = fill(RIPPLES, 0.0);
  rippleY = fill(RIPPLES, 0.0);
  rippleAge = fill(RIPPLES, 99.0);
  frogState = SITTING;
  frogShown = true;
  seat = 0;
  frogX = round(SEAT_X[0]);
  frogY = round(SEAT_Y[0]);
  activeMs = now;
  resting = false;
}

function ripple(x: f64, y: f64): void {
  rippleX[nextRipple] = x;
  rippleY[nextRipple] = y;
  rippleAge[nextRipple] = 0.0;
  nextRipple = (nextRipple + 1) % RIPPLES;
}

/** The angle difference b - a in -PI..PI. */
function turnTo(a: f64, b: f64): f64 {
  let d = b - a;
  while (d > PI) {
    d = d - 2.0 * PI;
  }
  while (d < -PI) {
    d = d + 2.0 * PI;
  }
  return d;
}

function swim(k: i32, now: f64, dt: f64): void {
  const head = k * JOINTS;
  const size = SIZES[k];
  let want: f64 = 46.0 + 14.0 * f64(k);
  if (input.dragging() && input.y > TOP - 40.0) {
    // Each koi circles the finger at its own distance.
    const orbit = now / 700.0 + f64(k) * 2.1;
    goalX[k] = input.x + cos(orbit) * 66.0;
    goalY[k] = input.y + sin(orbit) * 66.0;
    goalUntil[k] = now + 1200.0;
    want = 150.0 + 25.0 * f64(k);
  } else if (now > goalUntil[k] || hypot(goalX[k] - jointX[head], goalY[k] - jointY[head]) < 26.0) {
    goalX[k] = rng.range(LEFT + 30.0, RIGHT - 30.0);
    goalY[k] = rng.range(TOP + 30.0, BOTTOM - 30.0);
    goalUntil[k] = now + rng.range(3000.0, 7000.0);
  }
  if (now - activeMs > REST_MS) {
    want = 0.0;
  }
  let dx = goalX[k] - jointX[head];
  let dy = goalY[k] - jointY[head];
  const reach = hypot(dx, dy);
  if (reach > 1.0) {
    dx = dx / reach;
    dy = dy / reach;
  }
  // Keep out of the other koi's way.
  for (let other = 0; other < KOI; other++) {
    if (other !== k) {
      const ox = jointX[head + 1] - jointX[other * JOINTS + 3];
      const oy = jointY[head + 1] - jointY[other * JOINTS + 3];
      const gap = hypot(ox, oy);
      if (gap > 0.5 && gap < 96.0) {
        dx = dx + ox / gap * (96.0 - gap) / 32.0;
        dy = dy + oy / gap * (96.0 - gap) / 32.0;
      }
    }
  }
  if (reach < 60.0) {
    want = want * (0.35 + 0.65 * reach / 60.0);
  }
  const turn = turnTo(angle[k], atan2(dy, dx));
  const limit = (1.6 + speed[k] / 55.0) * dt;
  angle[k] = angle[k] + clamp(turn, -limit, limit);
  speed[k] = speed[k] + (want - speed[k]) * min(1.0, 1.8 * dt);
  if (want === 0.0 && speed[k] < 3.0) {
    speed[k] = 0.0;
  }
  stroke[k] = stroke[k] + (2.0 + speed[k] / 14.0) * dt * (speed[k] > 0.0 ? 1.0 : 0.0);
  const heading = angle[k] + 0.22 * sin(stroke[k]);
  jointX[head] = clamp(jointX[head] + cos(heading) * speed[k] * dt, LEFT, RIGHT);
  jointY[head] = clamp(jointY[head] + sin(heading) * speed[k] * dt, TOP, BOTTOM);
  for (let j = 1; j < JOINTS; j++) {
    const at = head + j;
    const bx = jointX[at] - jointX[at - 1];
    const by = jointY[at] - jointY[at - 1];
    const length = max(hypot(bx, by), 0.001);
    jointX[at] = jointX[at - 1] + bx / length * SPACING * size;
    jointY[at] = jointY[at - 1] + by / length * SPACING * size;
  }
}

function frog(now: f64): void {
  const since = now - frogMs;
  if (frogState === SITTING) {
    if (input.tapped(SEAT_X[seat] - 14.0, SEAT_Y[seat] - 14.0, 92.0, 92.0)) {
      frogState = JUMPING;
      frogMs = now;
      device.tone(330, 40);
    }
    return;
  }
  if (frogState === JUMPING) {
    const t = min(since / 520.0, 1.0);
    frogX = round(SEAT_X[seat] + (DIVE_X[seat] - SEAT_X[seat]) * t);
    frogY = round(SEAT_Y[seat] + (DIVE_Y[seat] - SEAT_Y[seat]) * t - 96.0 * sin(PI * t));
    if (t >= 1.0) {
      frogState = DIVING;
      frogMs = now;
      frogShown = false;
      ripple(DIVE_X[seat] + 32.0, DIVE_Y[seat] + 40.0);
      device.tone(196, 90);
    }
    return;
  }
  // A second ring, then the frog climbs onto the other pad.
  if (since > 420.0 && since < 460.0) {
    ripple(DIVE_X[seat] + 32.0, DIVE_Y[seat] + 40.0);
  }
  if (since > 3400.0) {
    seat = 1 - seat;
    frogState = SITTING;
    frogX = round(SEAT_X[seat]);
    frogY = round(SEAT_Y[seat]);
    frogShown = true;
    device.tone(262, 30);
  }
}

export function update(now: f64, dt: f64): void {
  if (input.pressed) {
    activeMs = now;
    if (input.y > TOP - 40.0) {
      ripple(input.x, input.y);
      device.tone(880, 12);
    }
  }
  if (input.dragging()) {
    activeMs = now;
    if (now - trailMs > 320.0 && abs(input.moveX) + abs(input.moveY) > 2.0) {
      trailMs = now;
      ripple(input.x, input.y);
    }
  }
  frog(now);
  let moving = frogState !== SITTING;
  for (let i = 0; i < RIPPLES; i++) {
    if (rippleAge[i] < RIPPLE_S) {
      rippleAge[i] = rippleAge[i] + dt;
      moving = true;
    }
  }
  for (let k = 0; k < KOI; k++) {
    swim(k, now, dt);
    if (speed[k] > 0.0) {
      moving = true;
    }
  }
  resting = !moving;
}

function drawKoi(k: i32): void {
  const head = k * JOINTS;
  const base = k * 40 + 1;
  const size = SIZES[k];
  const light = k === 1;
  const last = head + JOINTS - 1;
  const tail = atan2(jointY[last] - jointY[last - 1], jointX[last] - jointX[last - 1]) + 0.35 * sin(stroke[k] - 2.2);
  const back = atan2(jointY[head + 1] - jointY[head + 3], jointX[head + 1] - jointX[head + 3]);
  const flap = 0.22 * sin(stroke[k] * 0.6);
  // Tail fin and pectoral fins, under the body.
  for (let s = 0; s < 2; s++) {
    const side: f64 = s === 0 ? -1.0 : 1.0;
    const t = tail + side * 0.42;
    push(out, capsule(base + s, jointX[last] + cos(t) * 7.0 * size, jointY[last] + sin(t) * 7.0 * size, 22.0 * size, 7.0 * size, t, INK));
    const f = back + side * (2.0 + flap);
    push(out, capsule(base + 2 + s, jointX[head + 2] + cos(f) * 15.0 * size, jointY[head + 2] + sin(f) * 15.0 * size, 24.0 * size, 11.0 * size, f + side * 0.35, INK));
  }
  for (let j = JOINTS - 1; j >= 0; j--) {
    push(out, disc(base + 4 + j, jointX[head + j], jointY[head + j], RADII[j] * size, INK));
  }
  if (light) {
    // A white koi: paper inside an ink outline, with three dark patches.
    for (let j = JOINTS - 1; j >= 0; j--) {
      push(out, disc(base + 12 + j, jointX[head + j], jointY[head + j], max(RADII[j] * size - 2.6, 1.0), PAPER));
    }
    push(out, disc(base + 20, jointX[head] - 2.0 * cos(back), jointY[head] - 2.0 * sin(back), 6.5 * size, INK));
    push(out, capsule(base + 21, jointX[head + 3] + 3.0 * cos(back + 1.6), jointY[head + 3] + 3.0 * sin(back + 1.6), 22.0 * size, 14.0 * size, back + 0.5, INK));
    push(out, disc(base + 22, jointX[head + 6], jointY[head + 6], 3.4 * size, INK));
  } else if (k === 0) {
    // A black koi with paper patches, and the glint of its two eyes.
    push(out, capsule(base + 20, jointX[head + 2] + 4.0 * cos(back + 1.6), jointY[head + 2] + 4.0 * sin(back + 1.6), 20.0 * size, 11.0 * size, back - 0.4, PAPER));
    push(out, capsule(base + 21, jointX[head + 4] - 3.0 * cos(back + 1.6), jointY[head + 4] - 3.0 * sin(back + 1.6), 17.0 * size, 9.0 * size, tail + 0.5, PAPER));
    push(out, disc(base + 22, jointX[head + 6], jointY[head + 6], 3.2 * size, PAPER));
    push(out, disc(base + 23, jointX[head] + 7.0 * cos(back + 0.9), jointY[head] + 7.0 * sin(back + 0.9), 1.6, PAPER));
    push(out, disc(base + 24, jointX[head] + 7.0 * cos(back - 0.9), jointY[head] + 7.0 * sin(back - 0.9), 1.6, PAPER));
  } else {
    push(out, capsule(base + 20, jointX[head + 2], jointY[head + 2], 26.0 * size, 3.0 * size, back, PAPER));
    push(out, capsule(base + 21, jointX[head + 5], jointY[head + 5], 18.0 * size, 2.6 * size, tail, PAPER));
  }
}

export function koi(): Shape[] {
  out = [];
  for (let k = 0; k < KOI; k++) {
    drawKoi(k);
  }
  return copy(out);
}

/** The ripples: circles that are drawn as outlines. */
export function rings(): Shape[] {
  out = [];
  for (let i = 0; i < RIPPLES; i++) {
    const age = rippleAge[i];
    if (age < RIPPLE_S) {
      const r: f64 = 6.0 + 78.0 * (1.0 - exp(-1.5 * age));
      push(out, disc(i * 2 + 1, rippleX[i], rippleY[i], r, INK));
      if (age > 0.35) {
        push(out, disc(i * 2 + 2, rippleX[i], rippleY[i], r * 0.55, INK));
      }
    }
  }
  return copy(out);
}
