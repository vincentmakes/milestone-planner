"""
The working-day rule (app/services/working_days.py).

``WORKING_DAY_CASES`` and ``COUNT_CASES`` are shared with
``frontend/src/utils/__tests__/workingDayMirror.test.ts`` (``isWorkingDay`` /
``countWorkingDays`` in ``frontend/src/utils/workingDays.ts``): the dashboards
count working days with this module, the Staff heatmap, the availability
badges and the Gantt tooltip with the TypeScript one, and they only agree
while both sides answer these tables the same way. Change one, change both.

- ``WORKING_DAY_CASES``: ``(date, weekends_working, holiday, expected)`` --
  whether the day counts as a working day when it is (``holiday``) or is not
  one of the caller's off days.
- ``COUNT_CASES``: ``(start, end, weekends_working, off_days, expected)`` --
  the working days of ``[start, end]`` minus the off days in it.

- ``WEEKDAY_ADD_CASES``: ``(day, n, expected)`` -- ``add_weekdays``.
- ``WEEKDAYS_BETWEEN_CASES``: ``(a, b, expected)`` -- ``weekdays_between``.
- ``WEEKDAY_SHIFT_CASES``: ``(start, end, k, new_start, new_end)`` --
  ``shift_span_by_weekdays``, a bar moved ``k`` columns on a timeline whose
  weekends are hidden. These three always mean Monday to Friday.

2 March 2026 is a Monday.
"""

from datetime import date

import pytest

from app.services.working_days import (
    WORKING_DAYS_PER_WEEK,
    add_weekdays,
    count_working_days,
    is_working_day,
    shift_span_by_weekdays,
    weekdays_between,
)

WORKING_DAY_CASES: list[tuple[str, bool, bool, bool]] = [
    # Weekends off (the default): Monday to Friday.
    ("2026-03-02", False, False, True),  # Monday
    ("2026-03-04", False, False, True),  # Wednesday
    ("2026-03-06", False, False, True),  # Friday
    ("2026-03-07", False, False, False),  # Saturday
    ("2026-03-08", False, False, False),  # Sunday
    ("2026-03-04", False, True, False),  # a weekday holiday
    ("2026-03-07", False, True, False),  # a Saturday holiday: no working day anyway
    # Weekends on: every day.
    ("2026-03-02", True, False, True),
    ("2026-03-06", True, False, True),
    ("2026-03-07", True, False, True),
    ("2026-03-08", True, False, True),
    ("2026-03-04", True, True, False),
    ("2026-03-07", True, True, False),  # a Saturday holiday now takes a day
    ("2026-03-08", True, True, False),
    # Month and year ends.
    ("2026-02-28", False, False, False),  # Saturday
    ("2026-02-28", True, False, True),
    ("2026-12-31", False, False, True),  # Thursday
    ("2027-01-03", False, False, False),  # Sunday
    ("2027-01-03", True, False, True),
]

COUNT_CASES: list[tuple[str, str, bool, list[str], int]] = [
    # One week, Monday to Sunday.
    ("2026-03-02", "2026-03-08", False, [], 5),
    ("2026-03-02", "2026-03-08", True, [], 7),
    # Friday to Monday: the weekend counts only when on.
    ("2026-03-06", "2026-03-09", False, [], 2),
    ("2026-03-06", "2026-03-09", True, [], 4),
    # Saturday to Sunday alone.
    ("2026-03-07", "2026-03-08", False, [], 0),
    ("2026-03-07", "2026-03-08", True, [], 2),
    # A single day.
    ("2026-03-04", "2026-03-04", False, [], 1),
    ("2026-03-07", "2026-03-07", False, [], 0),
    ("2026-03-07", "2026-03-07", True, [], 1),
    # An empty range.
    ("2026-03-08", "2026-03-02", False, [], 0),
    ("2026-03-08", "2026-03-02", True, [], 0),
    # Off days: a weekday holiday, a Saturday one, one outside the range.
    ("2026-03-02", "2026-03-08", False, ["2026-03-04"], 4),
    ("2026-03-02", "2026-03-08", False, ["2026-03-07"], 5),
    ("2026-03-02", "2026-03-08", True, ["2026-03-07"], 6),
    ("2026-03-02", "2026-03-08", True, ["2026-03-04", "2026-03-07", "2026-03-08"], 4),
    ("2026-03-02", "2026-03-06", False, ["2026-03-01", "2026-03-09"], 5),
    # An off day in the midnight ISO form, on the range's last day.
    ("2026-03-02", "2026-03-06", False, ["2026-03-06T00:00:00.000Z"], 4),
    # All of March 2026: 22 weekdays, 31 days.
    ("2026-03-01", "2026-03-31", False, [], 22),
    ("2026-03-01", "2026-03-31", True, [], 31),
    ("2026-03-01", "2026-03-31", False, ["2026-03-04", "2026-03-11", "2026-03-14"], 20),
    ("2026-03-01", "2026-03-31", True, ["2026-03-04", "2026-03-11", "2026-03-14"], 28),
    # Across a year end.
    ("2026-12-28", "2027-01-03", False, ["2027-01-01"], 4),
    ("2026-12-28", "2027-01-03", True, ["2027-01-01"], 6),
]

WEEKDAY_ADD_CASES: list[tuple[str, int, str]] = [
    ("2026-03-02", 0, "2026-03-02"),  # Monday stays
    ("2026-03-02", 1, "2026-03-03"),
    ("2026-03-02", 4, "2026-03-06"),  # Friday
    ("2026-03-02", 5, "2026-03-09"),  # a whole week
    ("2026-03-06", 1, "2026-03-09"),  # Friday -> Monday, over the weekend
    ("2026-03-04", 12, "2026-03-20"),  # two weeks and two days
    # Backwards.
    ("2026-03-02", -1, "2026-02-27"),  # Monday -> the Friday before
    ("2026-03-09", -5, "2026-03-02"),
    ("2026-03-04", -3, "2026-02-27"),
    # A weekend day is the Monday after it.
    ("2026-03-07", 0, "2026-03-09"),
    ("2026-03-08", 0, "2026-03-09"),
    ("2026-03-07", 1, "2026-03-10"),
    ("2026-03-08", -1, "2026-03-06"),
    # The midnight ISO form is its calendar day.
    ("2026-03-06T00:00:00.000Z", 1, "2026-03-09"),
    # Across a year end (1 January 2027 is a Friday).
    ("2026-12-31", 1, "2027-01-01"),
    ("2026-12-31", 2, "2027-01-04"),
    ("2027-01-04", -3, "2026-12-30"),
]

WEEKDAYS_BETWEEN_CASES: list[tuple[str, str, int]] = [
    ("2026-03-02", "2026-03-02", 0),
    ("2026-03-02", "2026-03-06", 4),
    ("2026-03-02", "2026-03-09", 5),
    ("2026-03-06", "2026-03-09", 1),
    ("2026-03-09", "2026-03-02", -5),
    ("2026-03-04", "2026-02-27", -3),
    # A weekend day is the Monday after it, on either side.
    ("2026-03-07", "2026-03-09", 0),
    ("2026-03-06", "2026-03-08", 1),
    ("2026-03-07", "2026-03-06", -1),
    ("2026-03-07", "2026-03-15", 5),
    ("2026-12-28", "2027-01-04", 5),
]

WEEKDAY_SHIFT_CASES: list[tuple[str, str, int, str, str]] = [
    # Monday to Friday, five columns: every move keeps five.
    ("2026-03-02", "2026-03-06", 1, "2026-03-03", "2026-03-09"),
    ("2026-03-02", "2026-03-06", 2, "2026-03-04", "2026-03-10"),
    ("2026-03-02", "2026-03-06", 5, "2026-03-09", "2026-03-13"),
    ("2026-03-02", "2026-03-06", -1, "2026-02-27", "2026-03-05"),
    ("2026-03-02", "2026-03-06", 0, "2026-03-02", "2026-03-06"),
    # Thursday to Tuesday, across a weekend: four columns.
    ("2026-03-05", "2026-03-10", 1, "2026-03-06", "2026-03-11"),
    ("2026-03-05", "2026-03-10", 2, "2026-03-09", "2026-03-12"),
    ("2026-03-05", "2026-03-10", -3, "2026-03-02", "2026-03-05"),
    # A start or an end on a hidden weekend day: drawn Monday to Wednesday,
    # Monday to Friday.
    ("2026-03-07", "2026-03-11", 1, "2026-03-10", "2026-03-12"),
    ("2026-03-02", "2026-03-07", 1, "2026-03-03", "2026-03-09"),
    ("2026-03-07", "2026-03-11", 0, "2026-03-09", "2026-03-11"),
    # A weekend only, drawn on the Monday after: one day.
    ("2026-03-07", "2026-03-08", 1, "2026-03-10", "2026-03-10"),
    # One day (a milestone).
    ("2026-03-06", "2026-03-06", 1, "2026-03-09", "2026-03-09"),
    ("2026-03-09", "2026-03-09", -1, "2026-03-06", "2026-03-06"),
    # An end before its start counts as one day.
    ("2026-03-04", "2026-03-02", 1, "2026-03-05", "2026-03-05"),
    # Across a year end.
    ("2026-12-28", "2027-01-01", 3, "2026-12-31", "2027-01-06"),
    # Several weeks, moved by several weeks and a day.
    ("2026-03-02", "2026-03-20", 11, "2026-03-17", "2026-04-06"),
]


def d(text: str) -> date:
    # The calendar day of a date or of its midnight ISO form (the frontend's
    # ``toDateOnly``); the server itself only ever sees ``date`` objects.
    return date.fromisoformat(text[:10])


@pytest.mark.parametrize(("day", "weekends_working", "holiday", "expected"), WORKING_DAY_CASES)
def test_working_day_cases(day, weekends_working, holiday, expected):
    off_days = [d(day)] if holiday else []
    counted = count_working_days(
        d(day), d(day), weekends_working=weekends_working, off_days=off_days
    )
    assert counted == int(expected)
    if not holiday:
        assert is_working_day(d(day), weekends_working) is expected


@pytest.mark.parametrize(("start", "end", "weekends_working", "off_days", "expected"), COUNT_CASES)
def test_count_cases(start, end, weekends_working, off_days, expected):
    counted = count_working_days(
        d(start), d(end), weekends_working=weekends_working, off_days=[d(day) for day in off_days]
    )
    assert counted == expected


def test_the_shared_tables_are_whole():
    # The TypeScript mirror asserts the same lengths.
    assert len(WORKING_DAY_CASES) == 19
    assert len(COUNT_CASES) == 23
    assert len(WEEKDAY_ADD_CASES) == 17
    assert len(WEEKDAYS_BETWEEN_CASES) == 11
    assert len(WEEKDAY_SHIFT_CASES) == 17


@pytest.mark.parametrize(("day", "n", "expected"), WEEKDAY_ADD_CASES)
def test_weekday_add_cases(day, n, expected):
    assert add_weekdays(d(day), n) == d(expected)


@pytest.mark.parametrize(("a", "b", "expected"), WEEKDAYS_BETWEEN_CASES)
def test_weekdays_between_cases(a, b, expected):
    assert weekdays_between(d(a), d(b)) == expected


@pytest.mark.parametrize(("start", "end", "k", "new_start", "new_end"), WEEKDAY_SHIFT_CASES)
def test_weekday_shift_cases(start, end, k, new_start, new_end):
    assert shift_span_by_weekdays(d(start), d(end), k) == (d(new_start), d(new_end))


def test_weekday_arithmetic_matches_walking_the_days():
    """``add_weekdays`` agrees with stepping day by day, both ways, from every weekday."""
    for first in range(1, 8):
        start = date(2026, 3, first)
        monday = start
        while monday.weekday() >= 5:
            monday = date.fromordinal(monday.toordinal() + 1)
        for direction in (1, -1):
            walked = monday
            for n in range(0, 40):
                assert add_weekdays(start, direction * n) == walked
                assert weekdays_between(start, walked) == direction * n
                walked = date.fromordinal(walked.toordinal() + direction)
                while walked.weekday() >= 5:
                    walked = date.fromordinal(walked.toordinal() + direction)


def test_a_weekday_shift_keeps_the_weekdays_covered():
    """Whatever the start weekday, the length and the move, the count stays."""
    for first in range(2, 7):  # Monday 2 to Friday 6 March
        for length in range(1, 16):
            start = date(2026, 3, first)
            end = date.fromordinal(start.toordinal() + length - 1)
            covered = max(1, count_working_days(start, end))
            for k in range(-12, 13):
                new_start, new_end = shift_span_by_weekdays(start, end, k)
                assert new_start.weekday() < 5 and new_end.weekday() < 5
                assert count_working_days(new_start, new_end) == covered
                assert weekdays_between(start, new_start) == k


def test_the_count_matches_day_by_day_counting():
    """The arithmetic agrees with walking the days, for every start weekday and length."""
    holidays = [d("2026-03-04"), d("2026-03-07"), d("2026-03-16"), d("2026-03-22")]
    for weekends_working in (False, True):
        for first in range(1, 8):
            for length in range(0, 30):
                start = date(2026, 3, first)
                end = date.fromordinal(start.toordinal() + length - 1)
                walked = sum(
                    1
                    for ordinal in range(start.toordinal(), end.toordinal() + 1)
                    if is_working_day(date.fromordinal(ordinal), weekends_working)
                    and date.fromordinal(ordinal) not in holidays
                )
                assert (
                    count_working_days(
                        start, end, weekends_working=weekends_working, off_days=holidays
                    )
                    == walked
                )


def test_off_days_default_to_none_and_weekends_to_off():
    assert count_working_days(d("2026-03-02"), d("2026-03-08")) == 5


def test_working_days_per_week():
    assert WORKING_DAYS_PER_WEEK[False] == 5
    assert WORKING_DAYS_PER_WEEK[True] == 7
