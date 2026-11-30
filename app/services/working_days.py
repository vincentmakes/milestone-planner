"""
The working-day rule (2.5.0), server side.

A day is a **working day** when it falls Monday to Friday or, with the
instance setting ``weekend_working_days`` on (Settings -> General -> *Weekends
are working days*, off by default), on any day of the week. Bank holidays,
closures, blocks and absences are the caller's *off days*, taken away on top.

The dashboards' engine (``app/services/metrics.py``) counts every working day
through this module. Mirror of ``frontend/src/utils/workingDays.ts``
(``isWorkingDay`` / ``countWorkingDays``, used by the Staff heatmap, the
availability badges and the Gantt tooltip): both sides share
``WORKING_DAY_CASES`` and ``COUNT_CASES`` in ``tests/test_working_days.py``
-- change one, change both.

**Weekday arithmetic** (2.7.0) is a second, separate rule: ``add_weekdays``,
``weekdays_between`` and ``shift_span_by_weekdays`` always mean Monday to
Friday and take no ``weekend_working_days`` parameter. They describe the
columns of a Gantt whose weekends are hidden (*Show Weekends* off): moving a
bar there is a shift by whole weekdays -- unless weekends are working days,
where the drag keeps the calendar move (the calendar length is then the
working days) and never sends the flag -- and the card PUT's ``weekday_move`` flag has
``booking_segments.fit_segments_to_card`` move the card's segments the same
way. Mirrored by ``addWeekdays`` / ``weekdaysBetween`` /
``shiftSpanByWeekdays`` with the shared ``WEEKDAY_ADD_CASES``,
``WEEKDAYS_BETWEEN_CASES`` and ``WEEKDAY_SHIFT_CASES``.

Import-light: no models, no SQLAlchemy.
"""

from __future__ import annotations

from bisect import bisect_left, bisect_right
from collections.abc import Mapping, Sequence
from datetime import date
from types import MappingProxyType

# Monday to Friday, the columns of a timeline whose weekends are hidden.
_WEEKDAYS_PER_WEEK = 5

# Working days in a calendar week, by the setting: ``booked_weeks``,
# ``project_weeks`` and ``phase_weeks`` divide their days by it.
WORKING_DAYS_PER_WEEK: Mapping[bool, int] = MappingProxyType({False: 5, True: 7})


def is_working_day(day: date, weekends_working: bool) -> bool:
    """Whether ``day`` is a working day: Monday to Friday, or any day with weekends on."""
    return weekends_working or day.weekday() < 5


def count_working_days(
    a: date,
    b: date,
    *,
    weekends_working: bool = False,
    off_days: Sequence[date] = (),
) -> int:
    """
    The working days of ``[a, b]`` (0 when ``b < a``) minus the ``off_days``
    in it, counted arithmetically, never by expanding the range.

    ``off_days`` is sorted and unique; an off day that is no working day (a
    Saturday holiday with weekends off) takes nothing away.
    """
    if b < a:
        return 0
    days = (b - a).days + 1
    if weekends_working:
        total = days
    else:
        weeks, rest = divmod(days, 7)
        first = a.weekday()
        total = weeks * 5 + sum(1 for i in range(rest) if (first + i) % 7 < 5)
    low = bisect_left(off_days, a)
    high = bisect_right(off_days, b)
    inside = sum(1 for i in range(low, high) if is_working_day(off_days[i], weekends_working))
    return total - inside


def _weekday_index(day: date) -> int:
    """
    The position of ``day`` in the unbroken sequence of Monday-to-Friday days
    (a Saturday or Sunday counts as the Monday after it, where a hidden
    weekend day is drawn).
    """
    # Ordinal 1 (0001-01-01) is a Monday, so ``ordinal - 1`` splits into the
    # week number and ``date.weekday()``.
    week, weekday = divmod(day.toordinal() - 1, 7)
    if weekday >= _WEEKDAYS_PER_WEEK:
        return (week + 1) * _WEEKDAYS_PER_WEEK
    return week * _WEEKDAYS_PER_WEEK + weekday


def add_weekdays(day: date, n: int) -> date:
    """
    The Monday-to-Friday day ``n`` weekdays after ``day`` (before it for a
    negative ``n``). A weekend ``day`` is first taken as the Monday after it,
    so ``add_weekdays(saturday, 0)`` is that Monday.
    """
    week, weekday = divmod(_weekday_index(day) + n, _WEEKDAYS_PER_WEEK)
    return date.fromordinal(week * 7 + weekday + 1)


def weekdays_between(a: date, b: date) -> int:
    """
    The signed number of weekdays from ``a`` to ``b``, each weekend day taken
    as the Monday after it: ``add_weekdays(a, weekdays_between(a, b))`` is
    ``b`` (or its Monday).
    """
    return _weekday_index(b) - _weekday_index(a)


def shift_span_by_weekdays(start: date, end: date, k: int) -> tuple[date, date]:
    """
    ``[start, end]`` moved by ``k`` weekdays, keeping the number of Monday-to-
    Friday days it covers: what dragging a bar ``k`` columns does on a
    timeline whose weekends are hidden. The start goes to its weekday (a
    weekend start is drawn from the Monday after) plus ``k``; the end follows
    so the span covers as many weekdays as before. A span without any weekday
    (a weekend only, or an end before its start) counts as one day.
    """
    covered = max(1, count_working_days(start, end))
    new_start = add_weekdays(start, k)
    return new_start, add_weekdays(new_start, covered - 1)
