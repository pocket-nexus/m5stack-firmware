// The music box: a punched strip runs down into the comb. PLAY moves it at the
// tune's tempo, the crank moves it by hand, and a tap on the strip punches or
// closes a hole. The buzzer has one voice, so holes in one row are played one
// after the other, lowest first.
import { atan2, copy, f64, floor, hypot, idiv, len, max, min, push, removeAt, round, type Color, type i32 } from "@pocketjs/framework/solid/std";
import * as device from "./device";
import * as input from "./input";
import { box, disc } from "./shape";
import { COLUMNS, HERTZ, LENGTHS, NAMES, SOURCES, TEMPOS, TUNES, holesOf } from "./tunes";
import type { Shape } from "./types";

const PI: f64 = 3.141592653589793;
const STRIP_X: f64 = 60.0;
const PITCH: f64 = 24.0;
export const ROW: f64 = 26.0;
/** Page y at which a hole meets the comb. */
export const COMB_Y: f64 = 540.0;
const STRIP_TOP: f64 = 124.0;
/** Blank paper before the first row. */
const LEAD: f64 = 3.0;
const VISIBLE: i32 = 18;
/** Rows per turn of the crank. */
const PER_TURN: f64 = 8.0;
export const CRANK_X: f64 = 394.0;
export const CRANK_Y: f64 = 694.0;
const RING_MS: f64 = 150.0;
const INK: Color = "#000000";
const RULE: Color = "#bbbbbb";

export let tune: i32 = 0;
export let playing: boolean = false;
/** Rows of the strip that have passed the comb. */
export let position: f64 = 0.0;
/** Changes when the visible holes do. */
export let version: i32 = 0;

let holes: i32[] = [];
let queue: i32[] = [];
let rang: f64[] = [];
let top: i32 = -1;
let cranking: boolean = false;
let crankAt: f64 = 0.0;

function load(next: i32): void {
  tune = (next + TUNES) % TUNES;
  holes = copy(holesOf(tune));
  position = -LEAD;
  queue = [];
  version = version + 1;
  top = -99;
}

export function open(now: f64): void {
  if (len(rang) === 0) {
    for (let i = 0; i < COLUMNS; i++) {
      push(rang, -1000.0);
    }
    load(0);
  }
  playing = false;
  cranking = false;
}

export function close(): void {
  playing = false;
  queue = [];
}

/** Moves the strip and rings the rows that pass the comb. */
function advance(rows: f64): void {
  const before = floor(position);
  position = position + rows;
  const after = floor(position);
  if (after > before) {
    for (const hole of holes) {
      const row = idiv(hole, 16);
      if (row > before && row <= after) {
        push(queue, hole % 16);
      }
    }
  }
  if (position > f64(LENGTHS[tune]) + 1.0) {
    position = -LEAD;
  } else if (position < -LEAD) {
    position = -LEAD;
  }
}

function punch(now: f64): void {
  const column = floor((input.startX - STRIP_X) / PITCH);
  const row = round(position + (COMB_Y - input.startY) / ROW);
  if (column < 0 || column >= COLUMNS || row < 0 || row >= LENGTHS[tune]) {
    return;
  }
  const hole = row * 16 + column;
  version = version + 1;
  for (let i = 0; i < len(holes); i++) {
    if (holes[i] === hole) {
      removeAt(holes, i);
      return;
    }
  }
  push(holes, hole);
  push(queue, column);
}

function crank(): void {
  const dx = input.x - CRANK_X;
  const dy = input.y - CRANK_Y;
  if (input.pressed && hypot(dx, dy) < 84.0) {
    cranking = true;
    playing = false;
    crankAt = atan2(dy, dx);
    return;
  }
  if (!input.dragging()) {
    cranking = false;
    return;
  }
  if (cranking && hypot(dx, dy) > 12.0) {
    const at = atan2(dy, dx);
    let turn = at - crankAt;
    if (turn > PI) {
      turn = turn - 2.0 * PI;
    } else if (turn < -PI) {
      turn = turn + 2.0 * PI;
    }
    crankAt = at;
    advance(turn / (2.0 * PI) * PER_TURN);
  }
}

export function update(now: f64, dt: f64): void {
  if (input.tapped(24.0, 700.0, 56.0, 48.0)) {
    load(tune - 1);
    device.tone(1200, 15);
  } else if (input.tapped(88.0, 700.0, 56.0, 48.0)) {
    load(tune + 1);
    device.tone(1200, 15);
  } else if (input.tapped(152.0, 700.0, 132.0, 48.0)) {
    playing = !playing;
  } else if (input.tapped(STRIP_X, STRIP_TOP, PITCH * f64(COLUMNS), 430.0)) {
    punch(now);
  }
  crank();
  if (playing) {
    advance(dt * 1000.0 / f64(TEMPOS[tune]));
  }
  if (len(queue) > 0) {
    const column = removeAt(queue, 0);
    rang[column] = now;
    device.tone(HERTZ[column], 170);
  }
  const first = floor(position) - 1;
  if (first !== top) {
    top = first;
    version = version + 1;
  }
}

/** The holes and bar lines near the window, relative to the comb at row 0. */
export function strip(): Shape[] {
  const out: Shape[] = [];
  const first = max(top, 0);
  const last = min(top + VISIBLE, LENGTHS[tune]);
  for (let row = first; row <= last; row++) {
    if (row % 8 === 0) {
      push(out, box(4000 + row, 60, round(-f64(row) * ROW) - 14, 360, 2, RULE));
    }
  }
  for (const hole of holes) {
    const row = idiv(hole, 16);
    if (row >= first && row <= last) {
      push(out, disc(hole + 1, STRIP_X + PITCH * (f64(hole % 16) + 0.5), -f64(row) * ROW, 9.0, INK));
    }
  }
  return out;
}

/** The teeth of the comb: long for the low notes; a plucked one is bent. */
export function teeth(now: f64): Shape[] {
  const out: Shape[] = [];
  for (let i = 0; i < COLUMNS; i++) {
    const bent = now - rang[i] < RING_MS;
    push(out, box(i + 1, 64 + i * 24, bent ? 582 : 574, 16, 58 - i * 2, INK));
  }
  return out;
}

/** The handle's place around the crank's axle. */
export function crankTurn(): f64 {
  return position / PER_TURN * 2.0 * PI;
}

export function nameOf(): string {
  return NAMES[tune];
}

export function sourceOf(): string {
  return SOURCES[tune];
}
