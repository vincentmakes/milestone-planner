/**
 * The working-day rule (2.5.0), client side.
 *
 * A day is a **working day** when it falls Monday to Friday or, with the
 * instance setting `weekend_working_days` on (Settings → General → *Weekends
 * are working days*, off by default; read it with `selectWeekendsWorking`),
 * on any day of the week. Bank holidays, closures and absences are the
 * caller's off days, taken away on top.
 *
 * Used by the Staff heatmap (`calculateWorkloadCells`), the availability
 * badges (`StaffView`, `ResourceCard`), the Gantt's Shift-hover work days
 * and its weekend absence markers. Mirror of `app/services/working_days.py`
 * (`is_working_day` / `count_working_days`, which the dashboards count
 * with): both sides share `WORKING_DAY_CASES` and `COUNT_CASES`
 * (`tests/test_working_days.py` ↔ `utils/__tests__/workingDayMirror.test.ts`)
 * — change one, change both.
 *
 * **Weekday arithmetic** (2.7.0) is a second, separate rule: `addWeekdays`,
 * `weekdaysBetween` and `shiftSpanByWeekdays` always mean Monday to Friday
 * and take no `weekendsWorking` flag. They describe the columns of a Gantt
 * whose weekends are hidden (*Show Weekends* off): moving a bar there is a
 * shift by whole weekdays (`useDragAndDrop`) -- unless weekends are working
 * days, where the drag keeps the calendar move (the calendar length is then
 * the working days, and nothing booked on a weekend is dropped) -- and the card PUT's
 * `weekday_move` flag has the server move the card's booking segments the
 * same way. Mirror of `add_weekdays` / `weekdays_between` /
 * `shift_span_by_weekdays`, with the shared `WEEKDAY_ADD_CASES`,
 * `WEEKDAYS_BETWEEN_CASES` and `WEEKDAY_SHIFT_CASES`.
 *
 * Dates are model date strings (`YYYY-MM-DD`, or the midnight ISO form),
 * read through `parseLocalDate` — never `new Date(str)`.
 */

import { parseLocalDate, toDateOnly } from './date';

const MS_PER_DAY = 86400000;

/**
 * The calendar day number of a model date (days since 1970-01-01), from its
 * year / month / day in UTC: never from elapsed local milliseconds, which are
 * one day short in a time zone that skipped a calendar day since 1970
 * (`Pacific/Apia` skipped 2011-12-30), however they are rounded.
 */
function dayNumber(dateStr: string): number {
  const d = parseLocalDate(dateStr);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / MS_PER_DAY;
}

/** The `YYYY-MM-DD` of a calendar day number (the inverse of `dayNumber`). */
function dateOfDayNumber(n: number): string {
  const d = new Date(n * MS_PER_DAY);
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${d.getUTCFullYear()}-${month}-${day}`;
}

/**
 * Working days in a calendar week, by the setting (the backend's
 * `WORKING_DAYS_PER_WEEK[weekends_working]`, the dashboards' weeks divisor).
 */
export function workingDaysPerWeek(weekendsWorking: boolean): 5 | 7 {
  return weekendsWorking ? 7 : 5;
}

/** Whether `dateStr` is a working day: Monday to Friday, or any day with weekends on. */
export function isWorkingDay(dateStr: string, weekendsWorking: boolean): boolean {
  if (weekendsWorking) return true;
  const day = parseLocalDate(dateStr).getDay();
  return day !== 0 && day !== 6;
}

export interface CountWorkingDaysOptions {
  /** Saturdays and Sundays count (the setting); default off */
  weekendsWorking?: boolean;
  /** `YYYY-MM-DD` off days (holidays, …); one that is no working day takes nothing away */
  offDays?: Iterable<string>;
}

/**
 * The working days of `[start, end]` (0 when `end` is before `start`) minus
 * the off days in it, counted arithmetically, never by walking the range.
 */
export function countWorkingDays(
  start: string,
  end: string,
  { weekendsWorking = false, offDays = [] }: CountWorkingDaysOptions = {}
): number {
  const first = toDateOnly(start);
  const last = toDateOnly(end);
  // Calendar days (day numbers), not elapsed time: see `dayNumber`
  const days = dayNumber(last) - dayNumber(first) + 1;
  if (!(days > 0)) return 0;
  let total: number;
  if (weekendsWorking) {
    total = days;
  } else {
    const weeks = Math.floor(days / 7);
    // Monday = 0 … Sunday = 6, like Python's `date.weekday()`.
    const firstWeekday = (parseLocalDate(first).getDay() + 6) % 7;
    total = weeks * 5;
    for (let i = 0; i < days % 7; i++) {
      if ((firstWeekday + i) % 7 < 5) total++;
    }
  }
  let inside = 0;
  // Compared as calendar days: a midnight-ISO off day is its date
  for (const day of new Set(Array.from(offDays, toDateOnly))) {
    if (day >= first && day <= last && isWorkingDay(day, weekendsWorking)) inside++;
  }
  return total - inside;
}

/** 1970-01-05, a Monday: day 0 of the weekday sequence below. */
const WEEKDAY_EPOCH = 4;
/** Monday to Friday, the columns of a timeline whose weekends are hidden. */
const WEEKDAYS_PER_WEEK = 5;

/**
 * The position of `dateStr` in the unbroken sequence of Monday-to-Friday days
 * (a Saturday or Sunday counts as the Monday after it, where a hidden weekend
 * day is drawn).
 */
function weekdayIndex(dateStr: string): number {
  const days = dayNumber(dateStr) - WEEKDAY_EPOCH;
  const week = Math.floor(days / 7);
  const weekday = days - week * 7;
  if (weekday >= WEEKDAYS_PER_WEEK) return (week + 1) * WEEKDAYS_PER_WEEK;
  return week * WEEKDAYS_PER_WEEK + weekday;
}

/**
 * The Monday-to-Friday day `n` weekdays after `dateStr` (before it for a
 * negative `n`). A weekend day is first taken as the Monday after it, so
 * `addWeekdays(saturday, 0)` is that Monday.
 */
export function addWeekdays(dateStr: string, n: number): string {
  const index = weekdayIndex(dateStr) + n;
  const week = Math.floor(index / WEEKDAYS_PER_WEEK);
  return dateOfDayNumber(WEEKDAY_EPOCH + week * 7 + (index - week * WEEKDAYS_PER_WEEK));
}

/**
 * The signed number of weekdays from `from` to `to`, each weekend day taken
 * as the Monday after it: `addWeekdays(from, weekdaysBetween(from, to))` is
 * `to` (or its Monday).
 */
export function weekdaysBetween(from: string, to: string): number {
  return weekdayIndex(to) - weekdayIndex(from);
}

/**
 * `[start, end]` moved by `k` weekdays, keeping the number of Monday-to-Friday
 * days it covers: what dragging a bar `k` columns does on a timeline whose
 * weekends are hidden. The start goes to its weekday (a weekend start is drawn
 * from the Monday after) plus `k`; the end follows so the span covers as many
 * weekdays as before. A span without any weekday (a weekend only, or an end
 * before its start) counts as one day.
 */
export function shiftSpanByWeekdays(start: string, end: string, k: number): { start: string; end: string } {
  const covered = Math.max(1, countWorkingDays(start, end));
  const newStart = addWeekdays(start, k);
  return { start: newStart, end: addWeekdays(newStart, covered - 1) };
}
