// Scripts of the simulator driver (sim.ts). Tilt is an accelerometer sample
// in g, sensor axes: a negative x moves the near player's stance right.
// `play` hands the near player to the autopilot for a number of frames; its
// strokes cycle through `aims`: a swipe of (dx, dy) px drawn over `frames`
// frames (fewer frames: a faster swipe, a harder shot), started when the
// ball is SWEET + two frames + `late` seconds from the player (a larger
// `late` starts it sooner: a slow swipe that needs frames to cover the
// 26 px threshold starts sooner to strike on time), `lob` for a downward
// swipe.
export interface Aim {
  dx: number;
  dy: number;
  frames: number;
  late: number;
  lob?: boolean;
  /** Let the ball go: no swipe for this stroke. */
  skip?: boolean;
}

export type Step =
  | { kind: "wait"; frames: number }
  | { kind: "tap" }
  | { kind: "keyA" }
  | { kind: "keyB" }
  | { kind: "both" }
  | { kind: "tilt"; x: number; y: number; ramp: number; frames: number }
  | { kind: "play"; frames: number; aims: Aim[] }
  | { kind: "section"; name: string }
  | { kind: "shot"; name: string };

const wait = (frames: number): Step => ({ kind: "wait", frames });
const tilt = (x: number, y: number, frames: number, ramp = 20): Step => ({ kind: "tilt", x, y, ramp, frames });
const shot = (name: string): Step => ({ kind: "shot", name });
const section = (name: string): Step => ({ kind: "section", name });
const play = (frames: number, aims: Aim[]): Step => ({ kind: "play", frames, aims });

/** A mix of strokes: cross-court and down-the-line drives, a soft one, a
 *  lob, two badly timed ones that tend to miss, and a ball let go. */
const MIX: Aim[] = [
  { dx: 40, dy: 110, frames: 4, late: 0 },
  { dx: -70, dy: 90, frames: 4, late: 0.01 },
  { dx: 10, dy: 120, frames: 3, late: -0.01 },
  { dx: -30, dy: 60, frames: 9, late: 0 },
  { dx: 80, dy: 80, frames: 3, late: 0.11 },
  { dx: 20, dy: 90, frames: 6, late: 0, lob: true },
  { dx: -45, dy: 105, frames: 4, late: 0.02 },
  { dx: 0, dy: 0, frames: 0, late: 0, skip: true },
  { dx: 70, dy: 100, frames: 3, late: -0.12 },
  { dx: -60, dy: 110, frames: 4, late: 0 },
];

/** The recording's strokes: hard angled drives that end points sooner, a
 *  drop shot (a slow swipe), a lob, and mistimed swings that go long, wide
 *  or into the net. */
const RECORD: Aim[] = [
  { dx: 85, dy: 85, frames: 3, late: 0 },
  { dx: -15, dy: 40, frames: 14, late: 0.15 },
  { dx: -90, dy: 80, frames: 3, late: 0.01 },
  { dx: 20, dy: 120, frames: 3, late: 0.13 },
  { dx: 15, dy: 40, frames: 14, late: 0.15 },
  { dx: 30, dy: 90, frames: 6, late: 0, lob: true },
  { dx: 95, dy: 75, frames: 3, late: 0 },
  { dx: -40, dy: 110, frames: 3, late: -0.14 },
];

export const SCRIPTS: Record<string, Step[]> = {
  /** The title, a level change, then a match at Easy played by the
   *  autopilot, with a tilt to the left and back mid-way. */
  match: [
    wait(40),
    shot("title"),
    { kind: "keyA" },
    { kind: "keyA" },
    wait(10),
    shot("title-easy"),
    { kind: "tap" },
    wait(30),
    section("serve-wait"),
    shot("serve-ready"),
    wait(60),
    section("play"),
    play(1800, MIX),
    shot("play-30s"),
    tilt(0.18, 0, 60),
    play(1800, MIX),
    shot("play-60s"),
    tilt(0, 0, 60),
    play(3600, MIX),
    shot("play-120s"),
  ],
  /** The recording: the title at Normal, then 80 s of a match with a tilt
   *  to the right half-way. */
  record: [wait(70), shot("title"), { kind: "tap" }, wait(20), section("serve-ready"), wait(40), section("play"), play(2400, RECORD), tilt(-0.15, 0, 40), play(2400, RECORD), shot("end")],
  /** A match at Normal for 3 minutes. */
  normal: [wait(40), { kind: "tap" }, wait(30), section("play"), play(10800, MIX), shot("normal-180s")],
  /** KEYA and KEYB together on the title: CPU against CPU for 2 minutes. */
  demo: [wait(40), { kind: "both" }, section("demo"), wait(7200), shot("demo")],
  /** The serve-ready screen for 4 s: the damage of an idle court. */
  idle: [wait(40), { kind: "keyA" }, { kind: "keyA" }, { kind: "tap" }, wait(60), section("idle"), wait(240), shot("idle")],
};
