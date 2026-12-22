# SPDX-License-Identifier: MIT
"""Copy a building use's operating programme and change it, with EPSM Core.

A student starts from the programme EPSM Data gives one building use
(``epsm_data.profiles.select_operating_profile``), as EPSM Core turns it into
the operation a simulation uses (``resolve_operating_profile``), and changes
its values and its hourly schedules for a weekday, a Saturday and a Sunday.
The result is EPSM Core's own ``OperationProfile``, which validates every
value, dumped as epsm_workflows' ``operation`` binding takes it. Studio adds no
physics rules here.

A programme repeats the same week all year. Every schedule is written as
``weekday_values`` (Monday to Friday alike), with no calendar year, so the
operation fits any weather year. Holidays and the month-by-month factors some
uses have are not part of it; the totals returned say what a year adds up to.
"""

from __future__ import annotations

import datetime as dt
from dataclasses import dataclass
from typing import Any

USES = ("multi_family", "single_family", "office", "school")

VALUES = (
    "occupant_density_per_m2",
    "occupant_activity_w",
    "equipment_gain_w_m2",
    "lighting_gain_w_m2",
    "dhw_kwh_m2_year",
)
"""The numbers a student can change; the schedules scale them."""

SCHEDULES = (
    "occupancy_fraction",
    "equipment_fraction",
    "lighting_fraction",
    "dhw_fraction",
    "heating_setpoint",
    "cooling_setpoint",
)
"""The hourly schedules a student can draw. Cooling only where the use has it."""

DAYS = ("weekday", "saturday", "sunday")

YEAR = 2023
WEEK_START = dt.date(YEAR, 3, 6)  # a Monday, the week the Operating schedules view draws
SOURCE = "Studio programme"


class AuthoringUnavailable(RuntimeError):
    """EPSM Core or EPSM Data is not installed in this server."""


class AuthoringError(ValueError):
    """The programme can't be built; the message is shown to the student."""


@dataclass(frozen=True)
class Checked:
    operation: dict
    totals: dict
    base_totals: dict
    versions: dict


def _packages():
    try:
        from epsm_core.building import OperationProfile
        from epsm_core.profile_resolution import resolve_operating_profile
        from epsm_core.specs import ScheduleSpec
        from epsm_data.profiles import select_operating_profile
    except ImportError as error:
        raise AuthoringUnavailable("Making programmes needs EPSM Core and EPSM Data on the Studio server.") from error
    return OperationProfile, ScheduleSpec, resolve_operating_profile, select_operating_profile


def versions() -> dict:
    from importlib.metadata import version

    return {name: version(name) for name in ("epsm_core", "epsm_data")}


def _calendar(days: int) -> dict:
    """2023's weekdays without summer (3 Jul to 4 Aug) and 18 to 31 Dec, cut to ``days``.

    The same drawing calendar as scripts/export_operating_schedules.py, so the
    week a student starts from is the week the Operating schedules view shows.
    """
    every = (dt.date(YEAR, 1, 1) + dt.timedelta(n) for n in range(365))
    active = [
        d
        for d in every
        if d.weekday() < 5 and not dt.date(YEAR, 7, 3) <= d <= dt.date(YEAR, 8, 4) and d < dt.date(YEAR, 12, 18)
    ]
    return {
        "calendar_year": YEAR,
        "active_dates": [d.isoformat() for d in active[:days]],
        "calendar_source": "Studio's drawing calendar: 2023 weekdays without summer and late December",
    }


def base_operation(use: str):
    """The use's operation as EPSM Core resolves it for the drawing calendar."""
    if use not in USES:
        raise AuthoringError(f"Choose one of the building uses {', '.join(USES)}.")
    _, _, resolve, select = _packages()
    profile = select(use)
    days = profile.to_dict()["values"].get("reference_active_days")
    return resolve(profile, calendar=_calendar(days) if days else {"calendar_year": YEAR}).operation


def _week(schedule, *, average: bool) -> dict[str, list[float]]:
    """A schedule's weekday, Saturday and Sunday.

    With ``average``, each hour is that day type's mean over the whole year, so
    a repeating week adds up to the same year (homes, whose equipment and hot
    water follow the month). Otherwise it is the drawn week in March, a week of
    normal use (offices and schools, whose holidays a repeating week leaves out).
    """
    hours = schedule.hourly(YEAR)
    if not average:
        start = (WEEK_START - dt.date(YEAR, 1, 1)).days * 24
        day = lambda offset: [round(value, 4) for value in hours[start + offset * 24 : start + offset * 24 + 24]]  # noqa: E731
        return {"weekday": day(0), "saturday": day(5), "sunday": day(6)}
    kinds = {"weekday": range(5), "saturday": (5,), "sunday": (6,)}
    days = [dt.date(YEAR, 1, 1) + dt.timedelta(n) for n in range(365)]
    result = {}
    for name, weekdays in kinds.items():
        chosen = [n for n, day in enumerate(days) if day.weekday() in weekdays]
        result[name] = [round(sum(hours[n * 24 + h] for n in chosen) / len(chosen), 4) for h in range(24)]
    return result


def _averaged(use: str) -> bool:
    return use in ("multi_family", "single_family")


def starting_point(use: str) -> dict:
    """What the editor opens with: the use's values and its week, day by day."""
    operation = base_operation(use)
    return {
        "use": use,
        "values": {key: getattr(operation, key) for key in VALUES},
        "schedules": {key: _week(getattr(operation, key), average=_averaged(use)) for key in _drawn(operation)},
        "totals": totals(operation),
    }


def _drawn(operation) -> list[str]:
    return [key for key in SCHEDULES if key != "cooling_setpoint" or operation.cooling_enabled]


def _weekly(days: dict[str, Any], source: str) -> dict:
    if not isinstance(days, dict) or set(days) != set(DAYS):
        raise AuthoringError("Each schedule needs a weekday, a Saturday and a Sunday.")
    for name in DAYS:
        hours = days[name]
        if not (isinstance(hours, list) and len(hours) == 24 and all(isinstance(v, (int, float)) for v in hours)):
            raise AuthoringError("Each day of a schedule needs 24 hourly values.")
    weekday, saturday, sunday = (list(map(float, days[name])) for name in DAYS)
    return {"source": source, "values": weekday, "weekday_values": [weekday] * 5 + [saturday, sunday]}


def totals(operation) -> dict:
    """What a year of this operation adds up to, per m² of floor."""
    hours = {key: getattr(operation, key).hourly(YEAR) for key in SCHEDULES}
    occupied = sum(hours["occupancy_fraction"])
    return {
        "occupied_hours": round(occupied),
        "people_kwh_m2": round(operation.occupant_density_per_m2 * operation.occupant_activity_w * occupied / 1000, 2),
        "equipment_kwh_m2": round(operation.equipment_gain_w_m2 * sum(hours["equipment_fraction"]) / 1000, 2),
        "lighting_kwh_m2": round(operation.lighting_gain_w_m2 * sum(hours["lighting_fraction"]) / 1000, 2),
        "dhw_kwh_m2": round(operation.dhw_kwh_m2_year, 2),
        "mean_heating_setpoint": round(sum(hours["heating_setpoint"]) / len(hours["heating_setpoint"]), 2),
    }


def _message(error: Exception) -> str:
    errors = getattr(error, "errors", None)
    if not callable(errors):
        return str(error)
    parts = []
    for item in errors():
        message = str(item.get("msg", "")).removeprefix("Value error, ")
        field = ".".join(str(part) for part in item.get("loc", ()) if not isinstance(part, int))
        parts.append(message if not field or field in message else f"{field}: {message}")
    return " ".join(dict.fromkeys(parts)) or str(error)


def check(use: str, values: dict[str, Any], schedules: dict[str, Any], *, record_id=None) -> Checked:
    """Build the operation from the student's ``values`` and ``schedules``.

    ``values`` may give any of ``VALUES``; ``schedules`` maps any of the drawn
    ``SCHEDULES`` to ``{"weekday", "saturday", "sunday"}``, 24 values each.
    What is left out keeps the use's own value or week. Raises
    ``AuthoringError`` with EPSM Core's own message when a value is not valid.
    """
    OperationProfile, ScheduleSpec, _, _ = _packages()
    base = base_operation(use)
    unknown = set(values) - set(VALUES) or set(schedules) - set(_drawn(base))
    if unknown:
        raise AuthoringError(f"This programme can't change {', '.join(sorted(unknown))}.")
    source = f"{SOURCE} {record_id}" if record_id else SOURCE
    document = base.model_dump(mode="json")
    document.update(values)
    # Every schedule becomes one repeating week, so no calendar year is left in the operation.
    for key in type(base).model_fields:
        current = getattr(base, key)
        if isinstance(current, ScheduleSpec):
            days = schedules.get(key) or _week(current, average=_averaged(use))
            document[key] = _weekly(days, source)
    try:
        operation = OperationProfile.model_validate(document)
        result = totals(operation)
    except ValueError as error:
        raise AuthoringError(_message(error)) from error
    return Checked(
        operation=operation.model_dump(mode="json"),
        totals=result,
        base_totals=totals(base),
        versions=versions(),
    )


def programme_id(operation: Any) -> str | None:
    """The saved programme an ``operation`` binding value came from, or None."""
    if not isinstance(operation, dict):
        return None
    occupancy = operation.get("occupancy_fraction")
    source = occupancy.get("source") if isinstance(occupancy, dict) else None
    if isinstance(source, str) and source.startswith(f"{SOURCE} ") and len(source) > len(SOURCE) + 1:
        return source[len(SOURCE) + 1 :]
    return None
