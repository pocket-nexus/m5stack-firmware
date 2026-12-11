// Root model of the tennis game: the match flow, the rules of a point, the
// score, the opponent's decisions and the HUD. The court (scene.ts) is data
// for the native diorama engine; this module reacts to its events — a
// strike, a bounce, the tape, the net — and to swipes and keys. It never
// moves the ball or a player per frame: the flight, the bounces, the
// projection, the rackets' clips and the players' runs are native, and the
// opponent decides at strikes and bounces only.
//
// A point: the server holds the ball (SERVE_READY; the opponent waits
// AI_SERVE_DELAY), tosses (TOSSED) and swings; the serve must land in the
// diagonal service box (two tries; a serve that clips the tape and lands in
// is a let); then the RALLY: each shot must land in the other half before
// the other player strikes it, which must happen before its second bounce.
// CALLED shows the call, then the next point. The first to GAMES_TO_WIN
// games wins the match.
import { createSignal } from "solid-js";
import { abs, clamp, f64, fixed, frames, i32, max, min, sqrt, type f32 } from "@pocketjs/framework/solid/std";
import * as dio from "@pocketjs/framework/diorama";
import { EVENT_BOUNCE, EVENT_GRAZE, EVENT_HIT, EVENT_STRIKE, SWING_AUTO, SWING_SERVE } from "@pocketjs/framework/diorama/constants";
import * as device from "./device";
import * as scene from "./scene";
import { call, deuceCourt, gameWon, pointText, setWon } from "./score";
import { contactAfter, intercept, nextSeed, plan, unit } from "./shot";
import {
  AI_ACCEL,
  AI_ERRORS,
  AI_FIRST_SERVE,
  AI_MARGIN,
  AI_PACE,
  AI_REACTION,
  AI_SERVE_DELAY,
  AI_SPEED,
  AI_SPREAD,
  AI_TOSS_TO_SWING,
  AIM_ACROSS,
  BALL_RESTITUTION,
  BASELINE,
  CUE_GAME,
  CUE_LOST,
  CUE_WON,
  DEPTH_LONG,
  DEPTH_SHORT,
  DROP_DEPTH,
  DROP_POWER,
  DROP_SPIN,
  DROP_TIME,
  DRIVE_FAST,
  DRIVE_SLOW,
  DRIVE_SPIN,
  FAR_MAX_Y,
  FAR_MIN_Y,
  FAR_Y,
  GAME_PAUSE,
  LEVEL_NAMES,
  LOB_SPIN,
  LOB_TIME,
  MISS_ACROSS,
  MISS_DEPTH,
  NEAR_MAX_Y,
  NEAR_MIN_Y,
  NEAR_Y,
  POINT_PAUSE,
  REACH_X,
  REACH_Z,
  RECEIVE_X,
  SERVE_BEST,
  SERVE_DEPTH,
  SERVE_FAST,
  SERVE_SLOW,
  SERVE_SPAN,
  SERVE_SPIN,
  SERVE_X,
  SERVICE_LINE,
  SINGLES,
  SWIPE_FAST,
  SWIPE_MIN,
  TIMING_SPAN,
  TOSS_SPEED,
} from "./tuning";

const TITLE: i32 = 0;
const SERVE_READY: i32 = 1;
const TOSSED: i32 = 2;
const AI_WAIT: i32 = 3;
const AI_TOSSED: i32 = 4;
const RALLY: i32 = 5;
const CALLED: i32 = 6;
const MATCH_OVER: i32 = 7;

/** The hint line during a match. It is never empty: an empty text draws no
 *  operation, and the damage tracker repaints the whole screen when the
 *  number of operations changes. */
const RALLY_HINT: string = "Swipe to hit · tilt to move";
const DEMO_HINT: string = "Demo · tap to stop";

/** Log points and strokes to the console (simulator analysis). */
const TRACE: boolean = false;

const NEAR: i32 = 0;
const FAR: i32 = 1;
const NONE: i32 = -1;

// ---- HUD (written only when a value changes) ---------------------------------------
export const [nearPoints, setNearPoints] = createSignal<string>("0");
export const [farPoints, setFarPoints] = createSignal<string>("0");
export const [nearGames, setNearGames] = createSignal<i32>(0);
export const [farGames, setFarGames] = createSignal<i32>(0);
export const [nearServing, setNearServing] = createSignal<boolean>(true);
export const [message, setMessage] = createSignal<string>("Clifftop Clay");
export const [detail, setDetail] = createSignal<string>("");
export const [showMessage, setShowMessage] = createSignal<boolean>(true);
export const [hint, setHint] = createSignal<string>("");
/** Index of the hidden kit image (KitImages.tsx); it stays 0. */
export const [kitIndex, setKitIndex] = createSignal<i32>(0);

// ---- match state ------------------------------------------------------------------------
let state: i32 = TITLE;
let stateMs: f64 = 0.0;
let lastMs: f64 = 0.0;
let level: i32 = 1;
let seed: f64 = 20261211.0;
let pointsNear: i32 = 0;
let pointsFar: i32 = 0;
let gamesNear: i32 = 0;
let gamesFar: i32 = 0;
let nearServes: boolean = true;
/** CPU against CPU (KEYA and KEYB together on the title): both rackets
 *  swing by themselves, for an attract loop and for profiling on a board. */
let demo: boolean = false;
let serveNumber: i32 = 1;
let pauseMs: f64 = 0.0;
// The ball in play.
let lastHitter: i32 = NONE;
let bounces: i32 = 0;
let serving: boolean = false;
/** The serve landed in and nobody has struck since: a second bounce is an ace. */
let serveIn: boolean = false;
let letCord: boolean = false;
let netted: boolean = false;
/** The zone a serve must land in. */
let serveBox: i32 = 0;
// The players' stance targets (the engine runs them there).
let nearX: f64 = 0.0;
let farX: f64 = 0.0;
let aiSeekAtMs: f64 = -1.0;
let aiSeekX: f64 = 0.0;
let aiSeekY: f64 = 0.0;
let aiSwingAtMs: f64 = -1.0;
// The swipe of the next stroke.
let aimX: f64 = 0.0;
let aimPower: f64 = 0.5;
let aimLob: boolean = false;
// Input edges.
let lastKeyA: boolean = false;
let lastKeyB: boolean = false;
let lastDown: boolean = false;
let swipeX: i32 = 0;
let swipeY: i32 = 0;
let swipeMs: f64 = 0.0;
let swiped: boolean = false;
let sound: boolean = true;
let haptics: boolean = true;
let chimeAtMs: f64 = 0.0;

function random(): f64 {
  seed = nextSeed(seed);
  return unit(seed);
}

/** A value in [−1, 1) with more weight near 0 (sum of two draws). */
function spread(): f64 {
  return random() + random() - 1.0;
}

function score(): void {
  setNearPoints(pointText(pointsNear, pointsFar));
  setFarPoints(pointText(pointsFar, pointsNear));
  setNearGames(gamesNear);
  setFarGames(gamesFar);
  setNearServing(nearServes);
}

function say(text: string, more: string): void {
  setMessage(text);
  setDetail(more);
  setShowMessage(true);
}

// ---- the match ----------------------------------------------------------------------------

function title(): void {
  demo = false;
  state = TITLE;
  stateMs = 0.0;
  titleCard();
  setHint("");
}

function titleCard(): void {
  say("Clifftop Clay", `${LEVEL_NAMES[level]} · KEYA level · tap to play`);
}

function startMatch(cpu: boolean): void {
  demo = cpu;
  scene.build(AI_SPEED[level], AI_ACCEL[level], demo);
  dio.enable(scene.rules, sound, haptics);
  dio.calibrate(scene.world);
  dio.tilt(scene.world, true);
  pointsNear = 0;
  pointsFar = 0;
  gamesNear = 0;
  gamesFar = 0;
  nearServes = true;
  serveNumber = 1;
  score();
  startPoint();
}

/** Players and ball to their places for the next serve. */
function startPoint(): void {
  bounces = 0;
  lastHitter = NONE;
  serving = false;
  serveIn = false;
  letCord = false;
  netted = false;
  aiSeekAtMs = -1.0;
  aiSwingAtMs = -1.0;
  setShowMessage(false);
  const deuce = deuceCourt(pointsNear, pointsFar);
  dio.arm(scene.nearStriker, false);
  dio.arm(scene.farStriker, false);
  if (nearServes) {
    // The near player's right is +x: the deuce court.
    const x = deuce ? SERVE_X : -SERVE_X;
    farX = deuce ? -RECEIVE_X : RECEIVE_X;
    nearX = x;
    scene.place(scene.near, x, NEAR_Y + 0.3);
    scene.place(scene.far, farX, FAR_Y);
    scene.hold(x + 0.3, NEAR_Y + 0.2);
    serveBox = deuce ? scene.farDeuce : scene.farAd;
    dio.arm(scene.nearStriker, true);
    state = demo ? AI_WAIT : SERVE_READY;
    setHint(demo ? DEMO_HINT : serveNumber === 1 ? "Tap to toss, swipe up to serve" : "Second serve · tap to toss");
  } else {
    // The far player's right is −x.
    const x = deuce ? -SERVE_X : SERVE_X;
    nearX = deuce ? RECEIVE_X : -RECEIVE_X;
    farX = x;
    scene.place(scene.far, x, FAR_Y - 0.3);
    scene.place(scene.near, nearX, NEAR_Y);
    scene.hold(x - 0.3, FAR_Y - 0.2);
    serveBox = deuce ? scene.nearDeuce : scene.nearAd;
    dio.arm(scene.farStriker, true);
    state = AI_WAIT;
    setHint(demo ? DEMO_HINT : RALLY_HINT);
  }
  stateMs = 0.0;
}

function toss(): void {
  dio.loft(scene.ball, 0.0 / 0.0, TOSS_SPEED, 0.0);
  state = nearServes && !demo ? TOSSED : AI_TOSSED;
  stateMs = 0.0;
  if (nearServes && !demo) {
    setHint("Swipe up to serve");
  }
}

/** Pause on a call, then the next point (or the end of the match). */
function pause(ms: f64): void {
  state = CALLED;
  stateMs = 0.0;
  pauseMs = ms;
  dio.arm(scene.nearStriker, false);
  dio.arm(scene.farStriker, false);
  setHint(demo ? DEMO_HINT : RALLY_HINT);
}

function fault(why: string): void {
  if (TRACE) {
    console.log(`fault ${why} serve ${serveNumber}`);
  }
  if (serveNumber === 1) {
    serveNumber = 2;
    say(why, "Second serve");
    pause(POINT_PAUSE * 1000.0 * 0.8);
    return;
  }
  pointTo(nearServes ? FAR : NEAR, "Double fault");
}

/** The point goes to `winner`; `why` names how it ended. */
function pointTo(winner: i32, why: string): void {
  if (TRACE) {
    console.log(`point ${winner === NEAR ? "near" : "far"} ${why} ${pointsNear}-${pointsFar} games ${gamesNear}-${gamesFar}`);
  }
  serveNumber = 1;
  if (winner === NEAR) {
    pointsNear = pointsNear + 1;
    dio.cue(CUE_WON, nearX, NEAR_Y, 1.4, 1.0);
  } else {
    pointsFar = pointsFar + 1;
    dio.cue(CUE_LOST, nearX, NEAR_Y, 1.4, 1.0);
  }
  const who = winner === NEAR ? "You" : "CPU";
  if (gameWon(pointsNear, pointsFar) || gameWon(pointsFar, pointsNear)) {
    if (winner === NEAR) {
      gamesNear = gamesNear + 1;
    } else {
      gamesFar = gamesFar + 1;
    }
    pointsNear = 0;
    pointsFar = 0;
    nearServes = !nearServes;
    dio.cue(CUE_GAME, 0.0, winner === NEAR ? NEAR_Y : FAR_Y, 1.4, 1.0);
    score();
    if (setWon(gamesNear) || setWon(gamesFar)) {
      say(winner === NEAR ? "You win!" : "CPU wins", `${gamesNear}–${gamesFar} · tap for a new match`);
      state = MATCH_OVER;
      stateMs = 0.0;
      dio.arm(scene.nearStriker, false);
      dio.arm(scene.farStriker, false);
      chimeAtMs = winner === NEAR ? device.uptimeMs + 140.0 : 0.0;
      return;
    }
    say(`Game ${who}`, `${gamesNear}–${gamesFar} · ${nearServes ? "you serve" : "CPU serves"}`);
    pause(GAME_PAUSE * 1000.0);
    return;
  }
  score();
  const c = call(pointsNear, pointsFar);
  const line = c === "Advantage" ? `Advantage ${pointsNear > pointsFar ? "you" : "CPU"}` : c === "Deuce" ? "Deuce" : `${pointText(pointsNear, pointsFar)}–${pointText(pointsFar, pointsNear)}`;
  say(why === "" ? `Point ${who}` : why, line);
  pause(POINT_PAUSE * 1000.0);
}

// ---- strokes ------------------------------------------------------------------------------

// The last launch, for the receiver's run.
let lastVx: f64 = 0.0;
let lastVy: f64 = 0.0;
let lastVz: f64 = 0.0;
let lastSpin: f64 = 0.0;

/** Send the parked ball on its way: [vx, vy, vz, time] with topspin. */
function send(shot: f64[], topspin: f64): void {
  dio.loft(scene.ball, 0.0 / 0.0, shot[2], topspin);
  dio.velocity(scene.ball, shot[0], shot[1]);
  lastVx = shot[0];
  lastVy = shot[1];
  lastVz = shot[2];
  lastSpin = topspin;
}

/** The player's stroke from the contact (x, y, z) `timing` s off the sweet
 *  time, aimed by the last swipe. */
function nearShot(x: f64, y: f64, z: f64, timing: f64): f64 {
  if (serving) {
    const q = clamp(1.0 - abs(z - SERVE_BEST) / SERVE_SPAN, 0.0, 1.0);
    // Deuce box x in [−4.1, 0], ad box [0, 4.1]: aim across the box.
    const centre = serveBox === scene.farDeuce ? -2.05 : 2.05;
    const tx = centre + clamp(aimX, -1.0, 1.0) * 1.7 + spread() * (1.0 - q) * MISS_ACROSS;
    const ty = -SERVE_DEPTH + spread() * (1.0 - q) * MISS_DEPTH;
    const t = SERVE_SLOW + (SERVE_FAST - SERVE_SLOW) * aimPower;
    const margin = q < 0.35 ? -0.5 * random() : 0.0;
    const shot = plan(x, y, z, tx, ty, t, SERVE_SPIN, margin - 0.25);
    send(shot, SERVE_SPIN);
    return shot[3];
  }
  const q = clamp(1.0 - abs(timing) / TIMING_SPAN, 0.0, 1.0);
  // A negative timing is a late swing (the ball got to the contact first):
  // the ball goes right of the aim; an early swing pulls it left.
  const late = timing < 0.0 ? 1.0 : -1.0;
  let tx = clamp(aimX, -1.0, 1.0) * AIM_ACROSS + late * (1.0 - q) * MISS_ACROSS * (0.6 + 0.4 * random());
  let ty = 0.0;
  let t = 0.0;
  let topspin = 0.0;
  let margin = q < 0.25 ? -0.6 * random() : 0.0;
  if (aimLob) {
    ty = -(DEPTH_LONG - 0.6);
    t = LOB_TIME;
    topspin = LOB_SPIN;
  } else if (aimPower < DROP_POWER) {
    // A drop shot: just over the net, short, with backspin.
    ty = -(DROP_DEPTH + 1.5 * aimPower / DROP_POWER);
    t = DROP_TIME;
    topspin = DROP_SPIN;
    margin = margin - 0.2;
  } else {
    ty = -(DEPTH_SHORT + (DEPTH_LONG - DEPTH_SHORT) * aimPower);
    t = DRIVE_SLOW + (DRIVE_FAST - DRIVE_SLOW) * aimPower;
    topspin = DRIVE_SPIN;
  }
  ty = ty + spread() * (1.0 - q) * MISS_DEPTH;
  t = t + (1.0 - q) * 0.25;
  tx = clamp(tx, -6.0, 6.0);
  const shot = plan(x, y, z, tx, ty, t, topspin, margin);
  send(shot, topspin);
  return shot[3];
}

/** A CPU stroke from (x, y, z) by `hitter` (the opponent, or the near
 *  player in a demo). */
function cpuShot(hitter: i32, x: f64, y: f64, z: f64): f64 {
  // The far player hits toward +y, the near one toward −y.
  const toward = hitter === FAR ? 1.0 : -1.0;
  const other = hitter === FAR ? nearX : farX;
  let tx = 0.0;
  let ty = 0.0;
  let t = AI_PACE[level] + spread() * 0.15;
  let margin = 0.0;
  let topspin = DRIVE_SPIN * 0.8;
  if (serving) {
    const centre = serveBox === scene.nearDeuce || serveBox === scene.farAd ? 2.05 : -2.05;
    tx = centre + spread() * 1.5;
    ty = toward * (SERVE_DEPTH + spread() * 0.6);
    t = SERVE_SLOW - 0.1 * f64(level);
    topspin = SERVE_SPIN;
    if (random() > (serveNumber === 1 ? AI_FIRST_SERVE[level] : 0.94)) {
      // A fault: long, or into the net.
      if (random() < 0.5) {
        ty = toward * (SERVICE_LINE + 0.8 + random());
      } else {
        margin = -0.75;
        ty = toward * 4.6;
      }
    }
  } else if (random() < AI_ERRORS[level]) {
    const kind = random();
    tx = spread() * 2.5;
    ty = toward * 8.5;
    if (kind < 0.4) {
      ty = toward * (BASELINE + 0.9 + random());
    } else if (kind < 0.7) {
      tx = (random() < 0.5 ? -1.0 : 1.0) * (SINGLES + 0.6 + random() * 0.6);
    } else {
      margin = -0.8;
      ty = toward * 6.0;
    }
  } else {
    // Away from the player, inside the lines by the level's margin.
    const room = SINGLES - AI_MARGIN[level];
    const away = other > 0.0 ? -1.0 : 1.0;
    tx = away * room * (0.35 + 0.65 * random()) + spread() * AI_SPREAD[level] * 0.5;
    ty = toward * min(7.0 + random() * 3.6 + spread() * AI_SPREAD[level] * 0.5, BASELINE - 0.3);
    tx = clamp(tx, -SINGLES + 0.25, SINGLES - 0.25);
  }
  const shot = plan(x, y, z, tx, ty, t, topspin, margin);
  send(shot, topspin);
  return shot[3];
}

/** Where the receiver should stand for a ball struck at (x, y, z) with
 *  velocity v: forehand or backhand, whichever is nearer `from`. */
function stance(contactX: f64, side: f64, from: f64): f64 {
  const fore = contactX - side * REACH_X;
  const back = contactX + side * REACH_X;
  return abs(fore - from) <= abs(back - from) ? fore : back;
}

/** After a strike: the receiver's run and the hitter's recovery. */
function plotReceiver(x: f64, y: f64, z: f64, vx: f64, vy: f64, vz: f64, topspin: f64): void {
  const towardFar = vy < 0.0;
  const p = intercept(x, y, z, vx, vy, vz, topspin, REACH_Z, 13.6);
  if (towardFar) {
    farX = stance(p[3], -1.0, farX);
    aiSeekX = farX;
    aiSeekY = clamp(p[4], FAR_MIN_Y, FAR_MAX_Y);
    aiSeekAtMs = device.uptimeMs + AI_REACTION[level] * 1000.0;
    // A ball it reads as out, it lets go (rearmed if it lands in).
    const out = abs(p[0]) > SINGLES + 0.15 || p[1] < -BASELINE - 0.15 || p[1] > 0.0;
    dio.arm(scene.farStriker, !out && !serving);
    nearX = clamp(x * 0.4, -2.5, 2.5);
    dio.seek(scene.near, nearX, NEAR_Y);
  } else {
    nearX = stance(p[3], 1.0, nearX);
    dio.seek(scene.near, nearX, clamp(p[4], NEAR_MIN_Y, NEAR_MAX_Y));
    farX = clamp(x * 0.4, -2.5, 2.5);
    dio.seek(scene.far, farX, FAR_Y);
    // A CPU near player lets a ball it reads as out go, like the opponent.
    const out = abs(p[0]) > SINGLES + 0.15 || p[1] > BASELINE + 0.15 || p[1] < 0.0;
    dio.arm(scene.nearStriker, !serving && !(demo && out));
  }
}

function onStrike(striker: i32, x: f64, y: f64, z: f64, timing: f64): void {
  if (state !== TOSSED && state !== AI_TOSSED && state !== RALLY) {
    return;
  }
  serving = state === TOSSED || state === AI_TOSSED;
  const hitter = striker === scene.nearStriker ? NEAR : FAR;
  if (TRACE) {
    console.log(`strike ${hitter === NEAR ? "near" : "far"} at ${fixed(x, 2)} ${fixed(y, 2)} ${fixed(z, 2)} timing ${fixed(timing, 3)}${serving ? " serve" : ""}`);
  }
  if (hitter === NEAR && !demo) {
    nearShot(x, y, z, timing);
  } else {
    cpuShot(hitter, x, y, z);
  }
  lastHitter = hitter;
  bounces = 0;
  serveIn = false;
  netted = false;
  letCord = false;
  state = RALLY;
  stateMs = 0.0;
  setHint(demo ? DEMO_HINT : RALLY_HINT);
  // The receiver's run, from the same plan the engine flies.
  plotReceiver(x, y, z, lastVx, lastVy, lastVz, lastSpin);
}

function inHalf(zone: i32, side: i32): boolean {
  if (side === FAR) {
    return zone === scene.farHalf || zone === scene.farDeuce || zone === scene.farAd;
  }
  return zone === scene.nearHalf || zone === scene.nearDeuce || zone === scene.nearAd;
}

function onBounce(x: f64, y: f64, zone: i32, vx: f64, vy: f64, impact: f64): void {
  if (state === TOSSED || state === AI_TOSSED) {
    // The toss fell without a strike: toss again.
    startPoint();
    return;
  }
  if (state !== RALLY) {
    return;
  }
  bounces = bounces + 1;
  const receiver = lastHitter === NEAR ? FAR : NEAR;
  if (TRACE) {
    console.log(`bounce ${bounces} at ${fixed(x, 2)} ${fixed(y, 2)} zone ${zone}`);
  }
  if (bounces === 1) {
    const good = serving ? zone === serveBox : inHalf(zone, receiver);
    if (serving && letCord && good) {
        say("Let", serveNumber === 1 ? "First serve" : "Second serve");
      pause(POINT_PAUSE * 1000.0 * 0.8);
      return;
    }
    if (!good) {
      if (serving) {
        fault(netted ? "Net" : "Fault");
      } else {
        pointTo(receiver, netted ? "Net" : "Out");
      }
      return;
    }
    serveIn = serving;
    serving = false;
    // In: the receiver may strike now; refine its run from the bounce.
    const c = contactAfter(x, y, vx, vy, impact * BALL_RESTITUTION, 0.0, REACH_Z, 13.6);
    if (receiver === FAR) {
      farX = stance(c[0], -1.0, farX);
      aiSeekX = farX;
      aiSeekY = clamp(c[1], FAR_MIN_Y, FAR_MAX_Y);
      if (aiSeekAtMs < 0.0) {
        dio.seek(scene.far, aiSeekX, aiSeekY);
      }
      dio.arm(scene.farStriker, true);
    } else {
      nearX = stance(c[0], 1.0, nearX);
      dio.seek(scene.near, nearX, clamp(c[1], NEAR_MIN_Y, NEAR_MAX_Y));
      dio.arm(scene.nearStriker, true);
    }
    return;
  }
  if (bounces === 2) {
    pointTo(lastHitter, serveIn ? "Ace" : receiver === FAR ? "Winner!" : "");
  }
}

function events(): void {
  for (let i: i32 = 0; i < dio.eventCount(); i++) {
    const type = dio.eventType(i);
    const a = dio.eventA(i);
    const b = dio.eventB(i);
    if (type === EVENT_STRIKE) {
      onStrike(a, dio.eventX(i), dio.eventY(i), dio.eventNX(i), dio.eventNY(i));
    } else if (type === EVENT_BOUNCE && a === scene.ball) {
      onBounce(dio.eventX(i), dio.eventY(i), b, dio.eventNX(i), dio.eventNY(i), dio.eventSpeed(i));
    } else if (type === EVENT_GRAZE && a === scene.ball && state === RALLY) {
      letCord = serving;
    } else if (type === EVENT_HIT && a === scene.ball && b === scene.net && state === RALLY) {
      netted = true;
    }
  }
  dio.clearEvents();
}

// ---- input --------------------------------------------------------------------------------

/** A swipe of (dx, dy) px at `speed` px/ms: aim and power of the next
 *  stroke, and the swing. Up the screen drives, down lobs. */
function swipe(dx: f64, dy: f64, speed: f64): void {
  const length = max(sqrt(dx * dx + dy * dy), 1.0);
  aimX = clamp((dx / length) * 1.4, -1.0, 1.0);
  aimPower = clamp(speed / SWIPE_FAST, 0.0, 1.0);
  aimLob = dy > 0.0;
  stroke();
}

/** Swing now (a swipe or KEYB). */
function stroke(): void {
  if (state === SERVE_READY) {
    toss();
  } else if (state === TOSSED) {
    dio.swing(scene.nearStriker, SWING_SERVE);
  } else if (state === RALLY) {
    dio.swing(scene.nearStriker, SWING_AUTO);
  }
}

function input(): void {
  const keyA = device.keyA;
  const keyB = device.keyB;
  const down = device.pointerDown;
  if (state === TITLE && keyA && keyB && (!lastKeyA || !lastKeyB)) {
    // Both keys on the title: a CPU-against-CPU demo.
    startMatch(true);
  } else if (keyA && !lastKeyA) {
    if (demo) {
      title();
    } else if (state === TITLE) {
      level = level + 1 > 2 ? 0 : level + 1;
      titleCard();
    } else {
      // Yellow: the current pose becomes level.
      dio.calibrate(scene.world);
    }
  }
  if (keyB && !lastKeyB && !keyA) {
    if (state === TITLE) {
      startMatch(false);
    } else if (demo || state === MATCH_OVER) {
      title();
    } else {
      // Blue: toss, then a standard stroke down the middle.
      aimX = 0.0;
      aimPower = 0.55;
      aimLob = false;
      stroke();
    }
  }
  if (down && !lastDown) {
    swipeX = device.pointerX;
    swipeY = device.pointerY;
    swipeMs = device.uptimeMs;
    swiped = false;
  } else if (down && !swiped) {
    const dx = f64(device.pointerX - swipeX);
    const dy = f64(device.pointerY - swipeY);
    if (dx * dx + dy * dy >= SWIPE_MIN * SWIPE_MIN) {
      swiped = true;
      swipe(dx, dy, sqrt(dx * dx + dy * dy) / max(device.uptimeMs - swipeMs, 16.0));
    }
  } else if (!down && lastDown && !swiped) {
    // A tap.
    if (state === TITLE && stateMs > 300.0) {
      startMatch(false);
    } else if (demo || (state === MATCH_OVER && stateMs > 800.0)) {
      title();
    } else if (state === SERVE_READY) {
      toss();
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
    dio.enable(scene.rules, sound, haptics);
  }
}

// ---- the frame ------------------------------------------------------------------------------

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
  if (state === AI_WAIT && stateMs > AI_SERVE_DELAY * 1000.0) {
    toss();
    aiSwingAtMs = now + AI_TOSS_TO_SWING * 1000.0;
  }
  if (aiSwingAtMs > 0.0 && now >= aiSwingAtMs) {
    aiSwingAtMs = -1.0;
    if (state === AI_TOSSED) {
      dio.swing(nearServes ? scene.nearStriker : scene.farStriker, SWING_SERVE);
    }
  }
  if (aiSeekAtMs > 0.0 && now >= aiSeekAtMs) {
    aiSeekAtMs = -1.0;
    dio.seek(scene.far, aiSeekX, aiSeekY);
  }
  if (state === CALLED && stateMs > pauseMs) {
    startPoint();
  }
  if (demo && state === MATCH_OVER && stateMs > 3000.0) {
    // The demo plays again.
    startMatch(true);
  }
  if (chimeAtMs > 0.0 && now >= chimeAtMs) {
    chimeAtMs = 0.0;
    device.playTone(91, 0.14);
  }
}

export async function run(): Promise<void> {
  scene.build(AI_SPEED[level], AI_ACCEL[level], false);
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
