// Scripts of the simulator driver (sim.ts). Tilt is an accelerometer sample
// in g, sensor axes: a negative x rolls the ball right, a negative y rolls it
// down. `drive` steers the ball along the level's shortest path with a
// position controller that sets the tilt each frame (optionally into a hole
// first), the way a player holds the board.
export type Step =
  | { kind: "wait"; frames: number }
  | { kind: "tap" }
  | { kind: "keyA" }
  | { kind: "keyB" }
  | { kind: "tilt"; x: number; y: number; ramp: number; frames: number }
  | { kind: "drive"; level: number; detour?: [number, number]; frames: number }
  | { kind: "shot"; name: string };

const wait = (frames: number): Step => ({ kind: "wait", frames });
const tilt = (x: number, y: number, frames: number, ramp = 10): Step => ({ kind: "tilt", x, y, ramp, frames });
const shot = (name: string): Step => ({ kind: "shot", name });
const drive = (level: number, frames: number, detour?: [number, number]): Step => ({ kind: "drive", level, frames, ...(detour ? { detour } : {}) });

export const SCRIPTS: Record<string, Step[]> = {
  /** Level 1 to the first endless level: start, wall hits, a fall, the goal. */
  tour: [
    wait(50),
    shot("ready"),
    { kind: "tap" },
    wait(10),
    // Roll right along the top lane and into its end wall, then back left.
    tilt(-0.3, 0, 70),
    shot("rolling"),
    tilt(0.32, 0, 50),
    tilt(-0.22, -0.05, 40),
    shot("wall"),
    // Steer into a hole, then on to the goal.
    drive(0, 900, [5, 2]),
    shot("falling"),
    wait(40),
    shot("respawned"),
    drive(0, 3000),
    wait(20),
    shot("cleared"),
    // The cleared card gives way to the next level after 2.6 s.
    wait(170),
    shot("level2"),
    { kind: "tap" },
    drive(1, 3000),
    wait(190),
    shot("level3"),
    { kind: "tap" },
    drive(2, 4000),
    wait(190),
    shot("endless1"),
    { kind: "tap" },
    drive(3, 4000),
    wait(60),
    shot("endless1-cleared"),
  ],
  /** Every level through the autopilot, no detours: a solvability check. */
  solve: [
    wait(30), { kind: "tap" }, drive(0, 3000), wait(170), { kind: "tap" }, wait(5),
    { kind: "tap" }, drive(1, 3000), wait(170), { kind: "tap" }, wait(5),
    { kind: "tap" }, drive(2, 3000), wait(170), { kind: "tap" }, wait(5),
    { kind: "tap" }, drive(3, 3000), wait(170), { kind: "tap" }, wait(5),
    { kind: "tap" }, drive(4, 3000), wait(20), shot("solved"),
  ],
};
