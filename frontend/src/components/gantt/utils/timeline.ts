/**
 * Timeline Generation Utilities
 * Generates cells for the Gantt chart timeline based on view mode
 */

import {
  format,
  addDays,
  addWeeks,
  addMonths,
  startOfWeek,
  startOfMonth,
  endOfMonth,
  getISOWeek,
  isWeekend,
  isSameDay,
  startOfQuarter,
} from 'date-fns';
import type { ViewMode } from '@/types';
import { addDaysToDateString, daysBetweenDateStrings, formatLocalDate } from '@/utils/date';

// =============================================================================
// TYPES
// =============================================================================

export interface TimelineCell {
  date: Date;
  dateStr: string; // ISO format for comparisons
  dateEnd?: Date; // End date for cells that span multiple days (quarter view weeks)
  label: string;
  isToday: boolean;
  isWeekend: boolean;
  isBankHoliday: boolean;
  isCustomHoliday: boolean;
  bankHolidayName?: string;
  /**
   * Day cells: the day is in `companyEventDates`. Span cells (quarter weeks,
   * year months): at least one event overlaps the span.
   */
  isCompanyEvent: boolean;
  /** Name of the first of `companyEvents` */
  companyEventName?: string;
  /** Colour of the first of `companyEvents` */
  companyEventColor?: string | null;
  /**
   * Every company event overlapping the cell's span (a day; a quarter week's
   * Monday–Sunday; a year month's first to last day), in `compareCellEvents`
   * order: whole-site closures, team-limited closures, plain events.
   */
  companyEvents: CellEvent[];
  /** A whole-site closure (one not limited to teams) covers this day; always false on span cells */
  isSiteClosure: boolean;
  dayOfWeek: number;
  isFirstOfWeek: boolean;
  isFirstOfMonth: boolean;
  weekNumber: number;
  monthLabel: string;
  yearLabel: string;
}

/** A company event as a timeline cell carries it */
export interface CellEvent {
  id: number;
  name: string;
  color: string | null;
  /** First day, YYYY-MM-DD */
  start: string;
  /** Last day (inclusive), YYYY-MM-DD — the start for a one-day event */
  end: string;
  /** A site closure (`counts_as_unavailable`), whether limited to teams or not */
  isClosure: boolean;
  /** Teams the event is limited to (flat across its sites; empty = whole sites) */
  teamIds: number[];
}

/** What company events contribute to one day's cell */
interface EventInfo {
  events: CellEvent[];
  name?: string;
  isEvent: boolean;
  color?: string | null;
  /** A covering event is a whole-site closure (not limited to teams) */
  isClosure: boolean;
}

/** Every event overlapping [from, to] (YYYY-MM-DD, inclusive), in cell order */
type SpanEvents = (from: string, to: string) => CellEvent[];

/** 0 whole-site closure, 1 team-limited closure, 2 plain event */
function eventRank(event: CellEvent): number {
  if (!event.isClosure) return 2;
  return event.teamIds.length === 0 ? 0 : 1;
}

/**
 * The order of a cell's events: whole-site closures, then team-limited
 * closures, then plain events; within each, by start, then name, then id.
 * Plain `<` string comparison (not `localeCompare`), so the order — and the
 * strip's lanes built on it — is the same in every locale.
 */
export function compareCellEvents(a: CellEvent, b: CellEvent): number {
  const rank = eventRank(a) - eventRank(b);
  if (rank !== 0) return rank;
  if (a.start !== b.start) return a.start < b.start ? -1 : 1;
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  return a.id - b.id;
}

export interface TimelineHeader {
  label: string;
  span: number;
  isCurrentPeriod: boolean;
}

// =============================================================================
// CONSTANTS
// =============================================================================

// Increased buffer sizes for better zoom-out support
const PERIODS_CONFIG: Record<ViewMode, { before: number; after: number }> = {
  week: { before: 26, after: 52 },     // ~6 months before, ~1 year after (daily cells)
  month: { before: 12, after: 36 },    // 1 year before, 3 years after (daily cells)
  quarter: { before: 8, after: 16 },   // 2 years before, 4 years after (weekly cells)
  year: { before: 3, after: 7 },       // 3 years before, 7 years after (monthly cells)
};

// =============================================================================
// CELL GENERATORS
// =============================================================================

/**
 * Whether the timeline drops its Saturday / Sunday cells: the daily-cell
 * views (week, month) with *Show Weekends* off. One column is then one
 * Monday-to-Friday day, which is what a bar's width counts -- so a drag there
 * moves by weekdays (`useDragAndDrop`).
 */
export function hidesWeekendCells(viewMode: ViewMode, showWeekends: boolean): boolean {
  return !showWeekends && (viewMode === 'week' || viewMode === 'month');
}

/**
 * Generate timeline cells based on view mode.
 *
 * `showWeekends` only affects daily-cell views (week/month). When false,
 * Saturday/Sunday cells are dropped entirely so the timeline grid skips
 * them — `calculateBarPosition` handles the resulting non-contiguous cell
 * array via cell-index based positioning.
 */
export function generateTimelineCells(
  currentDate: Date,
  viewMode: ViewMode,
  bankHolidayDates: Set<string>,
  bankHolidays: Array<{ date: string; end_date?: string | null; name: string; is_custom?: boolean }>,
  companyEventDates: Set<string> = new Set(),
  companyEvents: Array<{ id: number; date: string; end_date?: string | null; name: string; color?: string | null; counts_as_unavailable?: boolean; team_ids?: number[] }> = [],
  showWeekends: boolean = true
): TimelineCell[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Helper to normalize date strings to YYYY-MM-DD (handles ISO strings with time)
  const normalizeDate = (dateStr: string): string => dateStr.substring(0, 10);

  const getHolidayInfo = (date: Date): { name?: string; isCustom: boolean } => {
    const dateStr = format(date, 'yyyy-MM-dd');
    // Find holiday that includes this date (handles multi-day holidays)
    const holiday = bankHolidays.find((h) => {
      const startDate = normalizeDate(h.date);
      const endDate = normalizeDate(h.end_date || h.date);
      return dateStr >= startDate && dateStr <= endDate;
    });
    return {
      name: holiday?.name,
      isCustom: holiday?.is_custom ?? false,
    };
  };
  
  // Normalised and sorted once: filtering keeps the order, so every cell's
  // list is already in `compareCellEvents` order.
  const cellEvents: CellEvent[] = companyEvents
    .map((e) => ({
      id: e.id,
      name: e.name,
      color: e.color ?? null,
      start: normalizeDate(e.date),
      end: normalizeDate(e.end_date || e.date),
      isClosure: !!e.counts_as_unavailable,
      teamIds: e.team_ids ?? [],
    }))
    .sort(compareCellEvents);

  const getSpanEvents: SpanEvents = (from, to) => cellEvents.filter((e) => e.start <= to && e.end >= from);

  const getEventInfo = (date: Date): EventInfo => {
    const dateStr = format(date, 'yyyy-MM-dd');
    // Events that include this date (multi-day events too); a whole-site
    // closure sorts first, so it names and colours the day. A closure limited
    // to teams does not make `isClosure`: the cell is per day for the whole
    // site, so it must not shade it as closed.
    const covering = getSpanEvents(dateStr, dateStr);
    const first = covering[0];
    return {
      events: covering,
      name: first?.name,
      isEvent: companyEventDates.has(dateStr),
      color: first?.color,
      isClosure: covering.some((e) => eventRank(e) === 0),
    };
  };

  let cells: TimelineCell[];
  switch (viewMode) {
    case 'week':
      cells = generateWeekViewCells(currentDate, today, bankHolidayDates, getHolidayInfo, getEventInfo);
      break;
    case 'month':
      cells = generateMonthViewCells(currentDate, today, bankHolidayDates, getHolidayInfo, getEventInfo);
      break;
    case 'quarter':
      cells = generateQuarterViewCells(currentDate, today, bankHolidayDates, getHolidayInfo, getEventInfo, getSpanEvents);
      break;
    case 'year':
      cells = generateYearViewCells(currentDate, getSpanEvents);
      break;
    default:
      return [];
  }

  // Drop weekend cells in daily-cell views when the user has disabled them.
  if (hidesWeekendCells(viewMode, showWeekends)) {
    cells = cells.filter((c) => !c.isWeekend);
  }

  return cells;
}

/**
 * Week view: Shows individual days, spanning ~8 weeks
 */
function generateWeekViewCells(
  currentDate: Date,
  today: Date,
  bankHolidayDates: Set<string>,
  getHolidayInfo: (date: Date) => { name?: string; isCustom: boolean },
  getEventInfo: (date: Date) => EventInfo
): TimelineCell[] {
  const cells: TimelineCell[] = [];
  const { before, after } = PERIODS_CONFIG.week;

  // Start from beginning of current week, minus 'before' weeks
  const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 }); // Monday
  const startDate = addWeeks(weekStart, -before);
  const totalWeeks = before + after + 1;
  const totalDays = totalWeeks * 7;

  for (let i = 0; i < totalDays; i++) {
    const date = addDays(startDate, i);
    cells.push(createCell(date, today, bankHolidayDates, getHolidayInfo, getEventInfo));
  }

  return cells;
}

/**
 * Month view: Shows individual days, spanning ~12 months
 */
function generateMonthViewCells(
  currentDate: Date,
  today: Date,
  bankHolidayDates: Set<string>,
  getHolidayInfo: (date: Date) => { name?: string; isCustom: boolean },
  getEventInfo: (date: Date) => EventInfo
): TimelineCell[] {
  const cells: TimelineCell[] = [];
  const { before, after } = PERIODS_CONFIG.month;

  // Start from beginning of current month, minus 'before' months
  const monthStart = startOfMonth(currentDate);
  const startDate = addMonths(monthStart, -before);
  const endDate = endOfMonth(addMonths(monthStart, after));

  let current = startDate;
  while (current <= endDate) {
    cells.push(createCell(current, today, bankHolidayDates, getHolidayInfo, getEventInfo));
    current = addDays(current, 1);
  }

  return cells;
}

/**
 * Give a span cell (quarter week, year month) the events overlapping its
 * span: `isCompanyEvent` = any, name and colour = the first, never
 * `isSiteClosure`.
 */
function applySpanEvents(cell: TimelineCell, events: CellEvent[]): void {
  cell.companyEvents = events;
  cell.isCompanyEvent = events.length > 0;
  cell.companyEventName = events[0]?.name;
  cell.companyEventColor = events[0]?.color;
  cell.isSiteClosure = false;
}

/**
 * Quarter view: Shows weeks, spanning ~4 quarters.
 *
 * Holidays keep the first-day rule (`isBankHoliday` = the Monday is one), so
 * the strip draws no holiday line on span cells; company events cover the
 * whole week (`companyEvents`).
 */
function generateQuarterViewCells(
  currentDate: Date,
  today: Date,
  bankHolidayDates: Set<string>,
  getHolidayInfo: (date: Date) => { name?: string; isCustom: boolean },
  getEventInfo: (date: Date) => EventInfo,
  getSpanEvents: SpanEvents
): TimelineCell[] {
  const cells: TimelineCell[] = [];
  const { before, after } = PERIODS_CONFIG.quarter;

  // Start from beginning of current quarter, minus 'before' quarters
  const quarterStart = startOfQuarter(currentDate);
  const startDate = addMonths(quarterStart, -before * 3);
  const endDate = addMonths(quarterStart, (after + 1) * 3);

  // Generate weekly cells
  let current = startOfWeek(startDate, { weekStartsOn: 1 });
  while (current < endDate) {
    const weekEnd = addDays(current, 6);
    // For quarter view, isToday should be true if today falls within the week
    const isTodayInWeek = today >= current && today <= weekEnd;
    
    const cell = createCell(current, today, bankHolidayDates, getHolidayInfo, getEventInfo);
    // Add week end date (Sunday) for quarter view
    cell.dateEnd = weekEnd;
    // Override isToday to check if today is within this week
    cell.isToday = isTodayInWeek;
    applySpanEvents(cell, getSpanEvents(cell.dateStr, formatLocalDate(weekEnd)));
    cells.push(cell);
    current = addWeeks(current, 1);
  }

  return cells;
}

/**
 * Year view: Shows months, spanning ~3 years. No holiday information; company
 * events cover the whole month (`companyEvents`).
 */
function generateYearViewCells(currentDate: Date, getSpanEvents: SpanEvents): TimelineCell[] {
  const cells: TimelineCell[] = [];
  const { before, after } = PERIODS_CONFIG.year;

  // Start from January of current year, minus 'before' years
  const yearStart = new Date(currentDate.getFullYear(), 0, 1);
  const startDate = addMonths(yearStart, -before * 12);
  const totalMonths = (before + after + 1) * 12;

  for (let i = 0; i < totalMonths; i++) {
    const date = addMonths(startDate, i);
    // For year view, create cells with month labels
    cells.push(createYearViewCell(date, getSpanEvents));
  }

  return cells;
}

/**
 * Create a single timeline cell for year view (monthly cells)
 */
function createYearViewCell(date: Date, getSpanEvents: SpanEvents): TimelineCell {
  const dateStr = format(date, 'yyyy-MM-dd');
  // The month's last day; no `dateEnd` on year cells (the drag code reads
  // `data-date-end`, which only quarter weeks carry)
  const monthEnd = addDaysToDateString(formatLocalDate(addMonths(date, 1)), -1);
  const dayOfWeek = date.getDay();
  const currentMonth = new Date();
  currentMonth.setHours(0, 0, 0, 0);
  const isCurrentMonth = date.getFullYear() === currentMonth.getFullYear() &&
                         date.getMonth() === currentMonth.getMonth();

  const cell: TimelineCell = {
    date,
    dateStr,
    label: format(date, 'MMM'), // Month abbreviation for year view
    isToday: isCurrentMonth, // Highlight current month
    isWeekend: false, // Not applicable for month-level cells
    isBankHoliday: false, // Not applicable for month-level cells
    isCustomHoliday: false, // Not applicable for month-level cells
    bankHolidayName: undefined,
    isCompanyEvent: false,
    companyEvents: [],
    isSiteClosure: false,
    dayOfWeek,
    isFirstOfWeek: date.getDate() <= 7 && dayOfWeek === 1,
    isFirstOfMonth: true, // Every cell is start of month
    weekNumber: getISOWeek(date), // ISO 8601 (Monday start, week 1 holds Jan 4)
    monthLabel: format(date, 'MMM'),
    yearLabel: format(date, 'yyyy'),
  };
  applySpanEvents(cell, getSpanEvents(dateStr, monthEnd));
  return cell;
}

/**
 * Create a single timeline cell
 */
function createCell(
  date: Date,
  today: Date,
  bankHolidayDates: Set<string>,
  getHolidayInfo: (date: Date) => { name?: string; isCustom: boolean },
  getEventInfo: (date: Date) => EventInfo
): TimelineCell {
  const dateStr = format(date, 'yyyy-MM-dd');
  const dayOfWeek = date.getDay();
  const holidayInfo = getHolidayInfo(date);
  const eventInfo = getEventInfo(date);

  return {
    date,
    dateStr,
    label: format(date, 'd'),
    isToday: isSameDay(date, today),
    isWeekend: isWeekend(date),
    isBankHoliday: bankHolidayDates.has(dateStr),
    isCustomHoliday: holidayInfo.isCustom,
    bankHolidayName: holidayInfo.name,
    isCompanyEvent: eventInfo.isEvent,
    companyEventName: eventInfo.name,
    companyEventColor: eventInfo.color,
    companyEvents: eventInfo.events,
    isSiteClosure: eventInfo.isEvent && eventInfo.isClosure,
    dayOfWeek,
    isFirstOfWeek: dayOfWeek === 1, // Monday
    isFirstOfMonth: date.getDate() === 1,
    weekNumber: getISOWeek(date), // ISO 8601 (Monday start, week 1 holds Jan 4)
    monthLabel: format(date, 'MMM'),
    yearLabel: format(date, 'yyyy'),
  };
}

// =============================================================================
// HEADER GENERATORS
// =============================================================================

/**
 * Generate header rows for the timeline
 */
export function generateTimelineHeaders(
  cells: TimelineCell[],
  viewMode: ViewMode
): { primary: TimelineHeader[]; secondary: TimelineHeader[] } {
  switch (viewMode) {
    case 'week':
      return {
        primary: generateMonthHeaders(cells),
        secondary: generateDayHeaders(cells),
      };
    case 'month':
      return {
        primary: generateMonthHeaders(cells),
        secondary: generateDayHeaders(cells),
      };
    case 'quarter':
      return {
        primary: generateQuarterHeaders(cells),
        secondary: generateWeekHeaders(cells),
      };
    case 'year':
      return {
        primary: generateYearHeaders(cells),
        secondary: generateMonthOnlyHeaders(cells),
      };
    default:
      return { primary: [], secondary: [] };
  }
}

function generateMonthHeaders(cells: TimelineCell[]): TimelineHeader[] {
  const headers: TimelineHeader[] = [];
  let currentMonth = '';
  let currentSpan = 0;
  // Same key shape as monthKey below (yearLabel = 'yyyy', monthLabel = 'MMM')
  const todayKey = format(new Date(), 'yyyy-MMM');

  cells.forEach((cell, index) => {
    const monthKey = `${cell.yearLabel}-${cell.monthLabel}`;
    
    if (monthKey !== currentMonth) {
      if (currentSpan > 0) {
        headers.push({
          label: currentMonth.split('-')[1] + ' ' + currentMonth.split('-')[0],
          span: currentSpan,
          isCurrentPeriod: currentMonth === todayKey,
        });
      }
      currentMonth = monthKey;
      currentSpan = 1;
    } else {
      currentSpan++;
    }

    // Last cell
    if (index === cells.length - 1) {
      headers.push({
        label: currentMonth.split('-')[1] + ' ' + currentMonth.split('-')[0],
        span: currentSpan,
        isCurrentPeriod: currentMonth === todayKey,
      });
    }
  });

  return headers;
}

function generateDayHeaders(cells: TimelineCell[]): TimelineHeader[] {
  return cells.map((cell) => ({
    label: cell.label,
    span: 1,
    isCurrentPeriod: cell.isToday,
  }));
}

function generateQuarterHeaders(cells: TimelineCell[]): TimelineHeader[] {
  const headers: TimelineHeader[] = [];
  let currentQuarter = '';
  let currentSpan = 0;

  cells.forEach((cell, index) => {
    const quarter = Math.floor(cell.date.getMonth() / 3) + 1;
    const quarterKey = `Q${quarter} ${cell.yearLabel}`;

    if (quarterKey !== currentQuarter) {
      if (currentSpan > 0) {
        headers.push({
          label: currentQuarter,
          span: currentSpan,
          isCurrentPeriod: false,
        });
      }
      currentQuarter = quarterKey;
      currentSpan = 1;
    } else {
      currentSpan++;
    }

    if (index === cells.length - 1) {
      headers.push({
        label: currentQuarter,
        span: currentSpan,
        isCurrentPeriod: false,
      });
    }
  });

  return headers;
}

function generateWeekHeaders(cells: TimelineCell[]): TimelineHeader[] {
  return cells.map((cell) => ({
    label: `W${cell.weekNumber}`,
    span: 1,
    isCurrentPeriod: cell.isToday,
  }));
}

function generateYearHeaders(cells: TimelineCell[]): TimelineHeader[] {
  const headers: TimelineHeader[] = [];
  let currentYear = '';
  let currentSpan = 0;
  const thisYear = new Date().getFullYear().toString();

  cells.forEach((cell, index) => {
    if (cell.yearLabel !== currentYear) {
      if (currentSpan > 0) {
        headers.push({
          label: currentYear,
          span: currentSpan,
          isCurrentPeriod: currentYear === thisYear,
        });
      }
      currentYear = cell.yearLabel;
      currentSpan = 1;
    } else {
      currentSpan++;
    }

    if (index === cells.length - 1) {
      headers.push({
        label: currentYear,
        span: currentSpan,
        isCurrentPeriod: currentYear === thisYear,
      });
    }
  });

  return headers;
}

function generateMonthOnlyHeaders(cells: TimelineCell[]): TimelineHeader[] {
  const today = new Date();
  const currentMonthKey = format(today, 'yyyy-MM');

  return cells.map((cell) => ({
    label: cell.monthLabel,
    span: 1,
    isCurrentPeriod: format(cell.date, 'yyyy-MM') === currentMonthKey,
  }));
}

// =============================================================================
// POSITIONING UTILITIES
// =============================================================================

/**
 * Calculate the pixel position and width for a bar on the timeline
 * Uses proportional date-to-pixel calculation like vanilla JS
 */
export function calculateBarPosition(
  startDate: string,
  endDate: string,
  cells: TimelineCell[],
  cellWidth: number,
  viewMode?: ViewMode
): { left: number; width: number } | null {
  if (!cells.length || !startDate || !endDate) return null;

  // Parse dates - handle both "YYYY-MM-DD" and full ISO timestamps
  // Extract just the date part if it's a full timestamp
  const startDateStr = String(startDate).split('T')[0];
  const endDateStr = String(endDate).split('T')[0];

  const sd = new Date(startDateStr + 'T00:00:00');
  const ed = new Date(endDateStr + 'T23:59:59.999'); // End of the end day

  // Check for invalid dates
  if (isNaN(sd.getTime()) || isNaN(ed.getTime())) {
    return null;
  }

  // Daily-cell views (week/month) use cell-index based positioning so the
  // grid stays aligned even when weekend cells are filtered out, leaving
  // non-contiguous dates in the cells array.
  if (viewMode === 'week' || viewMode === 'month') {
    const firstCell = new Date(cells[0].date);
    firstCell.setHours(0, 0, 0, 0);
    const lastCell = new Date(cells[cells.length - 1].date);
    lastCell.setHours(23, 59, 59, 999);

    if (ed < firstCell || sd > lastCell) return null;

    // First cell whose date >= sd (or 0 if bar starts before timeline).
    let startIdx = -1;
    for (let i = 0; i < cells.length; i++) {
      const cd = new Date(cells[i].date);
      cd.setHours(0, 0, 0, 0);
      if (cd >= sd) { startIdx = i; break; }
    }
    if (startIdx === -1) startIdx = cells.length - 1;
    if (sd < firstCell) startIdx = 0;

    // Last cell whose date <= ed (or last index if bar ends after timeline).
    let endIdx = -1;
    for (let i = cells.length - 1; i >= 0; i--) {
      const cd = new Date(cells[i].date);
      cd.setHours(0, 0, 0, 0);
      if (cd <= ed) { endIdx = i; break; }
    }
    if (endIdx === -1) endIdx = 0;

    if (endIdx < startIdx) endIdx = startIdx;

    const left = startIdx * cellWidth;
    const width = Math.max(cellWidth, (endIdx - startIdx + 1) * cellWidth);
    return { left, width };
  }

  // Get first cell date, normalize to start of day
  const fcd = new Date(cells[0].date);
  fcd.setHours(0, 0, 0, 0);
  
  // Get last cell end date based on view mode
  let lcd: Date;
  const lastCell = cells[cells.length - 1];
  
  if (viewMode === 'quarter' && lastCell.dateEnd) {
    // Quarter view uses weekly cells - use the week's end date
    lcd = new Date(lastCell.dateEnd);
    lcd.setHours(23, 59, 59, 999);
  } else if (viewMode === 'year') {
    // Year view: each cell is a month, so end at last day of month
    lcd = new Date(lastCell.date);
    lcd = new Date(lcd.getFullYear(), lcd.getMonth() + 1, 0, 23, 59, 59, 999);
  } else {
    // Week/Month view: each cell is a day
    lcd = new Date(lastCell.date);
    lcd.setHours(23, 59, 59, 999);
  }
  
  // Check if bar is completely outside visible range
  if (ed < fcd || sd > lcd) return null;
  
  // Calculate total time span in milliseconds
  const totalMs = lcd.getTime() - fcd.getTime();
  const tw = cells.length * cellWidth; // total width in pixels
  
  // Calculate bar start position - clamp to start of timeline
  const barStartMs = Math.max(fcd.getTime(), sd.getTime());
  const left = ((barStartMs - fcd.getTime()) / totalMs) * tw;
  
  // Calculate bar end position - clamp to end of timeline
  const barEndMs = Math.min(lcd.getTime(), ed.getTime());
  const right = ((barEndMs - fcd.getTime()) / totalMs) * tw;
  
  // Calculate width - ensure minimum width for visibility
  const width = Math.max(20, right - left);
  
  return { left, width };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The `days`-day date range whose bar, drawn with `calculateBarPosition`, is
 * centred on pixel `x` — used to preview and create a resource drop.
 *
 * Daily-cell views (week/month) count cells, as before. Quarter (week cells)
 * and year (month cells) views invert the proportional time scale of
 * `calculateBarPosition`, so "5 days" stays 5 calendar days at any zoom
 * instead of 5 weeks or 5 months.
 */
export function centredDayRangeAtX(
  x: number,
  cells: TimelineCell[],
  cellWidth: number,
  viewMode: ViewMode,
  days: number
): { start_date: string; end_date: string } | null {
  if (!cells.length || cellWidth <= 0 || days < 1) return null;

  let start: string;
  if (viewMode === 'week' || viewMode === 'month') {
    const idx = Math.floor(x / cellWidth - days / 2);
    start = cells[Math.max(0, Math.min(idx, cells.length - 1))].dateStr;
  } else {
    const first = new Date(cells[0].date);
    first.setHours(0, 0, 0, 0);
    const last = cells[cells.length - 1];
    const end =
      viewMode === 'quarter' && last.dateEnd
        ? new Date(last.dateEnd)
        : new Date(last.date.getFullYear(), last.date.getMonth() + 1, 0);
    end.setHours(23, 59, 59, 999);

    const totalWidth = cells.length * cellWidth;
    const clampedX = Math.max(0, Math.min(x, totalWidth));
    const pointer = new Date(first.getTime() + (clampedX / totalWidth) * (end.getTime() - first.getTime()));
    const pointerDay = format(pointer, 'yyyy-MM-dd');
    const midnight = new Date(pointer.getFullYear(), pointer.getMonth(), pointer.getDate());
    const fraction = (pointer.getTime() - midnight.getTime()) / DAY_MS;
    // Nearest whole-day start of a bar centred on the pointer
    start = addDaysToDateString(pointerDay, Math.round(fraction - days / 2));
  }
  return { start_date: start, end_date: addDaysToDateString(start, days - 1) };
}

/**
 * Find the cell index for a given date
 */
export function findCellIndex(date: Date, cells: TimelineCell[]): number {
  const dateStr = format(date, 'yyyy-MM-dd');
  return cells.findIndex((cell) => cell.dateStr === dateStr);
}

/**
 * Where "today" sits in `cells`: the index of the cell flagged `isToday`, or,
 * when there is none, the first cell after today. Week and month views drop
 * weekend cells while weekends are hidden, so on a Saturday or Sunday no cell
 * is today's — the Today button and the today line then use the following
 * Monday. `exact` tells the two apart. Null when today is outside the timeline.
 */
export function findTodayCell(cells: TimelineCell[]): { index: number; exact: boolean } | null {
  const exact = cells.findIndex((cell) => cell.isToday);
  if (exact !== -1) return { index: exact, exact: true };
  if (cells.length === 0) return null;
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  if (cells[0].dateStr > todayStr) return null;
  const next = cells.findIndex((cell) => cell.dateStr > todayStr);
  return next === -1 ? null : { index: next, exact: false };
}

/**
 * Calculate today line position
 */
export function calculateTodayPosition(
  cells: TimelineCell[],
  cellWidth: number
): number | null {
  const today = findTodayCell(cells);
  if (!today) return null;
  // Today's own cell: through its centre. A hidden weekend day: the boundary
  // just before the next working day.
  return today.exact ? today.index * cellWidth + cellWidth / 2 : today.index * cellWidth;
}

/**
 * scrollLeft that centres the cell holding (or following) today in a viewport
 * of `containerWidth`, or null when today is outside the timeline.
 */
export function calculateTodayCenterScrollLeft(
  cells: TimelineCell[],
  cellWidth: number,
  containerWidth: number
): number | null {
  const today = findTodayCell(cells);
  if (!today) return null;
  return Math.max(0, today.index * cellWidth - containerWidth / 2 + cellWidth / 2);
}

/**
 * scrollLeft that centres today in a viewport of `containerWidth`, or null when
 * today is outside the timeline. Timelines open here: they start months before
 * the current date, so scrollLeft 0 shows the past.
 */
export function calculateTodayScrollLeft(
  cells: TimelineCell[],
  cellWidth: number,
  containerWidth: number
): number | null {
  const todayPosition = calculateTodayPosition(cells, cellWidth);
  if (todayPosition === null) return null;
  return Math.max(0, todayPosition - containerWidth / 2);
}

/**
 * The date (YYYY-MM-DD) of the cell at a timeline's left edge for `scrollLeft`,
 * or null without cells. Paired with `scrollLeftForDate`: a timeline keeps its
 * place across cell sets by this date, never by its pixel offset — the same
 * pixel is another date once weekends are hidden or the view mode changes.
 */
export function leftEdgeDate(cells: TimelineCell[], cellWidth: number, scrollLeft: number): string | null {
  if (cells.length === 0) return null;
  const index = Math.min(Math.max(Math.floor(scrollLeft / cellWidth), 0), cells.length - 1);
  return cells[index].dateStr;
}

/**
 * Index of the cell holding `date` (YYYY-MM-DD). A span cell (a quarter week,
 * a year month) holds every day up to the next cell; a day cell holds only its
 * own day, so a day with no cell (a hidden weekend day) falls to the next one,
 * as in `findTodayCell`. Before the first cell: 0; after the last: the last.
 */
function cellIndexForDate(cells: TimelineCell[], date: string): number {
  const next = cells.findIndex((cell) => cell.dateStr >= date);
  if (next === -1) return cells.length - 1;
  if (next === 0 || cells[next].dateStr === date) return next;
  const previous = cells[next - 1];
  const previousIsSpan =
    previous.dateEnd !== undefined || daysBetweenDateStrings(previous.dateStr, cells[next].dateStr) >= 7;
  return previousIsSpan ? next - 1 : next;
}

/** scrollLeft that puts the cell holding `date` at the left edge (0 without cells). */
export function scrollLeftForDate(cells: TimelineCell[], cellWidth: number, date: string): number {
  if (cells.length === 0) return 0;
  return cellIndexForDate(cells, date) * cellWidth;
}

/**
 * Where a timeline opens: on `anchorDate` at the left edge when this session
 * left one (a view switch and back), otherwise centred on today. Computed from
 * the cells it is given only — never from a stored pixel offset.
 */
export function openingScrollLeft(
  cells: TimelineCell[],
  cellWidth: number,
  containerWidth: number,
  anchorDate: string | null
): number {
  if (anchorDate) return scrollLeftForDate(cells, cellWidth, anchorDate);
  return calculateTodayScrollLeft(cells, cellWidth, containerWidth) ?? 0;
}

/**
 * Generate complete timeline data (cells + headers + dimensions)
 * Convenience function that combines generateTimelineCells and generateTimelineHeaders
 */
export function generateTimelineData(
  currentDate: Date,
  viewMode: ViewMode,
  cellWidth: number,
  bankHolidayDates: Set<string>,
  bankHolidays: Array<{ date: string; name: string }>
): {
  cells: TimelineCell[];
  headers: { primary: TimelineHeader[]; secondary: TimelineHeader[] };
  totalWidth: number;
} {
  const cells = generateTimelineCells(
    currentDate,
    viewMode,
    bankHolidayDates,
    bankHolidays
  );
  
  const headers = generateTimelineHeaders(cells, viewMode);
  const totalWidth = cells.length * cellWidth;
  
  return { cells, headers, totalWidth };
}
