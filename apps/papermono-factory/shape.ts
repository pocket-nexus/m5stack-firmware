// Constructors for Shape records. Pure module.
import { atan2, f32, f64, hypot, idiv, min, round, type Color, type Deg, type i32 } from "@pocketjs/framework/solid/std";
import type { Shape } from "./types";

const DEGREES: f64 = 57.29577951308232;

/** A filled circle around (cx, cy). */
export function disc(id: i32, cx: f64, cy: f64, r: f64, color: Color): Shape {
  const size = round(r * 2.0);
  return { id: id, x: round(cx - r), y: round(cy - r), w: size, h: size, radius: idiv(size + 1, 2), turn: 0.0, color: color };
}

/** An axis-aligned rectangle. */
export function box(id: i32, x: i32, y: i32, w: i32, h: i32, color: Color): Shape {
  return { id: id, x: x, y: y, w: w, h: h, radius: 0, turn: 0.0, color: color };
}

/** A capsule of a length and a thickness around (cx, cy), turned by `angle` radians. */
export function capsule(id: i32, cx: f64, cy: f64, length: f64, thick: f64, angle: f64, color: Color): Shape {
  const w = round(length);
  const h = round(thick);
  return {
    id: id,
    x: round(cx - length / 2.0),
    y: round(cy - thick / 2.0),
    w: w,
    h: h,
    radius: idiv(min(w, h) + 1, 2),
    turn: f32(angle * DEGREES) as Deg,
    color: color,
  };
}

/** A straight line between two points. */
export function line(id: i32, x0: f64, y0: f64, x1: f64, y1: f64, thick: f64, color: Color): Shape {
  const length = hypot(x1 - x0, y1 - y0);
  return {
    id: id,
    x: round((x0 + x1 - length) / 2.0),
    y: round((y0 + y1 - thick) / 2.0),
    w: round(length),
    h: round(thick),
    radius: 0,
    turn: f32(atan2(y1 - y0, x1 - x0) * DEGREES) as Deg,
    color: color,
  };
}
