/**
 * Weekday arithmetic in a time zone that skipped a calendar day.
 *
 * `Pacific/Apia` went from 29 to 31 December 2011. Counting days as elapsed
 * local-midnight milliseconds from 1970 is then one day short for every later
 * date, so `addWeekdays('2026-03-03', 1)` came out a day early. The helpers
 * now count calendar day numbers. The file is pinned to that zone so the
 * regression shows up anywhere.
 */
// No @types/node in the app tsconfig; vitest runs on Node, where this exists.
declare const process: { env: Record<string, string | undefined> };
const ORIGINAL_TZ = process.env.TZ;
process.env.TZ = 'Pacific/Apia';

import { describe, it, expect, afterAll } from 'vitest';
import { addWeekdays, countWorkingDays, shiftSpanByWeekdays, weekdaysBetween } from '../workingDays';
import { fitSegmentsToCard } from '../bookingSegments';

afterAll(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

describe('weekday arithmetic in Pacific/Apia (2011-12-30 skipped)', () => {
  it('really runs in a zone that skipped a day', () => {
    // 29 Dec 2011 local midnight to 31 Dec local midnight is one elapsed day
    const elapsed = new Date(2011, 11, 31).getTime() - new Date(2011, 11, 29).getTime();
    expect(Math.round(elapsed / 86400000)).toBe(1);
  });

  it('adds weekdays on calendar days', () => {
    expect(addWeekdays('2026-03-03', 1)).toBe('2026-03-04');
    expect(addWeekdays('2026-03-06', 1)).toBe('2026-03-09');
    expect(addWeekdays('2026-03-09', -1)).toBe('2026-03-06');
    expect(addWeekdays('2026-03-07', 0)).toBe('2026-03-09');
    expect(addWeekdays('2026-03-03T00:00:00.000Z', 1)).toBe('2026-03-04');
  });

  it('counts weekdays between calendar days', () => {
    expect(weekdaysBetween('2026-03-02', '2026-03-03')).toBe(1);
    expect(weekdaysBetween('2026-03-06', '2026-03-09')).toBe(1);
    expect(weekdaysBetween('2026-03-09', '2026-03-02')).toBe(-5);
  });

  it('shifts a span by weekdays, keeping its weekdays', () => {
    expect(shiftSpanByWeekdays('2026-03-02', '2026-03-06', 1)).toEqual({ start: '2026-03-03', end: '2026-03-09' });
    expect(shiftSpanByWeekdays('2026-03-05', '2026-03-10', 2)).toEqual({ start: '2026-03-09', end: '2026-03-12' });
  });

  it('moves a booking segment by weekdays with its card', () => {
    expect(
      fitSegmentsToCard('2026-03-02', '2026-03-06', '2026-03-03', '2026-03-09', [{ start: '2026-03-05', end: '2026-03-06' }], {
        weekdayMove: true,
      })
    ).toEqual([{ start: '2026-03-06', end: '2026-03-09' }]);
  });

  it('counts the working days of a span across the skipped day as calendar days', () => {
    // Mon 26 Dec 2011 to Fri 6 Jan 2012: two full weeks of weekdays
    expect(countWorkingDays('2011-12-26', '2012-01-06')).toBe(10);
    expect(countWorkingDays('2011-12-26', '2012-01-06', { weekendsWorking: true })).toBe(12);
  });
});
