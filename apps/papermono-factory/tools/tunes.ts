// Writes the hole lists of tunes.ts from note names.
//
//   bun apps/papermono-factory/tools/tunes.ts
//
// A melody is a list of bars; a bar is a list of `note:length` in eighths.
// `-` rests. Several notes joined by `+` sound together.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const KEYS = ["G4", "A4", "B4", "C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6", "D6", "E6", "F6", "G6"];

function holes(bars: readonly string[], eighths: number): { rows: number; list: number[] } {
  const list: number[] = [];
  let row = 0;
  for (const bar of bars) {
    const from = row;
    for (const token of bar.trim().split(/\s+/)) {
      const [notes, length = "1"] = token.split(":");
      for (const note of notes!.split("+")) {
        if (note === "-") continue;
        const column = KEYS.indexOf(note);
        if (column < 0) throw new Error(`${note} is not on the strip`);
        list.push(row * 16 + column);
      }
      row += Number(length);
    }
    if (row - from !== eighths) throw new Error(`"${bar}" has ${row - from} eighths, not ${eighths}`);
  }
  return { rows: row, list: list.sort((a, b) => a - b) };
}

const jasmine = [
  "E5:2 E5 G5 A5 C6 C6 A5", "G5:2 G5 A5 G5:4",
  "E5:2 E5 G5 A5 C6 C6 A5", "G5:2 G5 A5 G5:4",
  "G5:2 G5:2 G5 E5 G5:2", "A5:2 A5:2 G5:4",
  "E5:2 D5 E5 G5:2 E5 D5", "C5:2 C5 D5 C5:4",
  "E5 D5 C5 E5 D5:3 E5", "G5:2 A5 C6 G5:4",
  "D5:2 E5 G5 D5 E5 C5 A4", "G4:4 A4:2 C5:2",
  "D5:3 E5 C5 D5 C5 A4", "G4+G5:8",
];
const ode = [
  "E6:2 E6:2 F6:2 G6:2", "G6:2 F6:2 E6:2 D6:2", "C6:2 C6:2 D6:2 E6:2", "E6:3 D6 D6:4",
  "E6:2 E6:2 F6:2 G6:2", "G6:2 F6:2 E6:2 D6:2", "C6:2 C6:2 D6:2 E6:2", "D6:3 C6 C6:4",
  "D6:2 D6:2 E6:2 C6:2", "D6:2 E6 F6 E6:2 C6:2", "D6:2 E6 F6 E6:2 D6:2", "C6:2 D6:2 G5:4",
  "E6:2 E6:2 F6:2 G6:2", "G6:2 F6:2 E6:2 D6:2", "C6:2 C6:2 D6:2 E6:2", "D6:3 C6 C6:4",
];
/** Left hand of a strip: notes added at rows. */
function accompany(strip: { rows: number; list: number[] }, bass: readonly string[], step: number): { rows: number; list: number[] } {
  const extra = bass.flatMap((note, i) => (note === "-" ? [] : [i * step * 16 + KEYS.indexOf(note)]));
  return { rows: strip.rows, list: [...new Set([...strip.list, ...extra])].sort((a, b) => a - b) };
}
const star = [
  "C5:2 C5:2 G5:2 G5:2", "A5:2 A5:2 G5:4", "F5:2 F5:2 E5:2 E5:2", "D5:2 D5:2 C5:4",
  "G5:2 G5:2 F5:2 F5:2", "E5:2 E5:2 D5:4", "G5:2 G5:2 F5:2 F5:2", "E5:2 E5:2 D5:4",
  "C5:2 C5:2 G5:2 G5:2", "A5:2 A5:2 G5:4", "F5:2 F5:2 E5:2 E5:2", "D5:2 D5:2 C5:4",
];
const canon = [
  "E6 G5 C6 G5 D6 G5 B5 G5", "C6 E5 A5 E5 B5 E5 G5 E5", "A5 C5 F5 C5 G5 C5 E5 C5", "A5 C5 F5 C5 B5 D5 G5 D5",
  "C6 E6 G6 E6 B5 D6 G6 D6", "A5 C6 E6 C6 G5 B5 E6 B5", "F5 A5 C6 A5 E5 G5 C6 G5", "F5 A5 C6 F6 G5 B5 D6 G6",
];

const strips = [
  accompany(holes(jasmine, 8), ["C5", "-", "-", "-", "C5", "-", "E5", "-", "C5", "-", "-", "-", "C5", "-", "E5", "-"], 4),
  accompany(holes(ode, 8), ["C5", "G5", "B4", "G5", "A4", "E5", "G4", "B4", "C5", "G5", "B4", "G5", "A4", "E5", "G4", "C5", "G4", "C5", "G4", "C5", "G4", "C5", "G4", "B4", "C5", "G5", "B4", "G5", "A4", "E5", "G4", "C5"], 4),
  holes(star, 8),
  holes(canon, 8),
  { rows: 64, list: [] },
];
const names = ["JASMINE", "ODE", "STAR", "CANON"];
const text = names.map((name, i) => {
  const rows: string[] = [];
  const list = strips[i]!.list;
  for (let at = 0; at < list.length; at += 16) rows.push(`  ${list.slice(at, at + 16).join(", ")},`);
  return `const ${name}: i32[] = [\n${rows.join("\n")}\n];`;
}).join("\n");

const file = resolve(import.meta.dir, "../tunes.ts");
const source = readFileSync(file, "utf8");
const begin = "// begin holes\n", end = "// end holes";
const from = source.indexOf(begin) + begin.length, to = source.indexOf(end);
writeFileSync(file, (source.slice(0, from) + text + "\n" + source.slice(to))
  .replace(/LENGTHS: i32\[\] = \[[^\]]*\]/, `LENGTHS: i32[] = [${strips.map(strip => strip.rows).join(", ")}]`));
console.log(strips.map(strip => `${strip.rows} rows, ${strip.list.length} holes`).join("\n"));
