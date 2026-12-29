// The colophon: what the board is made of, read live, and its switches. The
// clock is set here, in five fields.
import { clamp, f32, f64, fixed, idiv, min, push, round, type i32 } from "@pocketjs/framework/solid/std";
import * as clock from "./clock";
import * as device from "./device";
import * as input from "./input";
import * as verse from "./verse";
import type { Fact } from "./types";

export const NONE: i32 = 0;
export const POWER_OFF: i32 = 1;

const COLOURS: string[] = ["off", "red", "green", "blue", "white"];

export let led: i32 = 0;
/** Clock setting: the panel is open, and the chosen field (year, month, day,
 * hour, minute). */
export let setting: boolean = false;
export let fields: i32[] = [2026, 1, 1, 0, 0];

function shine(): void {
  device.setLed(led === 1 || led === 4 ? 255 : 0, led === 2 || led === 4 ? 90 : 0, led === 3 || led === 4 ? 110 : 0);
}

export function open(now: f64): void {
  setting = false;
  if (led !== 0) {
    // The hourglass uses the LED, too.
    shine();
  }
  device.setImu(true);
  device.setMic(true);
}

export function close(): void {
  device.setImu(false);
  device.setMic(false);
}

function lamp(): void {
  led = (led + 1) % 5;
  shine();
}

function startSetting(): void {
  setting = true;
  fields = [device.year, device.month, device.day, device.hour, device.minute];
}

function wrap(value: i32, low: i32, high: i32): i32 {
  return value < low ? high : value > high ? low : value;
}

function change(field: i32, by: i32): void {
  const value = fields[field] + by;
  if (field === 0) {
    fields[0] = clamp(value, 2024, 2099);
  } else if (field === 1) {
    fields[1] = wrap(value, 1, 12);
  } else if (field === 2) {
    fields[2] = wrap(value, 1, clock.monthDays(fields[0], fields[1]));
  } else if (field === 3) {
    fields[3] = wrap(value, 0, 23);
  } else {
    fields[4] = wrap(value, 0, 59);
  }
  fields[2] = min(fields[2], clock.monthDays(fields[0], fields[1]));
  device.tone(1400, 8);
}

function updateSetting(): void {
  for (let i = 0; i < 5; i++) {
    const x = 28.0 + 86.0 * f64(i);
    if (input.tapped(x, 516.0, 80.0, 62.0)) {
      change(i, 1);
    } else if (input.tapped(x, 624.0, 80.0, 62.0)) {
      change(i, -1);
    }
  }
  if (input.tapped(24.0, 694.0, 212.0, 56.0)) {
    setting = false;
  } else if (input.tapped(244.0, 694.0, 212.0, 56.0)) {
    setting = false;
    device.setClock(fields[0], fields[1], fields[2], fields[3], fields[4], clock.weekdayOf(fields[0], fields[1], fields[2]));
    device.tone(1760, 60);
  }
}

/** Runs the page; returns POWER_OFF when that switch was used. */
export function update(now: f64): i32 {
  if (setting) {
    updateSetting();
    return NONE;
  }
  if (!input.tap || input.startY < 496.0 || input.startY >= 752.0) {
    return NONE;
  }
  const row = idiv(round(input.startY - 496.0), 64);
  const button = row * 2 + (input.startX < 240.0 ? 0 : 1);
  if (button === 0) {
    verse.nextLight();
  } else if (button === 1) {
    lamp();
    device.tone(1400, 8);
  } else if (button === 2) {
    device.save(device.STORE_MUTE, device.muted() ? 0 : 1);
    device.tone(1760, 60);
  } else if (button === 3) {
    startSetting();
  } else if (button === 4) {
    device.request("epaper.chart 6000");
  } else if (button === 5) {
    device.clean();
  } else if (button === 6) {
    device.request("power.reboot");
  } else {
    return POWER_OFF;
  }
  return NONE;
}

export function ledName(): string {
  return COLOURS[led];
}

function signed(value: f64): string {
  const text = fixed(f32(value), 2);
  return value < 0.0 ? text : `+${text}`;
}

export function facts(): Fact[] {
  const out: Fact[] = [];
  const model = device.variant === 1 ? "PaperMono (C153)" : device.variant === 0 ? "PaperMono Lite (C153-Lite)" : "PaperMono";
  push(out, { id: 1, name: "Model", value: model });
  push(out, { id: 2, name: "Chip", value: "ESP32-S3R8, 16 MB flash" });
  push(out, { id: 3, name: "Panel", value: "480 × 800, 16 grays" });
  const volts = `${idiv(device.battery_voltageMv, 1000)}.${clock.two(idiv(device.battery_voltageMv % 1000, 10))} V`;
  const source = device.battery_charging ? ", charging" : device.battery_external ? ", on USB" : "";
  push(out, { id: 4, name: "Battery", value: device.battery_level < 0 ? "not found" : `${device.battery_level}%, ${volts}${source}` });
  push(out, { id: 5, name: "Clock", value: device.rtcOk ? `${device.year}-${clock.two(device.month)}-${clock.two(device.day)} ${clock.two(device.hour)}:${clock.two(device.minute)}:${clock.two(device.second)}` : "not set" });
  push(out, { id: 6, name: "Motion", value: device.imuOk ? `${signed(device.accelX)} ${signed(device.accelY)} ${signed(device.accelZ)} g` : "not found" });
  push(out, { id: 7, name: "Microphone", value: device.micOn ? `${round(device.micDb)} dBFS` : "off" });
  push(out, { id: 8, name: "TF card", value: device.sdCard === 1 ? "in the slot" : device.sdCard === 0 ? "none" : "-" });
  push(out, { id: 9, name: "Up", value: `${clock.minutes(round(device.uptimeMs / 1000.0))} min` });
  return out;
}
