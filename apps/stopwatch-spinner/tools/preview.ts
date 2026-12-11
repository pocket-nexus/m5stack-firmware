// Runs the spinner in PocketJS's deterministic simulator (the wasm core with
// the JS-mode bundle) at 60 frames a second, flicks it with a scripted
// stroke and writes PNG frames of the spin-up and the spin-down. The pictures
// are a simulator check of the baked frames, the blur levels and the layout,
// not device validation.
//
//   bun run pocket compile --config apps/stopwatch-spinner/pocket.host.config.ts \
//     --outdir .pocket-build/spinner --output .pocket-build/spinner/app.pkb
//   bun apps/stopwatch-spinner/tools/preview.ts <bundle dir> <pocketjs.wasm> <out dir> [--frames A:B]
//
// The wasm core is third_party/pocketjs/platforms/web/pocketjs.wasm, built by
// `bun tools/wasm.ts` in the submodule (an ignored build output). With
// --frames A:B it also writes frames A to B-1 as seq-<frame>.png (for a
// video: ffmpeg -framerate 60 -start_number A -i seq-%05d.png).
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { encodePng } from "../../tab5-factory/tools/png.ts";

(globalThis as { __POCKET_TICK_HZ__?: number }).__POCKET_TICK_HZ__ = 60;
const { bootBundle } = await import("../../../third_party/pocketjs/programs/sim/sim.ts");

// A stand-in for the C host's globalThis.m5 (m5_pocket_app/js/m5-bridge.ts):
// the board publishes the contact and the keys every frame and takes the
// application's requests. It never publishes uptimeMs, so the application
// advances its clock by 1/60 s a frame.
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
const rangeAt = args.indexOf("--frames");
const [seqFrom, seqTo] = rangeAt >= 0 ? args[rangeAt + 1]!.split(":").map(Number) : [0, 0];
const [bundleDir, wasm, outDir] = args.slice(0, 3).map(path => resolve(path));
if (!bundleDir || !wasm || !outDir) throw new Error("usage: preview.ts <bundle dir> <pocketjs.wasm> <out dir> [--frames A:B]");
mkdirSync(outDir, { recursive: true });

const world = await bootBundle({
  js: join(bundleDir, "stopwatch-spinner.js"),
  pak: join(bundleDir, "stopwatch-spinner.pak"),
  hz: 60,
  wasm,
  viewport: { width: 466, height: 466, rasterDensity: 1 },
});

let frame = 0;
function shot(name: string): void {
  writeFileSync(join(outDir, `${name}.png`), encodePng(world.pixels()));
  console.log(`${name}.png frame ${frame}`);
}

function step(contact?: { x: number; y: number }, keyA = false): void {
  numbers.set("pointerDown", contact ? 1 : 0);
  if (contact) {
    numbers.set("pointerX", Math.round(contact.x));
    numbers.set("pointerY", Math.round(contact.y));
  }
  numbers.set("keyA", keyA ? 1 : 0);
  if (!world.step(contact ? { touches: [contact] } : {})) throw new Error(world.failure?.stack ?? "guest failed");
  frame++;
  if (frame >= seqFrom! && frame < seqTo!) {
    writeFileSync(join(outDir, `seq-${String(frame).padStart(5, "0")}.png`), encodePng(world.pixels()));
  }
}

function run(frames: number): void {
  for (let i = 0; i < frames; i++) step();
}

/** A stroke along a circle of radius r around the centre, from a0 to a1 degrees (counter-clockwise positive). */
function stroke(r: number, a0: number, a1: number, frames: number): void {
  for (let i = 0; i <= frames; i++) {
    const a = ((a0 + ((a1 - a0) * i) / frames) * Math.PI) / 180;
    step({ x: 233 + r * Math.cos(a), y: 233 - r * Math.sin(a) });
  }
  step();
}

run(120);
shot("rest");
// A drag that turns the spinner with the finger.
stroke(100, 90, 60, 30);
run(2);
shot("drag");
// A flick: 150 degrees in 6 frames (1,500 °/s).
stroke(100, 210, 60, 6);
run(1);
shot("flick");
const marks = [20, 40, 90, 240, 600, 1200, 2400];
let last = 0;
for (const mark of marks) {
  run(mark - last);
  last = mark;
  shot(`spin-${mark}`);
}
// The key adds speed; three presses.
for (let i = 0; i < 3; i++) {
  step(undefined, true);
  step();
  run(4);
}
shot("keys");
run(4000);
shot("stopped");
console.log(JSON.stringify({ frames: world.frames, failure: world.failure, requests: requests.slice(0, 20), logs: world.logs.slice(-5) }));
