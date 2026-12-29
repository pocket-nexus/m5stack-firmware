// Records the models hand to the views. Pure module: types and constants only.
import type { Color, Deg, i32 } from "@pocketjs/framework/solid/std";

export type Page = "cover" | "pond" | "maze" | "glass" | "box" | "echo" | "verse" | "sky" | "colophon";

/** A filled rectangle with rounded corners, turned about its centre: the
 * element every moving picture is made of. A circle has `radius` = half its
 * size. */
export interface Shape {
  id: i32;
  x: i32;
  y: i32;
  w: i32;
  h: i32;
  radius: i32;
  turn: Deg;
  color: Color;
}

/** A line of text at a position. */
export interface Label {
  id: i32;
  x: i32;
  y: i32;
  text: string;
}

/** One entry of the colophon's table. */
export interface Fact {
  id: i32;
  name: string;
  value: string;
}
