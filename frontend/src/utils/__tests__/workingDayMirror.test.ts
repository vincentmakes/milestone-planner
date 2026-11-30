/**
 * Mirror of tests/test_working_days.py.
 *
 * The dashboards count working days on the server
 * (app/services/working_days.py), the Staff heatmap, the availability badges
 * and the Gantt tooltip with utils/workingDays.ts. That is only consistent
 * while both answer exactly the same -- so WORKING_DAY_CASES and COUNT_CASES
 * below are copied verbatim, in the same order, from the backend test. If you
 * change one, change both.
 *
 * - WORKING_DAY_CASES: [date, weekendsWorking, holiday, expected] -- whether
 *   the day counts as a working day when it is (holiday) or is not one of the
 *   caller's off days.
 * - COUNT_CASES: [start, end, weekendsWorking, offDays, expected] -- the
 *   working days of [start, end] minus the off days in it.
 * - WEEKDAY_ADD_CASES: [day, n, expected] -- addWeekdays.
 * - WEEKDAYS_BETWEEN_CASES: [from, to, expected] -- weekdaysBetween.
 * - WEEKDAY_SHIFT_CASES: [start, end, k, newStart, newEnd] --
 *   shiftSpanByWeekdays, a bar moved k columns on a timeline whose weekends
 *   are hidden. These three always mean Monday to Friday.
 *
 * 2 March 2026 is a Monday.
 */

import { describe, it, expect } from 'vitest';
import { formatLocalDate } from '../date';
import {
  addWeekdays,
  countWorkingDays,
  isWorkingDay,
  shiftSpanByWeekdays,
  weekdaysBetween,
  workingDaysPerWeek,
} from '../workingDays';

const WORKING_DAY_CASES: [string, boolean, boolean, boolean][] = [
  // Weekends off (the default): Monday to Friday.
  ['2026-03-02', false, false, true], // Monday
  ['2026-03-04', false, false, true], // Wednesday
  ['2026-03-06', false, false, true], // Friday
  ['2026-03-07', false, false, false], // Saturday
  ['2026-03-08', false, false, false], // Sunday
  ['2026-03-04', false, true, false], // a weekday holiday
  ['2026-03-07', false, true, false], // a Saturday holiday: no working day anyway
  // Weekends on: every day.
  ['2026-03-02', true, false, true],
  ['2026-03-06', true, false, true],
  ['2026-03-07', true, false, true],
  ['2026-03-08', true, false, true],
  ['2026-03-04', true, true, false],
  ['2026-03-07', true, true, false], // a Saturday holiday now takes a day
  ['2026-03-08', true, true, false],
  // Month and year ends.
  ['2026-02-28', false, false, false], // Saturday
  ['2026-02-28', true, false, true],
  ['2026-12-31', false, false, true], // Thursday
  ['2027-01-03', false, false, false], // Sunday
  ['2027-01-03', true, false, true],
];

const COUNT_CASES: [string, string, boolean, string[], number][] = [
  // One week, Monday to Sunday.
  ['2026-03-02', '2026-03-08', false, [], 5],
  ['2026-03-02', '2026-03-08', true, [], 7],
  // Friday to Monday: the weekend counts only when on.
  ['2026-03-06', '2026-03-09', false, [], 2],
  ['2026-03-06', '2026-03-09', true, [], 4],
  // Saturday to Sunday alone.
  ['2026-03-07', '2026-03-08', false, [], 0],
  ['2026-03-07', '2026-03-08', true, [], 2],
  // A single day.
  ['2026-03-04', '2026-03-04', false, [], 1],
  ['2026-03-07', '2026-03-07', false, [], 0],
  ['2026-03-07', '2026-03-07', true, [], 1],
  // An empty range.
  ['2026-03-08', '2026-03-02', false, [], 0],
  ['2026-03-08', '2026-03-02', true, [], 0],
  // Off days: a weekday holiday, a Saturday one, one outside the range.
  ['2026-03-02', '2026-03-08', false, ['2026-03-04'], 4],
  ['2026-03-02', '2026-03-08', false, ['2026-03-07'], 5],
  ['2026-03-02', '2026-03-08', true, ['2026-03-07'], 6],
  ['2026-03-02', '2026-03-08', true, ['2026-03-04', '2026-03-07', '2026-03-08'], 4],
  ['2026-03-02', '2026-03-06', false, ['2026-03-01', '2026-03-09'], 5],
  // An off day in the midnight ISO form, on the range's last day.
  ['2026-03-02', '2026-03-06', false, ['2026-03-06T00:00:00.000Z'], 4],
  // All of March 2026: 22 weekdays, 31 days.
  ['2026-03-01', '2026-03-31', false, [], 22],
  ['2026-03-01', '2026-03-31', true, [], 31],
  ['2026-03-01', '2026-03-31', false, ['2026-03-04', '2026-03-11', '2026-03-14'], 20],
  ['2026-03-01', '2026-03-31', true, ['2026-03-04', '2026-03-11', '2026-03-14'], 28],
  // Across a year end.
  ['2026-12-28', '2027-01-03', false, ['2027-01-01'], 4],
  ['2026-12-28', '2027-01-03', true, ['2027-01-01'], 6],
];

const WEEKDAY_ADD_CASES: [string, number, string][] = [
  ['2026-03-02', 0, '2026-03-02'], // Monday stays
  ['2026-03-02', 1, '2026-03-03'],
  ['2026-03-02', 4, '2026-03-06'], // Friday
  ['2026-03-02', 5, '2026-03-09'], // a whole week
  ['2026-03-06', 1, '2026-03-09'], // Friday -> Monday, over the weekend
  ['2026-03-04', 12, '2026-03-20'], // two weeks and two days
  // Backwards.
  ['2026-03-02', -1, '2026-02-27'], // Monday -> the Friday before
  ['2026-03-09', -5, '2026-03-02'],
  ['2026-03-04', -3, '2026-02-27'],
  // A weekend day is the Monday after it.
  ['2026-03-07', 0, '2026-03-09'],
  ['2026-03-08', 0, '2026-03-09'],
  ['2026-03-07', 1, '2026-03-10'],
  ['2026-03-08', -1, '2026-03-06'],
  // The midnight ISO form is its calendar day.
  ['2026-03-06T00:00:00.000Z', 1, '2026-03-09'],
  // Across a year end (1 January 2027 is a Friday).
  ['2026-12-31', 1, '2027-01-01'],
  ['2026-12-31', 2, '2027-01-04'],
  ['2027-01-04', -3, '2026-12-30'],
];

const WEEKDAYS_BETWEEN_CASES: [string, string, number][] = [
  ['2026-03-02', '2026-03-02', 0],
  ['2026-03-02', '2026-03-06', 4],
  ['2026-03-02', '2026-03-09', 5],
  ['2026-03-06', '2026-03-09', 1],
  ['2026-03-09', '2026-03-02', -5],
  ['2026-03-04', '2026-02-27', -3],
  // A weekend day is the Monday after it, on either side.
  ['2026-03-07', '2026-03-09', 0],
  ['2026-03-06', '2026-03-08', 1],
  ['2026-03-07', '2026-03-06', -1],
  ['2026-03-07', '2026-03-15', 5],
  ['2026-12-28', '2027-01-04', 5],
];

const WEEKDAY_SHIFT_CASES: [string, string, number, string, string][] = [
  // Monday to Friday, five columns: every move keeps five.
  ['2026-03-02', '2026-03-06', 1, '2026-03-03', '2026-03-09'],
  ['2026-03-02', '2026-03-06', 2, '2026-03-04', '2026-03-10'],
  ['2026-03-02', '2026-03-06', 5, '2026-03-09', '2026-03-13'],
  ['2026-03-02', '2026-03-06', -1, '2026-02-27', '2026-03-05'],
  ['2026-03-02', '2026-03-06', 0, '2026-03-02', '2026-03-06'],
  // Thursday to Tuesday, across a weekend: four columns.
  ['2026-03-05', '2026-03-10', 1, '2026-03-06', '2026-03-11'],
  ['2026-03-05', '2026-03-10', 2, '2026-03-09', '2026-03-12'],
  ['2026-03-05', '2026-03-10', -3, '2026-03-02', '2026-03-05'],
  // A start or an end on a hidden weekend day: drawn Monday to Wednesday,
  // Monday to Friday.
  ['2026-03-07', '2026-03-11', 1, '2026-03-10', '2026-03-12'],
  ['2026-03-02', '2026-03-07', 1, '2026-03-03', '2026-03-09'],
  ['2026-03-07', '2026-03-11', 0, '2026-03-09', '2026-03-11'],
  // A weekend only, drawn on the Monday after: one day.
  ['2026-03-07', '2026-03-08', 1, '2026-03-10', '2026-03-10'],
  // One day (a milestone).
  ['2026-03-06', '2026-03-06', 1, '2026-03-09', '2026-03-09'],
  ['2026-03-09', '2026-03-09', -1, '2026-03-06', '2026-03-06'],
  // An end before its start counts as one day.
  ['2026-03-04', '2026-03-02', 1, '2026-03-05', '2026-03-05'],
  // Across a year end.
  ['2026-12-28', '2027-01-01', 3, '2026-12-31', '2027-01-06'],
  // Several weeks, moved by several weeks and a day.
  ['2026-03-02', '2026-03-20', 11, '2026-03-17', '2026-04-06'],
];

describe('mirror of app/services/working_days.py', () => {
  it.each(WORKING_DAY_CASES)('%s (weekends %s, holiday %s) is a working day: %s', (day, weekendsWorking, holiday, expected) => {
    const offDays = holiday ? [day] : [];
    expect(countWorkingDays(day, day, { weekendsWorking, offDays })).toBe(Number(expected));
    if (!holiday) expect(isWorkingDay(day, weekendsWorking)).toBe(expected);
  });

  it.each(COUNT_CASES)('%s .. %s (weekends %s, off %j) has %i working days', (start, end, weekendsWorking, offDays, expected) => {
    expect(countWorkingDays(start, end, { weekendsWorking, offDays })).toBe(expected);
  });

  it('holds the whole shared tables', () => {
    expect(WORKING_DAY_CASES).toHaveLength(19);
    expect(COUNT_CASES).toHaveLength(23);
    expect(WEEKDAY_ADD_CASES).toHaveLength(17);
    expect(WEEKDAYS_BETWEEN_CASES).toHaveLength(11);
    expect(WEEKDAY_SHIFT_CASES).toHaveLength(17);
  });

  it.each(WEEKDAY_ADD_CASES)('%s plus %i weekdays is %s', (day, n, expected) => {
    expect(addWeekdays(day, n)).toBe(expected);
  });

  it.each(WEEKDAYS_BETWEEN_CASES)('%s to %s is %i weekdays', (from, to, expected) => {
    expect(weekdaysBetween(from, to)).toBe(expected);
  });

  it.each(WEEKDAY_SHIFT_CASES)('%s .. %s moved %i weekdays is %s .. %s', (start, end, k, newStart, newEnd) => {
    expect(shiftSpanByWeekdays(start, end, k)).toEqual({ start: newStart, end: newEnd });
  });
});

describe('workingDays', () => {
  it('reads the midnight ISO form as its calendar day', () => {
    expect(isWorkingDay('2026-03-07T00:00:00.000Z', false)).toBe(false);
    expect(countWorkingDays('2026-03-02T00:00:00.000Z', '2026-03-08T00:00:00.000Z')).toBe(5);
  });

  it('defaults to weekends off and no off days, and counts an off day once', () => {
    expect(countWorkingDays('2026-03-02', '2026-03-08')).toBe(5);
    expect(countWorkingDays('2026-03-02', '2026-03-08', { offDays: new Set(['2026-03-04']) })).toBe(4);
    expect(countWorkingDays('2026-03-02', '2026-03-08', { offDays: ['2026-03-04', '2026-03-04'] })).toBe(4);
  });

  it('counts nothing for an unreadable range', () => {
    expect(countWorkingDays('', '2026-03-08')).toBe(0);
  });

  it('matches walking the days for every start weekday and length', () => {
    const holidays = ['2026-03-04', '2026-03-07', '2026-03-16', '2026-03-22'];
    for (const weekendsWorking of [false, true]) {
      for (let first = 1; first <= 7; first++) {
        const start = formatLocalDate(new Date(2026, 2, first));
        let walked = 0;
        for (let length = 1; length < 30; length++) {
          const end = formatLocalDate(new Date(2026, 2, first + length - 1));
          if (isWorkingDay(end, weekendsWorking) && !holidays.includes(end)) walked++;
          expect(countWorkingDays(start, end, { weekendsWorking, offDays: holidays })).toBe(walked);
        }
      }
    }
  });

  it('keeps the weekdays a span covers, whatever the start weekday, the length and the move', () => {
    for (let first = 2; first <= 6; first++) {
      // Monday 2 to Friday 6 March
      const start = formatLocalDate(new Date(2026, 2, first));
      for (let length = 1; length < 16; length++) {
        const end = formatLocalDate(new Date(2026, 2, first + length - 1));
        const covered = Math.max(1, countWorkingDays(start, end));
        for (let k = -12; k <= 12; k++) {
          const moved = shiftSpanByWeekdays(start, end, k);
          expect(isWorkingDay(moved.start, false) && isWorkingDay(moved.end, false)).toBe(true);
          expect(countWorkingDays(moved.start, moved.end)).toBe(covered);
          expect(weekdaysBetween(start, moved.start)).toBe(k);
        }
      }
    }
  });

  it('has 5 or 7 working days per week', () => {
    expect(workingDaysPerWeek(false)).toBe(5);
    expect(workingDaysPerWeek(true)).toBe(7);
  });
});
