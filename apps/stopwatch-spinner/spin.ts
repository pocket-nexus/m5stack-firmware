// Spinner physics and input.
//
// The spinner turns about the screen centre. `angle` is in degrees,
// counter-clockwise positive, `omega` in degrees per second. A finger on the
// body is a friction contact: each frame it pulls `omega` towards the finger's
// own angular speed, so a fast stroke speeds the spinner up, a slow drag
// leads it and a resting finger brakes it. The pull uses a gain that grows
// with the stroke's speed (`flickGain`): a slow drag turns the spinner with
// the finger, a quick flick throws it faster than the finger moved. A finger
// on the hub holds the bearing and leaves the body spinning, as on the toy.
// Without contact the bearing slows the body with a constant torque and a
// torque proportional to the speed.
import { abs, atan2, f64, hypot, max, min } from "@pocketjs/framework/solid/std";
import * as device from "./device";

const CENTER: f64 = 233.0;
/** Contacts nearer the centre hold the hub (px). */
const HUB_RADIUS: f64 = 44.0;
/** Fraction of the gap to the finger's speed closed per 60 Hz frame. */
const DRIVE: f64 = 0.45;
/** A resting finger brakes more gently than a stroke drives. */
const BRAKE: f64 = 0.18;
/** Finger speed (°/s) at which the flick gain reaches 2. */
const GAIN_SPEED: f64 = 320.0;
/** Bearing friction: constant (°/s²) and proportional (1/s) parts. */
const FRICTION: f64 = 55.0;
const DRAG: f64 = 0.045;
/** The fastest spin, 3,000 rpm. */
export const MAX_OMEGA: f64 = 18000.0;
/** Speed a key press adds (°/s): 100 rpm. */
const KEY_KICK: f64 = 600.0;
const RAD: f64 = 57.29577951308232;

export let angle: f64 = 0.0;
export let omega: f64 = 0.0;
/** Whole turns since the spinner last started from rest. */
export let turns: f64 = 0.0;
/** Highest speed since boot, rpm. */
export let bestRpm: f64 = 0.0;
/** Set for one frame when a stroke or key press ends and sped the spinner up. */
export let kicked: boolean = false;
/** Set for one frame when `bestRpm` rises past the previous best by 5 %. */
export let newBest: boolean = false;
/** Milliseconds the spinner has been at rest. */
export let restMs: f64 = 0.0;

let touching: boolean = false;
let onHub: boolean = false;
let lastFinger: f64 = 0.0;
let fingerOmega: f64 = 0.0;
let strokeStart: f64 = 0.0;
let lastA: boolean = false;
let lastB: boolean = false;
let announcedBest: f64 = 0.0;

/** Degrees in (-180, 180]. */
function wrap180(d: f64): f64 {
  let a = d;
  while (a > 180.0) {
    a = a - 360.0;
  }
  while (a <= -180.0) {
    a = a + 360.0;
  }
  return a;
}

/** A stroke's speed mapped to the speed it drives the spinner to. */
function flickGain(v: f64): f64 {
  return v * (1.0 + abs(v) / GAIN_SPEED);
}

export function rpm(): f64 {
  return abs(omega) / 6.0;
}

function touch(dt: f64): void {
  const dx = f64(device.pointerX) - CENTER;
  const dy = CENTER - f64(device.pointerY);
  const finger = atan2(dy, dx) * RAD;
  const hub = hypot(dx, dy) < HUB_RADIUS;
  if (!touching) {
    touching = true;
    onHub = hub;
    lastFinger = finger;
    fingerOmega = 0.0;
    strokeStart = omega;
    return;
  }
  if (onHub) {
    return;
  }
  const measured = wrap180(finger - lastFinger) / dt;
  lastFinger = finger;
  fingerOmega = fingerOmega + (measured - fingerOmega) * 0.6;
  const target = flickGain(fingerOmega);
  const still = abs(fingerOmega) < 30.0;
  const k = still ? BRAKE : DRIVE;
  // The per-frame fraction scaled to the frame's length.
  const pull = min(1.0, k * dt * 60.0);
  omega = omega + (target - omega) * pull;
}

function release(): void {
  if (touching && !onHub && abs(omega) > abs(strokeStart) + 120.0) {
    kicked = true;
  }
  touching = false;
}

function keys(): void {
  const a = device.keyA;
  const b = device.keyB;
  if (a && !lastA) {
    omega = omega + KEY_KICK;
    kicked = true;
  }
  if (b && !lastB) {
    omega = omega - KEY_KICK;
    kicked = true;
  }
  lastA = a;
  lastB = b;
}

/** One frame of `dt` seconds. */
export function update(dt: f64): void {
  kicked = false;
  newBest = false;
  const wasResting = abs(omega) < 1.0;
  if (device.pointerDown) {
    touch(dt);
  } else {
    release();
  }
  keys();
  if (!touching || onHub) {
    const slow = (FRICTION + DRAG * abs(omega)) * dt;
    omega = abs(omega) <= slow ? 0.0 : omega - (omega > 0.0 ? slow : -slow);
  }
  omega = max(-MAX_OMEGA, min(MAX_OMEGA, omega));
  if (wasResting && abs(omega) >= 1.0) {
    turns = 0.0;
  }
  const step = omega * dt;
  angle = angle + step;
  while (angle >= 360.0) {
    angle = angle - 360.0;
  }
  while (angle < 0.0) {
    angle = angle + 360.0;
  }
  turns = turns + abs(step) / 360.0;
  restMs = abs(omega) < 1.0 && !touching ? restMs + dt * 1000.0 : 0.0;
  const now = rpm();
  if (now > bestRpm) {
    bestRpm = now;
  }
  // Announce a record once the spin stops climbing past it.
  if (!touching && bestRpm >= 300.0 && bestRpm > announcedBest * 1.05 && now < bestRpm * 0.98) {
    announcedBest = bestRpm;
    newBest = true;
  }
}

/** A finger is on the body or the hub. */
export function isTouching(): boolean {
  return touching;
}

export function reset(): void {
  angle = 0.0;
  omega = 0.0;
  turns = 0.0;
  restMs = 0.0;
}

/** Sets the speed directly (preview tours). */
export function setOmega(value: f64): void {
  omega = value;
}
