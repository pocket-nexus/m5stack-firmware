// The marble's surface pattern as a cube map: six 32 px faces in a 4 × 2 grid
// (kit/ball_albedo.png), the layout and face coordinates of
// contracts/spec/diorama.ts DIORAMA_CUBE_FACE. The pattern is banded agate:
// layers along one axis, bent by 3D value noise, through a teal, cream and
// amber palette, so the rolling is visible from every side.
//
//   bun apps/stopwatch-maze/bake/albedo.ts
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { encodePng } from "../../tab5-factory/tools/png.ts";

const SIDE = 32;
const OUT = join(import.meta.dir, "../kit/ball_albedo.png");

function hash(x: number, y: number, z: number): number {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Trilinear value noise in [0, 1]. */
function noise(x: number, y: number, z: number): number {
  const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [fx, fy, fz] = [smooth(x - ix), smooth(y - iy), smooth(z - iz)];
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash(ix + dx, iy + dy, iz + dz);
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), fx), lerp(c(0, 1, 0), c(1, 1, 0), fx), fy),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), fx), lerp(c(0, 1, 1), c(1, 1, 1), fx), fy),
    fz,
  );
}

function fbm(x: number, y: number, z: number): number {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  for (let octave = 0; octave < 4; octave++) {
    sum += amplitude * noise(x * frequency, y * frequency, z * frequency);
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return sum;
}

const PALETTE: [number, number, number][] = [
  [18, 74, 86], // deep teal
  [44, 132, 140],
  [228, 214, 182], // cream
  [196, 120, 52], // amber
  [92, 46, 30], // brown
  [228, 214, 182],
  [18, 74, 86],
];

function colour(t: number): [number, number, number] {
  const x = ((t % 1) + 1) % 1 * (PALETTE.length - 1);
  const i = Math.floor(x);
  const f = smooth(x - i);
  const a = PALETTE[i]!;
  const b = PALETTE[i + 1]!;
  return [0, 1, 2].map(k => Math.round(a[k]! + (b[k]! - a[k]!) * f)) as [number, number, number];
}

/** The pattern at a unit direction (x right, y down, z toward the viewer). */
function agate(x: number, y: number, z: number): [number, number, number] {
  // Bands along a tilted axis, bent by noise.
  const axis = [0.36, 0.48, 0.8];
  const along = x * axis[0]! + y * axis[1]! + z * axis[2]!;
  const bend = fbm(x * 2.1 + 7, y * 2.1 + 3, z * 2.1 + 11);
  const t = along * 1.6 + bend * 1.9;
  const [r, g, b] = colour(t);
  // Fine speckle.
  const grain = (noise(x * 14 + 1, y * 14 + 5, z * 14 + 9) - 0.5) * 18;
  return [r + grain, g + grain, b + grain].map(v => Math.max(0, Math.min(255, Math.round(v)))) as [number, number, number];
}

/** Face `f` at face coordinates (u, v) in [-1, 1] → direction. */
function direction(f: number, u: number, v: number): [number, number, number] {
  switch (f) {
    case 0: return [1, v, -u];
    case 1: return [-1, v, u];
    case 2: return [u, 1, -v];
    case 3: return [u, -1, v];
    case 4: return [u, v, 1];
    default: return [-u, v, -1];
  }
}

const width = SIDE * 4;
const height = SIDE * 2;
const rgba = new Uint8Array(width * height * 4);
for (let f = 0; f < 6; f++) {
  const [fx, fy] = [(f % 4) * SIDE, Math.floor(f / 4) * SIDE];
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const u = ((x + 0.5) / SIDE) * 2 - 1;
      const v = ((y + 0.5) / SIDE) * 2 - 1;
      const [dx, dy, dz] = direction(f, u, v);
      const length = Math.hypot(dx, dy, dz);
      const [r, g, b] = agate(dx / length, dy / length, dz / length);
      const o = ((fy + y) * width + fx + x) * 4;
      rgba.set([r, g, b, 255], o);
    }
  }
}
writeFileSync(OUT, encodePng({ width, height, rgba }));
console.log(`wrote ${OUT} (${width}x${height})`);
