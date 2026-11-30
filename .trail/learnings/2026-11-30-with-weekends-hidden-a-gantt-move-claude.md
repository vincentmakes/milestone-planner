---
title: With weekends hidden a Gantt move shifts by weekdays and says so to the server; the docked Staff and Equipment panels follow the view permissions (2.7.0)
author: Claude
date: 2026-11-30
branch: claude/pensive-brown-nftmqm
cost: { minutes: 1, tokens: 2872 }
id: l-ab43eef3
scope: repo
status: active
src: agent
touches:
  - frontend/src/hooks/useDragAndDrop.ts
  - frontend/src/utils/workingDays.ts
  - frontend/src/utils/bookingSegments.ts
  - app/services/booking_segments.py
  - app/services/working_days.py
  - frontend/src/components/gantt/utils/autoCalculation.ts
  - frontend/src/components/gantt/GanttContainer.tsx
  - frontend/src/components/layout/Header/Header.tsx
---

## Decided
- **A move keeps what the bar shows.** With the weekend cells hidden (week / month zoom, Show Weekends off) one column is one Monday-to-Friday day, and a bar's width is the weekdays it covers. The drop used to set end = start + calendar length, so Monday-to-Friday dragged one column became Tuesday-to-Saturday, four columns. A move there is now a translation by whole weekdays for the bar and everything moved with it (a project's phases, subphases, staff and equipment bookings), each keeping the weekdays it covers. With the weekends shown, and in quarter / year zoom, the calendar translation is unchanged.
- **Monday to Friday, whatever "Weekends are working days" says.** The rule follows the hidden columns, not the capacity rule, so the weekday helpers take no flag and are named "weekday", not "working day". Bank holidays are not skipped.
- **The server is told, it never guesses.** A card's unlinked booking segments follow it through the mirrored fit rule, which translates only when the card's calendar length is unchanged; a weekday move often changes it (Mon-Fri -> Tue-Mon), so the segments would have stopped following. The card PUT therefore carries an optional `weekday_move`, sent by the drag only; dialog edits, imports, parent cascades, resize and undo never send it.
- **The docked Staff & Calendar / Equipment panels are the views of the same name, docked**: whoever holds `views.staff` / `views.equipment` may open them (Vincent chose this over a new permission key: both are allowed for users and superusers by default, so no key, no backfill for existing tenants). "Manages at least one project" now only decides who may drag a resource onto a project.

## Tried and ruled out
- **Inferring a weekday move from the card's dates** (a third branch "same Mon-Fri count -> translate by weekdays"): Thursday-to-Tuesday moved to Friday-to-Wednesday has the same calendar length and the same weekday count, yet a Friday segment must go to Saturday after a calendar drag and to Monday after a weekday drag. Either evaluation order is wrong for one of the two.
- Reading `show_weekends` on the server: the zoom level is client state, and it would couple the fit rule to a display switch.
- Sending segment PUTs from the client after a weekday move: refused for a role that may edit the card but not others' bookings, and pending rows / open request values would not be fitted.
- A shift callback `(start, end) => span` through the move helpers: it cannot carry the flag the moved cards' updates and their booking fit need; a `SpanMove` value can.
- A new permission key for the panels: more surface (catalogue, mirrors, a once-only grant for existing tenants) for no extra control anyone asked for.

## Watch out
- The live preview, the lag indicator, the drop and the no-header-cells fallback must share one landing rule, or a booking clamped to its card previews in one column and lands in another.
- Always clamp after a weekday shift: a weekend-only segment counts as the Monday after and can land outside the moved card.
- The amount moved is derived from dates (weekdays between the original start and the dropped cell), not from pixels: a milestone diamond is not cell-aligned.
- A panel flag is persisted per browser: one left on by a role that has since lost the view must render nothing and must not register scroll sync.
- Not covered, same calendar-length assumption: the resource drop, the phantom sibling and dependency auto-align; and a move with the weekends shown.

In the code:
- `frontend/src/hooks/useDragAndDrop.ts`: `droppedSpan(data, droppedStart, unit)`, `spanMoveOf`, mode from `hidesWeekendCells(viewMode, selectShowWeekends)` (store, not DOM).
- `frontend/src/components/gantt/utils/autoCalculation.ts`: `SpanMove {unit: 'days' | 'weekdays', amount}`, `moveSpan`; `movePhasesWithProject` / `moveChildrenByOffset` take `number | SpanMove`; `PendingUpdate.weekday_move`.
- `app/services/working_days.py` <-> `frontend/src/utils/workingDays.ts`: `add_weekdays` / `weekdays_between` / `shift_span_by_weekdays`, tables `WEEKDAY_ADD_CASES`, `WEEKDAYS_BETWEEN_CASES`, `WEEKDAY_SHIFT_CASES`.
- `app/services/booking_segments.py` <-> `frontend/src/utils/bookingSegments.ts`: `fit_segments_to_card(..., weekday_move=True)` / `{ weekdayMove: true }`, table `WEEKDAY_FIT_CASES`; client-only `clampToCard(..., { weekdays: true })`.
- `PhaseUpdate.weekday_move` / `SubphaseUpdate.weekday_move` -> `approvals.fit_card_bookings(..., weekday_move=...)`.
- `frontend/src/hooks/useOverviewPanels.ts`, read by `Header.tsx`, `GanttContainer.tsx` and `Timeline.tsx`.
- Guards: `useDragAndDrop.weekdays.test.ts` (New York, across the 8 March DST change), `GanttContainer.defaultPanel.test.tsx`, `useOverviewPanels.test.tsx`.
