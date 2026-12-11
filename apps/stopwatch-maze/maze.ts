// Mazes as data: the parser of the hand-made maps (levels.ts) and the
// seeded generator of the endless levels. Both produce a Level; scene.ts
// turns a Level into colliders, holes and the composed plate, so a new level
// is only TypeScript data.
import { codePoints, f64, idiv, imod, len, pop, push, type i32 } from "@pocketjs/framework/solid/std";
import { GRID } from "./tuning";
import { MAPS, NAMES, ROWS } from "./levels";

export interface Level {
  name: string;
  /** Walls on horizontal grid lines: line j (0..GRID) × column c, j * GRID + c. */
  h: boolean[];
  /** Walls on vertical grid lines: row r × line i (0..GRID), r * (GRID + 1) + i. */
  v: boolean[];
  /** Holes as (column, row) pairs in half-cell units: (1, 1) is the centre of
   *  cell (0, 0), (2, 2) the joint between cells (0, 0) and (1, 1). */
  holes: i32[];
  /** Start and goal cells, r * GRID + c. */
  start: i32;
  goal: i32;
}

const DASH: i32 = 45;
const BAR: i32 = 124;
const START: i32 = 83;
const GOAL: i32 = 71;
const HOLE: i32 = 79;
const JOINT_HOLE: i32 = 111;

function blank(name: string): Level {
  const h: boolean[] = [];
  const v: boolean[] = [];
  for (let i: i32 = 0; i < (GRID + 1) * GRID; i++) {
    push(h, false);
    push(v, false);
  }
  return { name: name, h: h, v: v, holes: [], start: 0, goal: GRID * GRID - 1 };
}

/** Hand-made level `index` (0-based) from levels.ts. */
export function parse(index: i32): Level {
  const level = blank(NAMES[index]);
  for (let y: i32 = 0; y < ROWS; y++) {
    const row = codePoints(MAPS[index * ROWS + y]);
    for (let x: i32 = 0; x < len(row); x++) {
      const ch = row[x];
      const oddX = imod(x, 2) === 1;
      const oddY = imod(y, 2) === 1;
      if (!oddY && oddX && ch === DASH) {
        level.h[idiv(y, 2) * GRID + idiv(x, 2)] = true;
      } else if (oddY && !oddX && ch === BAR) {
        level.v[idiv(y, 2) * (GRID + 1) + idiv(x, 2)] = true;
      } else if (oddX && oddY) {
        const cell = idiv(y, 2) * GRID + idiv(x, 2);
        if (ch === START) {
          level.start = cell;
        } else if (ch === GOAL) {
          level.goal = cell;
        } else if (ch === HOLE) {
          push(level.holes, x);
          push(level.holes, y);
        }
      } else if (!oddX && !oddY && ch === JOINT_HOLE) {
        push(level.holes, x);
        push(level.holes, y);
      }
    }
  }
  return level;
}

// ---- the generator ------------------------------------------------------------------

/** xorshift32 step. */
function next(state: i32): i32 {
  let x = state;
  x = x ^ (x << 13);
  x = x ^ (x >>> 17);
  x = x ^ (x << 5);
  return x;
}

/** [0, n) from a generator state. */
function below(state: i32, n: i32): i32 {
  return imod((state >>> 8), n);
}

/** Whether the wall between cell a and its neighbour in direction d
 *  (0 right, 1 down, 2 left, 3 up) is up. */
function wallAt(level: Level, cell: i32, d: i32): boolean {
  const c = imod(cell, GRID);
  const r = idiv(cell, GRID);
  if (d === 0) {
    return level.v[r * (GRID + 1) + c + 1];
  }
  if (d === 1) {
    return level.h[(r + 1) * GRID + c];
  }
  if (d === 2) {
    return level.v[r * (GRID + 1) + c];
  }
  return level.h[r * GRID + c];
}

function setWall(level: Level, cell: i32, d: i32, up: boolean): void {
  const c = imod(cell, GRID);
  const r = idiv(cell, GRID);
  if (d === 0) {
    level.v[r * (GRID + 1) + c + 1] = up;
  } else if (d === 1) {
    level.h[(r + 1) * GRID + c] = up;
  } else if (d === 2) {
    level.v[r * (GRID + 1) + c] = up;
  } else {
    level.h[r * GRID + c] = up;
  }
}

/** The neighbour of `cell` in direction d, or -1 off the board. */
function step(cell: i32, d: i32): i32 {
  const c = imod(cell, GRID);
  const r = idiv(cell, GRID);
  if (d === 0) {
    return c + 1 < GRID ? cell + 1 : -1;
  }
  if (d === 1) {
    return r + 1 < GRID ? cell + GRID : -1;
  }
  if (d === 2) {
    return c > 0 ? cell - 1 : -1;
  }
  return r > 0 ? cell - GRID : -1;
}

/** Breadth-first distances from `from` (-1 unreachable), skipping `blocked`. */
function distances(level: Level, from: i32, blocked: boolean[]): i32[] {
  const dist: i32[] = [];
  for (let i: i32 = 0; i < GRID * GRID; i++) {
    push(dist, -1);
  }
  const queue: i32[] = [from];
  dist[from] = 0;
  let head: i32 = 0;
  while (head < len(queue)) {
    const cell = queue[head];
    head = head + 1;
    for (let d: i32 = 0; d < 4; d++) {
      const other = step(cell, d);
      if (other >= 0 && !wallAt(level, cell, d) && dist[other] < 0 && !blocked[other]) {
        dist[other] = dist[cell] + 1;
        push(queue, other);
      }
    }
  }
  return dist;
}

/** Endless level `depth` (1 = the first after the hand-made ones) from
 *  `seed`: a recursive-backtracker maze, braided into loops and rooms, the
 *  goal at the farthest cell, holes in the dead ends and on the joints of
 *  open rooms, none on the shortest path. More holes as `depth` grows. */
export function generate(seed: i32, depth: i32): Level {
  const level = blank(`Endless ${depth}`);
  let rng = seed === 0 ? 1 : seed;
  for (let warm: i32 = 0; warm < 8; warm++) {
    rng = next(rng);
  }
  // Every wall up.
  for (let i: i32 = 0; i < (GRID + 1) * GRID; i++) {
    level.h[i] = true;
    level.v[i] = true;
  }
  // Carve.
  const seen: boolean[] = [];
  for (let i: i32 = 0; i < GRID * GRID; i++) {
    push(seen, false);
  }
  const stack: i32[] = [0];
  seen[0] = true;
  while (len(stack) > 0) {
    const cell = stack[len(stack) - 1];
    let options: i32 = 0;
    for (let d: i32 = 0; d < 4; d++) {
      const other = step(cell, d);
      if (other >= 0 && !seen[other]) {
        options = options + 1;
      }
    }
    if (options === 0) {
      pop(stack);
      continue;
    }
    rng = next(rng);
    let pick = below(rng, options);
    for (let d: i32 = 0; d < 4; d++) {
      const other = step(cell, d);
      if (other >= 0 && !seen[other]) {
        if (pick === 0) {
          setWall(level, cell, d, false);
          seen[other] = true;
          push(stack, other);
          break;
        }
        pick = pick - 1;
      }
    }
  }
  // Braid: open some inner walls so the maze has loops and small rooms.
  const none: boolean[] = [];
  for (let i: i32 = 0; i < GRID * GRID; i++) {
    push(none, false);
  }
  for (let cell: i32 = 0; cell < GRID * GRID; cell++) {
    for (let d: i32 = 0; d < 2; d++) {
      rng = next(rng);
      if (step(cell, d) >= 0 && wallAt(level, cell, d) && below(rng, 100) < 22) {
        setWall(level, cell, d, false);
      }
    }
  }
  // Goal at the farthest cell.
  const far = distances(level, 0, none);
  let goal: i32 = 0;
  for (let cell: i32 = 0; cell < GRID * GRID; cell++) {
    if (far[cell] > far[goal]) {
      goal = cell;
    }
  }
  level.start = 0;
  level.goal = goal;
  // The shortest path stays free of holes.
  const back = distances(level, goal, none);
  const onPath: boolean[] = [];
  for (let cell: i32 = 0; cell < GRID * GRID; cell++) {
    push(onPath, far[cell] >= 0 && back[cell] >= 0 && far[cell] + back[cell] === far[goal]);
  }
  // Cell holes: off the path, preferring dead ends.
  const want: i32 = 2 + (depth < 8 ? depth : 8);
  let placed: i32 = 0;
  for (let pass: i32 = 0; pass < 2 && placed < want; pass++) {
    for (let tries: i32 = 0; tries < GRID * GRID * 2 && placed < want; tries++) {
      rng = next(rng);
      const cell = below(rng, GRID * GRID);
      if (onPath[cell] || cell === 0 || cell === goal) {
        continue;
      }
      let walls: i32 = 0;
      for (let d: i32 = 0; d < 4; d++) {
        if (wallAt(level, cell, d)) {
          walls = walls + 1;
        }
      }
      if (pass === 0 && walls < 3) {
        continue;
      }
      let taken = false;
      for (let k: i32 = 0; k < len(level.holes); k = k + 2) {
        if (level.holes[k] === imod(cell, GRID) * 2 + 1 && level.holes[k + 1] === idiv(cell, GRID) * 2 + 1) {
          taken = true;
        }
      }
      if (taken) {
        continue;
      }
      push(level.holes, imod(cell, GRID) * 2 + 1);
      push(level.holes, idiv(cell, GRID) * 2 + 1);
      placed = placed + 1;
    }
  }
  // Joint holes in open 2 × 2 rooms: the ball passes them along a cell's
  // middle, 23 px from the hole's centre.
  const joints: i32 = 1 + idiv(depth, 2);
  let made: i32 = 0;
  for (let j: i32 = 1; j < GRID && made < joints; j++) {
    for (let i: i32 = 1; i < GRID && made < joints; i++) {
      const cell = (j - 1) * GRID + (i - 1);
      const open = !wallAt(level, cell, 0) && !wallAt(level, cell, 1) && !wallAt(level, cell + GRID + 1, 2) && !wallAt(level, cell + GRID + 1, 3);
      rng = next(rng);
      if (open && below(rng, 3) === 0) {
        push(level.holes, i * 2);
        push(level.holes, j * 2);
        made = made + 1;
      }
    }
  }
  return level;
}

/** Shortest path length in cells from start to goal around the cell holes,
 *  0 when there is none (a check for generated levels). */
export function pathLength(level: Level): i32 {
  const blocked: boolean[] = [];
  for (let i: i32 = 0; i < GRID * GRID; i++) {
    push(blocked, false);
  }
  for (let k: i32 = 0; k < len(level.holes); k = k + 2) {
    if (imod(level.holes[k], 2) === 1 && imod(level.holes[k + 1], 2) === 1) {
      blocked[idiv(level.holes[k + 1], 2) * GRID + idiv(level.holes[k], 2)] = true;
    }
  }
  const dist = distances(level, level.start, blocked);
  return dist[level.goal] + 1;
}

/** Centre of a half-cell coordinate, px. */
export function half(units: i32, origin: f64, cell: f64): f64 {
  return origin + f64(units) * cell * 0.5;
}
