// Root model of the fidget spinner. It owns every signal the views render;
// spin.ts holds the physics in plain fields and `frame` publishes them once
// per frame.
//
// The spinner is drawn from baked frames (frames.ts, images/spin_*.png):
// Blender rendered the model at fixed studio lights every 0.5° over the
// 120° that its three lobes repeat, and each frame averages the renders a
// turn of `LEVEL_BLUR` degrees covers. A frame therefore carries the
// lighting of its angle and the motion blur of a speed. `frame` picks the
// blur level from the turn of the frame and the frame of that level nearest
// the display phase.
//
// The display phase follows the spinner's angle while it turns at most
// FOLLOW degrees a frame. Faster, it advances by less than the spinner, and
// by at most FOLLOW + REACH (46°) a frame: well under the 60° at which the
// three lobes' turn reads as backwards, and never a whole 120° period, so the
// picture keeps moving forwards at every speed instead of freezing or
// running backwards at the speeds where the lobes line up with the frame
// rate (1,200 rpm turns 120° a frame).
import { createSignal } from "solid-js";
import { abs, exp, f32, f64, floor, frames, i32, imod, push, round, type Deg } from "@pocketjs/framework/solid/std";
import * as device from "./device";
import * as spin from "./spin";
import { LEVEL_BLUR, LEVEL_COUNT, LEVEL_FIRST, LEVEL_FRAMES, LEVEL_STEP } from "./frames";

export interface Tick {
  id: i32;
  angle: Deg;
}

/** Tachometer: 60 ticks over the rim, 50 rpm each. */
const TICKS: i32 = 60;
const RPM_PER_TICK: f64 = 50.0;
/** A level is entered at half its blur per frame and left 15 % below that. */
const ENTER: f64 = 0.5;
const LEAVE: f64 = 0.85;
/** Degrees a frame up to which the display phase follows the angle. */
const FOLLOW: f64 = 20.0;
/** Degrees a frame the phase gains beyond FOLLOW at the highest speeds. */
const REACH: f64 = 26.0;
/** Degrees a frame over which that gain approaches REACH. */
const EASE: f64 = 50.0;

export const [frameIndex, setFrameIndex] = createSignal<i32>(0);
export const [rpmText, setRpmText] = createSignal<string>("0");
export const [turnsText, setTurnsText] = createSignal<string>("0");
export const [bestText, setBestText] = createSignal<string>("0");
export const [lit, setLit] = createSignal<i32>(0);
export const [hint, setHint] = createSignal<boolean>(true);
/** The best-speed label reads NEW BEST for 1.5 s after a record. */
export const [bestFlash, setBestFlash] = createSignal<boolean>(false);
export const [ticks, setTicks] = createSignal<Tick[]>([]);

let level: i32 = 0;
/** The angle the frames show, 0..120. */
let phase: f64 = 0.0;
let lastMs: f64 = 0.0;
let readoutMs: f64 = 0.0;
let flashUntilMs: f64 = 0.0;
/** When the record chime's second note is due (0: none). The program's
 * audio task stops a tone when the next request arrives, so the notes are
 * requested one after the other. */
let chimeAtMs: f64 = 0.0;

function buildTicks(): void {
  const list: Tick[] = [];
  for (let i: i32 = 0; i < TICKS; i++) {
    push(list, { id: i, angle: f32(f64(i) * 6.0) as Deg });
  }
  setTicks(list);
}

/** `perFrame`: degrees the spinner turns in this frame. */
function pickLevel(perFrame: f64): void {
  while (level + 1 < LEVEL_COUNT && perFrame >= LEVEL_BLUR[level + 1] * ENTER) {
    level = level + 1;
  }
  while (level > 0 && perFrame < LEVEL_BLUR[level] * ENTER * LEAVE) {
    level = level - 1;
  }
}

/** The display phase's advance for a turn of `turn` degrees in one frame. */
function phaseStep(turn: f64): f64 {
  if (turn <= FOLLOW) {
    return turn;
  }
  return FOLLOW + REACH * (1.0 - exp((FOLLOW - turn) / EASE));
}

/** Publishes the frame for a frame of `dt` seconds. */
function publishFrame(dt: f64): void {
  const turn = abs(spin.omega) * dt;
  pickLevel(turn);
  const step = phaseStep(turn);
  phase = spin.omega < 0.0 ? phase - step : phase + step;
  // Three lobes: the picture repeats every 120°.
  while (phase >= 120.0) {
    phase = phase - 120.0;
  }
  while (phase < 0.0) {
    phase = phase + 120.0;
  }
  const k = imod(i32(round(phase / LEVEL_STEP[level])), LEVEL_FRAMES[level]);
  setFrameIndex(LEVEL_FIRST[level] + k);
}

function publishReadout(force: boolean): void {
  const now = device.uptimeMs;
  if (!force && now - readoutMs < 100.0) {
    return;
  }
  readoutMs = now;
  const rpm = spin.rpm();
  setRpmText(`${i32(round(rpm))}`);
  setTurnsText(`${i32(floor(spin.turns))}`);
  setBestText(`${i32(round(spin.bestRpm))}`);
  setLit(i32(round(rpm / RPM_PER_TICK)));
  setHint(spin.restMs > 1500.0);
  setBestFlash(now < flashUntilMs);
}

function feedback(): void {
  if (spin.kicked) {
    const strength = i32(40.0 + 60.0 * spin.rpm() / 3000.0);
    device.vibrate(18, strength > 100 ? 100 : strength);
    device.playTone(84, 0.03);
  }
  if (spin.newBest) {
    flashUntilMs = device.uptimeMs + 1500.0;
    publishReadout(true);
    device.playTone(88, 0.06);
    chimeAtMs = device.uptimeMs + 70.0;
    device.vibrate(40, 80);
  }
  if (chimeAtMs > 0.0 && device.uptimeMs >= chimeAtMs) {
    chimeAtMs = 0.0;
    device.playTone(93, 0.09);
  }
}

export function frame(): void {
  device.simulate(1000.0 / 60.0);
  const now = device.uptimeMs;
  let dt = lastMs > 0.0 ? (now - lastMs) / 1000.0 : 1.0 / 60.0;
  lastMs = now;
  if (dt <= 0.0) {
    dt = 1.0 / 60.0;
  }
  if (dt > 0.1) {
    dt = 0.1;
  }
  spin.update(dt);
  publishFrame(dt);
  publishReadout(false);
  feedback();
}

export async function run(): Promise<void> {
  buildTicks();
  publishFrame(1.0 / 60.0);
  publishReadout(true);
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
