// Runs the tennis game in PocketJS's simulator (the wasm core with the
// JS-mode bundle) at 60 frames a second with scripted touches, keys and
// tilt, and writes PNG frames. The simulator shares the diorama engine, the
// physics and the software rasterizer with the board; it is a check of the
// scene, the rules and the pictures, not device validation (no timing, no
// motor, no sound: the feedback requests are counted and printed).
//
//   bun run pocket compile --config apps/stopwatch-tennis/pocket.host.config.ts \
//     --outdir "$PWD/.pocket-build/tennis/js" --output "$PWD/.pocket-build/tennis/js/app.pkb"
//   bun apps/stopwatch-tennis/tools/sim.ts <bundle dir> <out dir> [script] [--frames A:B] [--mask] [--binding canonical]
//
// Scripts (tools/scripts.ts) name a sequence of steps. `play` hands the near
// player to an autopilot that reads the ball through physicsQuery and
// swipes the way a player would: it tosses, swipes up near the top of the
// toss, and swipes as a ball comes within reach, aiming each stroke from a
// list. --frames A:B writes frames A to B-1 as seq-<frame>.png for a video;
// --mask paints the StopWatch panel's outline (rounded corners, notch) over
// them. The guest sees the ESP-IDF binding profile (the ops and byte rules
// of the board's QuickJS guest) unless --binding canonical. Every run
// writes damage.json: per frame, the rows and pixels the core's presenter
// repainted (its damage) and the rows whose pixels changed.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { encodePng } from "../../tab5-factory/tools/png.ts";
import { SCRIPTS, type Aim, type Step } from "./scripts.ts";
import { NEAR_Y, SWEET } from "../tuning.ts";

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
const scriptName = positional[2] ?? "match";
if (!bundleDir || !outDir) throw new Error("usage: sim.ts <bundle dir> <out dir> [script] [--frames A:B] [--mask] [--binding canonical]");
const script = SCRIPTS[scriptName];
if (!script) throw new Error(`unknown script ${scriptName}; known: ${Object.keys(SCRIPTS).join(", ")}`);
mkdirSync(outDir, { recursive: true });

const world = await bootBundle({
  js: join(bundleDir, "stopwatch-tennis.js"),
  pak: join(bundleDir, "stopwatch-tennis.pak"),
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

let frame = 0;
let tilt: [number, number, number] = [0, 0, 1];
let tiltTarget: [number, number, number] | null = null;
let tiltFrames = 0;
const shots: string[] = [];
/** Per frame: the rows and pixels the core's presenter repainted (its
 *  damage, the regions a board repaints), and the rows whose pixels changed
 *  (a pixel diff, a lower bound of the damage); the frames' labels. */
const damage: number[] = [];
const area: number[] = [];
const changed: number[] = [];
const sections: { name: string; from: number }[] = [];
let previous: Uint8Array | null = null;

function picture(raw: { width: number; height: number; rgba: Uint8Array }): { width: number; height: number; rgba: Uint8Array } {
  if (!MASK) return raw;
  const rgba = raw.rgba.slice();
  for (let y = 0; y < raw.height; y++) {
    for (let x = 0; x < raw.width; x++) {
      if (masked(x + 0.5, y + 0.5)) rgba.set([0, 0, 0, 255], (y * raw.width + x) * 4);
    }
  }
  return { width: raw.width, height: raw.height, rgba };
}

function shot(name: string): void {
  writeFileSync(join(outDir, `${name}.png`), encodePng(picture(world.pixels())));
  shots.push(`${name}.png @${frame}`);
}

/** Touch, keys, tilt: one frame. */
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
  const raw = world.pixelsIncremental();
  const repaint = world.repaint();
  damage.push(repaint ? repaint.rows : raw.height);
  area.push(repaint ? repaint.area : raw.width * raw.height);
  if (previous) {
    let rows = 0;
    const stride = raw.width * 4;
    for (let y = 0; y < raw.height; y++) {
      for (let i = y * stride; i < (y + 1) * stride; i += 4) {
        if (raw.rgba[i] !== previous[i] || raw.rgba[i + 1] !== previous[i + 1] || raw.rgba[i + 2] !== previous[i + 2]) {
          rows++;
          break;
        }
      }
    }
    changed.push(rows);
  } else {
    changed.push(raw.height);
  }
  previous = raw.rgba.slice();
  if (frame >= seqFrom! && frame < seqTo!) {
    writeFileSync(join(outDir, `seq-${String(frame).padStart(5, "0")}.png`), encodePng(picture(raw)));
  }
}

function lean(x: number, y: number, frames: number): void {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  tiltTarget = [x, y, z];
  tiltFrames = Math.max(1, frames);
}

/** A swipe from (x, y) by (dx, dy) over `frames` frames, then release. */
function swipe(x: number, y: number, dx: number, dy: number, frames: number): void {
  for (let i = 0; i <= frames; i++) step({ x: x + (dx * i) / frames, y: y + (dy * i) / frames });
  step();
}

// ---- reading the court -----------------------------------------------------------

const Q = { x: 2, y: 3, vx: 5, vy: 6, altitude: 17, vz: 18 };

/** The live body in slot `slot` (the ball is the first body of a match, the
 *  near player the second), at whatever generation the rebuilds left. */
function body(slot: number, probe: number): number {
  let found = 0;
  for (let gen = 0; gen < 4096; gen++) {
    const handle = (2 << 28) | (gen << 16) | slot;
    if (world.physicsQuery(probe, handle) !== 0) found = handle;
  }
  if (!found) throw new Error(`sim: no body in slot ${slot}`);
  return found;
}

interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

function ballState(ball: number): Ball {
  const q = (n: number) => world.physicsQuery(n, ball);
  return { x: q(Q.x), y: q(Q.y), z: q(Q.altitude), vx: q(Q.vx), vy: q(Q.vy), vz: q(Q.vz) };
}

// ---- the autopilot -----------------------------------------------------------------

/** Play as the near player for `frames` frames: serves with a swipe of its
 *  own, strokes from `aims` (cycled). A stroke's swipe starts when the ball
 *  will reach the player's reach plane in SWEET plus the input's two frames
 *  plus `aim.late` seconds. */
function play(frames: number, aims: readonly Aim[]): void {
  const ball = body(1, Q.y);
  const near = body(2, Q.y);
  let k = 0;
  let serves = 0;
  let cooldown = 0;
  let tossedAt = -1;
  for (let f = 0; f < frames; f++) {
    const b = ballState(ball);
    const py = world.physicsQuery(Q.y, near);
    const aim = aims[k % aims.length]!;
    const parked = b.vx === 0 && b.vy === 0 && b.vz === 0;
    if (cooldown > 0) {
      cooldown--;
      step();
      continue;
    }
    // Serving: the ball rests in the near player's hand.
    if (parked && Math.abs(b.y - (NEAR_Y + 0.2)) < 0.05 && Math.abs(b.z - 1.0) < 0.01) {
      step({ x: 233, y: 400 });
      step();
      tossedAt = frame;
      cooldown = 4;
      continue;
    }
    // The toss near its top: swipe up to serve (a serve of its own: the
    // aims are the rally's strokes).
    if (tossedAt >= 0 && b.vz > 0 && b.vz < 1.6 && Math.abs(b.y - (NEAR_Y + 0.2)) < 0.05) {
      tossedAt = -1;
      serves++;
      swipe(233 - 20, 400, serves % 2 === 0 ? 50 : -40, -110, 4);
      cooldown = 20;
      continue;
    }
    // A ball coming to the player: swipe on time.
    if (b.vy > 0.5 && b.y > 0 && b.y < py) {
      const arrive = (py - b.y) / b.vy;
      if (arrive < SWEET + 2 / 60 + aim.late && arrive > 0) {
        k++;
        if (aim.skip) {
          // Let it go: wait until the ball is past.
          cooldown = Math.ceil((arrive + 0.6) * 60);
          continue;
        }
        swipe(233 - aim.dx * 0.5, 410, aim.dx, aim.lob ? aim.dy : -aim.dy, aim.frames);
        cooldown = 24;
        continue;
      }
    }
    step();
  }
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
      case "keyA":
        step(undefined, true);
        step();
        break;
      case "keyB":
        step(undefined, false, true);
        step();
        break;
      case "both":
        step(undefined, true, true);
        step();
        break;
      case "tilt":
        lean(s.x, s.y, s.ramp);
        for (let i = 0; i < s.frames; i++) step();
        break;
      case "shot":
        shot(s.name);
        break;
      case "section":
        sections.push({ name: s.name, from: frame });
        break;
      case "play":
        play(s.frames, s.aims);
        break;
    }
  }
}

run(script);

/** Damage rows, damage pixels and changed rows per frame: all frames, and
 *  the frames of each section; `full` counts whole-screen frames. */
function stats(rows: number[], fullAt: number): { frames: number; mean: number; p50: number; p95: number; max: number; full: number } {
  const sorted = [...rows].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  return {
    frames: rows.length,
    mean: Math.round((rows.reduce((a, b) => a + b, 0) / Math.max(1, rows.length)) * 10) / 10,
    p50: at(0.5),
    p95: at(0.95),
    max: sorted[sorted.length - 1] ?? 0,
    full: rows.filter(r => r >= fullAt).length,
  };
}
const bySection = sections.map((s, i) => {
  const to = sections[i + 1]?.from ?? damage.length;
  return { name: s.name, damageRows: stats(damage.slice(s.from, to), 466), damagePixels: stats(area.slice(s.from, to), 466 * 466), changedRows: stats(changed.slice(s.from, to), 466) };
});
const summary = { damageRows: stats(damage.slice(1), 466), damagePixels: stats(area.slice(1), 466 * 466), changedRows: stats(changed.slice(1), 466) };
writeFileSync(join(outDir, "damage.json"), JSON.stringify({ all: summary, sections: bySection, damageRows: damage, damagePixels: area, changedRows: changed }, null, 0));
console.log(JSON.stringify({ script: scriptName, frames: world.frames, failure: world.failure, shots, damage: summary, sections: bySection, requests: requests.length, firstRequests: requests.slice(0, 8), logs: world.logs.slice(-8) }, null, 1));
