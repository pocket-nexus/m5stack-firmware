// Runs the pinball table in PocketJS's simulator (the wasm core with the
// JS-mode bundle) at 60 frames a second with scripted keys, taps, jolts and
// an autopilot that flips, and writes PNG frames. The simulator shares the
// diorama engine, the physics and the software rasterizer with the board; it
// is a check of the table, the rules and the pictures, not device
// validation (no timing, no motor, no sound: those feedback records are
// counted and printed).
//
//   bun run pocket compile --config apps/stopwatch-pinball/pocket.host.config.ts \
//     --outdir .pocket-build/pinball/js --output .pocket-build/pinball/js/app.pkb
//   bun apps/stopwatch-pinball/tools/sim.ts <bundle dir> <out dir> [script] [--frames A:B] [--mask] [--binding canonical]
//
// Scripts (tools/scripts.ts) name a sequence of steps; --frames A:B writes
// frames A to B-1 as seq-<frame>.png for a video, --mask paints the
// StopWatch panel's outline (rounded corners, notch) over them. The guest
// sees the ESP-IDF binding profile (the ops and byte rules of the board's
// QuickJS guest) unless --binding canonical. Keys go both to the device
// bridge (keyA, keyB, as services.c publishes them) and to the runtime's
// button bits, which the simulator sends to the engine's drives before the
// ticks, as the board's runtime does.
//
// Every frame is rendered through the core's damage tracker as the board's
// presenter renders it (pixelsIncremental), and the run prints the rows and
// the area that render repainted (mean, 95th percentile, maximum, the count
// of full-screen repaints and the first frames that had one), beside the
// rows and pixels that changed from the frame before.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { encodePng } from "../../tab5-factory/tools/png.ts";
import { PHYSICS_CMD, PHYSICS_KIND, PHYSICS_QUERY, PHYSICS_HANDLE_KIND_SHIFT } from "../../../third_party/pocketjs/contracts/spec/physics.ts";
import { SCRIPTS, type Step } from "./scripts.ts";
import { BUTTON_A, BUTTON_B } from "../tuning.ts";
import { FLIP_X, FLIP_Y, LANE_INNER_X, LAYER_GATE, LAYER_PLAY, LAYER_RAMP, MIRROR_X, SAUCER_X, SAUCER_Y } from "../layout.ts";

/** Frames the autopilot holds KEYB on the plunger. */
const PULL_FRAMES = 50;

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
  js: join(bundleDir, "stopwatch-pinball.js"),
  pak: join(bundleDir, "stopwatch-pinball.pak"),
  hz: 60,
  wasm: resolve(import.meta.dir, "../../../third_party/pocketjs/platforms/web/pocketjs.wasm"),
  viewport: { width: 466, height: 466, rasterDensity: 1 },
  binding: args.includes("--binding") && args[args.indexOf("--binding") + 1] === "canonical" ? "canonical" : "idf",
});

/** The StopWatch panel outline (an estimate from product photos). */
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

/** The frame the last step rendered through the damage tracker. A full
 *  render (world.pixels) would invalidate the tracker and make the next
 *  frame repaint the whole screen, so shots and sequences use this one. */
let current: { width: number; height: number; rgba: Uint8Array } | null = null;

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
let keyA = false;
let keyB = false;
let tilt: [number, number, number] = [0, 0, 1];
const shots: string[] = [];
let previous: Uint8Array | null = null;
/** Off during a search: reading pixels every frame is the slow part. */
let measuring = true;
const rowsChanged: number[] = [];
const pixelsChanged: number[] = [];
const rowsRepainted: number[] = [];
const areaRepainted: number[] = [];
const fullFrames: number[] = [];
const FULL_AREA = 466 * 466;

function shot(name: string): void {
  writeFileSync(join(outDir, `${name}.png`), encodePng(picture()));
  shots.push(`${name}.png @${frame}`);
}

/** The damage the presenter would repaint this frame, and the rows and
 *  pixels that changed against the previous frame (unmasked). */
function measure(): void {
  const p = world.pixelsIncremental();
  current = p;
  const repaint = world.repaint();
  if (repaint) {
    rowsRepainted.push(repaint.rows);
    areaRepainted.push(repaint.area);
    if (repaint.area >= FULL_AREA) fullFrames.push(frame);
  }
  if (previous) {
    let rows = 0;
    let pixels = 0;
    for (let y = 0; y < p.height; y++) {
      let changed = 0;
      const o = y * p.width * 4;
      for (let x = 0; x < p.width * 4; x += 4) {
        if (p.rgba[o + x] !== previous[o + x] || p.rgba[o + x + 1] !== previous[o + x + 1] || p.rgba[o + x + 2] !== previous[o + x + 2]) changed++;
      }
      if (changed) rows++;
      pixels += changed;
    }
    rowsChanged.push(rows);
    pixelsChanged.push(pixels);
  }
  previous = p.rgba.slice();
}

function step(contact?: { x: number; y: number }): void {
  numbers.set("pointerDown", contact ? 1 : 0);
  if (contact) {
    numbers.set("pointerX", Math.round(contact.x));
    numbers.set("pointerY", Math.round(contact.y));
  }
  numbers.set("keyA", keyA ? 1 : 0);
  numbers.set("keyB", keyB ? 1 : 0);
  const buttons = (keyA ? BUTTON_A : 0) | (keyB ? BUTTON_B : 0);
  if (!world.step({ ...(contact ? { touches: [contact] } : {}), tilt, buttons })) throw new Error(world.failure?.stack ?? "guest failed");
  frame++;
  if (measuring) measure();
  if (frame >= seqFrom! && frame < seqTo!) {
    writeFileSync(join(outDir, `seq-${String(frame).padStart(5, "0")}.png`), encodePng(picture()));
  }
}

// ---- the ball, through physics queries ----------------------------------------

/** Body slots in scene.ts creation order: flipper L, flipper R, plunger, ball. */
const BALL_SLOT = 4;
function ballHandle(): number {
  for (let gen = 0; gen < 4096; gen++) {
    const handle = (PHYSICS_KIND.body << PHYSICS_HANDLE_KIND_SHIFT) | (gen << 16) | BALL_SLOT;
    if (world.physicsQuery(PHYSICS_QUERY.x, handle) !== 0) return handle;
  }
  throw new Error("sim: no ball body");
}
/** Resolved at first use: the scene is built during the first frames. */
let ballCache = 0;
const ballId = () => (ballCache ||= ballHandle());
const q = (query: number) => world.physicsQuery(query, ballId());

/** Sim-only: place the ball with a velocity (a scripted shot set-up). */
function place(x: number, y: number, vx: number, vy: number): void {
  const ball = ballId();
  world.physicsApply(
    new Float64Array([ball, PHYSICS_CMD.teleport, 3, x, y, NaN, ball, PHYSICS_CMD.velocity, 3, vx, vy, 0, ball, PHYSICS_CMD.layer, 2, LAYER_PLAY, LAYER_PLAY | LAYER_GATE]).buffer,
  );
}

/** Flip like a player: a flipper goes up when the ball comes down toward
 *  its sweep, and stays up `hold` frames. */
const holdL = { frames: 0 };
const holdR = { frames: 0 };
/** Frames the ball has rested on the plunger, and the pull in progress. */
let resting = 0;
let pulling = 0;
function autopilot(): void {
  const [x, y, vy] = [q(PHYSICS_QUERY.x), q(PHYSICS_QUERY.y), q(PHYSICS_QUERY.vy)];
  // A ball waiting on the plunger: pull it most of the way and let go.
  resting = x > LANE_INNER_X && q(PHYSICS_QUERY.speed) < 1 ? resting + 1 : 0;
  if (pulling > 0) {
    pulling--;
    keyA = false;
    keyB = pulling > 0;
    return;
  }
  if (resting > 40) {
    pulling = PULL_FRAMES;
    resting = 0;
    keyB = true;
    return;
  }
  const near = (px: number, side: number) => {
    const dx = (x - px) * side;
    return dx > -4 && dx < 52 && y > FLIP_Y - 36 && y < FLIP_Y + 24 && vy > -150;
  };
  if (holdL.frames > 0) holdL.frames--;
  else if (near(FLIP_X, 1)) holdL.frames = 9;
  if (holdR.frames > 0) holdR.frames--;
  else if (near(MIRROR_X - FLIP_X, -1)) holdR.frames = 9;
  keyA = holdL.frames > 0;
  keyB = holdR.frames > 0;
}

/** Try shots: the ball dropped at (x, y) with vx onto a flipper, the flipper
 *  key pressed `delay` frames later for 12 frames. Prints the shots that
 *  made the ramp (the ball reached the ramp layer and its far end) or that
 *  the saucer took (the ball came to rest in it). */
function search(key: "a" | "b", xs: readonly number[], y: number, vx: number, delays: readonly number[]): void {
  measuring = false;
  for (const x of xs) {
    for (const delay of delays) {
      keyA = keyB = false;
      for (let f = 0; f < 30; f++) step();
      place(x, y, vx, 0);
      keyA = keyB = false;
      let ramp = false;
      let made = false;
      let saucer = false;
      for (let f = 0; f < 150; f++) {
        const press = f >= delay && f < delay + 12;
        keyA = press && key === "a";
        keyB = press && key === "b";
        step();
        const layer = q(PHYSICS_QUERY.layer);
        const [bx, by] = [q(PHYSICS_QUERY.x), q(PHYSICS_QUERY.y)];
        if (layer === LAYER_RAMP) ramp = true;
        if (ramp && layer === LAYER_RAMP && bx > 320 && by > 100) made = true;
        if (Math.hypot(bx - SAUCER_X, by - SAUCER_Y) < 6 && q(PHYSICS_QUERY.speed) === 0) saucer = true;
      }
      if (made || saucer) console.error(`search ${key} x ${x} y ${y} vx ${vx} delay ${delay}: ${made ? "RAMP" : ""}${saucer ? "SAUCER" : ""}`);
    }
  }
  keyA = keyB = false;
  measuring = true;
}

function run(steps: readonly Step[]): void {
  for (const s of steps) {
    switch (s.kind) {
      case "wait":
        for (let i = 0; i < s.frames; i++) step();
        break;
      case "tap":
        step({ x: 233, y: 300 });
        step({ x: 233, y: 300 });
        step();
        break;
      case "touch":
        for (let i = 0; i < s.frames; i++) step({ x: s.x, y: s.y });
        step();
        break;
      case "keys":
        keyA = s.a;
        keyB = s.b;
        for (let i = 0; i < s.frames; i++) step();
        keyA = keyB = false;
        break;
      case "jolt":
        // A shove: one sample off the rest pose, then back.
        tilt = [s.x, s.y, 1];
        step();
        tilt = [0, 0, 1];
        break;
      case "place":
        place(s.x, s.y, s.vx, s.vy);
        break;
      case "auto":
        for (let i = 0; i < s.frames; i++) {
          autopilot();
          step();
        }
        keyA = keyB = false;
        break;
      case "shot":
        shot(s.name);
        break;
      case "served": {
        // Until the ball has rested on the plunger for 10 frames.
        let still = 0;
        for (let i = 0; i < s.max && still < 10; i++) {
          still = q(PHYSICS_QUERY.x) > LANE_INNER_X && q(PHYSICS_QUERY.speed) < 1 ? still + 1 : 0;
          step();
        }
        break;
      }
      case "search":
        search(s.key, s.xs, s.y, s.vx, s.delays);
        break;
      case "trace":
        for (let i = 0; i < s.frames; i++) {
          if (s.auto) autopilot();
          step();
          if (i % s.every === 0) {
            console.error(`trace ${frame}: (${q(PHYSICS_QUERY.x).toFixed(1)}, ${q(PHYSICS_QUERY.y).toFixed(1)}) v (${q(PHYSICS_QUERY.vx).toFixed(0)}, ${q(PHYSICS_QUERY.vy).toFixed(0)}) keys ${keyA ? "A" : "-"}${keyB ? "B" : "-"}`);
          }
        }
        keyA = keyB = false;
        break;
    }
  }
}

run(script);

const summary = (list: number[]) => {
  const sorted = [...list].sort((a, b) => a - b);
  const mean = list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
  return { mean: Math.round(mean * 10) / 10, p95: sorted[Math.floor(sorted.length * 0.95)] ?? 0, max: sorted[sorted.length - 1] ?? 0 };
};
const fullScreen = rowsChanged.filter(r => r >= 460).length;
console.log(
  JSON.stringify(
    {
      script: scriptName,
      frames: world.frames,
      failure: world.failure,
      shots,
      repaintedRows: summary(rowsRepainted),
      repaintedArea: summary(areaRepainted),
      fullRepaints: fullFrames.length,
      firstFullRepaints: fullFrames.slice(0, 24),
      changedRows: summary(rowsChanged),
      changedPixels: summary(pixelsChanged),
      fullyChangedFrames: fullScreen,
      requests: requests.length,
      requestSample: requests.slice(0, 10),
      logs: world.logs.slice(-8),
    },
    null,
    1,
  ),
);
writeFileSync(join(outDir, "damage.json"), JSON.stringify({ repaintedRows: rowsRepainted, repaintedArea: areaRepainted, fullRepaints: fullFrames, changedRows: rowsChanged, changedPixels: pixelsChanged }));
