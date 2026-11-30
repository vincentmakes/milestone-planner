---
title: "A Gantt move with weekends hidden shifts by weekdays, unless weekends are working days; the server is told, and so are a translated parent and undo (2.7.0)"
author: Claude
date: 2026-11-30
branch: claude/pensive-brown-nftmqm
cost: { minutes: 37, tokens: 95727 }
id: l-8743cde8
scope: repo
status: active
replaces: l-ab43eef3
src: agent
touches:
  - frontend/src/hooks/useDragAndDrop.ts
  - frontend/src/utils/workingDays.ts
  - frontend/src/utils/bookingSegments.ts
  - app/services/booking_segments.py
  - app/services/working_days.py
  - frontend/src/components/gantt/utils/autoCalculation.ts
  - frontend/src/components/gantt/utils/diffProjects.ts
  - frontend/src/stores/undoStore.ts
  - frontend/src/hooks/useOverviewPanels.ts
  - frontend/src/hooks/useResourceDragDrop.ts
---

## Decided
- **A move keeps what the bar shows.** With the weekend cells hidden one column is one Monday-to-Friday day, so the bar and everything moved with it shift by whole weekdays and keep the weekdays they cover (Mon-Fri one column later is Tue-Mon, not Tue-Sat). Shown weekends and quarter / year zoom keep the calendar move.
- **Not when "Weekends are working days" is on** (reverses the first version of this change, after review): the calendar length is then the working days, and a weekday move would silently drop what is booked on a hidden weekend (Fri-Sun, three working days, became one). The helpers stay Monday-to-Friday with no flag; the drag just does not use them then.
- **The server is told, it never guesses**: the card PUT carries `weekday_move`, a strict boolean. Who sends it: the drag, a parent that was translated (not resized) by a dragged subphase, and the undo / redo of a weekday drag (the undo entry is marked). Dialog edits, imports and resize never do.
- **The docked Staff / Equipment panels follow the view permissions** (Vincent's choice over a new key: no backfill for existing tenants). "Manages a project" only decides who may drag people; equipment is dragged by whoever may book it on at least one project.

## Tried and ruled out
- **Inferring a weekday move from the card's dates**: Thu-Tue moved to Fri-Wed has the same calendar length and weekday count, yet a Friday segment goes to Saturday after a calendar drag and to Monday after a weekday drag.
- Reading `show_weekends` on the server (zoom is client state), and segment PUTs from the client (refused for a role that may edit the card but not others' bookings).
- Flagging an undo by its dates alone: a dialog edit that happens to be a weekday translation was fitted by calendar days, so its undo must be too. Hence the marker on the undo entry.
- Measuring weekdays from an epoch with elapsed local milliseconds: one day short in a time zone that skipped a calendar day (Pacific/Apia, 2011-12-30). Day numbers come from the calendar fields in UTC.

## Watch out
- Preview, lag indicator, drop and the no-header-cells fallback share one landing rule, or a clamped booking previews in one column and lands in another.
- A weekend-only child counts as the Monday after and can land past its parent: on a weekday move a child that lay inside its parent is clamped into the moved parent.
- A panel flag is persisted per browser: one left on by a role that lost the view renders nothing and syncs nothing.
- Still calendar-length: the resource drop, the phantom sibling, dependency auto-align; and the undo of a drag whose own edge lay on a weekend.

In the code:
- `useDragAndDrop.ts`: `droppedSpan`, `spanMoveOf`; unit = `hidesWeekendCells(...) && !selectWeekendsWorking`.
- `autoCalculation.ts`: `SpanMove`, `moveSpan`, `movedChildSpan` (`ParentSpans`), `translatedByWeekdays` in `cascadeParentDatesUp`; `PendingUpdate.weekday_move`.
- `diffProjects.ts` `isWeekdayTranslation` + `undoStore` `HistoryEntry.weekdayMove`.
- Mirrors: `working_days.py` <-> `workingDays.ts` (`WEEKDAY_ADD_CASES`, `WEEKDAYS_BETWEEN_CASES`, `WEEKDAY_SHIFT_CASES`); `booking_segments.py` <-> `bookingSegments.ts` (`WEEKDAY_FIT_CASES`).
- `useOverviewPanels.ts`; `useResourceDragDrop.ts` (`canBookEquipmentOnAny` for equipment).
- Guards: `useDragAndDrop.weekdays.test.ts`, `workingDays.apia.test.ts`, `GanttContainer.defaultPanel.test.tsx`.
