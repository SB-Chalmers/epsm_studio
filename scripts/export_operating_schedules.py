# SPDX-License-Identifier: MIT
"""Write the operating schedules the Material Database draws, from the pinned packages.

For each use EPSM Data has an operating profile for (multi-family, single-family,
office, school), this asks EPSM Data for the profile
(``epsm_data.profiles.select_operating_profile``) and EPSM Core to turn it into the
operation a simulation uses (``epsm_core.profile_resolution.resolve_operating_profile``).
It then reads Core's own hourly values (``ScheduleSpec.hourly``) for one week and the
monthly means, so the charts show what the engines run, not a second reading of the
profile's text.

Office and school profiles need a calendar with the source's number of normal-use
days. Core never invents one, so this script uses 2023's weekdays without five summer
weeks and the last two weeks of December, cut to that number of days. The week drawn
(6 to 12 March 2023) is a normal week in that calendar; the monthly means show the
calendar.

Usage:
    python scripts/export_operating_schedules.py           # write the file
    python scripts/export_operating_schedules.py --check   # fail if it is out of date

Run it with the packages in ``worker/epsm-packages.json`` installed, and again whenever
the epsm_core or epsm_data pin changes.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path

from epsm_core.profile_resolution import resolve_operating_profile
from epsm_core.specs import ScheduleSpec
from epsm_data.profiles import select_operating_profile

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "frontend" / "src" / "data" / "epsm-operating-schedules.json"
YEAR = 2023
WEEK_START = dt.date(YEAR, 3, 6)  # a Monday
USES = {
    "multi_family": "Multi-family building",
    "single_family": "Single-family house",
    "office": "Office",
    "school": "School",
}
# Core's schedule fields, what they scale, and their unit once scaled.
SCHEDULES = {
    "occupancy_fraction": "People present",
    "lighting_fraction": "Lighting",
    "equipment_fraction": "Equipment",
    "dhw_fraction": "Hot water",
    "heating_setpoint": "Heating setpoint",
    "cooling_setpoint": "Cooling setpoint",
}
VALUES = {
    "occupant_density_per_m2": ("People", "per m²"),
    "occupant_activity_w": ("Heat per person", "W"),
    "equipment_gain_w_m2": ("Equipment", "W/m²"),
    "lighting_gain_w_m2": ("Lighting", "W/m²"),
    "dhw_kwh_m2_year": ("Hot water", "kWh/m² a year"),
}


def calendar(days: int) -> dict:
    """2023's weekdays without summer (3 Jul to 4 Aug) and 18 to 31 Dec, cut to ``days``."""
    every = (dt.date(YEAR, 1, 1) + dt.timedelta(n) for n in range(365))
    active = [d for d in every if d.weekday() < 5 and not dt.date(YEAR, 7, 3) <= d <= dt.date(YEAR, 8, 4)
              and d < dt.date(YEAR, 12, 18)]
    if len(active) < days:
        raise SystemExit(f"The drawing calendar has {len(active)} weekdays; the profile needs {days}")
    return {"calendar_year": YEAR, "active_dates": [d.isoformat() for d in active[:days]],
            "calendar_source": "Studio's drawing calendar: 2023 weekdays without summer and late December"}


def week(schedule: ScheduleSpec) -> list[float]:
    hours = schedule.hourly(YEAR)
    start = (WEEK_START - dt.date(YEAR, 1, 1)).days * 24
    return [round(value, 4) for value in hours[start:start + 168]]


def monthly(schedule: ScheduleSpec) -> list[float]:
    hours = schedule.hourly(YEAR)
    means, start = [], 0
    for month in range(1, 13):
        end_day = dt.date(YEAR + (month == 12), month % 12 + 1, 1)
        end = (end_day - dt.date(YEAR, 1, 1)).days * 24
        means.append(round(sum(hours[start:end]) / (end - start), 4))
        start = end
    return means


def programme(use: str) -> dict:
    profile = select_operating_profile(use)
    data = profile.to_dict()["values"]
    days = data.get("reference_active_days")
    resolved = resolve_operating_profile(profile, calendar=calendar(days) if days else {"calendar_year": YEAR})
    operation = resolved.operation
    schedules = []
    for field, label in SCHEDULES.items():
        schedule = getattr(operation, field, None)
        if not isinstance(schedule, ScheduleSpec):
            continue
        if field == "cooling_setpoint" and not operation.cooling_enabled:
            continue
        kind = "setpoint" if field.endswith("setpoint") else "fraction"
        schedules.append({"id": field, "label": label, "kind": kind, "week": week(schedule), "monthly": monthly(schedule)})
    airflow = dict(resolved.assumptions.get("airflow", {}))
    fraction = airflow.get("mechanical_vent_fraction")
    if fraction is not None:
        spec = ScheduleSpec.model_validate(fraction)
        schedules.append({"id": "mechanical_vent_fraction", "label": "Ventilation", "kind": "fraction",
                          "week": week(spec), "monthly": monthly(spec)})
    values = [{"id": key, "label": label, "value": round(float(getattr(operation, key)), 4), "unit": unit}
              for key, (label, unit) in VALUES.items() if getattr(operation, key, None) is not None]
    if "mechanical_vent_l_s_m2" in airflow:
        values.append({"id": "mechanical_vent_l_s_m2", "label": "Ventilation", "value": round(float(airflow["mechanical_vent_l_s_m2"]), 4), "unit": "l/s per m²"})
    return {
        "id": use, "label": USES[use], "profile_id": resolved.profile_id,
        "calendar": "normal-use days" if days else "every day",
        "active_days": days, "values": values, "schedules": schedules,
    }


def build() -> dict:
    import epsm_core
    import epsm_data
    return {
        "format": "studio-operating-schedules", "format_version": 1,
        "epsm_core_version": epsm_core.__version__, "epsm_data_version": epsm_data.__version__,
        "year": YEAR, "week_start": WEEK_START.isoformat(),
        "programmes": [programme(use) for use in USES],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="fail if the file is out of date")
    args = parser.parse_args()
    text = json.dumps(build(), indent=1, ensure_ascii=False) + "\n"
    if args.check:
        if not TARGET.exists() or TARGET.read_text() != text:
            print(f"{TARGET.relative_to(ROOT)} is out of date: run scripts/export_operating_schedules.py", file=sys.stderr)
            return 1
        return 0
    TARGET.write_text(text)
    print(f"wrote {TARGET.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
