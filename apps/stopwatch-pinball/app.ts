// Root model of the pinball table: game flow, scoring, the multiplier, the
// target bank, ramps and the saucer's extra ball, TILT, the high score and
// the HUD signals. The table (scene.ts) is data for the native diorama
// engine; this module reacts to the engine's events and to the keys' and the
// touch's edges. It never moves the ball: the flippers and the plunger follow
// the keys natively, a touch holds them through `dio.drive` at its down and up
// edges, and collisions, kicks, lamps flashing on hits, sounds, motor pulses
// and sparks all run in the engine every tick. A frame without an event, a
// key edge or a touch edge writes nothing to the tape.
//
// Flow: TITLE → KEYB (or a tap) starts a game of BALLS balls → PLUNGE: the
// ball waits on the plunger, KEYB or a touch pulls it (a tap pulls it all the
// way for you) → PLAY once it leaves the lane, where a touch holds the
// flipper on its half of the screen up → DRAIN when it falls past the
// flippers: the next ball, or the same one with a shoot-again → OVER after
// the last ball, then TITLE. Holding both keys for QUIT_HOLD_MS when no ball
// is on the playfield (title, game over, or a ball waiting in the lane)
// returns to the title; with a ball in play the keys only hold the flippers
// up.
import { createSignal } from "solid-js";
import { f32, f64, frames, i32, imod, len } from "@pocketjs/framework/solid/std";
import * as dio from "@pocketjs/framework/diorama";
import { EVENT_ENTER, EVENT_KICK, EVENT_NUDGE, EVENT_SINK } from "@pocketjs/framework/diorama/constants";
import * as device from "./device";
import * as scene from "./scene";
import {
  BALLS,
  DRAIN_MS,
  OVER_MS,
  QUIT_HOLD_MS,
  RAMPS_FOR_EXTRA,
  SAUCER_HOLD_MS,
  SAUCER_KICK_X,
  SAUCER_KICK_Y,
  SCORE_BANK,
  SCORE_BUMPER,
  SCORE_RAMP,
  SCORE_SAUCER,
  SCORE_SLING,
  SCORE_TARGET,
  TILT_NUDGES,
  TILT_WINDOW_MS,
} from "./tuning";

const TITLE: i32 = 0;
const PLUNGE: i32 = 1;
const PLAY: i32 = 2;
const DRAIN: i32 = 3;
const OVER: i32 = 4;

/** Milliseconds a tap holds the plunger: a full pull is 22 px at 30 px/s.
 *  Timers count measured frame intervals: the StopWatch paces frames on its
 *  panel's refresh, about 59.3 Hz. */
const AUTO_PULL_MS: f64 = 740.0;
/** A touch shorter than this on the plunger is a tap: the plunger keeps
 *  pulling to AUTO_PULL_MS and lets go. A longer touch lets go at the up edge. */
const TAP_MS: f64 = 180.0;
/** Touches left of this x lift the left flipper, the rest the right one. */
const MID_X: i32 = 233;
/** Which flipper a touch holds: none, left, right. */
const TOUCH_NONE: i32 = 0;
const TOUCH_LEFT: i32 = 1;
const TOUCH_RIGHT: i32 = 2;

export const [ballText, setBallText] = createSignal<string>("FREE PLAY");
export const [multText, setMultText] = createSignal<string>("HI 0");
export const [message, setMessage] = createSignal<string>("MOON GARDEN");
export const [detail, setDetail] = createSignal<string>("Tap to play");
export const [showMessage, setShowMessage] = createSignal<boolean>(true);
/** The apron's centre text: a notice for NOTICE_MS, else the status. */
export const [notice, setNotice] = createSignal<string>("TAP TO PLAY");
/** Index of the hidden kit image (KitImages.tsx); it stays 0. */
export const [kitIndex, setKitIndex] = createSignal<i32>(0);

let state: i32 = TITLE;
let stateMs: f64 = 0.0;
let lastMs: f64 = 0.0;
let score: i32 = 0;
let shownScore: i32 = -1;
let high: i32 = 0;
let ballNumber: i32 = 1;
let mult: i32 = 1;
let ramps: i32 = 0;
let extraLit = false;
let shootAgain = false;
let tilted = false;
let tiltWarnings: i32 = 0;
let nudgeTimes: f64[] = [0.0, 0.0, 0.0, 0.0];
let nudgeAt: i32 = 0;
let targetsDown: boolean[] = [false, false, false];
let inSaucer = false;
let saucerMs: f64 = 0.0;
let toastMs: f64 = 0.0;
let autoPull: f64 = 0.0;
let lastKeyA = false;
let lastKeyB = false;
let lastDown = false;
/** The plunger follows a touch that started in PLUNGE, for touchMs so far. */
let pulling = false;
let touchMs: f64 = 0.0;
let touchSide: i32 = 0;
/** The flip hint shows once per game, when the first ball enters play. */
let hinted = false;
let bothMs: f64 = 0.0;
let sound = true;
let haptics = true;

// ---- the readout and the lamps -----------------------------------------------

function showScore(value: i32): void {
  if (value !== shownScore) {
    shownScore = value;
    dio.value(scene.score, f64(value));
  }
}

function award(points: i32, scaled: boolean): void {
  if (tilted) {
    return;
  }
  score = score + (scaled ? points * mult : points);
  showScore(score);
}

const NOTICE_MS: f64 = 1400.0;

/** The centre text when no notice shows. */
function status(): string {
  if (state === TITLE) {
    return "TAP TO PLAY";
  }
  if (state === OVER) {
    return "TAP TO PLAY";
  }
  if (state === PLUNGE) {
    return "TAP TO LAUNCH";
  }
  if (tilted) {
    return "TILT";
  }
  if (extraLit) {
    return "SAUCER: EXTRA BALL";
  }
  return `RAMPS ${ramps}/${RAMPS_FOR_EXTRA}`;
}

function say(text: string): void {
  setNotice(text);
  toastMs = NOTICE_MS;
}

/** Show the status unless a notice is still up. */
function refreshNotice(): void {
  if (toastMs <= 0.0) {
    setNotice(status());
  }
}

function lampMultipliers(): void {
  dio.light(scene.multLamps[0], mult >= 2 ? 1.0 : 0.0, 0.0);
  dio.light(scene.multLamps[1], mult >= 3 ? 1.0 : 0.0, 0.0);
  dio.light(scene.multLamps[2], mult >= 5 ? 1.0 : 0.0, 0.0);
  setMultText(`${mult}x`);
}

function lampTargets(blink: boolean): void {
  for (let i: i32 = 0; i < len(targetsDown); i++) {
    dio.light(scene.targetLamps[i], blink || targetsDown[i] ? 1.0 : 0.0, blink ? 4.0 : 0.0);
  }
}

function lampsForBall(): void {
  lampMultipliers();
  lampTargets(false);
  dio.light(scene.rampLamp, 1.0, 1.5);
  dio.light(scene.saucerLamp, extraLit ? 1.0 : 0.0, extraLit ? 3.0 : 0.0);
  dio.light(scene.againLamp, shootAgain ? 1.0 : 0.0, 0.0);
}

function lampsOff(): void {
  for (let i: i32 = 0; i < 3; i++) {
    dio.light(scene.multLamps[i], 0.0, 0.0);
    dio.light(scene.targetLamps[i], 0.0, 0.0);
  }
  dio.light(scene.rampLamp, 0.0, 0.0);
  dio.light(scene.saucerLamp, 0.0, 0.0);
  dio.light(scene.againLamp, 0.0, 0.0);
}

/** The title's attract lamps: the ramp arrow and the saucer blink. */
function lampsAttract(): void {
  lampsOff();
  dio.light(scene.rampLamp, 1.0, 1.0);
  dio.light(scene.saucerLamp, 1.0, 0.7);
}

// ---- flow -----------------------------------------------------------------------

function enter(next: i32): void {
  state = next;
  stateMs = 0.0;
}

function title(): void {
  enter(TITLE);
  scene.serve();
  scene.armPlunger(false);
  scene.armFlippers(true);
  lampsAttract();
  showScore(high);
  setBallText("FREE PLAY");
  setMultText(`HI ${high}`);
  refreshNotice();
  setMessage("MOON GARDEN");
  setDetail(high > 0 ? `High score ${high}` : "Tap to play");
  setShowMessage(true);
}

function startGame(): void {
  score = 0;
  ballNumber = 1;
  shootAgain = false;
  hinted = false;
  setShowMessage(false);
  showScore(0);
  newBall();
}

function newBall(): void {
  mult = 1;
  ramps = 0;
  extraLit = false;
  tilted = false;
  tiltWarnings = 0;
  inSaucer = false;
  for (let i: i32 = 0; i < len(targetsDown); i++) {
    targetsDown[i] = false;
  }
  scene.serve();
  scene.armFlippers(true);
  scene.armPlunger(true);
  autoPull = 0.0;
  lampsForBall();
  setBallText(`BALL ${ballNumber}`);
  enter(PLUNGE);
  refreshNotice();
}

function drained(): void {
  enter(DRAIN);
  scene.armPlunger(false);
  if (tilted) {
    scene.armFlippers(true);
  }
  inSaucer = false;
}

function afterDrain(): void {
  if (shootAgain) {
    shootAgain = false;
    say("SHOOT AGAIN");
    newBall();
    return;
  }
  if (ballNumber >= BALLS) {
    gameOver();
    return;
  }
  ballNumber = ballNumber + 1;
  newBall();
}

function gameOver(): void {
  enter(OVER);
  const best = score > high;
  if (best) {
    high = score;
  }
  lampsOff();
  setBallText("GAME OVER");
  setMultText(`HI ${high}`);
  refreshNotice();
  setMessage(best ? "NEW HIGH SCORE" : "GAME OVER");
  setDetail(`${score}`);
  setShowMessage(true);
  if (best) {
    device.playTone(84, 0.1);
  }
}

function tilt(): void {
  tilted = true;
  scene.armFlippers(false);
  lampsOff();
  say("TILT");
  device.vibrate(300, 100);
}

// ---- rules ----------------------------------------------------------------------

function hitTarget(index: i32): void {
  award(SCORE_TARGET, true);
  if (targetsDown[index]) {
    return;
  }
  targetsDown[index] = true;
  let all = true;
  for (let i: i32 = 0; i < len(targetsDown); i++) {
    all = all && targetsDown[i];
  }
  if (!all) {
    lampTargets(false);
    return;
  }
  // The bank: a bonus, the next multiplier, the bank resets.
  award(SCORE_BANK, true);
  mult = mult === 1 ? 2 : mult === 2 ? 3 : 5;
  lampMultipliers();
  for (let i: i32 = 0; i < len(targetsDown); i++) {
    targetsDown[i] = false;
  }
  lampTargets(true);
  say(`${mult}x MULTIPLIER`);
}

function madeRamp(): void {
  award(SCORE_RAMP, true);
  ramps = ramps + 1;
  if (ramps === RAMPS_FOR_EXTRA && !extraLit && !shootAgain) {
    extraLit = true;
    dio.light(scene.saucerLamp, 1.0, 3.0);
    say("EXTRA BALL IS LIT");
  } else {
    say(`RAMP ${ramps}`);
  }
}

function saucerTaken(): void {
  inSaucer = true;
  saucerMs = 0.0;
  award(SCORE_SAUCER, true);
  if (extraLit) {
    extraLit = false;
    shootAgain = true;
    dio.light(scene.saucerLamp, 0.0, 0.0);
    dio.light(scene.againLamp, 1.0, 0.0);
    say("EXTRA BALL");
  }
}

function nudged(now: f64): void {
  nudgeTimes[nudgeAt] = now;
  nudgeAt = imod(nudgeAt + 1, len(nudgeTimes));
  let recent: i32 = 0;
  for (let i: i32 = 0; i < len(nudgeTimes); i++) {
    if (nudgeTimes[i] > 0.0 && now - nudgeTimes[i] < TILT_WINDOW_MS) {
      recent = recent + 1;
    }
  }
  if (state !== PLAY || tilted) {
    return;
  }
  if (recent >= TILT_NUDGES) {
    tilt();
  } else if (recent === TILT_NUDGES - 1) {
    tiltWarnings = tiltWarnings + 1;
    say("WARNING");
  }
}

function indexOf(list: i32[], id: i32): i32 {
  for (let i: i32 = 0; i < len(list); i++) {
    if (list[i] === id) {
      return i;
    }
  }
  return -1;
}

/** The ball is on the playfield: the plunger lets go of KEYB. */
function live(): void {
  if (state === PLUNGE) {
    scene.armPlunger(false);
    pulling = false;
    enter(PLAY);
    if (!hinted) {
      hinted = true;
      say("TAP SIDES TO FLIP");
    } else {
      refreshNotice();
    }
  }
}

function events(now: f64): void {
  const count = dio.eventCount();
  for (let i: i32 = 0; i < count; i++) {
    const type = dio.eventType(i);
    const a = dio.eventA(i);
    if (type === EVENT_KICK || type === EVENT_SINK) {
      // A ball that scores is on the playfield, whichever way it got there.
      live();
    }
    if (type === EVENT_KICK) {
      if (indexOf(scene.bumpers, a) >= 0) {
        award(SCORE_BUMPER, true);
      } else if (indexOf(scene.slings, a) >= 0) {
        award(SCORE_SLING, false);
      } else {
        const t = indexOf(scene.targets, a);
        if (t >= 0) {
          hitTarget(t);
        }
      }
    } else if (type === EVENT_ENTER) {
      if (a === scene.laneExit) {
        live();
      } else if (a === scene.rampMade) {
        live();
        madeRamp();
      } else if (a === scene.drain && (state === PLAY || state === PLUNGE)) {
        drained();
      }
    } else if (type === EVENT_SINK && a === scene.saucer) {
      saucerTaken();
    } else if (type === EVENT_NUDGE) {
      nudged(now);
    }
  }
  if (count > 0) {
    dio.clearEvents();
  }
}

// ---- input ----------------------------------------------------------------------

/** Let go of the flipper a touch holds up. */
function releaseFlipper(): void {
  if (touchSide === TOUCH_LEFT) {
    dio.drive(scene.flipperL, false);
  } else if (touchSide === TOUCH_RIGHT) {
    dio.drive(scene.flipperR, false);
  }
  touchSide = TOUCH_NONE;
}

function input(dt: f64): void {
  const keyA = device.keyA;
  const keyB = device.keyB;
  const down = device.pointerDown;
  const tap = down && !lastDown;
  const pressB = keyB && !lastKeyB;
  // The quit gesture, only without a ball on the playfield.
  const idle = state === TITLE || state === OVER || state === PLUNGE;
  if (keyA && keyB && idle) {
    bothMs = bothMs + dt;
    if (bothMs >= QUIT_HOLD_MS && state !== TITLE) {
      bothMs = 0.0;
      title();
    }
  } else {
    bothMs = 0.0;
  }
  const up = !down && lastDown;
  if ((state === TITLE || (state === OVER && stateMs > 800.0)) && (pressB || tap) && !keyA) {
    startGame();
  } else if (state === PLUNGE) {
    // A touch pulls the plunger while it is held; a tap pulls it all the way
    // and lets go.
    if (tap && autoPull <= 0.0 && !pulling) {
      pulling = true;
      touchMs = 0.0;
      dio.drive(scene.plunger, true);
    } else if (pulling && down) {
      touchMs = touchMs + dt;
    } else if (pulling && up) {
      pulling = false;
      if (touchMs < TAP_MS) {
        autoPull = AUTO_PULL_MS - touchMs;
      } else {
        dio.drive(scene.plunger, false);
      }
    }
  } else if (state === PLAY && !tilted) {
    // A touch on either half of the screen holds that side's flipper up.
    if (tap && touchSide === TOUCH_NONE) {
      touchSide = device.pointerX < MID_X ? TOUCH_LEFT : TOUCH_RIGHT;
      dio.drive(touchSide === TOUCH_LEFT ? scene.flipperL : scene.flipperR, true);
    } else if (up) {
      releaseFlipper();
    }
  }
  if (touchSide !== TOUCH_NONE && (state !== PLAY || tilted)) {
    releaseFlipper();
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
  events(now);
  input(dt);
  settings();
  if (autoPull > 0.0) {
    autoPull = autoPull - dt;
    if (autoPull <= 0.0) {
      dio.drive(scene.plunger, false);
    }
  }
  if (inSaucer) {
    saucerMs = saucerMs + dt;
    if (saucerMs >= SAUCER_HOLD_MS) {
      inSaucer = false;
      scene.kickOut(SAUCER_KICK_X, SAUCER_KICK_Y);
    }
  }
  if (state === DRAIN && stateMs >= DRAIN_MS) {
    afterDrain();
  } else if (state === OVER && stateMs >= OVER_MS) {
    title();
  }
  if (toastMs > 0.0) {
    toastMs = toastMs - dt;
    if (toastMs <= 0.0) {
      setNotice(status());
    }
  }
}

export async function run(): Promise<void> {
  scene.build();
  title();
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
