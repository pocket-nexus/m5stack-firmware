// The hand-made levels: 17 rows of 17 characters each (bake nothing: a new
// level is a new entry here). Cells sit at odd (column, row) positions.
//   - | walls on the grid lines; + a joint; o a hole on a joint
//   S start, G goal, O a hole in a cell; space = floor
// The outer border is always walled.
import type { i32 } from "@pocketjs/framework/solid/std";

export const LEVEL_COUNT: i32 = 3;
export const ROWS: i32 = 17;

export const NAMES: string[] = ["Walnut Run", "Switchbacks", "Pinfield"];

export const MAPS: string[] = [
  // 1: four wide lanes, three holes to skirt.
  "+-+-+-+-+-+-+-+-+",
  "|S              |",
  "+ + + + o + + + +",
  "|               |",
  "+-+-+-+-+-+-+ + +",
  "|          O    |",
  "+ + + + + + + + +",
  "|               |",
  "+ + +-+-+-+-+-+-+",
  "|               |",
  "+ + o + + + + + +",
  "|          O    |",
  "+-+-+-+-+-+-+ + +",
  "|               |",
  "+ + + + + + + + +",
  "|      O       G|",
  "+-+-+-+-+-+-+-+-+",
  // 2: the lanes narrow at chicanes; holes wait in the pockets.
  "+-+-+-+-+-+-+-+-+",
  "|S    |        O|",
  "+ + + + + + + + +",
  "|        O  |   |",
  "+-+-+-+-+-+-+ + +",
  "|O  |           |",
  "+ + + + + + + + +",
  "|      O  |     |",
  "+ + +-+-+-+-+-+-+",
  "|          O    |",
  "+ + + o + + + + +",
  "|               |",
  "+-+-+-+-+-+-+ + +",
  "|        O      |",
  "+ + + + + + o + +",
  "|G   O          |",
  "+-+-+-+-+-+-+-+-+",
  // 3: an open field of holes; one winding way across.
  "+-+-+-+-+-+-+-+-+",
  "|S            | |",
  "+ + + + + + + +-+",
  "|  O   O   O  |O|",
  "+ + + + + + + + +",
  "|  O   O O    | |",
  "+ + + + + + + + +",
  "|O O O       O|O|",
  "+ + + + + + + + +",
  "|        O O  | |",
  "+ + + + + + + + +",
  "|    O O O O O  |",
  "+ + + + + + + + +",
  "|      O        |",
  "+ + + + + + + + +",
  "|O             G|",
  "+-+-+-+-+-+-+-+-+",
];
