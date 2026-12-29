// The night sky: every Wi-Fi network in range is a star. Its name decides
// where it stands, so a network is found in the same place on every look, and
// its signal decides how bright it is. Lines join each star to the nearest
// brighter one, if that is close enough.
import { abs, clamp, codePoints, copy, f64, fromCodePoint, hypot, len, min, push, round, type Color, type i32 } from "@pocketjs/framework/solid/std";
import * as device from "./device";
import * as input from "./input";
import * as rng from "./rng";
import { box, capsule, disc, line } from "./shape";
import type { Label, Shape } from "./types";

const PI: f64 = 3.141592653589793;
const MOST: i32 = 14;
const LEFT: f64 = 34.0;
const RIGHT: f64 = 446.0;
const TOP: f64 = 150.0;
const BOTTOM: f64 = 640.0;
const WHITE: Color = "#ffffff";
const DUST: Color = "#777777";
const THREAD: Color = "#888888";
/** A scan that does not answer. */
const GIVE_UP_MS: f64 = 15000.0;

export let looking: boolean = false;
export let version: i32 = 0;
/** The star that was tapped, or -1. */
export let chosen: i32 = -1;

let seen: i32 = 0;
let askedMs: f64 = 0.0;
let names: string[] = [];
let starX: f64[] = [];
let starY: f64[] = [];
let dust: Shape[] = [];

export function count(): i32 {
  return len(starX);
}

function split(): void {
  names = [];
  let word = "";
  for (const code of codePoints(device.wifiNames)) {
    if (code === 10) {
      push(names, word);
      word = "";
    } else {
      word = word + fromCodePoint(code);
    }
  }
  if (len(word) > 0) {
    push(names, word);
  }
}

function hash(name: string): i32 {
  let h: i32 = 7;
  for (const code of codePoints(name)) {
    h = (h * 31 + code) % 65521;
  }
  return h;
}

/** Another star or its name is in the way of (x, y). */
function crowded(x: f64, y: f64): boolean {
  for (let i = 0; i < len(starX); i++) {
    if (abs(starY[i] - y) < 30.0 && abs(starX[i] - x) < 230.0) {
      return true;
    }
  }
  return false;
}

function place(): void {
  starX = [];
  starY = [];
  const n = min(min(len(names), len(device.wifiRssi)), MOST);
  for (let i = 0; i < n; i++) {
    let h = hash(names[i]);
    let x = 0.0;
    let y = 0.0;
    for (let tries = 0; tries < 40; tries++) {
      x = LEFT + (RIGHT - LEFT) * f64(h % 211) / 211.0;
      y = TOP + (BOTTOM - TOP) * f64(h % 499) / 499.0;
      // The moon's corner stays free.
      if (!crowded(x, y) && !(x > 300.0 && y < 270.0)) {
        break;
      }
      h = (h * 31 + 17) % 65521;
    }
    push(starX, x);
    push(starY, y);
  }
  version = version + 1;
}

export function look(now: f64): void {
  looking = true;
  askedMs = now;
  chosen = -1;
  device.request("scan");
}

export function open(now: f64): void {
  if (len(dust) === 0) {
    for (let i = 0; i < 46; i++) {
      const size = rng.int(3) === 0 ? 3 : 2;
      push(dust, box(i + 1, 12 + rng.int(456), 118 + rng.int(600), size, size, DUST));
    }
  }
  look(now);
}

export function update(now: f64): void {
  if (seen !== device.wifiScans) {
    seen = device.wifiScans;
    looking = false;
    split();
    place();
  } else if (looking && now - askedMs > GIVE_UP_MS) {
    looking = false;
  }
  if (input.tapped(300.0, 690.0, 180.0, 60.0)) {
    if (!looking) {
      look(now);
      device.tone(1760, 20);
    }
    return;
  }
  if (input.tap && input.startY > 112.0 && input.startY < 690.0) {
    let nearest = 64.0;
    chosen = -1;
    for (let i = 0; i < len(starX); i++) {
      const far = hypot(starX[i] - input.startX, starY[i] - input.startY);
      if (far < nearest) {
        nearest = far;
        chosen = i;
      }
    }
    if (chosen >= 0) {
      device.tone(1047 + 40 * chosen, 40);
    }
    version = version + 1;
  }
}

export function dustList(): Shape[] {
  return copy(dust);
}

/** Threads first, then each star: a disc with four rays. */
export function stars(): Shape[] {
  const out: Shape[] = [];
  for (let i = 1; i < len(starX); i++) {
    let near = 0;
    let least = 9999.0;
    for (let j = 0; j < i; j++) {
      const far = hypot(starX[i] - starX[j], starY[i] - starY[j]);
      if (far < least) {
        least = far;
        near = j;
      }
    }
    if (least < 260.0) {
      push(out, line(1000 + i, starX[i], starY[i], starX[near], starY[near], 1.0, THREAD));
    }
  }
  for (let i = 0; i < len(starX); i++) {
    const bright = clamp(f64(device.wifiRssi[i] + 95) / 60.0, 0.05, 1.0);
    const r = 2.5 + 5.5 * bright;
    const reach = 10.0 + 34.0 * bright;
    push(out, capsule(i * 3 + 1, starX[i], starY[i], reach, i === chosen ? 3.0 : 2.0, 0.0, WHITE));
    push(out, capsule(i * 3 + 2, starX[i], starY[i], reach, i === chosen ? 3.0 : 2.0, PI / 2.0, WHITE));
    push(out, disc(i * 3 + 3, starX[i], starY[i], r, WHITE));
  }
  return out;
}

/** A name of at most 15 characters. */
function short(name: string): string {
  if (len(name) <= 15) {
    return name;
  }
  let text = "";
  let n = 0;
  for (const code of codePoints(name)) {
    if (n < 14) {
      text = text + fromCodePoint(code);
    }
    n = n + 1;
  }
  return `${text}…`;
}

export function labels(): Label[] {
  const out: Label[] = [];
  for (let i = 0; i < len(starX); i++) {
    const text = short(names[i]);
    // The name stands right of its star, or left of it near the right edge.
    const width = f64(len(text)) * 8.5;
    const x = starX[i] + 18.0 + width < 474.0 ? starX[i] + 16.0 : starX[i] - 16.0 - width;
    push(out, { id: i + 1, x: round(x), y: round(starY[i]) - 22, text: text });
  }
  return out;
}

export function caption(): string {
  if (looking) {
    return "Looking up...";
  }
  if (chosen >= 0 && chosen < len(starX)) {
    return `${short(names[chosen])}, ${device.wifiRssi[chosen]} dBm`;
  }
  if (len(starX) === 0) {
    return "No network in range";
  }
  return len(device.wifiRssi) === 1 ? "1 network" : `${len(device.wifiRssi)} networks`;
}
