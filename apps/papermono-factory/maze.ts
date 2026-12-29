// The labyrinth: a random perfect maze (depth-first search on a cell grid)
// and a ball that rolls with the tilt of the board, or towards a finger on
// the page. The ball leaves a dot in every cell it visits. The timer starts
// when the ball first moves; the fastest time per size is stored.
import { abs, ceil, clamp, copy, f64, fill, floor, hypot, idiv, len, max, min, pop, push, round, sqrt, type Color, type i32 } from "@pocketjs/framework/solid/std";
import * as device from "./device";
import * as input from "./input";
import * as rng from "./rng";
import { box, disc } from "./shape";
import type { Shape } from "./types";

const AREA_X: f64 = 24.0;
const AREA_Y: f64 = 126.0;
const AREA_W: f64 = 432.0;
const AREA_H: f64 = 536.0;
const WALL: f64 = 6.0;
/** Screen acceleration per g of tilt, px/s². */
const PULL: f64 = 1500.0;
const MAX_SPEED: f64 = 560.0;
const BOUNCE: f64 = 0.3;
const SINK_MS: f64 = 360.0;
const INK: Color = "#000000";
const TRACE: Color = "#aaaaaa";

export const SIZES: i32 = 5;
const COLS: i32[] = [4, 6, 7, 9, 11];
const ROWS: i32[] = [5, 7, 9, 11, 13];
const BALLS: f64[] = [15.0, 14.0, 13.0, 12.0, 11.0];

export const PLAYING: i32 = 0;
const SINKING: i32 = 1;
export const CLEARED: i32 = 2;

export let size: i32 = 0;
export let state: i32 = 0;
export let walls: Shape[] = [];
export let dots: Shape[] = [];
export let goalX: f64 = 0.0;
export let goalY: f64 = 0.0;
export let ballX: f64 = 0.0;
export let ballY: f64 = 0.0;
export let ballR: f64 = 15.0;
export let ballScale: f64 = 1.0;
export let elapsedMs: f64 = 0.0;
export let newBest: boolean = false;
/** Counts mazes and dots, so that the root publishes the lists on a change only. */
export let mazeVersion: i32 = 0;
export let dotVersion: i32 = 0;

let vx: f64 = 0.0;
let vy: f64 = 0.0;
let startX: f64 = 0.0;
let startY: f64 = 0.0;
let started: boolean = false;
let stateMs: f64 = 0.0;
let fromX: f64 = 0.0;
let fromY: f64 = 0.0;
let lastKnockMs: f64 = 0.0;
let visited: boolean[] = [];

export function bestMs(): i32 {
  return device.store[device.STORE_BEST + size];
}

function centreX(c: i32): f64 {
  return AREA_X + (f64(c) + 0.5) * AREA_W / f64(COLS[size]);
}

function centreY(r: i32): f64 {
  return AREA_Y + (f64(r) + 0.5) * AREA_H / f64(ROWS[size]);
}

function addWall(x0: f64, y0: f64, x1: f64, y1: f64): void {
  const left = round(x0);
  const top = round(y0);
  push(walls, box(len(walls) + 1, left, top, max(round(x1) - left, 1), max(round(y1) - top, 1), INK));
}

/** Builds a new maze of the current size. */
function generate(): void {
  const cols = COLS[size];
  const rows = ROWS[size];
  const n = cols * rows;
  const seen: boolean[] = fill(n, false);
  const right: boolean[] = fill(n, true);
  const down: boolean[] = fill(n, true);
  const stack: i32[] = [0];
  seen[0] = true;
  while (len(stack) > 0) {
    const cell = stack[len(stack) - 1];
    const c = cell % cols;
    const r = idiv(cell, cols);
    const options: i32[] = [];
    if (c > 0 && !seen[cell - 1]) {
      push(options, 0);
    }
    if (c < cols - 1 && !seen[cell + 1]) {
      push(options, 1);
    }
    if (r > 0 && !seen[cell - cols]) {
      push(options, 2);
    }
    if (r < rows - 1 && !seen[cell + cols]) {
      push(options, 3);
    }
    if (len(options) === 0) {
      pop(stack);
      continue;
    }
    const dir = options[rng.int(len(options))];
    let next = cell;
    if (dir === 0) {
      next = cell - 1;
      right[cell - 1] = false;
    } else if (dir === 1) {
      next = cell + 1;
      right[cell] = false;
    } else if (dir === 2) {
      next = cell - cols;
      down[cell - cols] = false;
    } else {
      next = cell + cols;
      down[cell] = false;
    }
    seen[next] = true;
    push(stack, next);
  }

  const cw = AREA_W / f64(cols);
  const ch = AREA_H / f64(rows);
  const half = WALL / 2.0;
  walls = [];
  addWall(AREA_X - half, AREA_Y - half, AREA_X + AREA_W + half, AREA_Y + half);
  addWall(AREA_X - half, AREA_Y + AREA_H - half, AREA_X + AREA_W + half, AREA_Y + AREA_H + half);
  addWall(AREA_X - half, AREA_Y - half, AREA_X + half, AREA_Y + AREA_H + half);
  addWall(AREA_X + AREA_W - half, AREA_Y - half, AREA_X + AREA_W + half, AREA_Y + AREA_H + half);
  // Walls between rows, then between columns, merged into runs.
  for (let r = 1; r < rows; r++) {
    const y = AREA_Y + f64(r) * ch;
    let c = 0;
    while (c < cols) {
      if (!down[(r - 1) * cols + c]) {
        c = c + 1;
        continue;
      }
      const from = c;
      while (c < cols && down[(r - 1) * cols + c]) {
        c = c + 1;
      }
      addWall(AREA_X + f64(from) * cw - half, y - half, AREA_X + f64(c) * cw + half, y + half);
    }
  }
  for (let c = 1; c < cols; c++) {
    const x = AREA_X + f64(c) * cw;
    let r = 0;
    while (r < rows) {
      if (!right[r * cols + c - 1]) {
        r = r + 1;
        continue;
      }
      const from = r;
      while (r < rows && right[r * cols + c - 1]) {
        r = r + 1;
      }
      addWall(x - half, AREA_Y + f64(from) * ch - half, x + half, AREA_Y + f64(r) * ch + half);
    }
  }
  mazeVersion = mazeVersion + 1;
  visited = fill(n, false);
  dots = [];
  dotVersion = dotVersion + 1;
}

export function start(now: f64): void {
  generate();
  ballR = BALLS[size];
  startX = centreX(0);
  startY = centreY(0);
  goalX = centreX(COLS[size] - 1);
  goalY = centreY(ROWS[size] - 1);
  ballX = startX;
  ballY = startY;
  vx = 0.0;
  vy = 0.0;
  ballScale = 1.0;
  state = PLAYING;
  stateMs = now;
  elapsedMs = 0.0;
  started = false;
  newBest = false;
}

export function open(now: f64): void {
  size = 0;
  start(now);
}

function resize(now: f64, next: i32): void {
  size = clamp(next, 0, SIZES - 1);
  start(now);
  device.tone(1200, 20);
}

/** Pushes the ball out of one wall; returns the impact speed. */
function collide(w: Shape): f64 {
  const left = f64(w.x);
  const top = f64(w.y);
  const right = left + f64(w.w);
  const bottom = top + f64(w.h);
  const cx = clamp(ballX, left, right);
  const cy = clamp(ballY, top, bottom);
  let dx = ballX - cx;
  let dy = ballY - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= ballR * ballR) {
    return 0.0;
  }
  let dist = sqrt(d2);
  if (dist < 0.0001) {
    // The centre is inside the wall: leave along the shallowest side.
    const toLeft = ballX - left;
    const toRight = right - ballX;
    const toTop = ballY - top;
    const toBottom = bottom - ballY;
    const least = min(min(toLeft, toRight), min(toTop, toBottom));
    dx = 0.0;
    dy = 0.0;
    if (least === toLeft) {
      dx = -1.0;
    } else if (least === toRight) {
      dx = 1.0;
    } else if (least === toTop) {
      dy = -1.0;
    } else {
      dy = 1.0;
    }
    dist = 1.0;
  }
  const nx = dx / dist;
  const ny = dy / dist;
  ballX = cx + nx * ballR;
  ballY = cy + ny * ballR;
  const vn = vx * nx + vy * ny;
  if (vn >= 0.0) {
    return 0.0;
  }
  vx = vx - (1.0 + BOUNCE) * vn * nx;
  vy = vy - (1.0 + BOUNCE) * vn * ny;
  return -vn;
}

function roll(dt: f64, now: f64): void {
  // +X of the board is the right edge and +Y the top edge; at rest the sensor
  // reads the reaction to gravity, so the ball rolls the other way.
  let ax = device.imuOk ? -device.accelX : 0.0;
  let ay = device.imuOk ? device.accelY : 0.0;
  if (input.dragging() && input.startY >= AREA_Y && input.startY < AREA_Y + AREA_H) {
    ax = clamp((input.x - ballX) / 160.0, -0.6, 0.6);
    ay = clamp((input.y - ballY) / 160.0, -0.6, 0.6);
  }
  vx = vx + ax * PULL * dt;
  vy = vy + ay * PULL * dt;
  const damping = max(1.0 - 1.6 * dt, 0.0);
  vx = vx * damping;
  vy = vy * damping;
  const speed = hypot(vx, vy);
  if (speed > MAX_SPEED) {
    vx = vx * MAX_SPEED / speed;
    vy = vy * MAX_SPEED / speed;
  }
  const steps = clamp(ceil(speed * dt / 4.0), 1, 8);
  const h = dt / f64(steps);
  let impact = 0.0;
  for (let s = 0; s < steps; s++) {
    ballX = ballX + vx * h;
    ballY = ballY + vy * h;
    for (const w of walls) {
      impact = max(impact, collide(w));
    }
  }
  if (impact > 150.0 && now - lastKnockMs > 90.0) {
    lastKnockMs = now;
    device.tone(500 + round(impact), 6);
  }
  if (!started && abs(ballX - startX) + abs(ballY - startY) > 4.0) {
    started = true;
  }
}

function trace(): void {
  const cols = COLS[size];
  const c = clamp(floor((ballX - AREA_X) * f64(cols) / AREA_W), 0, cols - 1);
  const r = clamp(floor((ballY - AREA_Y) * f64(ROWS[size]) / AREA_H), 0, ROWS[size] - 1);
  const cell = r * cols + c;
  if (!visited[cell]) {
    visited[cell] = true;
    push(dots, disc(cell + 1, centreX(c), centreY(r), 5.0, TRACE));
    dotVersion = dotVersion + 1;
  }
}

function finish(): void {
  state = CLEARED;
  const time = round(elapsedMs);
  const previous = bestMs();
  newBest = previous <= 0 || time < previous;
  if (newBest) {
    device.save(device.STORE_BEST + size, time);
  }
  device.tone(1568, 160);
}

/** The bar below the maze: smaller, new, larger. */
function buttons(now: f64): boolean {
  if (input.tapped(24.0, 696.0, 132.0, 52.0)) {
    resize(now, size - 1);
    return true;
  }
  if (input.tapped(174.0, 696.0, 132.0, 52.0)) {
    resize(now, size);
    return true;
  }
  if (input.tapped(324.0, 696.0, 132.0, 52.0)) {
    resize(now, size + 1);
    return true;
  }
  return false;
}

export function update(now: f64, dt: f64): void {
  if (buttons(now)) {
    return;
  }
  if (state === CLEARED) {
    if (input.tapped(AREA_X, AREA_Y, AREA_W, AREA_H)) {
      resize(now, size + 1);
    }
    return;
  }
  if (state === SINKING) {
    const t = clamp((now - stateMs) / SINK_MS, 0.0, 1.0);
    ballX = fromX + (goalX - fromX) * t;
    ballY = fromY + (goalY - fromY) * t;
    ballScale = 1.0 - t;
    if (t >= 1.0) {
      finish();
    }
    return;
  }
  roll(dt, now);
  trace();
  if (started) {
    elapsedMs = elapsedMs + dt * 1000.0;
  }
  if (hypot(ballX - goalX, ballY - goalY) < 12.0) {
    state = SINKING;
    stateMs = now;
    fromX = ballX;
    fromY = ballY;
    device.tone(1047, 60);
  }
}

export function wallList(): Shape[] {
  return copy(walls);
}

export function dotList(): Shape[] {
  return copy(dots);
}

/** "12.3" seconds. */
export function seconds(ms: f64): string {
  const tenths = floor(ms / 100.0);
  return `${idiv(tenths, 10)}.${tenths % 10}`;
}
