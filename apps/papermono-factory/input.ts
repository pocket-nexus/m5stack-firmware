// Touch and keys, decoded once per frame from the raw device fields.
//
// A tap is a touch that ends within TAP_MS and never leaves a TAP_PX box
// around its start. A swipe is a fast horizontal move; pages that use drags
// call `noSwipe`. A key acts on release (a click) or once after HOLD_MS.
import { abs, type f64 } from "@pocketjs/framework/solid/std";
import * as device from "./device";

const TAP_MS: f64 = 500.0;
const TAP_PX: f64 = 18.0;
const SWIPE_PX: f64 = 90.0;
const SWIPE_MS: f64 = 700.0;
export const HOLD_MS: f64 = 600.0;

// ---- events of the current frame ----
export let pressed: boolean = false;
export let released: boolean = false;
export let tap: boolean = false;
export let swipeLeft: boolean = false;
export let swipeRight: boolean = false;
export let click1: boolean = false;
export let click2: boolean = false;
export let hold1: boolean = false;
export let hold2: boolean = false;
/** A touch or key edge this frame. */
export let any: boolean = false;

// ---- state ----
export let down: boolean = false;
export let x: f64 = 0.0;
export let y: f64 = 0.0;
/** Where the current (or last) touch began. */
export let startX: f64 = 0.0;
export let startY: f64 = 0.0;
/** Movement since the previous frame. */
export let moveX: f64 = 0.0;
export let moveY: f64 = 0.0;
/** Time of the last touch or key, ms. */
export let lastMs: f64 = 0.0;

let startMs: f64 = 0.0;
let still: boolean = true;
let ignored: boolean = false;
let one: boolean = false;
let oneSince: f64 = 0.0;
let oneUsed: boolean = false;
let two: boolean = false;
let twoSince: f64 = 0.0;
let twoUsed: boolean = false;

/** Counts as a touch: starts the idle time again. */
export function wake(now: f64): void {
  lastMs = now;
}

/** Clears every event and ignores the touch and keys still down, so that one
 * press does not act on two pages. */
export function swallow(): void {
  pressed = false;
  released = false;
  tap = false;
  swipeLeft = false;
  swipeRight = false;
  click1 = false;
  click2 = false;
  hold1 = false;
  hold2 = false;
  ignored = down;
  oneUsed = one;
  twoUsed = two;
}

export function update(now: f64): void {
  const wasDown = down;
  pressed = false;
  released = false;
  tap = false;
  swipeLeft = false;
  swipeRight = false;
  click1 = false;
  click2 = false;
  hold1 = false;
  hold2 = false;
  moveX = 0.0;
  moveY = 0.0;

  if (device.pointerDown) {
    if (!wasDown) {
      down = true;
      pressed = true;
      ignored = false;
      still = true;
      startMs = now;
      startX = device.pointerX;
      startY = device.pointerY;
    } else {
      moveX = device.pointerX - x;
      moveY = device.pointerY - y;
    }
    x = device.pointerX;
    y = device.pointerY;
    if (abs(x - startX) > TAP_PX || abs(y - startY) > TAP_PX) {
      still = false;
    }
  } else if (wasDown) {
    down = false;
    if (!ignored) {
      released = true;
      tap = still && now - startMs < TAP_MS;
      const across = x - startX;
      if (now - startMs < SWIPE_MS && abs(across) > SWIPE_PX && abs(across) > 2.0 * abs(y - startY)) {
        swipeLeft = across < 0.0;
        swipeRight = across > 0.0;
      }
    }
    ignored = false;
  }
  if (ignored) {
    moveX = 0.0;
    moveY = 0.0;
  }

  if (device.key1 && !one) {
    one = true;
    oneSince = now;
    oneUsed = false;
  } else if (device.key1 && !oneUsed && now - oneSince >= HOLD_MS) {
    oneUsed = true;
    hold1 = true;
  } else if (!device.key1 && one) {
    one = false;
    click1 = !oneUsed;
  }
  if (device.key2 && !two) {
    two = true;
    twoSince = now;
    twoUsed = false;
  } else if (device.key2 && !twoUsed && now - twoSince >= HOLD_MS) {
    twoUsed = true;
    hold2 = true;
  } else if (!device.key2 && two) {
    two = false;
    click2 = !twoUsed;
  }

  any = down || released || one || two || click1 || click2;
  if (any) {
    lastMs = now;
  }
}

/** A touch that began after the page opened is on the glass. */
export function dragging(): boolean {
  return down && !ignored;
}

/** The point (px, py) is inside the box. */
export function inside(px: f64, py: f64, left: f64, top: f64, width: f64, height: f64): boolean {
  return px >= left && px < left + width && py >= top && py < top + height;
}

/** A tap inside the box this frame. */
export function tapped(left: f64, top: f64, width: f64, height: f64): boolean {
  return tap && inside(startX, startY, left, top, width, height);
}
