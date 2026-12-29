// Draws every picture of the application (art/*.png) from shapes and font
// outlines. PocketJS's SVG baker rasterises them, so the pictures depend on
// this file, the fonts and the pinned PocketJS only.
//
//   bun apps/papermono-factory/tools/art.ts [--calligraphy <MaShanZheng-Regular.ttf>] [name...]
//
// With names it draws the pictures whose file name starts with one of them.
//
// The two Chinese poems and the seals are drawn with Ma Shan Zheng (SIL OFL
// 1.1), a 5.9 MB font that is not in the repository. Without --calligraphy
// those three pictures are left as they are.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { bakeSvg } from "../../../third_party/pocketjs/framework/compiler/bake-svg.ts";
import { encodePng } from "../../tab5-factory/tools/png.ts";

const app = resolve(import.meta.dir, "..");
// opentype.js is a dependency of the PocketJS workspace, not of this repository.
const opentype = createRequire(resolve(app, "../../third_party/pocketjs/package.json"))("opentype.js") as {
  parse(data: ArrayBuffer): Font;
};
type Command = { type: string; x?: number; y?: number; x1?: number; y1?: number; x2?: number; y2?: number };
type Outline = { commands: Command[]; getBoundingBox(): { x1: number; y1: number; x2: number; y2: number } };
type Font = { getPath(text: string, x: number, y: number, size: number): Outline };
const out = join(app, "art");
mkdirSync(out, { recursive: true });

const args = Bun.argv.slice(2);
const option = args.indexOf("--calligraphy");
const brushFile = option < 0 ? undefined : args.splice(option, 2)[1];
const wanted = (name: string): boolean => args.length === 0 || args.some(prefix => name.startsWith(prefix));

type Point = readonly [number, number];
const n = (value: number): string => (Math.round(value * 100) / 100).toString();

// ---- shapes -------------------------------------------------------------------

const path = (d: string, fill = "#000000", rule = ""): string =>
  `<path d="${d}" fill="${fill}"${rule ? ` fill-rule="${rule}"` : ""}/>`;
const circle = (cx: number, cy: number, r: number, fill = "#000000"): string =>
  `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${fill}"/>`;
const rect = (x: number, y: number, w: number, h: number, fill = "#000000"): string =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"/>`;
const polygon = (points: readonly Point[], fill = "#000000"): string =>
  path(`M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}Z`, fill);

function ellipse(cx: number, cy: number, rx: number, ry: number, fill = "#000000", turn = 0): string {
  const points: Point[] = [];
  const c = Math.cos((turn * Math.PI) / 180), s = Math.sin((turn * Math.PI) / 180);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    points.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  return polygon(points, fill);
}

/** A brush stroke: a polyline with a width that follows `width(t)`, t from 0 to 1. */
function stroke(points: readonly Point[], width: (t: number) => number, fill = "#000000"): string {
  const left: Point[] = [], right: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[Math.max(0, i - 1)]!;
    const [x1, y1] = points[Math.min(points.length - 1, i + 1)]!;
    const length = Math.hypot(x1 - x0, y1 - y0) || 1;
    const half = width(i / (points.length - 1)) / 2;
    const nx = (-(y1 - y0) / length) * half, ny = ((x1 - x0) / length) * half;
    const [x, y] = points[i]!;
    left.push([x + nx, y + ny]);
    right.push([x - nx, y - ny]);
  }
  return polygon([...left, ...right.reverse()], fill);
}

/** Points on a cubic Bézier. */
function curve(a: Point, b: Point, c: Point, d: Point, steps = 24): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, u = 1 - t;
    return [
      u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
      u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
    ] as Point;
  });
}

/** Deterministic noise in [0, 1). */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

/** `halo` puts a white edge of that many pixels around the ink. */
function save(name: string, width: number, height: number, shapes: readonly string[], halo = 0): void {
  if (!wanted(name)) return;
  const svg = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${shapes.join("")}</svg>`;
  const baked = bakeSvg(svg) as unknown as { width: number; height: number; rgba: Uint8Array };
  if (baked.width !== width || baked.height !== height) throw new Error(`${name}: ${baked.width}x${baked.height}`);
  // The panel has 16 tones: snap luminance and coverage to them, which also
  // keeps a picture below 256 colours (an 8-bit palette).
  const rgba = new Uint8Array(baked.rgba);
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = Math.round(rgba[i + 3]! / 17) * 17;
    const tone = alpha === 0 ? 0 : Math.round(rgba[i]! / 17) * 17;
    rgba[i] = rgba[i + 1] = rgba[i + 2] = tone;
    rgba[i + 3] = alpha;
  }
  if (halo > 0) {
    const ink = new Uint8Array(rgba);
    const reach = Math.ceil(halo);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const at = (y * width + x) * 4;
        if (ink[at + 3] === 255) continue;
        let cover = 0;
        for (let dy = -reach; dy <= reach; dy++) {
          for (let dx = -reach; dx <= reach; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const edge = Math.min(1, Math.max(0, halo + 0.5 - Math.hypot(dx, dy)));
            cover = Math.max(cover, (ink[(ny * width + nx) * 4 + 3]! / 255) * edge);
          }
        }
        // The ink over white, over the halo's coverage.
        const own = ink[at + 3]! / 255, total = Math.max(own, cover);
        if (total === 0) continue;
        const tone = Math.round((ink[at]! * own + 255 * (total - own)) / total / 17) * 17;
        rgba[at] = rgba[at + 1] = rgba[at + 2] = tone;
        rgba[at + 3] = Math.round(total * 15) * 17;
      }
    }
  }
  writeFileSync(join(out, `${name}.png`), encodePng({ width, height, rgba }));
  console.log(`art/${name}.png ${width}x${height}`);
}

// ---- type ----------------------------------------------------------------------

function font(file: string): Font {
  const bytes = readFileSync(file);
  return opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
}

/** Outlines of `text` with its left edge at x and its baseline at y. */
function type(face: Font, text: string, x: number, y: number, size: number, fill = "#000000"): string {
  // Not Outline.toPathData(): it writes NaN for coordinates close to zero.
  const d = face.getPath(text, x, y, size).commands.map(c =>
    c.type + [c.x1, c.y1, c.x2, c.y2, c.x, c.y].filter(v => v !== undefined).map(v => n(v)).join(" "));
  return path(d.join(""), fill);
}

/** One glyph with the centre of its ink at (cx, cy). */
function centred(face: Font, text: string, cx: number, cy: number, size: number, fill = "#000000"): string {
  const box = face.getPath(text, 0, 0, size).getBoundingBox();
  return type(face, text, cx - (box.x1 + box.x2) / 2, cy - (box.y1 + box.y2) / 2, size, fill);
}

const abril = font(join(app, "fonts/AbrilFatface-Regular.ttf"));

// The clock's digits: up to 96 px wide in a 128 px picture, on one baseline.
const DIGIT_SIZE = 158;
for (let d = 0; d < 10; d++) {
  const box = abril.getPath(`${d}`, 0, 0, DIGIT_SIZE).getBoundingBox();
  save(`digit-${d}`, 128, 128, [type(abril, `${d}`, 64 - (box.x1 + box.x2) / 2, 125, DIGIT_SIZE)]);
}

// Lines that no font slot carries: an atlas at this size takes ten times more.
const heading = (name: string, text: string, fill: string): void => {
  const box = abril.getPath(text, 0, 0, 78).getBoundingBox();
  save(name, 512, 128, [type(abril, text, 256 - (box.x1 + box.x2) / 2, 88, 78, fill)]);
};
heading("masthead", "Paper Mono", "#000000");
heading("farewell", "Good night", "#ffffff");

// ---- the cover's landscape --------------------------------------------------------

/** A ridge across 512 px as a sum of sines. */
const ridge = (base: number, parts: readonly (readonly [number, number, number])[]) => (x: number): number =>
  base + parts.reduce((sum, [amplitude, length, phase]) => sum + amplitude * Math.sin((x / length) * Math.PI * 2 + phase), 0);

function hill(line: (x: number) => number, fill: string, bottom = 256): string {
  const points: Point[] = [];
  for (let x = 0; x <= 512; x += 4) points.push([x, line(x)]);
  return polygon([...points, [512, bottom], [0, bottom]], fill);
}

/** Engraver's lines that follow a ridge downwards and fade out. */
function hatch(line: (x: number) => number, fill: string, from: number, to: number, pitch: number, weight: number, seed: number): string[] {
  const rnd = random(seed);
  const shapes: string[] = [];
  for (let offset = from; offset < to; offset += pitch) {
    let x = rnd() * 40;
    while (x < 512) {
      const length = 26 + rnd() * 90;
      const points: Point[] = [];
      for (let at = x; at <= Math.min(512, x + length); at += 6) points.push([at, line(at) + offset + Math.sin(at / 23) * 0.8]);
      if (points.length > 2) shapes.push(stroke(points, t => weight * Math.sin(Math.PI * Math.min(1, Math.max(0.04, t))), fill));
      x += length + 6 + rnd() * 34 * (0.4 + offset / to);
    }
  }
  return shapes;
}

/** A pine as three stacked skirts. */
function pine(x: number, y: number, h: number, fill: string): string[] {
  const w = h * 0.42;
  return [
    rect(x - h * 0.03, y - h * 0.16, h * 0.06, h * 0.18, fill),
    polygon([[x, y - h], [x + w * 0.52, y - h * 0.58], [x - w * 0.52, y - h * 0.58]], fill),
    polygon([[x, y - h * 0.8], [x + w * 0.78, y - h * 0.34], [x - w * 0.78, y - h * 0.34]], fill),
    polygon([[x, y - h * 0.58], [x + w, y - h * 0.1], [x - w, y - h * 0.1]], fill),
  ];
}

const far = ridge(92, [[26, 300, 0.6], [10, 120, 2.0], [4, 52, 0.4]]);
const middle = ridge(136, [[22, 360, 3.4], [7, 130, 0.9]]);
const near = ridge(190, [[20, 560, 0.2], [5, 170, 1.2]]);

function landscape(name: string, tones: { far: string; middle: string; near: string; far2: string; middle2: string; near2: string }): void {
  const trees: string[] = [];
  for (const [x, h] of [[28, 66], [52, 84], [74, 58], [300, 44], [318, 58], [334, 40]] as const) trees.push(...pine(x, near(x) + 6, h, tones.near));
  save(name, 512, 256, [
    hill(far, tones.far),
    ...hatch(far, tones.far2, 8, 46, 7, 2.2, 11),
    hill(middle, tones.middle),
    ...hatch(middle, tones.middle2, 8, 60, 8, 2.4, 23),
    ...trees,
    hill(near, tones.near),
    ...hatch(near, tones.near2, 10, 60, 10, 2.6, 37),
  ]);
}
landscape("hills-day", { far: "#cccccc", far2: "#999999", middle: "#888888", middle2: "#444444", near: "#000000", near2: "#ffffff" });
landscape("hills-night", { far: "#333333", far2: "#777777", middle: "#777777", middle2: "#333333", near: "#dddddd", near2: "#777777" });

// A setting-sun disc: stripes that get wider towards the bottom.
{
  const shapes = [circle(64, 64, 52), circle(64, 64, 48, "#ffffff")];
  const cut: Point[][] = [];
  for (let i = 0; i < 8; i++) {
    const y = 32 + i * 10, h = 1.2 + i * 0.95;
    const half = Math.sqrt(Math.max(0, 50 * 50 - (y + h - 64) ** 2));
    if (half > 0) cut.push([[64 - half, y], [64 + half, y], [64 + half, y + h], [64 - half, y + h]]);
  }
  save("sun", 128, 128, [...shapes, ...cut.map(points => polygon(points))]);
}

// Eight phases of the moon, from new (0) over full (4).
for (let phase = 0; phase < 8; phase++) {
  const cx = 64, cy = 64, r = 46;
  const shapes = [circle(cx, cy, r + 2.5, "#444444"), circle(cx, cy, r, "#222222")];
  if (phase > 0) {
    const k = Math.cos((phase / 8) * Math.PI * 2);
    const waxing = phase <= 4;
    const points: Point[] = [];
    for (let i = 0; i <= 48; i++) {
      const a = -Math.PI / 2 + (i / 48) * Math.PI;
      points.push([cx + (waxing ? 1 : -1) * Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    for (let i = 48; i >= 0; i--) {
      const a = -Math.PI / 2 + (i / 48) * Math.PI;
      points.push([cx + (waxing ? 1 : -1) * Math.cos(a) * r * k, cy + Math.sin(a) * r]);
    }
    const lit = (x: number, y: number, size: number): boolean => {
      const edge = Math.sqrt(Math.max(0, r * r - (y - cy) ** 2));
      const from = waxing ? cx + edge * k : cx - edge, to = waxing ? cx + edge : cx - edge * k;
      return x - size > from && x + size < to;
    };
    shapes.push(polygon(points, "#ffffff"));
    for (const [x, y, size, tone] of [[50, 46, 10, "#cccccc"], [76, 40, 6, "#dddddd"], [80, 66, 12, "#cccccc"], [56, 78, 8, "#bbbbbb"], [40, 66, 5, "#cccccc"], [70, 92, 6, "#cccccc"], [64, 58, 4, "#dddddd"], [92, 50, 4, "#cccccc"], [34, 52, 4, "#dddddd"]] as const) {
      if (lit(x, y, size)) shapes.push(circle(x, y, size, "#aaaaaa"), circle(x + 1, y + 1, size - 1, tone));
    }
  }
  save(`moon-${phase}`, 128, 128, shapes);
}

// ---- the cat -------------------------------------------------------------------------

const ear = (x: number, y: number, dx: number): string =>
  path(`M${x - dx * 0.5} ${y + 12}C${x - dx * 0.42} ${y - 4} ${x + dx * 0.1} ${y - 20} ${x + dx * 0.36} ${y - 24}C${x + dx * 0.6} ${y - 12} ${x + dx * 0.58} ${y} ${x + dx * 0.36} ${y + 16}Z`);

/** The sitting cat. The pupils of the open eyes are views, which follow the finger. */
function sitting(eyes: "open" | "closed"): string[] {
  const shapes = [
    // Tail, round the right side.
    stroke(curve([92, 116], [128, 122], [126, 82], [110, 84]), t => 13 - 6 * t),
    circle(110, 84, 3.6),
    // Body and haunches.
    path("M46 56C34 72 22 96 24 114C25 122 34 124 42 124L88 124C98 124 104 120 104 112C106 94 94 72 82 56Z"),
    ellipse(64, 40, 30, 25),
    ear(44, 26, -26),
    ear(84, 26, 26),
    // Paws and the line of the chest.
    stroke(curve([54, 122], [53, 112], [54, 106], [57, 100], 8), t => 2.2 - t, "#ffffff"),
    stroke(curve([74, 122], [75, 112], [74, 106], [71, 100], 8), t => 2.2 - t, "#ffffff"),
    polygon([[61, 49], [67, 49], [64, 52.5]], "#ffffff"),
    // Whiskers over the cheeks.
    ...([-1, 1] as const).flatMap(side => [0, 1].map(i =>
      stroke([[64 + side * 16, 50 + i * 4], [64 + side * 40, 46 + i * 9]], t => 1.7 - t, i === 0 ? "#ffffff" : "#ffffff"))),
  ];
  if (eyes === "open") {
    shapes.push(ellipse(52, 39, 8, 8.5, "#ffffff"), ellipse(76, 39, 8, 8.5, "#ffffff"));
  } else {
    for (const x of [52, 76]) shapes.push(stroke(curve([x - 8, 38], [x - 4, 45], [x + 4, 45], [x + 8, 38], 10), () => 2.6, "#ffffff"));
  }
  return shapes;
}
save("cat-sit", 128, 128, sitting("open"), 2.5);
save("cat-happy", 128, 128, sitting("closed"), 2.5);

save("cat-sleep", 128, 128, [
  // A curled cat, the head on its paws at the left.
  path("M20 108C14 84 36 60 68 60C102 60 122 82 120 104C119 118 104 122 90 122L38 122C28 122 22 118 20 108Z"),
  ellipse(33, 94, 23, 20),
  path("M14 88C12 74 14 66 17 62C24 66 30 72 34 78Z"),
  path("M34 78C38 70 44 64 50 62C54 68 55 78 54 88Z"),
  // Tail, wrapped to the front.
  stroke(curve([112, 100], [118, 124], [74, 124], [52, 116]), t => 13 - 5 * t),
  stroke(curve([110, 97], [112, 114], [76, 115], [54, 110]), t => 1.8 * Math.sin(Math.PI * t) + 0.3, "#ffffff"),
  stroke(curve([19, 94], [22, 99], [27, 99], [30, 95], 10), () => 2.2, "#ffffff"),
  stroke(curve([38, 95], [41, 99], [46, 99], [49, 94], 10), () => 2.2, "#ffffff"),
  polygon([[32, 100], [36.5, 100], [34.2, 102.8]], "#ffffff"),
  stroke(curve([66, 72], [82, 68], [98, 76], [104, 88], 12), t => 2 * Math.sin(Math.PI * t) + 0.2, "#777777"),
], 2.5);

// ---- the pond --------------------------------------------------------------------------

/** A lily pad: a disc with a notch and veins. */
function pad(cx: number, cy: number, r: number, notch: number, tone: string): string[] {
  const points: Point[] = [[cx, cy]];
  for (let i = 0; i <= 60; i++) {
    const a = ((notch + 14) + (i / 60) * 332) * Math.PI / 180;
    const wave = 1 + 0.007 * Math.sin(a * 9);
    points.push([cx + Math.cos(a) * r * wave, cy + Math.sin(a) * r * wave]);
  }
  const shapes = [polygon(points, tone)];
  for (let i = 1; i < 9; i++) {
    const a = (notch + i * 40) * Math.PI / 180;
    shapes.push(stroke([[cx + Math.cos(a) * r * 0.1, cy + Math.sin(a) * r * 0.1], [cx + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86]], t => 2.6 - 1.8 * t, "#ffffff"));
  }
  return shapes;
}
save("pad-large", 128, 128, pad(64, 64, 60, 300, "#888888"));
save("pad-small", 64, 64, pad(32, 32, 30, 130, "#aaaaaa"));

save("frog", 64, 64, [
  ellipse(12, 46, 11, 7, "#000000", -24),
  ellipse(52, 46, 11, 7, "#000000", 24),
  ellipse(32, 38, 20, 16),
  circle(21, 21, 8.5),
  circle(43, 21, 8.5),
  circle(21, 20, 5.2, "#ffffff"),
  circle(43, 20, 5.2, "#ffffff"),
  circle(22, 20.5, 2.6),
  circle(42, 20.5, 2.6),
  stroke(curve([20, 36], [26, 43], [38, 43], [44, 36], 12), () => 2, "#ffffff"),
  ellipse(20, 54, 7, 3.4),
  ellipse(44, 54, 7, 3.4),
], 2);

{
  const rnd = random(77);
  const shapes: string[] = [];
  for (let i = 0; i < 15; i++) {
    const x = 6 + rnd() * 84, lean = (rnd() - 0.35) * 56, h = 120 + rnd() * 116;
    shapes.push(stroke(curve([x, 258], [x, 256 - h * 0.5], [x + lean * 0.3, 256 - h * 0.8], [x + lean, 256 - h]), t => 6.4 * (1 - t) + 0.5, i % 3 === 0 ? "#777777" : "#000000"));
  }
  for (const [x, h, lean] of [[34, 206, 8], [62, 230, 14], [18, 168, -4]] as const) {
    shapes.push(stroke(curve([x, 258], [x, 200], [x + lean * 0.4, 256 - h * 0.7], [x + lean, 256 - h], 20), () => 2.4));
    shapes.push(ellipse(x + lean, 256 - h + 6, 5, 21, "#000000", 4), rect(x + lean - 0.8, 256 - h - 24, 1.6, 12));
  }
  save("reeds", 128, 256, shapes);
}

// ---- the hourglass ------------------------------------------------------------------------

// The inside half-width of the glass over y; glass.ts has the same table for the sand.
const GLASS_TOP = 40, GLASS_NECK = 256, GLASS_BOTTOM = 472;
export function glassHalf(y: number): number {
  const u = Math.min(1, Math.abs(y - GLASS_NECK) / (GLASS_NECK - GLASS_TOP));
  const v = Math.min(1, u / 0.62);
  const bulb = Math.sin((v * Math.PI) / 2) ** 1.35;
  const shoulder = u > 0.86 ? 1 - ((u - 0.86) / 0.14) ** 2 * 0.1 : 1;
  return 5 + 95 * bulb * shoulder;
}
{
  const outer: Point[] = [], inner: Point[] = [];
  for (let y = GLASS_TOP; y <= GLASS_BOTTOM; y += 4) {
    outer.push([128 + glassHalf(y) + 6, y]);
    inner.push([128 + glassHalf(y) + 2, y]);
  }
  const mirror = (points: Point[]): Point[] => points.map(([x, y]) => [256 - x, y] as Point);
  const shapes = [
    polygon([...outer, ...inner.slice().reverse()]),
    polygon([...mirror(outer), ...mirror(inner).reverse()]),
    // Light on the glass.
    stroke(curve([52, 112], [46, 138], [52, 168], [70, 194]), t => 3.4 * Math.sin(Math.PI * t) + 0.4, "#999999"),
    stroke(curve([52, 346], [44, 372], [46, 404], [56, 424]), t => 3.4 * Math.sin(Math.PI * t) + 0.4, "#999999"),
  ];
  for (const [y, side] of [[0, 1], [472, -1]] as const) {
    // Turned caps: a slab, a bead and a plate.
    shapes.push(rect(4, side === 1 ? y : y + 24, 248, 16), rect(18, side === 1 ? y + 19 : y + 14, 220, 7), rect(26, side === 1 ? y + 29 : y, 204, 11));
    shapes.push(rect(12, side === 1 ? y + 4 : y + 28, 232, 1.6, "#ffffff"));
  }
  for (const x of [14, 234]) {
    shapes.push(rect(x, 36, 8, 440), ellipse(x + 4, 256, 9, 20), ellipse(x + 4, 226, 7, 7), ellipse(x + 4, 286, 7, 7));
    shapes.push(rect(x + 2, 60, 1.4, 150, "#ffffff"), rect(x + 2, 302, 1.4, 150, "#ffffff"));
  }
  save("glass", 256, 512, shapes);
}

// ---- the anthology -------------------------------------------------------------------------

{
  // Blake: a dandelion, with seeds on the wind.
  const shapes = [
    stroke(curve([112, 256], [116, 210], [98, 160], [104, 106]), t => 5 - 2.4 * t),
    stroke(curve([112, 250], [80, 236], [58, 214], [34, 214]), t => 13 * Math.sin(Math.PI * Math.min(0.97, t + 0.06)) + 0.5),
    stroke(curve([112, 252], [140, 232], [160, 226], [186, 230]), t => 11 * Math.sin(Math.PI * Math.min(0.97, t + 0.06)) + 0.5),
    circle(104, 102, 9),
  ];
  const tuft = (x: number, y: number, a: number, length: number, spread: number): void => {
    const ex = x + Math.cos(a) * length, ey = y + Math.sin(a) * length;
    shapes.push(stroke([[x, y], [ex, ey]], () => 1.5));
    for (let k = -3; k <= 3; k++) {
      const b = a + k * 0.32;
      shapes.push(stroke([[ex, ey], [ex + Math.cos(b) * spread, ey + Math.sin(b) * spread]], t => 1.5 - t * 0.7));
    }
  };
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    if (a > 5.2 && a < 5.95) continue;
    tuft(104 + Math.cos(a) * 8, 102 + Math.sin(a) * 8, a, 46 + (i % 3) * 7, 11);
  }
  for (const [x, y, a] of [[176, 44, 5.3], [206, 84, 5.7], [226, 26, 5.4], [158, 14, 5.0]] as const) {
    shapes.push(ellipse(x, y, 4.6, 1.8, "#000000", (a * 180) / Math.PI));
    tuft(x, y, a, 19, 12);
  }
  save("dandelion", 256, 256, shapes);
}
{
  // Dickinson: a small bird on a twig.
  const shapes = [
    stroke(curve([0, 214], [80, 188], [160, 208], [256, 176]), t => 8 - 4 * t),
    stroke(curve([176, 194], [196, 170], [214, 164], [232, 142]), t => 4.4 - 2.8 * t),
    ellipse(234, 136, 15, 6.5, "#777777", -52),
    ellipse(208, 160, 13, 5.6, "#777777", -100),
    ellipse(34, 192, 14, 6, "#777777", -60),
    ellipse(62, 208, 13, 5.4, "#777777", 52),
    // Tail, body, head and beak.
    path("M84 150C60 168 40 184 22 202L36 206C62 192 84 180 104 168Z"),
    path("M80 154C78 112 112 78 146 78C178 78 186 112 176 140C166 170 134 188 110 184C94 180 82 170 80 154Z"),
    circle(158, 78, 27),
    polygon([[181, 70], [204, 80], [181, 86]]),
    circle(166, 72, 4.6, "#ffffff"),
    circle(167, 72, 2.2),
    // Breast and wing.
    path("M170 104C178 128 162 158 134 168C154 150 162 128 160 106Z", "#ffffff"),
    path("M88 150C92 122 118 108 140 114C142 138 120 160 88 166Z", "#777777"),
    ...[0, 1, 2].map(i => stroke(curve([94 + i * 4, 158 - i * 4], [108 + i * 4, 150 - i * 6], [122 + i * 3, 138 - i * 6], [132 + i * 2, 124 - i * 3], 12), () => 1.8, "#ffffff")),
    stroke([[128, 182], [126, 200]], () => 3),
    stroke([[142, 176], [144, 196]], () => 3),
  ];
  save("bird", 256, 256, shapes);
}
// The reading lamp of the anthology.
save("lamp", 128, 64, [
  rect(61, 0, 6, 12),
  circle(64, 44, 13), circle(64, 44, 11, "#ffffff"),
  path("M50 10L78 10C82 20 106 26 114 44L14 44C22 26 46 20 50 10Z"),
  stroke(curve([28, 38], [36, 30], [46, 26], [54, 20], 10), t => 2.6 - 1.4 * t, "#ffffff"),
]);

if (brushFile) {
  const brush = font(resolve(brushFile));
  /** Columns from right to left, five characters each, then the seal. */
  const poem = (name: string, lines: readonly string[]): void => {
    const shapes: string[] = [];
    lines.forEach((line, column) => {
      [...line].forEach((character, row) => shapes.push(centred(brush, character, 224 - column * 64, 40 + row * 76, 70)));
    });
    save(name, 256, 512, [...shapes, rect(16, 416, 44, 44), centred(brush, "纸", 38, 438, 38, "#ffffff")]);
  };
  poem("poem-deer", ["空山不见人", "但闻人语响", "返景入深林", "复照青苔上"]);
  poem("poem-moon", ["床前明月光", "疑是地上霜", "举头望明月", "低头思故乡"]);
  save("seal", 64, 64, [rect(2, 2, 60, 60), rect(6, 6, 52, 1.6, "#ffffff"), rect(6, 56.4, 52, 1.6, "#ffffff"), rect(6, 6, 1.6, 52, "#ffffff"), rect(56.4, 6, 1.6, 52, "#ffffff"), centred(brush, "声", 32, 32, 42, "#ffffff")]);
}
