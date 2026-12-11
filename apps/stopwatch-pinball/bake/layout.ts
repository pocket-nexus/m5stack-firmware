// Writes bake/layout.json, the table geometry of ../layout.ts, for the
// Blender recipe (pinball_kit.py), so the bake and the physics scene read
// the same numbers.
//
//   bun apps/stopwatch-pinball/bake/layout.ts
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import * as layout from "../layout.ts";

const out = join(import.meta.dir, "layout.json");
writeFileSync(out, JSON.stringify(layout, null, 1) + "\n");
console.log(`wrote ${out}`);
