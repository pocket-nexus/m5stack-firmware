// The anthology: four short poems, read under a lamp that is the board's front
// light. Its cord is pulled, or tapped, to change the brightness.
import { clamp, f64, max, round, type i32 } from "@pocketjs/framework/solid/std";
import * as device from "./device";
import * as input from "./input";

export const POEMS: i32 = 4;
const LEVELS: i32[] = [0, 15, 45, 100];
const CORD_X: f64 = 424.0;
const CORD_Y: f64 = 176.0;

export let poem: i32 = 0;
/** How far the cord is pulled, px. */
export let pull: i32 = 0;

let holding: boolean = false;
let spring: f64 = 0.0;

/** The step of LEVELS the front light is at. */
export function step(): i32 {
  let at = 0;
  for (let i = 0; i < 4; i++) {
    if (device.backlight_level >= LEVELS[i]) {
      at = i;
    }
  }
  return at;
}

export function nextLight(): void {
  const next = (step() + 1) % 4;
  device.setLight(LEVELS[next], true);
  device.tone(next === 0 ? 700 : 1400, 12);
}

export function percent(): i32 {
  return device.backlight_level;
}

export function open(now: f64): void {
  holding = false;
  spring = 0.0;
  pull = 0;
}

export function update(now: f64, dt: f64): void {
  const onCord = input.inside(input.startX, input.startY, CORD_X - 40.0, CORD_Y - 30.0, 80.0, 150.0);
  if (input.pressed && onCord) {
    holding = true;
  }
  if (holding && input.dragging()) {
    spring = clamp(input.y - input.startY, 0.0, 46.0);
  } else if (holding) {
    holding = false;
    if (input.released && (input.tap || spring > 14.0)) {
      nextLight();
      spring = max(spring, 16.0);
    }
  } else if (spring > 0.0) {
    spring = max(spring - 160.0 * dt, 0.0);
  }
  pull = round(spring);
  if (input.tap && !onCord && input.startY > 112.0 && input.startY < 750.0) {
    poem = (poem + (input.startX < 160.0 ? POEMS - 1 : 1)) % POEMS;
    device.tone(1600, 8);
  }
}
