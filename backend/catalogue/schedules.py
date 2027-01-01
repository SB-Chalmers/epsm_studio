# SPDX-License-Identifier: MIT
"""The hourly operating schedules of an operating profile, as EPSM Core resolves them.

EPSM Data gives a profile's inputs (hours in use, set points, yearly electricity) and EPSM
Core turns them into the schedules a simulation uses. The days in use are EPSM Data's Swedish
calendar for the year asked for, so public holidays and breaks are in.
"""

from __future__ import annotations

import datetime as dt
from functools import lru_cache
from typing import Any

from epsm_core.profile_resolution import resolve_operating_profile
from epsm_core.specs import ScheduleSpec
from epsm_data.profiles import select_operating_profile
from epsm_data.swedish_calendar import swedish_active_dates

from .content import OPERATING_USES, NotInCatalogue

FIRST_YEAR, LAST_YEAR = 2000, 2100
# Each schedule, and the value of the operation it scales with that value's unit.
# A set point is a temperature in itself.
SCHEDULES = {
    "occupancy": ("occupancy_fraction", "occupant_density_per_m2", "people/m2"),
    "equipment": ("equipment_fraction", "equipment_gain_w_m2", "W/m2"),
    "lighting": ("lighting_fraction", "lighting_gain_w_m2", "W/m2"),
    "domestic_hot_water": ("dhw_fraction", None, "fraction"),
    "heating_setpoint": ("heating_setpoint", None, "degC"),
    "cooling_setpoint": ("cooling_setpoint", None, "degC"),
}


class NoSchedules(LookupError):
    """The EPSM Core on this server can't turn this profile into schedules."""


@lru_cache(maxsize=64)
def schedules(use: str, year: int, standard: str = "sveby", era: str | None = None) -> dict[str, Any]:
    """The year's hourly schedules for one building use, 1 January 00-01 first."""
    if use not in OPERATING_USES:
        raise NotInCatalogue(use)
    profile = select_operating_profile(use, standard=standard, era=era)
    days = profile.to_dict()["values"].get("reference_active_days")
    calendar: dict[str, Any] = {"calendar_year": year}
    if days:
        calendar["active_dates"] = [day.isoformat() for day in swedish_active_dates(year, days, use)]
        calendar["calendar_source"] = "epsm_data.swedish_calendar.swedish_active_dates"
    try:
        resolved = resolve_operating_profile(profile, calendar=calendar)
    except ValueError as error:
        raise NoSchedules(str(error)) from error
    operation = resolved.operation
    result = {}
    for name, (field, scales, unit) in SCHEDULES.items():
        if name == "cooling_setpoint" and not operation.cooling_enabled:
            continue
        peak = getattr(operation, scales) if scales else None
        result[name] = _schedule(getattr(operation, field), year, unit, peak)
    airflow = resolved.assumptions.get("airflow", {})
    if airflow.get("mechanical_vent_fraction") is not None:
        fraction = ScheduleSpec.model_validate(airflow["mechanical_vent_fraction"])
        result["ventilation"] = _schedule(fraction, year, "l/s per m2", airflow.get("mechanical_vent_l_s_m2"))
    return {
        "use": use,
        "operating_profile_id": resolved.profile_id,
        "year": year,
        "hours": 8784 if _leap(year) else 8760,
        "active_days": calendar.get("active_dates"),
        "heat_per_person_w": operation.occupant_activity_w,
        "domestic_hot_water_kwh_m2_year": operation.dhw_kwh_m2_year,
        "schedules": result,
    }


def _leap(year: int) -> bool:
    return dt.date(year, 12, 31).timetuple().tm_yday == 366


def _schedule(schedule: ScheduleSpec, year: int, unit: str, peak: float | None) -> dict[str, Any]:
    hours = [round(float(value), 4) for value in schedule.hourly(year)]
    return {
        "unit": unit,
        "peak": None if peak is None else round(float(peak), 4),
        "values_are": "fraction of the peak" if peak is not None else unit,
        "values": hours,
    }
