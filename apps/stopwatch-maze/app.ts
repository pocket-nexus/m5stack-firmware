// Root model of the tilt maze: rules, timer, best times and the HUD. The
// scene (scene.ts) is data for the native diorama engine; this module reacts
// to the engine's events (a fall, the goal) and to keys and taps, and never
// moves the ball itself: tilt gravity, collisions, the rolling ball, the fall
// animation, sounds, pulses and sparkles all run natively every tick.
//
// Flow: READY (the level is shown, the ball rests) → a tap or KEYB starts it:
// the current pose becomes level, tilt drives gravity and the timer runs →
// a hole: FALLING until the fall animation ends, then the ball restarts on the
// start cell (the clock keeps running) → the goal: CLEARED, best time kept,
// the next level after CLEARED_SECONDS or a tap. Levels 1-3 are hand-made
// (levels.ts); from 4 on, a seeded generator makes an endless series.
import { createSignal } from "solid-js";
import { f32, f64, fixed, floor, frames, i32, len, push } from "@pocketjs/framework/solid/std";
import * as dio from "@pocketjs/framework/diorama";
import { EVENT_ENTER, EVENT_FALLEN, EVENT_SINK } from "@pocketjs/framework/diorama/constants";
import * as device from "./device";
import * as scene from "./scene";
import { generate, parse, pathLength, type Level } from "./maze";
import { LEVEL_COUNT } from "./levels";
import { CLEARED_SECONDS } from "./tuning";

const READY: i32 = 0;
const PLAYING: i32 = 1;
const FALLING: i32 = 2;
const CLEARED: i32 = 3;

export const [levelText, setLevelText] = createSignal<string>("1");
export const [nameText, setNameText] = createSignal<string>("");
export const [timeText, setTimeText] = createSignal<string>("0.0");
export const [bestText, setBestText] = createSignal<string>("--");
export const [message, setMessage] = createSignal<string>("");
export const [detail, setDetail] = createSignal<string>("");
export const [showMessage, setShowMessage] = createSignal<boolean>(true);
export const [cleared, setCleared] = createSignal<boolean>(false);
export const [falls, setFalls] = createSignal<i32>(0);
/** Index of the hidden kit image (KitImages.tsx); it stays 0. */
export const [kitIndex, setKitIndex] = createSignal<i32>(0);

let state: i32 = READY;
/** 0-based level; 0..LEVEL_COUNT-1 hand-made, then endless. */
let level: i32 = 0;
let elapsedMs: f64 = 0.0;
let stateMs: f64 = 0.0;
let lastMs: f64 = 0.0;
let lastKeyA = false;
let lastKeyB = false;
let lastDown = false;
let sound = true;
let haptics = true;
let chimeAtMs: f64 = 0.0;
let shownTick: i32 = -1;
/** Best time per level index in ms, 0 = none. */
let bests: f64[] = [];

function seedOf(index: i32): i32 {
  return 7919 * (index + 1) + 104729;
}

function levelData(index: i32): Level {
  if (index < LEVEL_COUNT) {
    return parse(index);
  }
  // A generated level whose path is short is regenerated from the next seed.
  let seed = seedOf(index);
  let candidate = generate(seed, index - LEVEL_COUNT + 1);
  for (let tries: i32 = 0; tries < 6 && pathLength(candidate) < 14; tries++) {
    seed = seed + 1;
    candidate = generate(seed, index - LEVEL_COUNT + 1);
  }
  return candidate;
}

function seconds(ms: f64): string {
  return fixed(ms / 1000.0, 2);
}

/** The running clock in tenths, truncated, so it changes 10 times a second. */
function tenths(tick: i32): string {
  return fixed(f64(tick) / 10.0, 1);
}

function best(index: i32): f64 {
  return index < len(bests) ? bests[index] : 0.0;
}

function publishBest(): void {
  const b = best(level);
  setBestText(b > 0.0 ? seconds(b) : "--");
}

function load(index: i32): void {
  level = index;
  const data = levelData(index);
  scene.build(data);
  dio.enable(scene.feedbackRules, sound, haptics);
  state = READY;
  elapsedMs = 0.0;
  stateMs = 0.0;
  setLevelText(`${index + 1}`);
  setNameText(data.name);
  setTimeText("0.0");
  setFalls(0);
  publishBest();
  setCleared(false);
  setMessage(index < LEVEL_COUNT ? `Level ${index + 1}` : `Endless ${index - LEVEL_COUNT + 1}`);
  setDetail("Hold level, tap to roll");
  setShowMessage(true);
}

function start(): void {
  dio.calibrate(scene.world);
  dio.tilt(scene.world, true);
  state = PLAYING;
  stateMs = 0.0;
  setShowMessage(false);
}

function restart(): void {
  scene.respawn();
  dio.restore(scene.ballActor);
  dio.tilt(scene.world, false);
  dio.gravity(scene.world, 0.0, 0.0);
  state = READY;
  elapsedMs = 0.0;
  setTimeText("0.0");
  setFalls(0);
  setDetail("Hold level, tap to roll");
  setShowMessage(true);
}

function win(): void {
  state = CLEARED;
  stateMs = 0.0;
  dio.tilt(scene.world, false);
  dio.gravity(scene.world, 0.0, 0.0);
  dio.velocity(scene.ball, 0.0, 0.0);
  while (len(bests) <= level) {
    push(bests, 0.0);
  }
  const record = bests[level] === 0.0 || elapsedMs < bests[level];
  if (record) {
    bests[level] = elapsedMs;
  }
  publishBest();
  setCleared(true);
  setMessage(record ? "New best!" : "Cleared");
  setDetail(`${seconds(elapsedMs)} s`);
  setShowMessage(true);
  // The goal rule played the first note; the second follows.
  chimeAtMs = device.uptimeMs + 110.0;
}

function events(): void {
  for (let i: i32 = 0; i < dio.eventCount(); i++) {
    const type = dio.eventType(i);
    const a = dio.eventA(i);
    if (type === EVENT_SINK && state === PLAYING) {
      state = FALLING;
      stateMs = 0.0;
      setFalls(falls() + 1);
    } else if (type === EVENT_FALLEN && state === FALLING) {
      scene.respawn();
      state = PLAYING;
    } else if (type === EVENT_ENTER && a === scene.goalZone && state === PLAYING) {
      win();
    }
  }
  dio.clearEvents();
}

function input(): void {
  const keyA = device.keyA;
  const keyB = device.keyB;
  const down = device.pointerDown;
  const tap = down && !lastDown;
  if (keyA && !lastKeyA) {
    // Yellow: the current pose becomes level.
    dio.calibrate(scene.world);
  }
  if (keyB && !lastKeyB) {
    // Blue: start, or restart the level.
    if (state === READY) {
      start();
    } else if (state === CLEARED) {
      load(level + 1);
    } else {
      restart();
    }
  } else if (tap) {
    if (state === READY) {
      start();
    } else if (state === CLEARED && stateMs > 400.0) {
      load(level + 1);
    }
  }
  lastKeyA = keyA;
  lastKeyB = keyB;
  lastDown = down;
}

function settings(): void {
  if (device.buttonSfx !== sound || device.buttonVibrate !== haptics) {
    sound = device.buttonSfx;
    haptics = device.buttonVibrate;
    dio.enable(scene.feedbackRules, sound, haptics);
  }
}

export function frame(): void {
  device.simulate(1000.0 / 60.0);
  const now = device.uptimeMs;
  let dt = lastMs > 0.0 ? now - lastMs : 1000.0 / 60.0;
  lastMs = now;
  if (dt <= 0.0 || dt > 100.0) {
    dt = 1000.0 / 60.0;
  }
  stateMs = stateMs + dt;
  events();
  input();
  settings();
  if (state === PLAYING || state === FALLING) {
    elapsedMs = elapsedMs + dt;
    // The readout changes 10 times a second: a HUD text that changes every
    // frame repaints its box every frame. The cleared card and the best
    // times show hundredths.
    const tick = i32(floor(elapsedMs / 100.0));
    if (tick !== shownTick) {
      shownTick = tick;
      setTimeText(tenths(tick));
    }
  }
  if (state === CLEARED && stateMs > CLEARED_SECONDS * 1000.0) {
    load(level + 1);
  }
  if (chimeAtMs > 0.0 && now >= chimeAtMs) {
    chimeAtMs = 0.0;
    device.playTone(91, 0.12);
  }
}

export async function run(): Promise<void> {
  load(0);
  for (let step: i32 = 0; step < 2147483647; step++) {
    await frames(1);
    frame();
  }
}

// Host entry points for the JS-mode bridge (docs/APP-HOST.md).
export function hostNumber(name: string, value: f64): void {
  device.hostNumber(name, value);
}

export function hostText(name: string, value: string): void {
  device.hostText(name, value);
}

export function hostArray(name: string, values: f32[]): void {
  device.hostArray(name, values);
}

export function hostEvent(name: string, value: f64): void {
  device.hostEvent(name, value);
}

export function takeRequests(): string[] {
  return device.takeRequests();
}
