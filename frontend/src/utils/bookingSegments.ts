/**
 * Unlinked booking segments: the shared date rule (1.17.0).
 *
 * A phase / subphase staff booking is either *linked* (no own dates: it
 * follows its card) or an *unlinked segment* with its own dates inside the
 * card. A person may hold several non-overlapping segments on one card. When
 * the card's dates change, its segments are fitted to the new dates with
 * `fitSegmentsToCard`:
 *
 *   - the card moved with the same duration -> every segment moves with it;
 *   - otherwise each segment is clamped into the card; a segment left fully
 *     outside is placed against the nearest edge, keeping its length (capped
 *     by the card), so it never ends before it starts nor outgrows the card;
 *   - unchanged card dates -> the segments are returned as they are.
 *
 * **A weekday move** (2.7.0, `{ weekdayMove: true }`): the card was dragged
 * on a Gantt whose weekends are hidden, where a move is a shift by whole
 * Monday-to-Friday days and the card keeps its weekdays, not its calendar
 * length (Monday to Friday moved one column is Tuesday to Monday). Every
 * segment is then moved by the same number of weekdays
 * (`shiftSpanByWeekdays`) and clamped into the card. The drag says so
 * explicitly -- `weekday_move` on the card PUT -- because the dates alone
 * cannot tell: Thursday-to-Tuesday moved to Friday-to-Wednesday is both a
 * calendar and a weekday move, and a Friday segment goes to Saturday in one
 * and to Monday in the other.
 *
 * Mirror of app/services/booking_segments.py: the server applies the same
 * rule in the card PUT, the client applies it to its optimistic copy, so the
 * reload after a move shows what the user already sees.
 * tests/test_booking_segments.py and src/utils/__tests__/bookingSegmentsMirror.test.ts
 * carry the same case tables (FIT_CASES, WEEKDAY_FIT_CASES, OVERLAP_CASES)
 * -- change one, change both.
 *
 * Every date goes through the utils/date.ts helpers (local calendar days,
 * never `new Date(str)`); inputs may be `YYYY-MM-DD` or the midnight ISO form
 * the API sends, outputs are `YYYY-MM-DD`.
 */

import { addDaysToDateString, daysBetweenDateStrings, toDateOnly } from './date';
import { addWeekdays, countWorkingDays, isWorkingDay, shiftSpanByWeekdays, weekdaysBetween } from './workingDays';
import type { StaffAssignment } from '@/types';

/** An inclusive range of calendar days. */
export interface DateSpan {
  start: string;
  end: string;
}

const maxDay = (a: string, b: string): string => (a >= b ? a : b);
const minDay = (a: string, b: string): string => (a <= b ? a : b);

/** Inclusive-day overlap: segments sharing at least one day overlap. */
export function segmentsOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return toDateOnly(aStart) <= toDateOnly(bEnd) && toDateOnly(bStart) <= toDateOnly(aEnd);
}

function fitOne(segStart: string, segEnd: string, cardStart: string, cardEnd: string): DateSpan {
  const start = maxDay(segStart, cardStart);
  const end = minDay(segEnd, cardEnd);
  if (start <= end) return { start, end };
  // Fully outside the card: against the nearest edge, original length capped
  // by the card.
  const length = daysBetweenDateStrings(segStart, segEnd) + 1;
  if (segEnd < cardStart) {
    return { start: cardStart, end: minDay(addDaysToDateString(cardStart, length - 1), cardEnd) };
  }
  return { start: maxDay(addDaysToDateString(cardEnd, -(length - 1)), cardStart), end: cardEnd };
}

/** How a card's segments follow it (the server's `weekday_move`). */
export interface FitOptions {
  /**
   * The card was moved by whole weekdays (a drag with the weekends hidden):
   * each segment moves by as many weekdays as the card's start did, keeps the
   * weekdays it covers and is then clamped into the card.
   */
  weekdayMove?: boolean;
}

/** The segments of a card whose dates go from `old*` to `new*`, in input order. */
export function fitSegmentsToCard(
  oldStart: string,
  oldEnd: string,
  newStart: string,
  newEnd: string,
  segments: readonly DateSpan[],
  options: FitOptions = {}
): DateSpan[] {
  const os = toDateOnly(oldStart);
  const oe = toDateOnly(oldEnd);
  const ns = toDateOnly(newStart);
  const ne = toDateOnly(newEnd);
  const days = segments.map((s) => ({ start: toDateOnly(s.start), end: toDateOnly(s.end) }));
  if (os === ns && oe === ne) return days;
  if (options.weekdayMove) {
    const moved = weekdaysBetween(os, ns);
    return days.map((s) => {
      const shifted = shiftSpanByWeekdays(s.start, s.end, moved);
      return fitOne(shifted.start, shifted.end, ns, ne);
    });
  }
  if (ns !== os && daysBetweenDateStrings(ns, ne) === daysBetweenDateStrings(os, oe)) {
    const shift = daysBetweenDateStrings(os, ns);
    return days.map((s) => ({
      start: addDaysToDateString(s.start, shift),
      end: addDaysToDateString(s.end, shift),
    }));
  }
  return days.map((s) => fitOne(s.start, s.end, ns, ne));
}

/** How a dragged segment is kept inside its card. */
export interface ClampOptions {
  /**
   * The timeline hides its weekends: the segment keeps the Monday-to-Friday
   * days it covers (not its calendar length) and stays on the card's weekdays.
   */
  weekdays?: boolean;
}

/**
 * Keep a segment being dragged inside its card: shifted back inside with its
 * duration kept, and shortened to the card only when it is longer than the
 * card. Used by the live drag path and its commit. Client-only: the server
 * refuses a segment outside its card instead of clamping it.
 */
export function clampToCard(start: string, end: string, card: DateSpan, options: ClampOptions = {}): DateSpan {
  const s = toDateOnly(start);
  const e = toDateOnly(end);
  const cs = toDateOnly(card.start);
  const ce = toDateOnly(card.end);
  if (options.weekdays) {
    const covered = Math.max(1, countWorkingDays(s, e));
    if (covered >= countWorkingDays(cs, ce)) return { start: cs, end: ce };
    // The card's first and last weekday (a weekend edge is not drawn)
    const first = addWeekdays(cs, 0);
    const last = isWorkingDay(ce, false) ? ce : addWeekdays(ce, -1);
    if (s < first) return { start: first, end: addWeekdays(first, covered - 1) };
    if (e > last) return { start: addWeekdays(last, -(covered - 1)), end: last };
    return { start: s, end: e };
  }
  const length = daysBetweenDateStrings(s, e);
  if (length >= daysBetweenDateStrings(cs, ce)) return { start: cs, end: ce };
  if (s < cs) return { start: cs, end: addDaysToDateString(cs, length) };
  if (e > ce) return { start: addDaysToDateString(ce, -length), end: ce };
  return { start: s, end: e };
}

/**
 * Whether a card booking has dates of its own (an unlinked segment). Linked
 * rows -- `linked` true, or absent as in rows built before 1.17.0 -- follow
 * their card.
 */
export function isUnlinkedBooking(a: Pick<StaffAssignment, 'linked' | 'start_date' | 'end_date'>): boolean {
  return a.linked === false && Boolean(a.start_date) && Boolean(a.end_date);
}

/**
 * The days a card booking covers: its own dates when unlinked, the card's
 * otherwise. Reading a linked row's dates from its card keeps a local card
 * move (drag, What-If) consistent before any reload.
 */
export function bookingSpan(
  a: Pick<StaffAssignment, 'linked' | 'start_date' | 'end_date'>,
  card: { start_date: string; end_date: string }
): DateSpan {
  if (isUnlinkedBooking(a)) return { start: toDateOnly(a.start_date), end: toDateOnly(a.end_date) };
  return { start: toDateOnly(card.start_date), end: toDateOnly(card.end_date) };
}

/** A card's bookings per person (`staff_id`), each list in row order; people in order of first row. */
export function groupCardBookings(assignments: readonly StaffAssignment[]): Map<number, StaffAssignment[]> {
  const groups = new Map<number, StaffAssignment[]>();
  for (const a of assignments) {
    const list = groups.get(a.staff_id);
    if (list) list.push(a);
    else groups.set(a.staff_id, [a]);
  }
  return groups;
}

/**
 * Apply the card's new dates (already set on `card`) to its bookings, in
 * place: linked rows take the card's dates, unlinked rows are fitted with
 * `fitSegmentsToCard` from `oldStart` / `oldEnd`. Returns the unlinked rows
 * whose dates changed (pending ones included -- the server fits them too, the
 * caller decides what to persist). Nothing changes when the dates did not.
 * `options.weekdayMove` must be what the card PUT sends as `weekday_move`.
 */
export function fitCardBookingRows(
  card: { start_date: string; end_date: string; staffAssignments?: StaffAssignment[] },
  oldStart: string,
  oldEnd: string,
  options: FitOptions = {}
): StaffAssignment[] {
  const newStart = toDateOnly(card.start_date);
  const newEnd = toDateOnly(card.end_date);
  if (toDateOnly(oldStart) === newStart && toDateOnly(oldEnd) === newEnd) return [];
  const rows = card.staffAssignments ?? [];
  const unlinked = rows.filter(isUnlinkedBooking);
  const fitted = fitSegmentsToCard(
    oldStart,
    oldEnd,
    newStart,
    newEnd,
    unlinked.map((a) => ({ start: a.start_date, end: a.end_date })),
    options
  );
  const changed: StaffAssignment[] = [];
  unlinked.forEach((a, i) => {
    const next = fitted[i];
    if (toDateOnly(a.start_date) !== next.start || toDateOnly(a.end_date) !== next.end) changed.push(a);
    a.start_date = next.start;
    a.end_date = next.end;
  });
  for (const a of rows) {
    if (isUnlinkedBooking(a)) continue;
    a.start_date = newStart;
    a.end_date = newEnd;
  }
  return changed;
}
