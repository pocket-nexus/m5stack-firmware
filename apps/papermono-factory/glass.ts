// The hourglass. Sand runs from the bulb that is up to the one that is down:
// the accelerometer says which, so the glass is turned by turning the board.
// A tap on the glass turns it as well. When the upper bulb is empty the board
// plays a short tune.
//
// The sand is drawn as rows. A bulb has ROWS rows, counted from the neck.
import { clamp, copy, f64, idiv, imod, max, min, pow, push, round, sin, type Color, type i32 } from "@pocketjs/framework/solid/std";
import * as clock from "./clock";
import * as device from "./device";
import * as input from "./input";
import { box, disc } from "./shape";
import type { Shape } from "./types";

const PI: f64 = 3.141592653589793;
export const CHOICES: i32 = 5;
const MINUTES: i32[] = [1, 3, 5, 10, 25];

/** The glass picture's middle and neck on the page. */
const CENTRE: f64 = 240.0;
const NECK: f64 = 390.0;
const REACH: f64 = 216.0;
const ROWS: i32 = 54;
const ROW: f64 = 4.0;
/** Part of a bulb's area that all the sand takes. */
const LOAD: f64 = 0.62;
const DARK: Color = "#000000";
const PALE: Color = "#666666";

const TUNE: i32[] = [784, 880, 1047, 1319, 1047, 1319, 1568];
/** The tune plays three times. */
const NOTES: i32 = 21;

export let choice: i32 = 1;
/** Sand in the bulb at the top of the display, 0..1; the rest is below. */
export let top: f64 = 1.0;
/** The sand falls towards the display's bottom edge. */
export let falls: boolean = true;
export let running: boolean = true;
export let done: boolean = false;
/** Changes when the sand moves at once: a turn, or another time. */
export let version: i32 = 0;

let tuneStep: i32 = 21;
let tuneMs: f64 = 0.0;
let area: f64 = 0.0;
let grain: f64 = 0.0;
/** Rows between the neck and the top of the heap. */
let peak: i32 = 54;
let out: Shape[] = [];

/** Half of the inside width at a distance from the neck: the outline that
 * tools/art.ts draws. */
function half(distance: f64): f64 {
  const u = clamp(distance / REACH, 0.0, 1.0);
  const bulb = pow(max(sin(min(u / 0.62, 1.0) * PI / 2.0), 0.0), 1.35);
  const over = (u - 0.86) / 0.14;
  const shoulder = u > 0.86 ? 1.0 - over * over * 0.1 : 1.0;
  return 5.0 + 95.0 * bulb * shoulder;
}

function rowHalf(row: i32): f64 {
  return half((f64(row) + 0.5) * ROW);
}

export function seconds(): i32 {
  return MINUTES[choice] * 60;
}

/** Sand still to fall, 0..1. */
export function left(): f64 {
  return falls ? top : 1.0 - top;
}

export function remaining(): string {
  return clock.minutes(round(left() * f64(seconds()) + 0.49));
}

export function minutesOf(index: i32): i32 {
  return MINUTES[index];
}

/** The tune for the end of the time is playing. */
export function ringing(): boolean {
  return tuneStep < NOTES;
}

/** Ends the tune and its light. */
function hush(): void {
  if (ringing()) {
    tuneStep = NOTES;
    device.setLed(0, 0, 0);
  }
}

export function close(): void {
  hush();
}

function refill(): void {
  version = version + 1;
  top = falls ? 1.0 : 0.0;
  running = true;
  done = false;
  hush();
}

export function open(now: f64): void {
  if (area === 0.0) {
    for (let i = 0; i < ROWS; i++) {
      area = area + rowHalf(i);
    }
  }
  if (done) {
    refill();
  }
}

export function update(now: f64, dt: f64): void {
  for (let i = 0; i < CHOICES; i++) {
    if (input.tapped(24.0 + 88.0 * f64(i), 688.0, 80.0, 60.0)) {
      choice = i;
      refill();
      device.tone(1047, 20);
    }
  }
  let turned = false;
  if (input.tapped(100.0, 126.0, 280.0, 530.0)) {
    top = 1.0 - top;
    turned = true;
  }
  if (device.imuOk) {
    // Lying flat, the glass keeps the direction it had.
    if (device.accelY < -0.5 && falls) {
      falls = false;
      turned = true;
    } else if (device.accelY > 0.5 && !falls) {
      falls = true;
      turned = true;
    }
  }
  if (turned) {
    version = version + 1;
    device.tone(523, 30);
    done = false;
    running = left() > 0.0;
    hush();
  }
  if (running) {
    const step = dt / f64(seconds());
    top = clamp(falls ? top - step : top + step, 0.0, 1.0);
    // The grains jump for a minute after a touch; then the panel only follows
    // the level of the sand.
    if (now - input.lastMs < 60000.0) {
      grain = grain + dt * 3.0;
      if (grain >= 1.0) {
        grain = grain - 1.0;
      }
    }
    if (left() <= 0.0) {
      running = false;
      done = true;
      tuneStep = 0;
      tuneMs = now;
    }
  }
  if (ringing() && now >= tuneMs) {
    device.tone(TUNE[imod(tuneStep, 7)], 130);
    device.setLed(imod(tuneStep, 2) === 0 ? 255 : 0, 0, 0);
    tuneStep = tuneStep + 1;
    tuneMs = tuneMs + (imod(tuneStep, 7) === 0 ? 700.0 : 160.0);
    if (tuneStep === NOTES) {
      device.setLed(0, 0, 0);
    }
  }
}

/** Page y of a row's upper edge; `up` is the bulb at the display's top. */
function rowY(row: i32, up: boolean): i32 {
  const distance = f64(row) * ROW;
  return round(up ? NECK - distance - ROW : NECK + distance);
}

function addRow(row: i32, up: boolean, width: f64): void {
  const w = round(width) * 2;
  if (w > 3) {
    // Every sixth row is gray once the panel has rested: the layers of sand.
    push(out, box((up ? 100 : 200) + row, round(CENTRE) - idiv(w, 2), rowY(row, up), w, 4, imod(row, 6) === 5 ? PALE : DARK));
  }
}

/** Sand that stands on the neck and sinks. */
function source(amount: f64, up: boolean): void {
  let rest = amount * area * LOAD;
  for (let row = 0; row < ROWS && rest > 0.0; row++) {
    const width = rowHalf(row);
    if (rest > width * 0.5) {
      addRow(row, up, width + 3.0);
    }
    rest = rest - width;
  }
}

/** Sand that lies on the cap as a heap with a cone on top. */
function heap(amount: f64, up: boolean): void {
  const target = amount * area * LOAD;
  peak = ROWS;
  if (target <= 0.0) {
    return;
  }
  // The heap's peak is `peak` rows from the neck: search the first that holds
  // the sand, from the lowest up.
  peak = ROWS - 1;
  while (peak > 0 && heapArea() < target) {
    peak = peak - 1;
  }
  for (let row = peak; row < ROWS; row++) {
    addRow(row, up, heapHalf(row));
  }
}

function heapHalf(row: i32): f64 {
  return min(3.0 + f64(row - peak) * ROW * 1.7, rowHalf(row) + 3.0);
}

function heapArea(): f64 {
  let sum = 0.0;
  for (let row = peak; row < ROWS; row++) {
    sum = sum + heapHalf(row);
  }
  return sum;
}

/** The sand of both bulbs. Changes about once a second. */
export function sand(): Shape[] {
  out = [];
  const amount = left();
  source(amount, falls);
  heap(1.0 - amount, !falls);
  return copy(out);
}

/** The stream, and three grains that jump off the heap. */
export function grains(): Shape[] {
  out = [];
  if (running) {
    const length = round(f64(peak) * ROW);
    push(out, box(1, 239, round(falls ? NECK : NECK - f64(length)), 2, length, DARK));
    const foot = falls ? NECK + f64(length) : NECK - f64(length);
    const way = falls ? 1.0 : -1.0;
    for (let i = 0; i < 3; i++) {
      let t = grain + f64(i) / 3.0;
      if (t >= 1.0) {
        t = t - 1.0;
      }
      const side = i === 1 ? -1.0 : 1.0;
      push(out, disc(2 + i, CENTRE + side * (4.0 + 20.0 * t), foot - way * (16.0 * sin(PI * t) - 12.0 * t * t), 2.0, DARK));
    }
  }
  return copy(out);
}
