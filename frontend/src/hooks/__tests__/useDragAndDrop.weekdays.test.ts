/**
 * Dragging on a Gantt whose weekends are hidden (week / month zoom, *Show
 * Weekends* off): one column is one Monday-to-Friday day, so a move shifts
 * the bar -- and everything moved with it -- by whole weekdays and the bar
 * keeps the weekdays it covers.
 *
 * The regression: the drop set `end = start + calendar length`, so
 * Monday-to-Friday dragged one column became Tuesday-to-Saturday, four
 * columns wide. With `weekday_move` on the card PUT the server moves the
 * card's unlinked booking segments the same way.
 *
 * 2 March 2026 is a Monday. Pinned to America/New_York: the dates straddle
 * the 8 March DST change, west of UTC.
 */
// No @types/node in the app tsconfig; vitest runs on Node, where this exists.
declare const process: { env: Record<string, string | undefined> };
const ORIGINAL_TZ = process.env.TZ;
process.env.TZ = 'America/New_York';

import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';
import { renderHook, act, waitFor, cleanup } from '@testing-library/react';
import type React from 'react';

vi.mock('@/api/endpoints/projects', () => ({
  updatePhase: vi.fn(async () => ({})),
  updateSubphase: vi.fn(async () => ({})),
  updateProject: vi.fn(async () => ({})),
  updateStaffAssignment: vi.fn(async () => ({})),
  updateEquipmentAssignment: vi.fn(async () => ({})),
  loadAllProjects: vi.fn(async () => []),
}));

import { droppedSpan, useDragAndDrop } from '../useDragAndDrop';
import { useUndoRedo } from '../useUndoRedo';
import { resetAllStores, useAppStore, useUIStore, useViewStore } from '@/stores';
import {
  updatePhase,
  updateSubphase,
  updateProject,
  updateStaffAssignment,
  updateEquipmentAssignment,
} from '@/api/endpoints/projects';
import { makePhase, makeProject, makeSubphase, makeUser } from '@/test/factories';
import { addDaysToDateString } from '@/utils/date';
import { isWorkingDay } from '@/utils/workingDays';
import type { Project } from '@/types';
import { stubConfirm } from '@/test/confirmDialog';

afterAll(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

const CELL = 30;
/** Monday 23 February 2026: the first header cell. */
const FIRST_CELL = '2026-02-23';

/** The weekday-only header cells, six weeks from 23 February (30 cells). */
function weekdayCells(): string[] {
  const days: string[] = [];
  for (let i = 0; i < 42; i++) {
    const day = addDaysToDateString(FIRST_CELL, i);
    if (isWorkingDay(day, false)) days.push(day);
  }
  return days;
}

function renderWeekdayCells() {
  const header = document.createElement('div');
  for (const day of weekdayCells()) {
    const cell = document.createElement('div');
    cell.setAttribute('data-date', day);
    header.appendChild(cell);
  }
  document.body.appendChild(header);
}

/** The left pixel of the column a day is drawn in (a weekend day: the Monday after). */
const leftOf = (day: string) => weekdayCells().findIndex((cell) => cell >= day) * CELL;

function buildProject(): Project {
  return makeProject({
    id: 1,
    pm_id: 7,
    start_date: '2026-03-02',
    end_date: '2026-03-20',
    phases: [
      makePhase({
        id: 10,
        name: 'Design',
        start_date: '2026-03-02', // Monday
        end_date: '2026-03-06', // Friday: five columns
        children: [
          makeSubphase({
            id: 20,
            start_date: '2026-03-02',
            end_date: '2026-03-04',
            children: [makeSubphase({ id: 21, start_date: '2026-03-03', end_date: '2026-03-04' })],
            staffAssignments: [
              { id: 72, staff_id: 4, allocation: 20, start_date: '2026-03-04', end_date: '2026-03-04', linked: false },
            ],
          }),
        ],
        staffAssignments: [
          { id: 70, staff_id: 4, allocation: 50, start_date: '2026-03-05', end_date: '2026-03-06', linked: false },
          { id: 71, staff_id: 5, allocation: 30, start_date: '2026-03-02', end_date: '2026-03-06', linked: true },
        ],
      }),
      makePhase({
        id: 11,
        name: 'Build',
        start_date: '2026-03-05', // Thursday
        end_date: '2026-03-10', // Tuesday: four columns across a weekend
      }),
      makePhase({ id: 12, name: 'Gate', start_date: '2026-03-06', end_date: '2026-03-06', is_milestone: true }),
      makePhase({
        id: 13,
        name: 'Weekend start',
        start_date: '2026-03-07', // Saturday: drawn from Monday 9
        end_date: '2026-03-11', // Wednesday: three columns
      }),
      makePhase({
        id: 14,
        name: 'Trial',
        start_date: '2026-03-02',
        end_date: '2026-03-09', // Monday to Monday
        staffAssignments: [
          { id: 80, staff_id: 4, allocation: 50, start_date: '2026-03-02', end_date: '2026-03-03', linked: false },
        ],
      }),
    ],
    staffAssignments: [{ id: 50, staff_id: 4, allocation: 40, start_date: '2026-03-02', end_date: '2026-03-06' }],
    equipmentAssignments: [{ id: 60, equipment_id: 1, start_date: '2026-03-05', end_date: '2026-03-09' }],
  });
}

function makeBar(dataset: Record<string, string>, leftPx: number): HTMLElement {
  const row = document.createElement('div');
  row.className = 'timeline-row';
  const bar = document.createElement('div');
  Object.assign(bar.dataset, dataset);
  bar.style.left = `${leftPx}px`;
  row.appendChild(bar);
  document.body.appendChild(row);
  return bar;
}

function mouseDown(el: HTMLElement, clientX: number): React.MouseEvent {
  return {
    clientX,
    target: el,
    currentTarget: el,
    preventDefault: () => {},
    stopPropagation: () => {},
  } as unknown as React.MouseEvent;
}

const move = (clientX: number) =>
  act(() => {
    document.dispatchEvent(new MouseEvent('mousemove', { clientX }));
  });
const up = () => document.dispatchEvent(new MouseEvent('mouseup'));
const columns = (n: number) => n * CELL;
const phaseOf = (id: number) => useAppStore.getState().projects[0].phases.find((p) => p.id === id)!;
const settled = () => waitFor(() => expect(useUIStore.getState().isDragging).toBe(false));

/** Drag phase `id` (drawn from `start`) by `n` columns and drop it. */
function dragPhase(id: number, start: string, end: string, n: number, isMilestone = false) {
  const bar = makeBar({ phaseId: String(id) }, leftOf(start));
  const { result } = renderHook(() => useDragAndDrop());
  act(() => result.current.startPhaseDrag(mouseDown(bar, 0), id, 1, start, end, isMilestone, bar));
  move(columns(n));
  up();
  return bar;
}

beforeEach(() => {
  resetAllStores();
  vi.clearAllMocks();
  useAppStore.setState({
    currentUser: makeUser({ id: 1, role: 'admin' }),
    projects: [buildProject()],
    instanceSettings: { show_weekends: 'false' } as never,
  });
  useViewStore.setState({ viewMode: 'month', cellWidth: CELL, currentView: 'gantt' });
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('useDragAndDrop with the weekends hidden: phases', () => {
  it('runs west of UTC, across the 8 March DST change', () => {
    expect(new Date(2026, 2, 2).getTimezoneOffset()).toBeGreaterThan(0);
    expect(new Date(2026, 2, 2).getTimezoneOffset()).not.toBe(new Date(2026, 2, 9).getTimezoneOffset());
  });

  it('keeps a Monday-to-Friday phase five columns wide when moved one column', async () => {
    renderWeekdayCells();
    dragPhase(10, '2026-03-02', '2026-03-06', 1);

    // Tuesday to Monday -- not Tuesday to Saturday (four columns), as before
    await waitFor(() =>
      expect(updatePhase).toHaveBeenCalledWith(10, { start_date: '2026-03-03', end_date: '2026-03-09', weekday_move: true })
    );
    await settled();
    expect([phaseOf(10).start_date, phaseOf(10).end_date]).toEqual(['2026-03-03', '2026-03-09']);
  });

  it.each([
    [2, '2026-03-04', '2026-03-10'],
    [5, '2026-03-09', '2026-03-13'],
    [-1, '2026-02-27', '2026-03-05'],
    [-5, '2026-02-23', '2026-02-27'],
  ])('moves Monday-to-Friday %i columns to %s .. %s', async (n, start, end) => {
    renderWeekdayCells();
    dragPhase(10, '2026-03-02', '2026-03-06', n);
    await waitFor(() =>
      expect(updatePhase).toHaveBeenCalledWith(10, { start_date: start, end_date: end, weekday_move: true })
    );
    await settled();
  });

  it.each([
    [1, '2026-03-06', '2026-03-11'],
    [2, '2026-03-09', '2026-03-12'],
    [-3, '2026-03-02', '2026-03-05'],
  ])('keeps a Thursday-to-Tuesday phase four columns wide when moved %i columns', async (n, start, end) => {
    renderWeekdayCells();
    dragPhase(11, '2026-03-05', '2026-03-10', n);
    await waitFor(() =>
      expect(updatePhase).toHaveBeenCalledWith(11, { start_date: start, end_date: end, weekday_move: true })
    );
    await settled();
  });

  it('moves a phase starting on a hidden Saturday from the Monday it is drawn on', async () => {
    renderWeekdayCells();
    dragPhase(13, '2026-03-07', '2026-03-11', 1);
    // Drawn Monday to Wednesday; one column later Tuesday to Thursday
    await waitFor(() =>
      expect(updatePhase).toHaveBeenCalledWith(13, { start_date: '2026-03-10', end_date: '2026-03-12', weekday_move: true })
    );
    await settled();
  });

  it('moves a milestone from Friday to Monday, on one day', async () => {
    renderWeekdayCells();
    dragPhase(12, '2026-03-06', '2026-03-06', 1, true);
    await waitFor(() =>
      expect(updatePhase).toHaveBeenCalledWith(12, { start_date: '2026-03-09', end_date: '2026-03-09', weekday_move: true })
    );
    await settled();
  });

  it('writes nothing for a bar dropped back on its own column', async () => {
    renderWeekdayCells();
    // A milestone diamond is not cell-aligned: 3 px into the Monday column
    // a Saturday milestone is drawn in. Nudged, it snaps to that column.
    const bar = makeBar({ phaseId: '13' }, leftOf('2026-03-09') + 3);
    const { result } = renderHook(() => useDragAndDrop());
    act(() => result.current.startPhaseDrag(mouseDown(bar, 0), 13, 1, '2026-03-07', '2026-03-07', true, bar));
    move(5);
    up();

    await settled();
    expect(updatePhase).not.toHaveBeenCalled();
    expect(phaseOf(13).start_date).toBe('2026-03-07');
  });

  it('moves the subphases and the unlinked bookings of the phase by the same weekdays', async () => {
    renderWeekdayCells();
    dragPhase(10, '2026-03-02', '2026-03-06', 2);

    await waitFor(() => expect(updatePhase).toHaveBeenCalledWith(10, expect.objectContaining({ start_date: '2026-03-04' })));
    await settled();
    const phase = phaseOf(10);
    // Subphase Monday-Wednesday -> Wednesday-Friday; its child Tuesday-Wednesday -> Thursday-Friday
    expect(updateSubphase).toHaveBeenCalledWith(20, { start_date: '2026-03-04', end_date: '2026-03-06', weekday_move: true });
    expect(updateSubphase).toHaveBeenCalledWith(21, { start_date: '2026-03-05', end_date: '2026-03-06', weekday_move: true });
    expect([phase.children[0].start_date, phase.children[0].end_date]).toEqual(['2026-03-04', '2026-03-06']);
    // The Thursday-Friday segment goes over the weekend to Monday-Tuesday,
    // locally only: the server fits it in the phase PUT (weekday_move).
    expect(phase.staffAssignments[0]).toMatchObject({ start_date: '2026-03-09', end_date: '2026-03-10' });
    expect(phase.staffAssignments[1]).toMatchObject({ start_date: '2026-03-04', end_date: '2026-03-10' });
    // The subphase's Wednesday segment -> Friday
    expect(phase.children[0].staffAssignments[0]).toMatchObject({ start_date: '2026-03-06', end_date: '2026-03-06' });
    expect(updateStaffAssignment).not.toHaveBeenCalled();
  });

  it('moves a subphase and its nested children by weekdays', async () => {
    renderWeekdayCells();
    const bar = makeBar({ subphaseId: '20' }, leftOf('2026-03-02'));
    const { result } = renderHook(() => useDragAndDrop());
    act(() => result.current.startSubphaseDrag(mouseDown(bar, 0), 20, 1, 10, '2026-03-02', '2026-03-04', false, bar));
    move(columns(3));
    up();

    // Monday-Wednesday three columns later: Thursday-Monday
    await waitFor(() =>
      expect(updateSubphase).toHaveBeenCalledWith(20, { start_date: '2026-03-05', end_date: '2026-03-09', weekday_move: true })
    );
    await settled();
    expect(updateSubphase).toHaveBeenCalledWith(21, { start_date: '2026-03-06', end_date: '2026-03-09', weekday_move: true });
    // Its Wednesday segment -> Monday
    expect(phaseOf(10).children[0].staffAssignments[0]).toMatchObject({ start_date: '2026-03-09', end_date: '2026-03-09' });
  });

  it('measures the dependency lag from where the bar lands', () => {
    renderWeekdayCells();
    const project = buildProject();
    // Design must finish with Build (which ends Tuesday 10)
    project.phases[0].dependencies = [{ id: 11, type: 'FF', lag: 0, entity: 'phase' }];
    useAppStore.setState({ projects: [project] });
    const bar = makeBar({ phaseId: '10' }, leftOf('2026-03-02'));
    const { result } = renderHook(() => useDragAndDrop());
    act(() => result.current.startPhaseDrag(mouseDown(bar, 0), 10, 1, '2026-03-02', '2026-03-06', false, bar));

    move(columns(1)); // lands Tuesday 3 - Monday 9: one day before Build ends
    expect(useUIStore.getState().dragIndicator).toMatchObject({ visible: true, lagDays: -1 });
    move(columns(2)); // Wednesday 4 - Tuesday 10: finishes with it
    expect(useUIStore.getState().dragIndicator.lagDays).toBe(0);
    act(() => up());
  });

  it('counts columns as weekdays when the header cells are not rendered', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    dragPhase(10, '2026-03-02', '2026-03-06', 3);
    // Three columns: Thursday 5 to Wednesday 11
    await waitFor(() =>
      expect(updatePhase).toHaveBeenCalledWith(10, { start_date: '2026-03-05', end_date: '2026-03-11', weekday_move: true })
    );
    await settled();
  });
});

describe('useDragAndDrop with the weekends hidden: a whole project', () => {
  async function dragProject(n: number) {
    renderWeekdayCells();
    const confirm = stubConfirm(true);
    const bar = makeBar({ projectId: '1' }, leftOf('2026-03-02'));
    const { result } = renderHook(() => useDragAndDrop());
    act(() => result.current.startProjectDrag(mouseDown(bar, 0), 1, '2026-03-02', '2026-03-20', bar));
    move(columns(n));
    up();
    await waitFor(() => expect(updateProject).toHaveBeenCalled());
    await settled();
    return confirm;
  }

  it('moves the project, every phase, subphase and booking by one weekday', async () => {
    const confirm = await dragProject(1);

    // Fifteen weekdays, Monday 2 - Friday 20, one column later (no flag: a
    // project has no booking segments to fit)
    expect(updateProject).toHaveBeenCalledWith(1, { start_date: '2026-03-03', end_date: '2026-03-23' });
    expect(confirm).toHaveBeenCalledWith({
      title: 'Move project',
      message:
        'Move project by +1 weekday (Monday to Friday)?\n\nThis will move all 5 phase(s), their subphases, and all staff/equipment assignments.',
      confirmLabel: 'Move',
    });
    expect(updatePhase).toHaveBeenCalledWith(10, { start_date: '2026-03-03', end_date: '2026-03-09', weekday_move: true });
    expect(updatePhase).toHaveBeenCalledWith(11, { start_date: '2026-03-06', end_date: '2026-03-11', weekday_move: true });
    expect(updatePhase).toHaveBeenCalledWith(12, { start_date: '2026-03-09', end_date: '2026-03-09', weekday_move: true });
    expect(updatePhase).toHaveBeenCalledWith(13, { start_date: '2026-03-10', end_date: '2026-03-12', weekday_move: true });
    expect(updateSubphase).toHaveBeenCalledWith(20, { start_date: '2026-03-03', end_date: '2026-03-05', weekday_move: true });
    expect(updateSubphase).toHaveBeenCalledWith(21, { start_date: '2026-03-04', end_date: '2026-03-05', weekday_move: true });
    // Project-level bookings have dates of their own: written, by weekdays
    expect(updateStaffAssignment).toHaveBeenCalledWith(
      50,
      { start_date: '2026-03-03', end_date: '2026-03-09', allocation: 40 },
      'project'
    );
    // Thursday-Monday (three weekdays) -> Friday-Tuesday
    expect(updateEquipmentAssignment).toHaveBeenCalledWith(60, { start_date: '2026-03-06', end_date: '2026-03-10' });
    // A phase's unlinked segment follows locally, never written
    expect(phaseOf(10).staffAssignments[0]).toMatchObject({ start_date: '2026-03-06', end_date: '2026-03-09' });
    expect(updateStaffAssignment).toHaveBeenCalledTimes(1);
  });

  it('asks in weekdays, plural and backwards', async () => {
    const confirm = await dragProject(-2);
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('Move project by -2 weekdays (Monday to Friday)?') })
    );
    expect(updateProject).toHaveBeenCalledWith(1, { start_date: '2026-02-26', end_date: '2026-03-18' });
  });
});

describe('useDragAndDrop with the weekends hidden: bookings', () => {
  it('moves a project staff booking by weekdays', async () => {
    renderWeekdayCells();
    const bar = makeBar({ assignmentId: '50' }, leftOf('2026-03-02'));
    const { result } = renderHook(() => useDragAndDrop());
    act(() => result.current.startStaffAssignmentDrag(mouseDown(bar, 0), 50, 1, '2026-03-02', '2026-03-06', bar, 4));
    move(columns(1));
    up();
    await waitFor(() =>
      expect(updateStaffAssignment).toHaveBeenCalledWith(
        50,
        { start_date: '2026-03-03', end_date: '2026-03-09', allocation: 40 },
        'project'
      )
    );
    await settled();
  });

  it('moves an equipment booking by weekdays', async () => {
    renderWeekdayCells();
    const bar = makeBar({ assignmentId: '60' }, leftOf('2026-03-05'));
    const { result } = renderHook(() => useDragAndDrop());
    act(() => result.current.startEquipmentAssignmentDrag(mouseDown(bar, 0), 60, 1, '2026-03-05', '2026-03-09', bar));
    move(columns(-1));
    up();
    // Thursday-Monday one column earlier: Wednesday-Friday
    await waitFor(() =>
      expect(updateEquipmentAssignment).toHaveBeenCalledWith(60, { start_date: '2026-03-04', end_date: '2026-03-06' })
    );
    await settled();
  });

  it('stops an unlinked booking at its card edge, where the drop then lands', async () => {
    renderWeekdayCells();
    const bar = makeBar({ assignmentId: '80' }, leftOf('2026-03-02'));
    const { result } = renderHook(() => useDragAndDrop());
    act(() =>
      result.current.startStaffAssignmentDrag(mouseDown(bar, 0), 80, 1, '2026-03-02', '2026-03-03', bar, 4, {
        level: 'phase',
        bounds: { start: '2026-03-02', end: '2026-03-09' },
      })
    );

    move(columns(10)); // far past the card, which ends Monday 9
    // Two weekdays ending on Monday 9: the bar stops in the Friday column
    expect(bar.style.left).toBe(`${leftOf('2026-03-06')}px`);
    up();

    await waitFor(() =>
      expect(updateStaffAssignment).toHaveBeenCalledWith(
        80,
        { start_date: '2026-03-06', end_date: '2026-03-09', allocation: 50 },
        'phase'
      )
    );
    await settled();
    expect(phaseOf(14).staffAssignments[0]).toMatchObject({ start_date: '2026-03-06', end_date: '2026-03-09' });
  });
});

describe('useDragAndDrop with the weekends hidden: parents, children and undo', () => {
  it('flags the parent phase a dragged subphase translates, so its own segments move by weekdays', async () => {
    // Phase Monday 2 - Friday 6 with one subphase on the same dates and a
    // Monday-Tuesday segment of its own
    useAppStore.setState({
      projects: [
        makeProject({
          id: 1,
          pm_id: 7,
          start_date: '2026-03-02',
          end_date: '2026-03-06',
          phases: [
            makePhase({
              id: 10,
              start_date: '2026-03-02',
              end_date: '2026-03-06',
              children: [makeSubphase({ id: 20, start_date: '2026-03-02', end_date: '2026-03-06' })],
              staffAssignments: [
                { id: 70, staff_id: 4, allocation: 50, start_date: '2026-03-02', end_date: '2026-03-03', linked: false },
              ],
            }),
          ],
        }),
      ],
    });
    renderWeekdayCells();
    const bar = makeBar({ subphaseId: '20' }, leftOf('2026-03-02'));
    const { result } = renderHook(() => useDragAndDrop());
    act(() => result.current.startSubphaseDrag(mouseDown(bar, 0), 20, 1, 10, '2026-03-02', '2026-03-06', false, bar));
    move(columns(1));
    up();

    await waitFor(() =>
      expect(updatePhase).toHaveBeenCalledWith(10, { start_date: '2026-03-03', end_date: '2026-03-09', weekday_move: true })
    );
    await settled();
    // Tuesday-Wednesday, not clamped to Tuesday alone
    expect(phaseOf(10).staffAssignments[0]).toMatchObject({ start_date: '2026-03-03', end_date: '2026-03-04' });
  });

  it('keeps a weekend-only subphase inside the phase it is dragged with', async () => {
    const project = buildProject();
    project.phases[4].children = [makeSubphase({ id: 25, start_date: '2026-03-07', end_date: '2026-03-08' })];
    project.phases[4].end_date = '2026-03-08'; // Monday 2 - Sunday 8
    useAppStore.setState({ projects: [project] });
    renderWeekdayCells();
    dragPhase(14, '2026-03-02', '2026-03-08', 1);

    await waitFor(() =>
      expect(updatePhase).toHaveBeenCalledWith(14, { start_date: '2026-03-03', end_date: '2026-03-09', weekday_move: true })
    );
    await settled();
    // Monday 9, the phase's last day -- not Tuesday 10
    expect(updateSubphase).toHaveBeenCalledWith(25, { start_date: '2026-03-09', end_date: '2026-03-09', weekday_move: true });
  });

  it('undoes and redoes a weekday drag with weekday_move on the card PUTs', async () => {
    renderWeekdayCells();
    dragPhase(10, '2026-03-02', '2026-03-06', 1);
    await waitFor(() => expect(updatePhase).toHaveBeenCalledTimes(1));
    await settled();
    vi.mocked(updatePhase).mockClear();

    const { result } = renderHook(() => useUndoRedo());
    await act(() => result.current.undo());
    expect(updatePhase).toHaveBeenCalledWith(10, { start_date: '2026-03-02', end_date: '2026-03-06', weekday_move: true });
    // The phase's Thursday-Friday segment is back where it was
    expect(phaseOf(10).staffAssignments[0]).toMatchObject({ start_date: '2026-03-05', end_date: '2026-03-06' });

    vi.mocked(updatePhase).mockClear();
    await act(() => result.current.redo());
    expect(updatePhase).toHaveBeenCalledWith(10, { start_date: '2026-03-03', end_date: '2026-03-09', weekday_move: true });
  });

  it('undoes a calendar drag without the flag', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    useAppStore.setState({ instanceSettings: { show_weekends: 'true' } as never });
    // Monday 2 - Friday 6 moved by three calendar days: Thursday 5 - Monday 9.
    // The entry has no weekday marker, and the calendar length is the same.
    dragPhase(10, '2026-03-02', '2026-03-06', 3);
    await waitFor(() => expect(updatePhase).toHaveBeenCalledWith(10, { start_date: '2026-03-05', end_date: '2026-03-09' }));
    await settled();
    vi.mocked(updatePhase).mockClear();

    const { result } = renderHook(() => useUndoRedo());
    await act(() => result.current.undo());
    expect(updatePhase).toHaveBeenCalledWith(10, { start_date: '2026-03-02', end_date: '2026-03-06' });
  });
});

describe('useDragAndDrop: where the weekday move does not apply', () => {
  it('keeps the calendar length in quarter zoom, where the weekend cells are not hidden', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    useViewStore.setState({ viewMode: 'quarter' });
    dragPhase(10, '2026-03-02', '2026-03-06', 3);
    await waitFor(() => expect(updatePhase).toHaveBeenCalledWith(10, { start_date: '2026-03-05', end_date: '2026-03-09' }));
    await settled();
  });

  it('keeps the calendar length with the weekends shown', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    useAppStore.setState({ instanceSettings: { show_weekends: 'true' } as never });
    dragPhase(10, '2026-03-02', '2026-03-06', 1);
    await waitFor(() => expect(updatePhase).toHaveBeenCalledWith(10, { start_date: '2026-03-03', end_date: '2026-03-07' }));
    await settled();
    expect(updateSubphase).toHaveBeenCalledWith(20, { start_date: '2026-03-03', end_date: '2026-03-05' });
  });

  it('keeps the calendar length, and the booked weekend days, when weekends are working days', async () => {
    // The weekend cells are hidden, but Saturday and Sunday are working days:
    // the calendar length is the working days, so the move is the calendar one.
    useAppStore.setState({ instanceSettings: { show_weekends: 'false', weekend_working_days: 'true' } as never });
    const project = buildProject();
    // Trial (Monday 2 - Monday 9) with a Friday-to-Sunday segment
    project.phases[4].staffAssignments = [
      { id: 80, staff_id: 4, allocation: 50, start_date: '2026-03-06', end_date: '2026-03-08', linked: false },
    ];
    useAppStore.setState({ projects: [project] });
    renderWeekdayCells();
    dragPhase(14, '2026-03-02', '2026-03-09', 1);

    await waitFor(() => expect(updatePhase).toHaveBeenCalledWith(14, { start_date: '2026-03-03', end_date: '2026-03-10' }));
    await settled();
    expect(updatePhase).not.toHaveBeenCalledWith(14, expect.objectContaining({ weekday_move: expect.anything() }));
    // Saturday to Monday: still three days (a weekday move would leave Monday only)
    expect(phaseOf(14).staffAssignments[0]).toMatchObject({ start_date: '2026-03-07', end_date: '2026-03-09' });
  });
});

describe('droppedSpan', () => {
  const bar = { originalStartDate: '2026-03-02', originalEndDate: '2026-03-06', isMilestone: false };

  it('keeps the calendar length by days and the weekdays by weekdays', () => {
    expect(droppedSpan(bar, '2026-03-03', 'days')).toEqual({ start: '2026-03-03', end: '2026-03-07' });
    expect(droppedSpan(bar, '2026-03-03', 'weekdays')).toEqual({ start: '2026-03-03', end: '2026-03-09' });
  });

  it('reads the midnight ISO form the API sends', () => {
    const iso = { ...bar, originalStartDate: '2026-03-02T00:00:00.000Z', originalEndDate: '2026-03-06T00:00:00.000Z' };
    expect(droppedSpan(iso, '2026-03-03', 'days')).toEqual({ start: '2026-03-03', end: '2026-03-07' });
    expect(droppedSpan(iso, '2026-03-03', 'weekdays')).toEqual({ start: '2026-03-03', end: '2026-03-09' });
  });

  it('keeps a milestone on one day', () => {
    const milestone = { ...bar, isMilestone: true };
    expect(droppedSpan(milestone, '2026-03-09', 'days')).toEqual({ start: '2026-03-09', end: '2026-03-09' });
    expect(droppedSpan(milestone, '2026-03-09', 'weekdays')).toEqual({ start: '2026-03-09', end: '2026-03-09' });
  });

  it('keeps a booking inside its card, by its calendar length or by its weekdays', () => {
    const booking = {
      originalStartDate: '2026-03-02',
      originalEndDate: '2026-03-03',
      isMilestone: false,
      bounds: { start: '2026-03-02', end: '2026-03-09' },
    };
    expect(droppedSpan(booking, '2026-03-12', 'days')).toEqual({ start: '2026-03-08', end: '2026-03-09' });
    expect(droppedSpan(booking, '2026-03-12', 'weekdays')).toEqual({ start: '2026-03-06', end: '2026-03-09' });
  });
});
