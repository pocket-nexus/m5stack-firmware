// Echo: a hand scroll that the microphone paints. Sound pushes four ridges
// along, the nearest fastest, and its loudness sets the height of the hills
// that come in from the right. In silence the scroll stands still, and the
// panel, which draws moving grays as black and white dots, lets the four
// tones of ink dry. A clap startles birds.
import { clamp, copy, cos, exp, f64, len, max, push, removeAt, round, sin, type Color, type i32 } from "@pocketjs/framework/solid/std";
import * as device from "./device";
import * as rng from "./rng";
import { box, line } from "./shape";
import type { Shape } from "./types";

const BARS: i32 = 50;
const BAR: f64 = 10.0;
export const BOTTOM: i32 = 640;
/** Sound counts from this far above the quiet of the room, and is as loud as
 * it gets this much higher. */
const ABOVE_DB: f64 = 7.0;
const RANGE_DB: f64 = 24.0;
/** Ridges from far to near: base height, height that sound adds, pace. */
const BASE: f64[] = [250.0, 176.0, 106.0, 40.0];
const RISE: f64[] = [150.0, 150.0, 130.0, 110.0];
const PACE: f64[] = [0.22, 0.4, 0.65, 1.0];
const TONES: Color[] = ["#cccccc", "#999999", "#555555", "#000000"];
const INK: Color = "#000000";
const BIRD_S: f64 = 4.0;

/** Scroll of each ridge, px to the left, 0..BAR. */
export let shift: f64[] = [0.0, 0.0, 0.0, 0.0];
/** Changes when a ridge gets a new bar. */
export let versions: i32[] = [0, 0, 0, 0];
/** Loudness, 0..1. */
export let level: f64 = 0.0;
export let wet: boolean = false;
/** Time of the last sound, ms. */
export let heardMs: f64 = 0.0;

let far: f64[] = [];
let mid: f64[] = [];
let low: f64[] = [];
let near: f64[] = [];
/** Slow wave of each ridge's own shape. */
let phase: f64[] = [0.0, 1.3, 2.9, 4.1];
let last: f64[] = [0.0, 0.0, 0.0, 0.0];
let envelope: f64 = 0.0;
let calm: f64 = 0.0;
let birdX: f64[] = [];
let birdY: f64[] = [];
let birdAge: f64[] = [];

/** The height of a ridge's next bar. */
function next(ridge: i32, sound: f64): f64 {
  phase[ridge] = phase[ridge] + 0.13 + 0.05 * f64(ridge);
  const p = phase[ridge];
  const own = 0.5 + 0.3 * sin(p) + 0.2 * sin(p * 2.3 + 1.0);
  // Half of the last bar stays in the next one, so that hills have slopes.
  const height = BASE[ridge] + RISE[ridge] * (0.32 * own + 0.9 * sound) + rng.range(-3.0, 3.0);
  last[ridge] = last[ridge] > 0.0 ? last[ridge] + (height - last[ridge]) * 0.5 : height;
  return last[ridge];
}

function shiftIn(ridge: i32, height: f64): void {
  if (ridge === 0) {
    removeAt(far, 0);
    push(far, height);
  } else if (ridge === 1) {
    removeAt(mid, 0);
    push(mid, height);
  } else if (ridge === 2) {
    removeAt(low, 0);
    push(low, height);
  } else {
    removeAt(near, 0);
    push(near, height);
  }
  versions[ridge] = versions[ridge] + 1;
}

export function open(now: f64): void {
  if (len(near) === 0) {
    // A first landscape, as if somebody had just hummed.
    for (let i = 0; i < BARS; i++) {
      const hum = max(sin(f64(i) * 0.19 + 0.4), 0.0) * 0.55;
      push(far, next(0, hum * 0.8));
      push(mid, next(1, max(sin(f64(i) * 0.15 + 2.6), 0.0) * 0.5));
      push(low, next(2, max(sin(f64(i) * 0.21 + 4.4), 0.0) * 0.45));
      push(near, next(3, max(sin(f64(i) * 0.12 + 1.2), 0.0) * 0.35));
    }
  }
  birdX = [];
  birdY = [];
  birdAge = [];
  envelope = 0.0;
  calm = 0.0;
  heardMs = now;
  device.setMic(true);
}

export function close(): void {
  device.setMic(false);
}

function startle(): void {
  if (len(birdX) > 0) {
    return;
  }
  const x = rng.range(90.0, 250.0);
  for (let i = 0; i < 5; i++) {
    push(birdX, x + rng.range(-36.0, 36.0));
    push(birdY, f64(BOTTOM) - 300.0 + rng.range(-24.0, 24.0));
    push(birdAge, -0.09 * f64(i));
  }
}

export function update(now: f64, dt: f64): void {
  // The threshold follows the room, whatever the microphone's gain is: `calm`
  // falls fast and rises slowly.
  const heard = device.micOn && device.micDb > -95.0;
  if (heard) {
    calm = device.micDb < calm ? calm + (device.micDb - calm) * 0.2 : calm + 0.5 * dt;
  }
  const target = heard ? clamp((device.micDb - calm - ABOVE_DB) / RANGE_DB, 0.0, 1.0) : 0.0;
  if (target > 0.55 && envelope < 0.2) {
    startle();
  }
  envelope = target > envelope ? envelope + (target - envelope) * 0.6 : envelope * exp(-3.2 * dt);
  level = envelope;
  const speed = envelope > 0.03 ? 24.0 + 96.0 * envelope : 0.0;
  wet = speed > 0.0;
  if (wet) {
    heardMs = now;
  }
  for (let ridge = 0; ridge < 4; ridge++) {
    shift[ridge] = shift[ridge] + speed * PACE[ridge] * dt;
    if (shift[ridge] >= BAR) {
      shift[ridge] = shift[ridge] - BAR;
      shiftIn(ridge, next(ridge, envelope));
    }
  }
  for (let i = 0; i < len(birdAge); i++) {
    birdAge[i] = birdAge[i] + dt;
    if (birdAge[i] > 0.0) {
      birdX[i] = birdX[i] + (62.0 + 9.0 * f64(i)) * dt;
      birdY[i] = birdY[i] - (58.0 - 8.0 * birdAge[i] + 6.0 * f64(i % 2)) * dt;
    }
  }
  if (len(birdAge) > 0 && birdAge[0] > BIRD_S) {
    birdX = [];
    birdY = [];
    birdAge = [];
  }
}

/** The bars of one ridge, from its height down to the scroll's edge. */
function bars(heights: f64[], tone: Color): Shape[] {
  const out: Shape[] = [];
  for (let i = 0; i < len(heights); i++) {
    const h = round(heights[i]);
    push(out, box(i + 1, i * 10, BOTTOM - h, 10, h, tone));
  }
  return out;
}

export function ridgeBars(ridge: i32): Shape[] {
  if (ridge === 0) {
    return bars(far, TONES[0]);
  }
  if (ridge === 1) {
    return bars(mid, TONES[1]);
  }
  if (ridge === 2) {
    return bars(low, TONES[2]);
  }
  return bars(near, TONES[3]);
}

/** Each bird is two strokes that beat. */
export function birds(): Shape[] {
  const out: Shape[] = [];
  for (let i = 0; i < len(birdAge); i++) {
    if (birdAge[i] > 0.0) {
      const beat = 5.0 * sin(birdAge[i] * 13.0 + f64(i));
      const reach = 12.0 + 1.5 * cos(f64(i));
      push(out, line(i * 2 + 1, birdX[i] - reach, birdY[i] - beat, birdX[i], birdY[i], 3.0, INK));
      push(out, line(i * 2 + 2, birdX[i], birdY[i], birdX[i] + reach, birdY[i] - beat, 3.0, INK));
    }
  }
  return out;
}

export function shiftOf(ridge: i32): i32 {
  return -round(shift[ridge]);
}

/** One line on the state of the picture. */
export function caption(): string {
  if (!device.micOn) {
    return "Waiting for the microphone";
  }
  return wet ? "Sound moves the scroll" : "Silence lets the ink dry";
}
