// The cover: the time in large digits over a landscape whose sun or moon
// stands where the hour puts it, and a cat that watches the finger.
import { clamp, f64, hypot, idiv, imod, round, sin, type i32 } from "@pocketjs/framework/solid/std";
import * as clock from "./clock";
import * as device from "./device";
import * as input from "./input";
import * as rng from "./rng";

const PI: f64 = 3.141592653589793;

export const AWAKE: i32 = 0;
export const PURRING: i32 = 1;
export const ASLEEP: i32 = 2;

/** The scene's box and the middle of the cat's eyes, page pixels. */
const SCENE_Y: f64 = 296.0;
const CAT_X: f64 = 326.0;
const CAT_Y: f64 = 60.0;
const PURR_MS: f64 = 2600.0;
const BLINK_MS: f64 = 260.0;

export let night: boolean = false;
/** Centre of the sun or moon inside the scene. */
export let orbX: i32 = 0;
export let orbY: i32 = 0;
export let phase: i32 = 4;
export let cat: i32 = 0;
/** Pupil offsets from the middle of each eye. */
export let lookX: i32 = 0;
export let lookY: i32 = 0;

let purrUntil: f64 = -1.0;
let purrStep: i32 = 0;
let blinkAt: f64 = 4000.0;

export function open(now: f64): void {
  purrUntil = -1.0;
  blinkAt = now + 3000.0;
}

function sky(): void {
  const h = f64(device.hour) + f64(device.minute) / 60.0;
  night = device.hour < 6 || device.hour >= 19;
  // The sun crosses the scene from 6 to 19 o'clock, the moon from 19 to 6.
  const t = night ? (h >= 19.0 ? h - 19.0 : h + 5.0) / 11.0 : (h - 6.0) / 13.0;
  orbX = round(56.0 + 330.0 * t);
  orbY = round(128.0 - 66.0 * sin(PI * t));
  phase = clock.moonPhase(device.year, device.month, device.day, device.hour);
}

export function update(now: f64): void {
  sky();
  const tired = night || (device.battery_level >= 0 && device.battery_level < 15 && !device.battery_external);
  if (input.tapped(CAT_X, SCENE_Y + CAT_Y, 128.0, 128.0)) {
    purrUntil = now + PURR_MS;
    purrStep = 0;
  }
  if (now < purrUntil) {
    cat = tired ? ASLEEP : PURRING;
    // A purr: short low notes, in and out.
    const step = round((PURR_MS - (purrUntil - now)) / 100.0);
    if (step !== purrStep) {
      purrStep = step;
      if (imod(step, 2) === 0) {
        device.tone(imod(idiv(step, 6), 2) === 0 ? 110 : 98, 60);
      }
    }
    return;
  }
  if (tired) {
    cat = ASLEEP;
    return;
  }
  cat = AWAKE;
  if (input.down) {
    const dx = input.x - (CAT_X + 64.0);
    const dy = input.y - (SCENE_Y + CAT_Y + 39.0);
    const far = hypot(dx, dy);
    lookX = far < 1.0 ? 0 : round(clamp(far / 20.0, 0.0, 4.0) * dx / far);
    lookY = far < 1.0 ? 0 : round(clamp(far / 20.0, 0.0, 4.0) * dy / far);
    blinkAt = now + 4000.0;
  } else if (now > blinkAt) {
    // The panel rests between blinks, 5 to 14 seconds.
    cat = PURRING;
    if (now > blinkAt + BLINK_MS) {
      blinkAt = now + rng.range(5000.0, 14000.0);
      lookX = rng.int(7) - 3;
      lookY = rng.int(4) - 1;
      cat = AWAKE;
    }
  }
}

/** The cat says something while it is stroked. */
export function speaking(now: f64): boolean {
  return now < purrUntil;
}

/** The page of the contents entry under a tap, or 0. Entries 2..9 stand in two
 * columns of four. */
export function entry(): i32 {
  if (!input.tap || input.startY < 578.0 || input.startY >= 750.0) {
    return 0;
  }
  const row = idiv(round(input.startY - 578.0), 43);
  return (input.startX < 240.0 ? 2 : 6) + (row > 3 ? 3 : row);
}
