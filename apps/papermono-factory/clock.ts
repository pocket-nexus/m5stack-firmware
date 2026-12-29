// Date arithmetic and the words of the dateline. Pure module.
import { f64, floor, idiv, imod, type i32 } from "@pocketjs/framework/solid/std";

const WEEKDAYS: string[] = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS: string[] = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const PHASES: string[] = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"];

export function weekdayName(weekday: i32): string {
  return WEEKDAYS[imod(weekday, 7)];
}

export function monthName(month: i32): string {
  return MONTHS[imod(month - 1, 12)];
}

export function phaseName(phase: i32): string {
  return PHASES[imod(phase, 8)];
}

export function two(value: i32): string {
  return value < 10 ? `0${value}` : `${value}`;
}

/** Days since 1970-01-01 (proleptic Gregorian calendar). */
export function days(year: i32, month: i32, day: i32): i32 {
  const y = month <= 2 ? year - 1 : year;
  const era = idiv(y, 400);
  const yoe = y - era * 400;
  const mp = imod(month + 9, 12);
  const doy = idiv(153 * mp + 2, 5) + day - 1;
  return era * 146097 + yoe * 365 + idiv(yoe, 4) - idiv(yoe, 100) + doy - 719468;
}

export function dayOfYear(year: i32, month: i32, day: i32): i32 {
  return days(year, month, day) - days(year, 1, 1) + 1;
}

/** 0 is Sunday; 1970-01-01 was a Thursday. */
export function weekdayOf(year: i32, month: i32, day: i32): i32 {
  return imod(days(year, month, day) + 4, 7);
}

export function monthDays(year: i32, month: i32): i32 {
  return month === 12 ? 31 : days(year, month + 1, 1) - days(year, month, 1);
}

/** Age of the moon in synodic months, 0..1: 0 is new, 0.5 full. Counted with
 * the mean month of 29.530588 days from the new moon of 2000-01-06 18:14 UTC,
 * so it is up to about 14 hours off. */
export function moonAge(year: i32, month: i32, day: i32, hour: i32): f64 {
  const since: f64 = f64(days(year, month, day) - days(2000, 1, 6)) + (f64(hour) - 18.23) / 24.0;
  const months: f64 = since / 29.530588;
  return months - f64(floor(months));
}

/** The nearest of the eight phases. */
export function moonPhase(year: i32, month: i32, day: i32, hour: i32): i32 {
  return imod(floor(moonAge(year, month, day, hour) * 8.0 + 0.5), 8);
}

/** Minutes and seconds, "4:07". */
export function minutes(seconds: i32): string {
  return `${idiv(seconds, 60)}:${two(imod(seconds, 60))}`;
}
