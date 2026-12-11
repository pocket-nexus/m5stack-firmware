// Runs the maze in PocketJS's simulator (the wasm core with the JS-mode
// bundle) at 60 frames a second with scripted tilt, taps and keys, and
// writes PNG frames. The simulator shares the diorama engine, the physics
// and the software rasterizer with the board; it is a check of the scene,
// the rules and the pictures, not device validation (no timing, no motor,
// no sound: those feedback records are counted and printed).
//
//   bun run pocket compile --config apps/stopwatch-maze/pocket.host.config.ts \
//     --outdir .pocket-build/maze/js --output .pocket-build/maze/js/app.pkb
//   bun apps/stopwatch-maze/tools/sim.ts <bundle dir> <out dir> [script] [--frames A:B] [--mask] [--binding canonical]
//
// Scripts (tools/scripts.ts) name a sequence of steps; --frames A:B writes
// frames A to B-1 as seq-<frame>.png for a video, --mask paints the
// StopWatch panel's outline (rounded corners, notch) over them. The guest
// sees the ESP-IDF binding profile (the ops and byte rules of the board's
// QuickJS guest) unless --binding canonical.
//
// Every frame is rendered through the core's damage tracker as the board's
// presenter renders it (pixelsIncremental); shots and sequences use that
// render, since a full render would restart the tracker. The run prints the
// rows and the area each frame repainted (mean, 95th percentile, maximum),
// the frames that repainted the whole screen and the frames at which a level
// was built, and writes them to damage.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { encodePng } from "../../tab5-factory/tools/png.ts";
import { SCRIPTS, type Step } from "./scripts.ts";
import { generate, parse, pathLength, type Level } from "../maze.ts";
import { LEVEL_COUNT } from "../levels.ts";
import { CELL, GRID, GRID_X, GRID_Y, TILT_DEADZONE, TILT_GAIN } from "../tuning.ts";

(globalThis as { __POCKET_TICK_HZ__?: number }).__POCKET_TICK_HZ__ = 60;
const { bootBundle } = await import("../../../third_party/pocketjs/programs/sim/sim.ts");

// A stand-in for the C host's globalThis.m5 (m5_pocket_app/js/m5-bridge.ts).
const numbers = new Map<string, number>();
const requests: string[] = [];
(globalThis as Record<string, unknown>).m5 = {
  mode: "js",
  sync(number: (name: string, value: number) => void): number {
    const calls = numbers.size;
    for (const [name, value] of numbers) number(name, value);
    numbers.clear();
    return calls;
  },
  request: (text: string) => {
    requests.push(`${frame}: ${text}`);
    return true;
  },
  textures: () => 0,
};

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const rangeAt = args.indexOf("--frames");
const [seqFrom, seqTo] = rangeAt >= 0 ? args[rangeAt + 1]!.split(":").map(Number) : [0, 0];
const positional = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--frames" && args[i - 1] !== "--binding");
const [bundleDir, outDir] = positional.slice(0, 2).map(p => resolve(p));
const scriptName = positional[2] ?? "tour";
if (!bundleDir || !outDir) throw new Error("usage: sim.ts <bundle dir> <out dir> [script] [--frames A:B] [--mask]");
const script = SCRIPTS[scriptName];
if (!script) throw new Error(`unknown script ${scriptName}; known: ${Object.keys(SCRIPTS).join(", ")}`);
mkdirSync(outDir, { recursive: true });

const world = await bootBundle({
  js: join(bundleDir, "stopwatch-maze.js"),
  pak: join(bundleDir, "stopwatch-maze.pak"),
  hz: 60,
  wasm: resolve(import.meta.dir, "../../../third_party/pocketjs/platforms/web/pocketjs.wasm"),
  viewport: { width: 466, height: 466, rasterDensity: 1 },
  // The StopWatch runs the ESP-IDF QuickJS guest: present its op set and
  // byte-argument rule (--binding canonical for the browser/sim set).
  binding: args.includes("--binding") && args[args.indexOf("--binding") + 1] === "canonical" ? "canonical" : "idf",
});

/** The StopWatch panel outline: corner radius and notch, measured from the
 *  product photos (an estimate, not a datasheet value). */
const CORNER = 100;
const NOTCH_R = 34;
const NOTCH_Y = -6;
function masked(x: number, y: number): boolean {
  const cx = x < CORNER ? CORNER : x > 466 - CORNER ? 466 - CORNER : x;
  const cy = y < CORNER ? CORNER : y > 466 - CORNER ? 466 - CORNER : y;
  if ((x - cx) ** 2 + (y - cy) ** 2 > CORNER * CORNER) return true;
  return (x - 233) ** 2 + (y - NOTCH_Y) ** 2 < NOTCH_R * NOTCH_R;
}
const MASK = flag("--mask");

/** The last frame's incremental render. */
let current: { width: number; height: number; rgba: Uint8Array } | null = null;
const rowsRepainted: number[] = [];
const areaRepainted: number[] = [];
const fullFrames: number[] = [];
const FULL_AREA = 466 * 466;
/** Frames at which a level was built: the ball body of the last level is
 *  gone (a level build destroys the scene and creates a new one). */
const levelFrames: number[] = [];
let trackedBall = 0;

function picture(): { width: number; height: number; rgba: Uint8Array } {
  const last = current ?? world.pixelsIncremental();
  const p = { width: last.width, height: last.height, rgba: last.rgba.slice() };
  if (MASK) {
    for (let y = 0; y < p.height; y++) {
      for (let x = 0; x < p.width; x++) {
        if (masked(x + 0.5, y + 0.5)) p.rgba.set([0, 0, 0, 255], (y * p.width + x) * 4);
      }
    }
  }
  return p;
}

let frame = 0;
let tilt: [number, number, number] = [0, 0, 1];
let tiltTarget: [number, number, number] | null = null;
let tiltFrames = 0;
const shots: string[] = [];

function shot(name: string): void {
  writeFileSync(join(outDir, `${name}.png`), encodePng(picture()));
  shots.push(`${name}.png @${frame}`);
}

function step(contact?: { x: number; y: number }, keyA = false, keyB = false): void {
  if (tiltTarget && tiltFrames > 0) {
    tilt = tilt.map((v, i) => v + (tiltTarget![i]! - v) / tiltFrames) as [number, number, number];
    tiltFrames--;
  }
  numbers.set("pointerDown", contact ? 1 : 0);
  if (contact) {
    numbers.set("pointerX", Math.round(contact.x));
    numbers.set("pointerY", Math.round(contact.y));
  }
  numbers.set("keyA", keyA ? 1 : 0);
  numbers.set("keyB", keyB ? 1 : 0);
  if (!world.step({ ...(contact ? { touches: [contact] } : {}), tilt })) throw new Error(world.failure?.stack ?? "guest failed");
  frame++;
  if (trackedBall === 0 || world.physicsQuery(2, trackedBall) === 0) {
    try {
      trackedBall = ballHandle();
      levelFrames.push(frame);
    } catch {
      trackedBall = 0;
    }
  }
  current = world.pixelsIncremental();
  const repaint = world.repaint();
  if (repaint) {
    rowsRepainted.push(repaint.rows);
    areaRepainted.push(repaint.area);
    if (repaint.area >= FULL_AREA) fullFrames.push(frame);
  }
  if (frame >= seqFrom! && frame < seqTo!) {
    writeFileSync(join(outDir, `seq-${String(frame).padStart(5, "0")}.png`), encodePng(picture()));
  }
}

/** Tilt toward `g` (sensor axes, g) over `frames` frames. */
function lean(x: number, y: number, frames: number): void {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  tiltTarget = [x, y, z];
  tiltFrames = Math.max(1, frames);
}

// ---- the autopilot ------------------------------------------------------------

/** app.ts levelData, for the driver's map of the same level. */
function levelOf(index: number): Level {
  if (index < LEVEL_COUNT) return parse(index);
  let seed = 7919 * (index + 1) + 104729;
  let candidate = generate(seed, index - LEVEL_COUNT + 1);
  for (let tries = 0; tries < 6 && pathLength(candidate) < 14; tries++) {
    seed = seed + 1;
    candidate = generate(seed, index - LEVEL_COUNT + 1);
  }
  return candidate;
}

function open(level: Level, cell: number, d: number): boolean {
  const c = cell % GRID, r = Math.floor(cell / GRID);
  if (d === 0) return c + 1 < GRID && !level.v[r * (GRID + 1) + c + 1];
  if (d === 1) return r + 1 < GRID && !level.h[(r + 1) * GRID + c];
  if (d === 2) return c > 0 && !level.v[r * (GRID + 1) + c];
  return r > 0 && !level.h[r * GRID + c];
}

/** Cells of the shortest path around the cell holes. */
function route(level: Level): number[] {
  const blocked = new Set<number>();
  for (let k = 0; k < level.holes.length; k += 2) {
    if (level.holes[k]! % 2 === 1 && level.holes[k + 1]! % 2 === 1) blocked.add(((level.holes[k + 1]! - 1) / 2) * GRID + (level.holes[k]! - 1) / 2);
  }
  const prev = new Map<number, number>([[level.start, -1]]);
  const queue = [level.start];
  while (queue.length) {
    const cell = queue.shift()!;
    for (let d = 0; d < 4; d++) {
      const next = cell + [1, GRID, -1, -GRID][d]!;
      if (open(level, cell, d) && !prev.has(next) && !blocked.has(next)) {
        prev.set(next, cell);
        queue.push(next);
      }
    }
  }
  const path: number[] = [];
  for (let cell = level.goal; cell !== -1 && cell !== undefined; cell = prev.get(cell)!) path.unshift(cell);
  return path;
}

const centre = (cell: number): [number, number] => [GRID_X + ((cell % GRID) + 0.5) * CELL, GRID_Y + (Math.floor(cell / GRID) + 0.5) * CELL];

/** The ball: the first body slot, at whatever generation the level reuse left. */
function ballHandle(): number {
  for (let gen = 0; gen < 4096; gen++) {
    const handle = (2 << 28) | (gen << 16) | 1;
    if (world.physicsQuery(2, handle) !== 0) return handle;
  }
  throw new Error("sim: no ball body");
}

function drive(index: number, frames: number, detour?: [number, number]): void {
  const level = levelOf(index);
  const cells = route(level);
  if (cells.length === 0) throw new Error(`sim: level ${index + 1} has no route`);
  let points = cells.map(centre);
  if (detour) {
    const hole: [number, number] = [GRID_X + detour[0] * CELL * 0.5 + CELL * 0.5, GRID_Y + detour[1] * CELL * 0.5 + CELL * 0.5];
    // Follow the route to its cell nearest the hole, then into the hole.
    let nearest = 0;
    points.forEach((p, i) => {
      if (Math.hypot(p[0] - hole[0], p[1] - hole[1]) < Math.hypot(points[nearest]![0] - hole[0], points[nearest]![1] - hole[1])) nearest = i;
    });
    points = [...points.slice(0, nearest + 1), hole];
  }
  const ball = ballHandle();
  const position = (): [number, number] => [world.physicsQuery(2, ball), world.physicsQuery(3, ball)];
  // Start from the route point nearest the ball.
  let k = 0;
  const p0 = position();
  points.forEach((p, i) => {
    if (Math.hypot(p[0] - p0[0], p[1] - p0[1]) < Math.hypot(points[k]![0] - p0[0], points[k]![1] - p0[1])) k = i;
  });
  for (let f = 0; f < frames; f++) {
    const [x, y] = position();
    const [vx, vy] = [world.physicsQuery(5, ball), world.physicsQuery(6, ball)];
    const target = points[Math.min(k, points.length - 1)]!;
    const last = k >= points.length - 1;
    if (!last && Math.hypot(target[0] - x, target[1] - y) < 14) k++;
    // Velocity control: head for the waypoint at most `cruise` px/s (slower
    // for the last one and near turns), and accelerate toward that velocity.
    const dx = target[0] - x, dy = target[1] - y;
    const distance = Math.hypot(dx, dy) || 1;
    const next = points[Math.min(k + 1, points.length - 1)]!;
    const turning = !last && Math.abs((next[0] - target[0]) * dy - (next[1] - target[1]) * dx) > 1;
    const cruise = last ? 90 : turning && distance < 30 ? 70 : 150;
    const want = Math.min(cruise, distance * 3.2);
    let ax = 7 * ((dx / distance) * want - vx);
    let ay = 7 * ((dy / distance) * want - vy);
    const limit = 420;
    const m = Math.hypot(ax, ay);
    if (m > limit) [ax, ay] = [(ax * limit) / m, (ay * limit) / m];
    // Board gravity g = -a·gain beyond the dead zone.
    const g = Math.hypot(ax, ay) / TILT_GAIN;
    const scale = g > 0 ? (g + TILT_DEADZONE) / g : 0;
    const sx = (-ax / TILT_GAIN) * scale, sy = (-ay / TILT_GAIN) * scale;
    tiltTarget = null;
    tilt = [sx, sy, Math.sqrt(Math.max(0, 1 - sx * sx - sy * sy))];
    step();
    const speed = Math.hypot(world.physicsQuery(5, ball), world.physicsQuery(6, ball));
    const captured = speed === 0 && world.physicsQuery(2, ball) === x && world.physicsQuery(3, ball) === y;
    if (detour && last && captured) return;
    // The goal zone (12 px) took the ball: the app stops it there.
    if (!detour && last && Math.hypot(target[0] - x, target[1] - y) < 14) {
      tilt = [0, 0, 1];
      return;
    }
  }
}

function run(steps: readonly Step[]): void {
  for (const s of steps) {
    switch (s.kind) {
      case "wait":
        for (let i = 0; i < s.frames; i++) step();
        break;
      case "tap":
        step({ x: 233, y: 247 });
        step({ x: 233, y: 247 });
        step();
        break;
      case "keyA":
        step(undefined, true);
        step();
        break;
      case "keyB":
        step(undefined, false, true);
        step();
        break;
      case "tilt":
        lean(s.x, s.y, s.ramp);
        for (let i = 0; i < s.frames; i++) step();
        break;
      case "shot":
        shot(s.name);
        break;
      case "drive":
        drive(s.level, s.frames, s.detour);
        tilt = [0, 0, 1];
        break;
    }
  }
}

run(script);
function summary(values: number[]): { mean: number; p95: number; max: number } {
  const sorted = [...values].sort((a, b) => a - b);
  const mean = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
  return { mean: Math.round(mean * 10) / 10, p95: sorted[Math.floor(sorted.length * 0.95)] ?? 0, max: sorted[sorted.length - 1] ?? 0 };
}
// Frame 1 draws the first picture whole; it is not counted.
const damage = {
  repaintedRows: summary(rowsRepainted.slice(1)),
  repaintedArea: summary(areaRepainted.slice(1)),
  fullRepaints: fullFrames.filter((f) => f > 1),
  levelBuilds: levelFrames,
};
writeFileSync(join(outDir, "damage.json"), JSON.stringify({ ...damage, rows: rowsRepainted, area: areaRepainted }));
console.log(JSON.stringify({ script: scriptName, frames: world.frames, failure: world.failure, shots, damage, requests: requests.slice(0, 12), logs: world.logs.slice(-8) }, null, 1));
