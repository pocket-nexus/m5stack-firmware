// Device state module (docs/APP-HOST.md): every host-provided value and every
// request to the host. In JS mode main.tsx delivers the values through the
// host* functions; in AOT mode the Rust host writes the fields directly.
// Models reach the hardware only through this module.
//
// Two publishers fill the fields: the drivers of the PaperMono target
// (`<instance>_<member>`, @pocketjs/targets drivers/) and the plugin
// native/papermono_factory (the names without an underscore). The plugin
// publishes `bridged` (1) before the application starts. Without it, app.ts
// advances `uptimeMs` itself (desktop previews).
import { clear, copy, f64, i32, len, push, type f32 } from "@pocketjs/framework/solid/std";

// Slots of the `store` array (NVS namespace "papermono", key "store").
export const STORE_BEST: i32 = 0; // fastest labyrinth per size 1..5, ms: slots 0..4
export const STORE_MUTE: i32 = 5; // 1: the sounds are off

// ------------------------------ board → app --------------------------------

/** True when a board publishes the fields below. */
export let bridged: boolean = false;
/** esp_timer time of this frame, ms. */
export let uptimeMs: f64 = 0.0;
/** Random seed from esp_random at boot. */
export let seed: f64 = 20261121.0;

/** The panel's touch controller. */
export let pointerX: f64 = 0.0;
export let pointerY: f64 = 0.0;
export let pointerDown: boolean = false;
/** KEY1 (upper) and KEY2 (lower) held at this frame. */
export let key1: boolean = false;
export let key2: boolean = false;

/** RX8130CE: local date and time. The weekday follows from the date. */
export let rtcOk: boolean = false;
export let year: i32 = 2026;
export let month: i32 = 12;
export let day: i32 = 29;
export let hour: i32 = 10;
export let minute: i32 = 9;
export let second: i32 = 0;

/** BMI270, in g: +X towards the right edge, +Y towards the top, +Z out of the screen. */
export let imuOk: boolean = false;
export let accelX: f64 = 0.0;
export let accelY: f64 = 0.0;
export let accelZ: f64 = 1.0;

/** Microphone level of the samples since the previous frame, dBFS. */
export let micOn: boolean = false;
export let micDb: f64 = -96.0;

/** Completed Wi-Fi scans, and the networks of the last one, strongest first. */
export let wifiScans: i32 = 0;
export let wifiNames: string = "";
export let wifiRssi: i32[] = [];

/** Power comes in through USB or the 5 V port. The target's
 * `battery_external` and `battery_charging` stay false beside a battery
 * (@pocketjs/targets c77dfd5 compares the PM1's bit field with 2). */
export let external: boolean = false;

/** 1: a card is in the TF slot, 0: none, -1: not read yet. */
export let sdCard: i32 = -1;
/** 1: PaperMono (NFC reader found), 0: PaperMono Lite, -1: not probed. */
export let variant: i32 = -1;

/** Stored values, STORE_* slots. */
export let store: i32[] = [0, 0, 0, 0, 0, 0, 0, 0];

// Drivers of the target.
export let battery_level: i32 = 76;
export let battery_voltageMv: i32 = 3920;
/** Front light, percent. The driver keeps it in NVS. */
export let backlight_level: i32 = 0;

/** The PM1 charges a battery that is not full. */
export function charging(): boolean {
  return external && battery_level < 100;
}

/** Without a board: advances the clock by one frame. */
export function advance(ms: f64): void {
  uptimeMs = uptimeMs + ms;
}

// ------------------------------ app → board --------------------------------

// Request strings "<name> <arg>...", drained after each frame.
//   of the plugin:
//     imu <0|1>                     stop / start accelerometer reads
//     mic <0|1>                     stop / start microphone capture
//     led <r> <g> <b>               RGB LED, 0..255 (red is on above 127)
//     clock <y> <m> <d> <h> <mi> <weekday>   set the RTC
//     scan                          start a Wi-Fi scan
//     store <slot> <value>          keep a value in NVS
//   of the drivers:
//     tone.play <hz> <ms>, backlight.setLevel <0..100> <0|1>,
//     power.powerOff, power.sleep <ms>, epaper.clean, epaper.chart <ms>
export let requests: string[] = [];

export function request(command: string): void {
  push(requests, command);
}

export function muted(): boolean {
  return store[STORE_MUTE] !== 0;
}

export function tone(hz: i32, ms: i32): void {
  if (!muted()) {
    request(`tone.play ${hz} ${ms}`);
  }
}

export function setLight(percent: i32, keep: boolean): void {
  backlight_level = percent;
  request(keep ? `backlight.setLevel ${percent} 1` : `backlight.setLevel ${percent} 0`);
}

export function setImu(on: boolean): void {
  request(on ? "imu 1" : "imu 0");
}

export function setMic(on: boolean): void {
  request(on ? "mic 1" : "mic 0");
}

export function setLed(red: i32, green: i32, blue: i32): void {
  request(`led ${red} ${green} ${blue}`);
}

/** Sets the board's clock. Until it answers, the fields hold the new time. */
export function setClock(y: i32, mo: i32, d: i32, h: i32, mi: i32, wd: i32): void {
  year = y;
  month = mo;
  day = d;
  hour = h;
  minute = mi;
  second = 0;
  request(`clock ${y} ${mo} ${d} ${h} ${mi} ${wd}`);
}

export function clean(): void {
  request("epaper.clean");
}

/** Keeps a value for the next start. */
export function save(slot: i32, value: i32): void {
  if (slot < 0 || slot >= len(store)) {
    return;
  }
  store[slot] = value;
  request(`store ${slot} ${value}`);
}

// ------------------------------ host entry points --------------------------

export function hostNumber(name: string, value: f64): void {
  switch (name) {
    case "bridged":
      bridged = value !== 0.0;
      break;
    case "uptimeMs":
      uptimeMs = value;
      break;
    case "seed":
      seed = value;
      break;
    case "pointerX":
      pointerX = value;
      break;
    case "pointerY":
      pointerY = value;
      break;
    case "pointerDown":
      pointerDown = value !== 0.0;
      break;
    case "key1":
      key1 = value !== 0.0;
      break;
    case "key2":
      key2 = value !== 0.0;
      break;
    case "rtcOk":
      rtcOk = value !== 0.0;
      break;
    case "year":
      year = i32(value);
      break;
    case "month":
      month = i32(value);
      break;
    case "day":
      day = i32(value);
      break;
    case "hour":
      hour = i32(value);
      break;
    case "minute":
      minute = i32(value);
      break;
    case "second":
      second = i32(value);
      break;
    case "imuOk":
      imuOk = value !== 0.0;
      break;
    case "accelX":
      accelX = value;
      break;
    case "accelY":
      accelY = value;
      break;
    case "accelZ":
      accelZ = value;
      break;
    case "micOn":
      micOn = value !== 0.0;
      break;
    case "micDb":
      micDb = value;
      break;
    case "wifiScans":
      wifiScans = i32(value);
      break;
    case "external":
      external = value !== 0.0;
      break;
    case "sdCard":
      sdCard = i32(value);
      break;
    case "variant":
      variant = i32(value);
      break;
    case "battery_level":
      battery_level = i32(value);
      break;
    case "battery_voltageMv":
      battery_voltageMv = i32(value);
      break;
    case "backlight_level":
      backlight_level = i32(value);
      break;
    default:
      break;
  }
}

export function hostText(name: string, value: string): void {
  if (name === "wifiNames") {
    wifiNames = value;
  }
}

export function hostArray(name: string, values: f32[]): void {
  switch (name) {
    case "store":
      clear(store);
      for (const v of values) {
        push(store, i32(v));
      }
      break;
    case "wifiRssi":
      clear(wifiRssi);
      for (const v of values) {
        push(wifiRssi, i32(v));
      }
      break;
    default:
      break;
  }
}

export function hostEvent(name: string, value: f64): void {}

export function takeRequests(): string[] {
  const taken = copy(requests);
  clear(requests);
  return taken;
}
