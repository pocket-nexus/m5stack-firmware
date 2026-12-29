// Root model of the PaperMono factory firmware, a pocket magazine of nine
// pages. It owns every signal the views render; the state modules beside it
// hold each page's logic in plain fields. `frame` runs the visible page and
// publishes its results once per frame.
//
// The panel is driven only where the picture changes, so the pages publish
// changes and nothing else, and moving pages come to rest when nobody touches
// them. On battery the board then sleeps between the minutes.
import { createSignal } from "solid-js";
import { copy, cos, f32, f64, frames, idiv, imod, round, sin, type i32 } from "@pocketjs/framework/solid/std";
import * as box from "./box";
import * as clock from "./clock";
import * as colophon from "./colophon";
import * as cover from "./cover";
import * as device from "./device";
import * as echo from "./echo";
import * as glass from "./glass";
import * as input from "./input";
import * as maze from "./maze";
import * as pond from "./pond";
import * as rng from "./rng";
import * as sky from "./sky";
import * as verse from "./verse";
import type { Fact, Label, Page, Shape } from "./types";

const PAGES: Page[] = ["cover", "pond", "maze", "glass", "box", "echo", "verse", "sky", "colophon"];
const TITLES: string[] = ["Cover", "Pond", "Labyrinth", "Hourglass", "Music Box", "Echo", "Anthology", "Night Sky", "Colophon"];
const COUNT: i32 = 9;

const FRAME_MS: f64 = 33.333;
/** Frames in which the shutter closes over a page, and opens on the next. */
const CLOSING: i32 = 3;
const OPENING: i32 = 4;
/** On battery the board sleeps after this long without a touch or key. */
const IDLE_MS: f64 = 45000.0;
/** The echo page listens on for this long after the last sound. */
const SILENCE_MS: f64 = 300000.0;
/** Time for the grays to develop before the board sleeps or turns off. */
const DEVELOP_MS: f64 = 2500.0;
/** Two frames further apart than this had a sleep between them. */
const SLEPT_MS: f64 = 1000.0;

// ---------------------------------- shell -----------------------------------

export const [page, setPage] = createSignal<Page>("cover");
export const [folio, setFolio] = createSignal<string>("1");
export const [before, setBefore] = createSignal<string>("Colophon");
export const [after, setAfter] = createSignal<string>("Pond");
/** The black shutter between pages: left edge and width. */
export const [shutterX, setShutterX] = createSignal<i32>(0);
export const [shutterW, setShutterW] = createSignal<i32>(0);
export const [goodNight, setGoodNight] = createSignal<boolean>(false);

// ---------------------------------- cover -----------------------------------

export const [issue, setIssue] = createSignal<string>("No. 1");
export const [date, setDate] = createSignal<string>("");
/** The clock lost its supply and shows a time of its own. */
export const [unset, setUnset] = createSignal<boolean>(false);
export const [battery, setBattery] = createSignal<string>("");
export const [digits, setDigits] = createSignal<i32[]>([1, 0, 0, 9]);
export const [night, setNight] = createSignal<boolean>(false);
export const [orbX, setOrbX] = createSignal<i32>(0);
export const [orbY, setOrbY] = createSignal<i32>(0);
export const [phase, setPhase] = createSignal<i32>(4);
export const [phaseText, setPhaseText] = createSignal<string>("");
export const [cat, setCat] = createSignal<i32>(0);
export const [lookX, setLookX] = createSignal<i32>(0);
export const [lookY, setLookY] = createSignal<i32>(0);
export const [catSpeaks, setCatSpeaks] = createSignal<boolean>(false);

// ---------------------------------- pond ------------------------------------

export const [koi, setKoi] = createSignal<Shape[]>([]);
export const [rings, setRings] = createSignal<Shape[]>([]);
export const [frogX, setFrogX] = createSignal<i32>(0);
export const [frogY, setFrogY] = createSignal<i32>(0);
export const [frogShown, setFrogShown] = createSignal<boolean>(true);

// --------------------------------- labyrinth ---------------------------------

export const [walls, setWalls] = createSignal<Shape[]>([]);
export const [dots, setDots] = createSignal<Shape[]>([]);
export const [ballX, setBallX] = createSignal<i32>(0);
export const [ballY, setBallY] = createSignal<i32>(0);
export const [ballSize, setBallSize] = createSignal<i32>(30);
export const [ballScale, setBallScale] = createSignal<f32>(1.0);
export const [goalX, setGoalX] = createSignal<i32>(0);
export const [goalY, setGoalY] = createSignal<i32>(0);
export const [mazeTime, setMazeTime] = createSignal<string>("0.0");
export const [mazeBest, setMazeBest] = createSignal<string>("");
export const [mazeSize, setMazeSize] = createSignal<string>("");
export const [mazeCleared, setMazeCleared] = createSignal<boolean>(false);
export const [mazeRecord, setMazeRecord] = createSignal<boolean>(false);

// --------------------------------- hourglass ---------------------------------

export const [sand, setSand] = createSignal<Shape[]>([]);
export const [grains, setGrains] = createSignal<Shape[]>([]);
export const [remaining, setRemaining] = createSignal<string>("3:00");
export const [choice, setChoice] = createSignal<i32>(1);
export const [timeUp, setTimeUp] = createSignal<boolean>(false);

// --------------------------------- music box ---------------------------------

export const [strip, setStrip] = createSignal<Shape[]>([]);
export const [stripY, setStripY] = createSignal<i32>(0);
export const [teeth, setTeeth] = createSignal<Shape[]>([]);
export const [tuneName, setTuneName] = createSignal<string>("");
export const [tuneSource, setTuneSource] = createSignal<string>("");
export const [playing, setPlaying] = createSignal<boolean>(false);
export const [knobX, setKnobX] = createSignal<i32>(0);
export const [knobY, setKnobY] = createSignal<i32>(0);

// ----------------------------------- echo ------------------------------------

export const [ridge0, setRidge0] = createSignal<Shape[]>([]);
export const [ridge1, setRidge1] = createSignal<Shape[]>([]);
export const [ridge2, setRidge2] = createSignal<Shape[]>([]);
export const [ridge3, setRidge3] = createSignal<Shape[]>([]);
export const [shift0, setShift0] = createSignal<i32>(0);
export const [shift1, setShift1] = createSignal<i32>(0);
export const [shift2, setShift2] = createSignal<i32>(0);
export const [shift3, setShift3] = createSignal<i32>(0);
export const [birds, setBirds] = createSignal<Shape[]>([]);
export const [echoCaption, setEchoCaption] = createSignal<string>("");

// --------------------------------- anthology ---------------------------------

export const [poem, setPoem] = createSignal<i32>(0);
export const [pull, setPull] = createSignal<i32>(0);
export const [lit, setLit] = createSignal<i32>(0);

// ----------------------------------- sky -------------------------------------

export const [dust, setDust] = createSignal<Shape[]>([]);
export const [stars, setStars] = createSignal<Shape[]>([]);
export const [starNames, setStarNames] = createSignal<Label[]>([]);
export const [skyCaption, setSkyCaption] = createSignal<string>("");
export const [looking, setLooking] = createSignal<boolean>(false);

// --------------------------------- colophon ----------------------------------

export const [facts, setFacts] = createSignal<Fact[]>([]);
export const [ledName, setLedName] = createSignal<string>("off");
export const [soundOn, setSoundOn] = createSignal<boolean>(true);
export const [setting, setSetting] = createSignal<boolean>(false);
export const [fields, setFields] = createSignal<string[]>([]);

// ---------------------------------- state ------------------------------------

let current: i32 = 0;
let target: i32 = 0;
/** Frame of the running page turn, or -1. */
let turning: i32 = -1;
/** 1: the next page comes from the right, -1: from the left. */
let side: i32 = 1;
let lastMs: f64 = 0.0;
/** The last frame that looked at the idle time, and since when the board is
 * awake. */
let restMs: f64 = 0.0;
let wokeMs: f64 = 0.0;
/** The front light is off because the board is about to sleep, and the level
 * it goes back to. */
let dark: boolean = false;
let lamp: i32 = 0;
let offAtMs: f64 = -1.0;
let factsAtMs: f64 = 0.0;
let mazeSeen: i32 = -1;
let dotsSeen: i32 = -1;
let sandSeen: i32 = -1;
let stripSeen: i32 = -1;
let skySeen: i32 = -1;
let ridgesSeen: i32[] = [-1, -1, -1, -1];

// ------------------------------- page turning ---------------------------------

function closePage(): void {
  const name = PAGES[current];
  if (name === "maze") {
    device.setImu(false);
  } else if (name === "glass") {
    device.setImu(false);
    glass.close();
  } else if (name === "box") {
    box.close();
  } else if (name === "echo") {
    echo.close();
  } else if (name === "colophon") {
    colophon.close();
  }
}

function openPage(now: f64): void {
  const name = PAGES[current];
  if (name === "cover") {
    cover.open(now);
  } else if (name === "pond") {
    pond.open(now);
  } else if (name === "maze") {
    device.setImu(true);
    maze.open(now);
    mazeSeen = -1;
    dotsSeen = -1;
  } else if (name === "glass") {
    device.setImu(true);
    glass.open(now);
    sandSeen = -1;
  } else if (name === "box") {
    box.open(now);
    stripSeen = -1;
  } else if (name === "echo") {
    echo.open(now);
    ridgesSeen = [-1, -1, -1, -1];
  } else if (name === "verse") {
    verse.open(now);
  } else if (name === "sky") {
    sky.open(now);
    setDust(sky.dustList());
    skySeen = -1;
  } else {
    colophon.open(now);
    factsAtMs = 0.0;
  }
}

function go(index: i32, direction: i32): void {
  if (turning >= 0) {
    return;
  }
  target = imod(index + COUNT, COUNT);
  if (target === current) {
    return;
  }
  side = direction;
  turning = 0;
  device.tone(direction > 0 ? 1319 : 1047, 14);
}

/** One frame of the page turn: a black sheet slides in, the page changes
 * under it, and the sheet slides out on the other side. */
function turn(now: f64): void {
  turning = turning + 1;
  if (turning <= CLOSING) {
    const w = idiv(480 * turning, CLOSING);
    setShutterW(w);
    setShutterX(side > 0 ? 480 - w : 0);
    return;
  }
  if (turning === CLOSING + 1) {
    closePage();
    current = target;
    openPage(now);
    publishPage(now);
    setPage(PAGES[current]);
    setFolio(`${current + 1}`);
    setBefore(TITLES[imod(current + COUNT - 1, COUNT)]);
    setAfter(TITLES[imod(current + 1, COUNT)]);
    return;
  }
  const w = 480 - idiv(480 * (turning - CLOSING - 1), OPENING);
  setShutterW(w);
  setShutterX(side > 0 ? 0 : 480 - w);
  if (w <= 0) {
    turning = -1;
    input.swallow();
  }
}

/** Keys, the footer and swipes. Returns true when a page turn began. */
function navigate(): boolean {
  if (input.hold1) {
    go(0, -1);
  } else if (input.hold2) {
    device.clean();
    device.tone(880, 30);
  } else if (input.click1) {
    go(current - 1, -1);
  } else if (input.click2) {
    go(current + 1, 1);
  } else if (input.tap && input.startY >= 752.0) {
    if (input.startX < 190.0) {
      go(current - 1, -1);
    } else if (input.startX >= 290.0) {
      go(current + 1, 1);
    } else {
      go(0, -1);
    }
  } else if (current === 0 || current === 6 || current === 7 || current === 8) {
    // The other pages use drags themselves.
    if (input.swipeLeft) {
      go(current + 1, 1);
    } else if (input.swipeRight) {
      go(current - 1, -1);
    }
  }
  return turning >= 0;
}

// --------------------------------- publishing ---------------------------------

function publishCover(now: f64): void {
  setIssue(`No. ${clock.dayOfYear(device.year, device.month, device.day)}`);
  setDate(`${clock.weekdayName(clock.weekdayOf(device.year, device.month, device.day))}, ${clock.monthName(device.month)} ${device.day}`);
  setUnset(device.bridged && !device.rtcOk);
  setBattery(device.battery_level < 0 ? "" : device.battery_charging ? `+${device.battery_level}%` : `${device.battery_level}%`);
  setDigits([idiv(device.hour, 10), device.hour % 10, idiv(device.minute, 10), device.minute % 10]);
  setNight(cover.night);
  setOrbX(cover.orbX);
  setOrbY(cover.orbY);
  setPhase(cover.phase);
  setPhaseText(clock.phaseName(cover.phase));
  setCat(cover.cat);
  setLookX(cover.lookX);
  setLookY(cover.lookY);
  setCatSpeaks(cover.speaking(now));
}

function publishPond(): void {
  if (!pond.resting) {
    setKoi(pond.koi());
    setRings(pond.rings());
  }
  setFrogX(pond.frogX);
  setFrogY(pond.frogY);
  setFrogShown(pond.frogShown);
}

function publishMaze(): void {
  if (mazeSeen !== maze.mazeVersion) {
    mazeSeen = maze.mazeVersion;
    setWalls(maze.wallList());
    setGoalX(round(maze.goalX));
    setGoalY(round(maze.goalY));
    setBallSize(round(maze.ballR * 2.0));
    setMazeSize(`Size ${maze.size + 1} of ${maze.SIZES}`);
    const best = maze.bestMs();
    setMazeBest(best > 0 ? `Best ${maze.seconds(f64(best))}` : "No best yet");
  }
  if (dotsSeen !== maze.dotVersion) {
    dotsSeen = maze.dotVersion;
    setDots(maze.dotList());
  }
  setBallX(round(maze.ballX));
  setBallY(round(maze.ballY));
  setBallScale(f32(maze.ballScale));
  setMazeTime(maze.seconds(maze.elapsedMs));
  setMazeCleared(maze.state === maze.CLEARED);
  setMazeRecord(maze.newBest);
}

function publishGlass(): void {
  const text = glass.remaining();
  if (sandSeen !== glass.version || text !== remaining()) {
    sandSeen = glass.version;
    setRemaining(text);
    setSand(glass.sand());
  }
  setGrains(glass.grains());
  setChoice(glass.choice);
  setTimeUp(glass.done);
}

function publishBox(now: f64): void {
  if (stripSeen !== box.version) {
    stripSeen = box.version;
    setStrip(box.strip());
  }
  setStripY(round(box.COMB_Y + box.position * box.ROW));
  setTeeth(box.teeth(now));
  setTuneName(box.nameOf());
  setTuneSource(box.sourceOf());
  setPlaying(box.playing);
  setKnobX(round(box.CRANK_X + 34.0 * cos(box.crankTurn())));
  setKnobY(round(box.CRANK_Y + 34.0 * sin(box.crankTurn())));
}

function publishEcho(): void {
  if (ridgesSeen[0] !== echo.versions[0]) {
    setRidge0(echo.ridgeBars(0));
  }
  if (ridgesSeen[1] !== echo.versions[1]) {
    setRidge1(echo.ridgeBars(1));
  }
  if (ridgesSeen[2] !== echo.versions[2]) {
    setRidge2(echo.ridgeBars(2));
  }
  if (ridgesSeen[3] !== echo.versions[3]) {
    setRidge3(echo.ridgeBars(3));
  }
  ridgesSeen = copy(echo.versions);
  setShift0(echo.shiftOf(0));
  setShift1(echo.shiftOf(1));
  setShift2(echo.shiftOf(2));
  setShift3(echo.shiftOf(3));
  setBirds(echo.birds());
}

function publishSky(): void {
  if (skySeen !== sky.version) {
    skySeen = sky.version;
    setStars(sky.stars());
    setStarNames(sky.labels());
  }
  setSkyCaption(sky.caption());
  setLooking(sky.looking);
}

function publishColophon(now: f64): void {
  setSetting(colophon.setting);
  if (colophon.setting) {
    const values = colophon.fields;
    setFields([`${values[0]}`, clock.two(values[1]), clock.two(values[2]), clock.two(values[3]), clock.two(values[4])]);
  } else if (now >= factsAtMs) {
    factsAtMs = now + 1000.0;
    setFacts(colophon.facts());
  }
  setLit(verse.percent());
  setLedName(colophon.ledName());
  setSoundOn(!device.muted());
}

function publishPage(now: f64): void {
  const name = PAGES[current];
  if (name === "cover") {
    publishCover(now);
  } else if (name === "pond") {
    setKoi(pond.koi());
    setRings(pond.rings());
    publishPond();
  } else if (name === "maze") {
    publishMaze();
  } else if (name === "glass") {
    publishGlass();
  } else if (name === "box") {
    publishBox(now);
  } else if (name === "echo") {
    publishEcho();
    setEchoCaption(echo.caption());
  } else if (name === "verse") {
    setPoem(verse.poem);
    setPull(verse.pull);
    setLit(verse.percent());
  } else if (name === "sky") {
    publishSky();
  } else {
    publishColophon(now);
  }
}

function runPage(now: f64, dt: f64): void {
  const name = PAGES[current];
  if (name === "cover") {
    cover.update(now);
    const entry = cover.entry();
    if (entry > 0) {
      go(entry - 1, 1);
    }
  } else if (name === "pond") {
    pond.update(now, dt);
  } else if (name === "maze") {
    maze.update(now, dt);
  } else if (name === "glass") {
    glass.update(now, dt);
  } else if (name === "box") {
    box.update(now, dt);
  } else if (name === "echo") {
    echo.update(now, dt);
  } else if (name === "verse") {
    verse.update(now, dt);
  } else if (name === "sky") {
    sky.update(now);
  } else if (colophon.update(now) === colophon.POWER_OFF) {
    // The poster stays on the panel without power.
    setGoodNight(true);
    offAtMs = now + DEVELOP_MS;
    device.setLed(0, 0, 0);
    device.tone(784, 180);
  }
}

// ----------------------------------- power ------------------------------------

/** A page that goes on without a touch. */
function busy(now: f64): boolean {
  const name = PAGES[current];
  return (name === "glass" && (glass.running || glass.ringing())) || (name === "box" && box.playing)
    || (name === "echo" && now - echo.heardMs < SILENCE_MS);
}

/** Sleeps on battery: on the cover until the next minute, elsewhere until a
 * touch or a key. A gap between two frames is a sleep that ended: the board
 * then stays awake until the clock is read and the new minute is drawn. */
function rest(now: f64): void {
  if (now - restMs > SLEPT_MS) {
    wokeMs = now;
  }
  restMs = now;
  const idle = device.bridged && !device.battery_external && now - input.lastMs > IDLE_MS && !busy(now);
  if (!idle) {
    if (dark) {
      dark = false;
      device.setLight(lamp, false);
    }
    wokeMs = now;
    return;
  }
  if (!dark) {
    dark = true;
    lamp = device.backlight_level;
    device.setLight(0, false);
  }
  if (now - wokeMs > DEVELOP_MS) {
    wokeMs = now;
    device.request(`power.sleep ${current === 0 ? (60 - device.second) * 1000 + 300 : 3600000}`);
  }
}

// ----------------------------------- frame ------------------------------------

function frame(step: i32): void {
  if (!device.bridged) {
    device.advance(FRAME_MS);
  }
  const now = device.uptimeMs;
  let dt = (now - lastMs) / 1000.0;
  if (step === 0 || dt < 0.0 || dt > 0.12) {
    dt = FRAME_MS / 1000.0;
  }
  lastMs = now;
  if (step === 0) {
    rng.seed(device.seed);
    cover.open(now);
    input.wake(now);
  }
  if (offAtMs > 0.0) {
    if (now >= offAtMs) {
      offAtMs = now + 60000.0;
      device.request("power.powerOff");
    }
    return;
  }
  input.update(now);
  if (input.pressed) {
    rng.stir(now);
  }
  if (turning >= 0) {
    turn(now);
  } else if (!navigate()) {
    runPage(now, dt);
    if (turning < 0) {
      publishPage(now);
    }
  }
  rest(now);
}

export async function run(): Promise<void> {
  for (let step: i32 = 0; step < 2147483647; step++) {
    // The board's values for a frame arrive before the frame boundary.
    await frames(1);
    frame(step);
  }
}

export function start(): void {
  device.tone(1047, 60);
  run();
}

// Root exports that main.tsx (JS mode) uses to reach device.ts.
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
