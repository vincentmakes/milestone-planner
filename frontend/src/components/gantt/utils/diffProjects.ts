/**
 * diffProjects
 *
 * Compares two project trees and produces a list of `PendingUpdate` entries
 * for items whose start_date / end_date differ, and for phases/subphases
 * whose dependency links differ. Used by the undo/redo subsystem to persist
 * only what actually needs to change when restoring a snapshot (a link
 * created after the snapshot is removed on the server too, instead of
 * reappearing on the next refetch).
 *
 * Restoring a drag that moved by whole weekdays (`{ weekdayMove: true }`, the
 * undo entry's marker): a card whose dates go back by an exact weekday
 * translation is sent with `weekday_move`, so the server moves its booking
 * segments (pending ones and open requests included, which undo never
 * re-PUTs) back by weekdays, as the drag moved them, instead of clamping them
 * to a card whose calendar length changed. The marker matters: a dialog edit
 * that happens to be a weekday translation was fitted by calendar days, and
 * its undo must be too.
 */
import type { Project, Phase, Subphase, Dependency } from '@/types';
import type { PendingUpdate } from './autoCalculation';
import { isPendingAssignment } from '@/utils/kanbanCards';
import { isUnlinkedBooking } from '@/utils/bookingSegments';
import { daysBetweenDateStrings, toDateOnly } from '@/utils/date';
import { isWorkingDay, shiftSpanByWeekdays, weekdaysBetween } from '@/utils/workingDays';

export interface DiffOptions {
  /** The change being restored was a drag by whole weekdays (the undo entry's marker). */
  weekdayMove?: boolean;
}

/** Order-sensitive comparison; a missing list equals an empty one. */
function sameDependencies(a: Dependency[] | undefined, b: Dependency[] | undefined): boolean {
  return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
}

/**
 * Card bookings to restore: an unlinked segment whose dates (or linked state)
 * differ from the current row, and a linked row that is unlinked now (a
 * relink). Linked rows otherwise have no dates of their own, and pending rows
 * are requests awaiting approval, never re-PUT by undo. savePendingUpdates
 * sends these after the card updates (whose server-side fit they override).
 */
function diffCardBookings(
  level: 'phase' | 'subphase',
  prev: Phase | Subphase,
  next: Phase | Subphase,
  updates: PendingUpdate[],
): void {
  const oldRows = new Map((prev.staffAssignments ?? []).map((a) => [a.id, a]));
  for (const a of next.staffAssignments ?? []) {
    if (isPendingAssignment(a)) continue;
    const o = oldRows.get(a.id);
    if (!o) continue;
    const base = { type: 'staffAssignment' as const, id: a.id, level, allocation: a.allocation };
    if (isUnlinkedBooking(a)) {
      // Compared and sent as calendar days (the API sends the midnight ISO form)
      const start = toDateOnly(a.start_date);
      const end = toDateOnly(a.end_date);
      if (!isUnlinkedBooking(o) || toDateOnly(o.start_date) !== start || toDateOnly(o.end_date) !== end) {
        updates.push({ ...base, start_date: start, end_date: end });
      }
    } else if (isUnlinkedBooking(o)) {
      updates.push({ ...base, start_date: next.start_date, end_date: next.end_date, relink: true });
    }
  }
}

/**
 * Whether a card's dates go from `prev` to `next` by exactly a non-zero
 * weekday translation that changes its calendar length -- the case where the
 * server's unflagged fit would clamp its segments instead of moving them.
 * Every edge must be a Monday-to-Friday day (a weekend edge is no
 * translation's image), and the shift must give `next` exactly.
 */
function isWeekdayTranslation(prev: Phase | Subphase, next: Phase | Subphase): boolean {
  const ps = toDateOnly(prev.start_date);
  const pe = toDateOnly(prev.end_date);
  const ns = toDateOnly(next.start_date);
  const ne = toDateOnly(next.end_date);
  if (![ps, pe, ns, ne].every((day) => isWorkingDay(day, false))) return false;
  if (daysBetweenDateStrings(ps, pe) === daysBetweenDateStrings(ns, ne)) return false;
  const k = weekdaysBetween(ps, ns);
  if (k === 0) return false;
  const shifted = shiftSpanByWeekdays(ps, pe, k);
  return shifted.start === ns && shifted.end === ne;
}

/** The update for a phase/subphase whose dates and/or links changed, or null. */
function scheduleItemUpdate(
  type: 'phase' | 'subphase',
  prev: Phase | Subphase,
  next: Phase | Subphase,
  options: DiffOptions,
): PendingUpdate | null {
  const datesChanged = prev.start_date !== next.start_date || prev.end_date !== next.end_date;
  const depsChanged = !sameDependencies(prev.dependencies, next.dependencies);
  if (!datesChanged && !depsChanged) return null;
  const weekdayMove = datesChanged && !!options.weekdayMove && isWeekdayTranslation(prev, next);
  return {
    type,
    id: next.id,
    start_date: next.start_date,
    end_date: next.end_date,
    ...(depsChanged ? { dependencies: next.dependencies ?? [] } : {}),
    ...(weekdayMove ? { weekday_move: true } : {}),
  };
}

function diffSubphases(
  oldList: Subphase[],
  newList: Subphase[],
  updates: PendingUpdate[],
  options: DiffOptions,
): void {
  const oldMap = new Map(oldList.map((s) => [s.id, s]));
  for (const next of newList) {
    const prev = oldMap.get(next.id);
    const update = prev ? scheduleItemUpdate('subphase', prev, next, options) : null;
    if (update) updates.push(update);
    if (prev) diffCardBookings('subphase', prev, next, updates);
    if (next.children?.length || prev?.children?.length) {
      diffSubphases(prev?.children ?? [], next.children ?? [], updates, options);
    }
  }
}

function diffPhases(oldList: Phase[], newList: Phase[], updates: PendingUpdate[], options: DiffOptions): void {
  const oldMap = new Map(oldList.map((p) => [p.id, p]));
  for (const next of newList) {
    const prev = oldMap.get(next.id);
    const update = prev ? scheduleItemUpdate('phase', prev, next, options) : null;
    if (update) updates.push(update);
    if (prev) diffCardBookings('phase', prev, next, updates);
    diffSubphases(prev?.children ?? [], next.children ?? [], updates, options);
  }
}

export function diffProjects(
  oldProjects: Project[],
  newProjects: Project[],
  options: DiffOptions = {},
): PendingUpdate[] {
  const updates: PendingUpdate[] = [];
  const oldMap = new Map(oldProjects.map((p) => [p.id, p]));

  for (const next of newProjects) {
    const prev = oldMap.get(next.id);
    if (!prev) continue;

    if (
      (prev.start_date ?? '') !== (next.start_date ?? '') ||
      (prev.end_date ?? '') !== (next.end_date ?? '')
    ) {
      updates.push({
        type: 'project',
        id: next.id,
        start_date: next.start_date ?? '',
        end_date: next.end_date ?? '',
        name: next.name,
        pm_id: next.pm_id,
        customer: next.customer,
        sales_pm: next.sales_pm,
        volume: next.volume,
        confirmed: next.confirmed,
      });
    }

    diffPhases(prev.phases ?? [], next.phases ?? [], updates, options);

    // Project-level rows (card rows are diffed with their card above); a
    // pending row is a request awaiting approval, never re-PUT by undo.
    const oldStaff = new Map((prev.staffAssignments ?? []).map((a) => [a.id, a]));
    for (const a of next.staffAssignments ?? []) {
      if (isPendingAssignment(a)) continue;
      const o = oldStaff.get(a.id);
      if (o && (o.start_date !== a.start_date || o.end_date !== a.end_date)) {
        updates.push({
          type: 'staffAssignment',
          id: a.id,
          level: 'project',
          start_date: a.start_date,
          end_date: a.end_date,
          allocation: a.allocation,
        });
      }
    }

    const oldEquip = new Map((prev.equipmentAssignments ?? []).map((a) => [a.id, a]));
    for (const a of next.equipmentAssignments ?? []) {
      const o = oldEquip.get(a.id);
      if (o && (o.start_date !== a.start_date || o.end_date !== a.end_date)) {
        updates.push({
          type: 'equipmentAssignment',
          id: a.id,
          start_date: a.start_date,
          end_date: a.end_date,
        });
      }
    }
  }

  return updates;
}
