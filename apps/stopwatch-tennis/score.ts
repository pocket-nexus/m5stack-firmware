// Tennis scoring as pure functions of the point and game counts. A game is
// won at 4 points with a 2-point lead; from 3–3 the call is Deuce, then
// Advantage. The set is short: the first to GAMES_TO_WIN games wins (no
// tie-break is needed, since one game decides at 2–2).
import { imod, type i32 } from "@pocketjs/framework/solid/std";
import { GAMES_TO_WIN } from "./tuning";

/** The score a side shows for `mine` points against `theirs`. */
export function pointText(mine: i32, theirs: i32): string {
  if (mine >= 3 && theirs >= 3) {
    if (mine > theirs) {
      return "AD";
    }
    return "40";
  }
  if (mine === 0) {
    return "0";
  }
  if (mine === 1) {
    return "15";
  }
  if (mine === 2) {
    return "30";
  }
  return "40";
}

/** Whether `mine` points against `theirs` win the game. */
export function gameWon(mine: i32, theirs: i32): boolean {
  return mine >= 4 && mine - theirs >= 2;
}

/** The call after a point: "Deuce", "Advantage" or "" (the caller names the
 *  side). */
export function call(near: i32, far: i32): string {
  if (near >= 3 && far >= 3) {
    if (near === far) {
      return "Deuce";
    }
    return "Advantage";
  }
  return "";
}

/** Whether `mine` games win the set. */
export function setWon(mine: i32): boolean {
  return mine >= GAMES_TO_WIN;
}

/** The server serves from the deuce court (their right) when the points
 *  played in the game are even. */
export function deuceCourt(near: i32, far: i32): boolean {
  return imod(near + far, 2) === 0;
}
