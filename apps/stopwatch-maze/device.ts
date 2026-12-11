// Device bridge state (docs/APP-HOST.md) of the maze. The StopWatch program publishes
// the "board → app" fields by name through m5_pocket_bridge_*; the
// application reaches the board only through request(). The program is the
// one that runs the factory application, so it publishes more names than
// this application reads; hostNumber ignores the others.
//
// Until the board publishes `uptimeMs`, `bridged` stays false and the
// application advances `uptimeMs` itself (simulator and preview builds).
//
// The accelerometer does not pass through here: the program sends its samples
// to the diorama engine natively (m5_pocket_app_set_motion), and the engine
// turns them into gravity without a guest call.
import { clear, copy, f64, i32, len, push, type f32 } from "@pocketjs/framework/solid/std";

// ----------------------------- board → app ---------------------------------

/** True once the board publishes `uptimeMs`. */
export let bridged: boolean = false;
/** Monotonic milliseconds since boot. */
export let uptimeMs: f64 = 0.0;

/** Touch contact in logical pixels (466 × 466), published by the host. */
export let pointerDown: boolean = false;
export let pointerX: i32 = 0;
export let pointerY: i32 = 0;

/** Raw key state: KEYA (yellow, left) and KEYB (blue, right). */
export let keyA: boolean = false;
export let keyB: boolean = false;

/** Persistent settings of the factory Settings app, published at boot. They
 *  switch the native feedback rules' tones and motor pulses. */
export let buttonSfx: boolean = true;
export let buttonVibrate: boolean = true;

// ----------------------------- app → board ---------------------------------

export let requests: string[] = [];
/** Returned by takeRequests on the frames without a request. */
const NONE: string[] = [];

export function request(command: string): void {
  push(requests, command);
}

/** A sine tone: MIDI note, seconds. */
export function playTone(midi: i32, seconds: f64): void {
  if (buttonSfx) {
    request(`tone ${midi} ${seconds}`);
  }
}

/** The vibration motor: milliseconds, strength 0..100. */
export function vibrate(ms: i32, strength: i32): void {
  if (buttonVibrate) {
    request(`vibrate ${ms} ${strength}`);
  }
}

// ----------------------------- host entry points ---------------------------

export function hostNumber(name: string, value: f64): void {
  switch (name) {
    case "uptimeMs":
      uptimeMs = value;
      bridged = true;
      break;
    case "pointerDown":
      pointerDown = value !== 0.0;
      break;
    case "pointerX":
      pointerX = i32(value);
      break;
    case "pointerY":
      pointerY = i32(value);
      break;
    case "keyA":
      keyA = value !== 0.0;
      break;
    case "keyB":
      keyB = value !== 0.0;
      break;
    case "buttonSfx":
      buttonSfx = value !== 0.0;
      break;
    case "buttonVibrate":
      buttonVibrate = value !== 0.0;
      break;
    default:
      break;
  }
}

/** The program publishes no text or array this application reads. */
export function hostText(name: string, value: string): void {}

export function hostArray(name: string, values: f32[]): void {}

export function hostEvent(name: string, value: f64): void {
  hostNumber(name, value);
}

/** The requests queued since the last call, oldest first. Most frames have
 *  none and allocate nothing. */
export function takeRequests(): string[] {
  if (len(requests) === 0) {
    return NONE;
  }
  const taken = copy(requests);
  clear(requests);
  return taken;
}

// ----------------------------- simulation ----------------------------------

/** Without a board: advance the clock by one frame. */
export function simulate(frameMs: f64): void {
  if (!bridged) {
    uptimeMs = uptimeMs + frameMs;
  }
}
