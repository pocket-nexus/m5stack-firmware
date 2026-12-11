// Scripts of the simulator driver (sim.ts). `keys` holds KEYA and/or KEYB
// for some frames (the flippers and the plunger move natively); `auto` lets
// the autopilot flip; `jolt` sends one accelerometer sample off the rest
// pose (a shove, in g); `place` is a sim-only set-up that puts the ball
// somewhere with a velocity, for a shot the script wants to show.
export type Step =
  | { kind: "wait"; frames: number }
  | { kind: "tap" }
  | { kind: "touch"; x: number; y: number; frames: number }
  | { kind: "keys"; a: boolean; b: boolean; frames: number }
  | { kind: "auto"; frames: number }
  | { kind: "jolt"; x: number; y: number }
  | { kind: "place"; x: number; y: number; vx: number; vy: number }
  | { kind: "shot"; name: string }
  | { kind: "trace"; frames: number; every: number; auto: boolean }
  | { kind: "served"; max: number }
  | { kind: "search"; key: "a" | "b"; xs: number[]; y: number; vx: number; delays: number[] };

const wait = (frames: number): Step => ({ kind: "wait", frames });
const keys = (a: boolean, b: boolean, frames: number): Step => ({ kind: "keys", a, b, frames });
const auto = (frames: number): Step => ({ kind: "auto", frames });
const shot = (name: string): Step => ({ kind: "shot", name });
/** A finger held at (x, y) for `frames` frames, then lifted. */
const touch = (x: number, y: number, frames: number): Step => ({ kind: "touch", x, y, frames });
const tap: Step = { kind: "tap" };
const jolt = (x: number, y: number): Step => ({ kind: "jolt", x, y });
const place = (x: number, y: number, vx: number, vy: number): Step => ({ kind: "place", x, y, vx, vy });

const trace = (frames: number, every: number, autopilot = true): Step => ({ kind: "trace", frames, every, auto: autopilot });

/** Wait `delay` frames, then hold one flipper key for 12 frames. */
/** Until a ball rests on the plunger (at most `max` frames). */
const served = (max = 900): Step => ({ kind: "served", max });
/** The ball set on the left flipper's inlane side, the shot `delay` frames
 *  later; the flippers rest first. */
const shotFrom = (x: number, delay: number): Step[] => [wait(24), place(x, 360, 30, 0), wait(delay), keys(true, false, 12)];
const range = (from: number, to: number, by: number) => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by);

export const SCRIPTS: Record<string, Step[]> = {
  /** Touch only, as on the board without keys: a tap starts the game, a tap
   *  launches the ball, which must come round the arch onto the playfield;
   *  a touch on the left half and one on the right half each lift their
   *  flipper under a ball set on that side's inlane; a held touch in the
   *  lane pulls the plunger and lets go at the up edge. */
  touch: [
    wait(70), shot("title"),
    tap, served(), shot("plunge"),
    tap, wait(30), shot("launched"), wait(30), shot("arch"), wait(60), shot("play"),
    wait(24), place(186, 360, 30, 0), wait(10), touch(100, 380, 14), shot("left-flip"), wait(40),
    wait(24), place(264, 360, -30, 0), wait(10), touch(366, 380, 14), shot("right-flip"), wait(40),
    auto(1200), served(), shot("plunge-2"),
    touch(233, 300, 50), wait(30), shot("held-launch"), wait(60), shot("play-2"),
  ],
  /** Shots from both flippers that make the ramp or reach the saucer. */
  search: [
    wait(40), keys(false, true, 2), wait(20), keys(false, true, 50), wait(150),
    { kind: "search", key: "b", xs: range(246, 300, 3), y: 360, vx: -30, delays: range(0, 34, 1) },
    { kind: "search", key: "a", xs: range(150, 204, 3), y: 360, vx: 30, delays: range(0, 34, 1) },
  ],
  /** Launch and print the ball's path. */
  trace: [wait(40), keys(false, true, 2), wait(20), keys(false, true, 60), trace(400, 4)],
  /** The recording: the title, a plunge, autopilot play with bumper
   *  combos, three ramps and the saucer's extra ball from left-flipper
   *  shots (the ball set on the flipper by the script, the shot made by the
   *  key at a timing found with `search`), two nudges and the warning, a
   *  drain, the shoot-again ball, and the last balls draining to GAME OVER. */
  tour: [
    wait(70), shot("title"),
    keys(false, true, 2), served(), shot("plunge"),
    keys(false, true, 50), shot("pulled"), wait(24), shot("launched"),
    auto(420), shot("play"),
    // Ramp shots from the left flipper.
    ...shotFrom(186, 10), wait(30), shot("ramp-up"), wait(50), shot("ramp-made"), auto(120),
    ...shotFrom(186, 10), wait(90), auto(90),
    ...shotFrom(186, 10), wait(50), shot("extra-lit"), auto(90),
    // The saucer collects the extra ball and kicks the ball out.
    ...shotFrom(150, 22), wait(24), shot("saucer"), wait(50), shot("extra-ball"), auto(240),
    // Two shoves: a nudge each, the second brings the warning.
    jolt(0.7, 0.0), auto(40), jolt(-0.7, 0.0), auto(8), shot("warning"), auto(200),
    // Hands off: the ball drains; the extra ball comes back.
    served(), shot("shoot-again"),
    keys(false, true, 46), wait(20), auto(400),
    // The last balls: plunge and let them drain.
    served(), keys(false, true, 40), served(), shot("last-ball"), keys(false, true, 40), wait(420), shot("game-over"), wait(200),
  ],
  /** Boot, start, a full plunge and two minutes of autopilot. */
  smoke: [wait(40), shot("title"), keys(false, true, 2), wait(20), shot("plunge"), keys(false, true, 60), shot("pulled"), wait(30), shot("launched"), auto(600), shot("play"), auto(3000), shot("later")],
};
