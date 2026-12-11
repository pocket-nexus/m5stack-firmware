// Shot planning and flight prediction: the native ball model
// (pocket-physics height.rs) in closed form, run at strikes and bounces only.
//
// In flight the ball has drag k = BALL_DRAG on every axis and falls at
// g' = GRAVITY + magnus · topspin · |v|, with |v| taken as 0.8 of the launch
// speed (the mean of a decaying speed over a typical flight). Under drag a
// speed v covers v · (1 − e^(−kt)) / k in t seconds, and the height is
// z0 + (vz + g'/k)(1 − e^(−kt)) / k − g' t / k. A bounce returns
// BALL_RESTITUTION of the vertical speed and applies the slip friction of a
// thin shell. Predictions are within a few centimetres of the engine for the
// shots this game plans; the engine's `bounce` events correct the rest.
import { clamp, exp, f64, floor, log, max, min, sqrt, type i32 } from "@pocketjs/framework/solid/std";
import { BALL_DRAG, BALL_FRICTION, BALL_MAGNUS, BALL_RADIUS, BALL_RESTITUTION, BALL_SPIN_DAMPING, GRAVITY, NET_MARGIN, NET_TOP } from "./tuning";

const DEG: f64 = 0.017453292519943295;
/** Thin-shell inertia factor of the engine's bounce. */
const SHELL: f64 = 0.6666666666666666;

/** Distance factor of drag: (1 − e^(−kt)) / k. */
function carry(t: f64): f64 {
  return (1.0 - exp(-BALL_DRAG * t)) / BALL_DRAG;
}

/** Downward acceleration of a ball at horizontal speed `speed` with
 *  `topspin` °/s. */
export function fall(speed: f64, topspin: f64): f64 {
  return GRAVITY + BALL_MAGNUS * topspin * DEG * speed * 0.8;
}

/** Height after t seconds from z0 at vertical speed vz under g. */
export function heightAt(z0: f64, vz: f64, g: f64, t: f64): f64 {
  return z0 + (vz + g / BALL_DRAG) * carry(t) - (g * t) / BALL_DRAG;
}

/** Launch velocity [vx, vy, vz] from (x0, y0, z0) that lands on (x1, y1)
 *  after t seconds with topspin °/s. */
export function launch(x0: f64, y0: f64, z0: f64, x1: f64, y1: f64, t: f64, topspin: f64): f64[] {
  const c = carry(t);
  const vx = (x1 - x0) / c;
  const vy = (y1 - y0) / c;
  const g = fall(sqrt(vx * vx + vy * vy), topspin);
  const vz = (BALL_RADIUS - z0 + (g * t) / BALL_DRAG) / c - g / BALL_DRAG;
  return [vx, vy, vz];
}

/** Height of a ball launched from (y0, z0) at (vy, vz) where it crosses
 *  y = 0, or 99 when it does not reach the net. */
export function heightAtNet(y0: f64, z0: f64, vy: f64, vz: f64, g: f64): f64 {
  if (vy * y0 >= 0.0) {
    return 99.0;
  }
  const f = (-y0 * BALL_DRAG) / vy;
  if (f >= 1.0) {
    return 99.0;
  }
  const t = -log(1.0 - f) / BALL_DRAG;
  return heightAt(z0, vz, g, t);
}

/** A shot to (x1, y1) in about t seconds that passes at least NET_MARGIN +
 *  `margin` over the tape: [vx, vy, vz, flight time]. The flight lengthens
 *  until it clears. */
export function plan(x0: f64, y0: f64, z0: f64, x1: f64, y1: f64, t: f64, topspin: f64, margin: f64): f64[] {
  let time = t;
  let v = launch(x0, y0, z0, x1, y1, time, topspin);
  for (let i: i32 = 0; i < 16; i++) {
    const g = fall(sqrt(v[0] * v[0] + v[1] * v[1]), topspin);
    if (heightAtNet(y0, z0, v[1], v[2], g) >= NET_TOP + NET_MARGIN + margin) {
      break;
    }
    time = time + 0.08;
    v = launch(x0, y0, z0, x1, y1, time, topspin);
  }
  return [v[0], v[1], v[2], time];
}

/** Seconds until a ball at height z0 moving up at vz under g comes down
 *  to its radius (bisection on the falling branch). */
export function landTime(z0: f64, vz: f64, g: f64): f64 {
  let lo: f64 = 0.0;
  let hi: f64 = 6.0;
  // The apex: vz(t) = (vz + g/k) e^(−kt) − g/k = 0.
  const top = vz > 0.0 ? log((vz + g / BALL_DRAG) / (g / BALL_DRAG)) / BALL_DRAG : 0.0;
  lo = top;
  for (let i: i32 = 0; i < 40; i++) {
    const mid = (lo + hi) * 0.5;
    if (heightAt(z0, vz, g, mid) > BALL_RADIUS) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) * 0.5;
}

/** Where a struck ball will be good to hit after its first bounce:
 *  [bounce x, bounce y, bounce time, contact x, contact y, contact height,
 *  contact time]. The contact is where the ball comes down through
 *  `reachZ` after the bounce (its apex if lower), cut off where it would
 *  pass |y| = `deepest`. */
export function intercept(x0: f64, y0: f64, z0: f64, vx: f64, vy: f64, vz: f64, topspin: f64, reachZ: f64, deepest: f64): f64[] {
  const speed = sqrt(vx * vx + vy * vy);
  const g = fall(speed, topspin);
  const tb = landTime(z0, vz, g);
  const c = carry(tb);
  const xb = x0 + vx * c;
  const yb = y0 + vy * c;
  // At the bounce.
  const decay = exp(-BALL_DRAG * tb);
  const hx = vx * decay;
  const hy = vy * decay;
  const h = speed * decay;
  const impact = -((vz + g / BALL_DRAG) * decay - g / BALL_DRAG);
  const spin = topspin * DEG * exp(-BALL_SPIN_DAMPING * tb);
  const slip = h - spin * BALL_RADIUS;
  const limit = BALL_FRICTION * (1.0 + BALL_RESTITUTION) * impact;
  const j = clamp(slip / (1.0 + 1.0 / SHELL), -limit, limit);
  const after = h > 1.0e-6 ? (h - j) / h : 0.0;
  const bx = hx * after;
  const by = hy * after;
  const up = impact * BALL_RESTITUTION;
  const spinAfter = (spin + j / (SHELL * BALL_RADIUS)) / DEG;
  const c2 = contactAfter(xb, yb, bx, by, up, spinAfter, reachZ, deepest);
  return [xb, yb, tb, c2[0], c2[1], c2[2], tb + c2[3]];
}

/** From a bounce at (xb, yb) leaving at (bx, by) across and `up` upward
 *  with `topspin` °/s: where the ball comes down through `reachZ` (its apex
 *  if lower), cut off where it would pass |y| = `deepest`:
 *  [x, y, height, seconds after the bounce]. */
export function contactAfter(xb: f64, yb: f64, bx: f64, by: f64, up: f64, topspin: f64, reachZ: f64, deepest: f64): f64[] {
  const g2 = fall(sqrt(bx * bx + by * by), topspin);
  const apex = up > 0.0 ? log((up + g2 / BALL_DRAG) / (g2 / BALL_DRAG)) / BALL_DRAG : 0.0;
  let tc = apex;
  if (heightAt(BALL_RADIUS, up, g2, apex) > reachZ) {
    let lo = apex;
    let hi = apex + 3.0;
    for (let i: i32 = 0; i < 32; i++) {
      const mid = (lo + hi) * 0.5;
      if (heightAt(BALL_RADIUS, up, g2, mid) > reachZ) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    tc = lo;
  }
  // Not beyond `deepest`: the time the ball crosses that depth.
  const yAt = yb + by * carry(tc);
  if (by !== 0.0 && (yAt > deepest || yAt < -deepest)) {
    const edge = by > 0.0 ? deepest : -deepest;
    const f = ((edge - yb) * BALL_DRAG) / by;
    if (f > 0.0 && f < 1.0) {
      tc = min(tc, -log(1.0 - f) / BALL_DRAG);
    }
  }
  const cc = carry(tc);
  return [xb + bx * cc, yb + by * cc, max(heightAt(BALL_RADIUS, up, g2, tc), BALL_RADIUS), tc];
}

/** Park–Miller step on a seed in 1..2³¹−2; returns the next seed. */
export function nextSeed(seed: f64): f64 {
  const s = seed * 16807.0;
  return s - 2147483647.0 * f64(floor(s / 2147483647.0));
}

/** A seed's value in [0, 1). */
export function unit(seed: f64): f64 {
  return seed / 2147483647.0;
}
