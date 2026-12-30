# SPDX-License-Identifier: MIT
"""A run's results as an Excel workbook a student can open and chart.

The first sheet is the results table. Each hourly result then has its own sheet:
the hours of the year down the first column, and one column per building. A study
with several versions, engines or weather files gets a column for each combination.
The last sheet says what every sheet holds.
"""

from __future__ import annotations

import csv
import json
import re
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import IO, Any

import numpy as np
import xlsxwriter

from . import renovation
from .models import Run, RunCase

OUTDOOR = "outdoor_temperature_c"
INDOOR = "indoor_temperature_c"
ZONE_TEMPERATURE = "Zone Mean Air Temperature::"


@dataclass(frozen=True)
class HourlyResult:
    """One hourly sheet: what it is called, its unit and its meaning."""

    title: str
    unit: str
    description: str

    @property
    def sheet(self) -> str:
        """The sheet's name with its unit; Excel allows 31 characters."""
        return f"{self.title} ({self.unit})"


HOURLY = {
    "space_heating_demand_kwh": HourlyResult(
        "Heating demand", "kWh", "Heat the heating system must supply to keep the rooms at their set point."
    ),
    "cooling_demand_kwh": HourlyResult(
        "Cooling demand", "kWh", "Heat the cooling system must remove to keep the rooms at their set point."
    ),
    "dhw_load_kwh": HourlyResult("Hot water demand", "kWh", "Heat needed to warm the domestic hot water."),
    INDOOR: HourlyResult(
        "Indoor temperature",
        "°C",
        "Average air temperature in the building. For EnergyPlus, the plain average of the model's zones.",
    ),
    OUTDOOR: HourlyResult("Outdoor temperature", "°C", "Air temperature in the weather file."),
    "space_heating_carrier_input_kwh": HourlyResult(
        "Energy for heating", "kWh", "Energy the heating system uses for space heating."
    ),
    "dhw_carrier_input_kwh": HourlyResult(
        "Energy for hot water", "kWh", "Energy the heating system uses for hot water."
    ),
    "ventilation_fan_electricity_kwh": HourlyResult(
        "Fan electricity", "kWh", "Electricity used by the ventilation fans."
    ),
    "net_distribution_loss_kwh": HourlyResult(
        "Heat distribution losses", "kWh", "Heat lost from pipes and ducts between the heat source and the rooms."
    ),
    "fvp_heat_kwh": HourlyResult("Heat pump heat", "kWh", "Heat the exhaust-air heat pump delivers."),
    "fvp_electricity_kwh": HourlyResult(
        "Heat pump electricity", "kWh", "Electricity the exhaust-air heat pump's compressor uses."
    ),
    "backup_input_kwh": HourlyResult("Backup heater energy", "kWh", "Energy bought for the backup heater."),
    "fvp_extracted_heat_kwh": HourlyResult(
        "Heat from exhaust air", "kWh", "Heat the heat pump takes out of the ventilation air."
    ),
    "pv_generation_kwh": HourlyResult("Solar electricity", "kWh", "Electricity the solar panels generate."),
    "ideal_thermal_load_kwh": HourlyResult("Heating and hot water", "kWh", "Heating demand plus hot water demand."),
}

# Results every workbook leaves out unless the study asks for them: they only add up other sheets.
ONLY_IF_RECORDED = {"ideal_thermal_load_kwh"}

MAX_COLUMNS = 400
"""Hourly columns in one workbook, over all its sheets: about 3.5 million values,
which is still a file Excel opens and the server writes in well under a minute."""

ENGINES = {"epsm_rc": "EPSM RC", "energyplus": "EnergyPlus"}

# What a study can vary, as the Inputs step names it (frontend/src/study/inputs.ts).
INPUTS = {
    "facade.glazing.u_value_w_m2k": ("Window U-value", " W/(m²·K)"),
    "facade.default_wwr": ("Window-to-wall ratio", ""),
    "hvac.airflow.envelope_infiltration_l_s_m2": ("Air leakage", " L/(s·m²)"),
    "geometry.orientation_deg": ("Orientation", "°"),
}

PACKAGE_COLUMNS = {
    "building": "Building",
    "package": "Package",
    "stage": "Stage",
    "stage_name": "Stage name",
    "year": "Year",
    "status": "Status",
    "measures": "Measures",
    "engine": "Engine",
    "reference_area_m2": "Floor area (m²)",
    "delivered_kwh": "Delivered energy (kWh/year)",
    "delivered_kwh_m2": "Delivered energy (kWh/m² per year)",
    "energy_saving_kwh": "Energy saving (kWh/year)",
    "carbon_a1_a5_kgco2e": "Climate impact, new materials A1–A5 (kg CO₂e)",
    "carbon_b4_kgco2e": "Climate impact, replacements B4 (kg CO₂e)",
    "carbon_b6_kgco2e": "Climate impact, energy use B6 (kg CO₂e)",
    "carbon_c_kgco2e": "Climate impact, end of life C (kg CO₂e)",
    "carbon_total_kgco2e": "Climate impact, total (kg CO₂e)",
    "carbon_saving_kgco2e": "Climate saving (kg CO₂e)",
    "carbon_payback_years": "Climate payback (years)",
    "investment": "Investment",
    "energy_cost_per_year": "Energy cost per year",
    "global_cost": "Global cost",
    "cost_payback_years": "Cost payback (years)",
    "currency": "Currency",
    "missing": "Missing data",
    "not_applicable": "Not applicable",
    "limits": "Limits",
}


def output_heading(name: str, unit: str = "") -> str:
    """An output's name in EPSM Core's words, with its unit, for the results table."""
    if name == "delivered_energy":
        return "Delivered energy (kWh/year)"
    try:
        from epsm_core.outputs import output_label

        label = output_label(name)[0]
    except (ImportError, KeyError):
        return name
    unit = {"C": "°C", "kWh/m2": "kWh/m² per year", "kWh": "kWh/year"}.get(unit, unit)
    return f"{label} ({unit})" if unit else label


def version_title(case: RunCase, constructions: dict[str, str], programmes: dict[str, str]) -> str:
    """A version as the student set it up: "As it is", or what it changes."""
    if not case.scenario_id or case.scenario_id == "baseline":
        return "As it is"
    parts = []
    for binding, value in (case.parameters or {}).items():
        if binding == "envelope.construction_set":
            parts.append(constructions.get((value or {}).get("version_id"), "Own construction"))
        elif binding == "operation":
            parts.append(programmes.get((value or {}).get("programme_id"), "Own programme"))
        else:
            title, unit = INPUTS.get(binding, (binding, ""))
            parts.append(f"{title} {value:.4g}{unit}" if isinstance(value, int | float) else f"{title} {value}")
    return ", ".join(parts) or case.scenario_id


@dataclass(frozen=True)
class CaseNames:
    building: str
    version: str
    engine: str
    weather: str


def case_names(run: Run, cases: list[RunCase]) -> list[CaseNames]:
    """Every case in the student's own words."""
    from constructions.models import Construction
    from programmes.models import Programme

    buildings = {b.get("id"): b.get("name") for b in run.study.project.buildings if isinstance(b, dict)}
    constructions = {str(i): name for i, name in Construction.objects.filter(owner=run.owner).values_list("id", "name")}
    programmes = {str(i): name for i, name in Programme.objects.filter(owner=run.owner).values_list("id", "name")}
    return [
        CaseNames(
            buildings.get(case.building_id) or case.building_id,
            version_title(case, constructions, programmes),
            ENGINES.get(case.engine, case.engine),
            case.weather_id,
        )
        for case in cases
    ]


def column_titles(names: list[CaseNames]) -> list[str]:
    """One title per case: the building, plus whatever else differs between the cases."""
    varies = [f for f in ("version", "engine", "weather") if len({getattr(n, f) for n in names}) > 1]
    return unique(" · ".join([n.building, *(getattr(n, f) for f in varies)]) for n in names)


def unique(titles: Iterable[str]) -> list[str]:
    """The titles with a number after each repeated one, so no two columns share a title."""
    seen: set[str] = set()
    result = []
    for title in titles:
        candidate, number = title, 1
        while candidate in seen:
            number += 1
            candidate = f"{title} ({number})"
        seen.add(candidate)
        result.append(candidate)
    return result


class Bundle:
    """The hourly part of one case's saved evaluation bundle, read when a sheet needs it."""

    def __init__(self, folder: Path):
        self.folder = folder.resolve()
        arrays = json.loads(self._file("manifest.json").read_text())["arrays"]
        self._hourly = {name: reference["path"] for name, reference in arrays["hourly"].items()}
        self._zones = [path for name, path in self._hourly.items() if name.startswith(ZONE_TEMPERATURE)]
        self.hours: list[str] = self._load(arrays["time_axis"]["path"]).astype(str).tolist()

    def _file(self, relative: str) -> Path:
        path = (self.folder / relative).resolve()
        if not path.is_relative_to(self.folder):
            raise ValueError("A result file lies outside its bundle")
        return path

    def _load(self, relative: str) -> np.ndarray:
        return np.load(self._file(relative), allow_pickle=False)

    def has(self, name: str) -> bool:
        if name == OUTDOOR:
            return self._file("weather.epw").is_file()
        return name in self._hourly or (name == INDOOR and bool(self._zones))

    def values(self, name: str) -> np.ndarray | None:
        """One result for every hour, or None when this case doesn't have it."""
        if not self.has(name):
            return None
        if name == OUTDOOR:
            with self._file("weather.epw").open(encoding="utf-8", errors="replace", newline="") as weather:
                values = np.array([float(row[6]) for row in list(csv.reader(weather))[8:] if len(row) > 6])
        elif name in self._hourly:
            values = self._load(self._hourly[name])
        else:
            values = np.mean([self._load(path) for path in self._zones], axis=0)
        return values if len(values) == len(self.hours) else None


def open_bundles(root: Path, cases: list[RunCase]) -> dict[int, Bundle]:
    """The saved hourly results by position in ``cases``, for the cases that have them."""
    root = root.resolve()
    bundles = {}
    for position, case in enumerate(cases):
        folder = (root / case.bundle).resolve()
        if case.bundle and folder.is_relative_to(root) and (folder / "manifest.json").is_file():
            bundles[position] = Bundle(folder)
    return bundles


def choose_sheets(bundles: dict[int, Bundle], recorded: list[str]) -> tuple[list[str], list[str]]:
    """The hourly results to write and those left out to keep the file usable.

    What the study records comes first, so a very large study keeps what it asked for.
    """
    found = [name for name in HOURLY if any(b.has(name) for b in bundles.values())]
    found = [name for name in found if name in recorded or name not in ONLY_IF_RECORDED]
    found.sort(key=lambda name: name not in recorded)
    chosen, left_out, columns = [], [], 0
    for name in found:
        width = 1 if name == OUTDOOR else len(bundles)
        if chosen and columns + width > MAX_COLUMNS:
            left_out.append(name)
        else:
            chosen.append(name)
            columns += width
    return chosen, left_out


def write_workbook(run: Run, root: Path, target: IO[bytes]) -> None:
    """Write the run's results to ``target``; ``root`` is the folder that holds its case bundles."""
    cases = list(run.cases.all())
    names = case_names(run, cases)
    # Cells keep to plain values: a building named "=1+1" stays that text.
    options = {"constant_memory": True, "strings_to_formulas": False, "strings_to_urls": False}
    book = xlsxwriter.Workbook(target, options)
    head = book.add_format({"bold": True, "text_wrap": True, "valign": "top", "bottom": 1, "bg_color": "#EDEDE8"})
    about: list[tuple[str, str, str]] = []

    if renovation.kind(run.document) == "packages":
        write_packages(book, head, cases, names)
        about.append(
            ("Results", "", "One row per building, package and stage. An empty cell is not known, never zero.")
        )
        chosen, left_out = [], []
    else:
        write_results(book, head, run, cases, names)
        about.append(("Results", "", "One row per building, version and engine, for the whole year."))
        bundles = open_bundles(root, cases)
        chosen, left_out = choose_sheets(bundles, recorded_hourly(run.document))
        titles = column_titles(names)
        for name in chosen:
            write_hourly(book, head, name, bundles, titles, names)
            result = HOURLY[name]
            about.append((result.sheet, result.unit, f"{result.description} One value per hour."))
    write_about(book, head, run, about, bool(chosen), [HOURLY[name].sheet for name in left_out])
    book.close()


def recorded_hourly(document: dict[str, Any]) -> list[str]:
    outputs = (document.get("workflow") or {}).get("outputs")
    if not isinstance(outputs, list):
        return ["space_heating_demand_kwh"]
    return [o["name"] for o in outputs if isinstance(o, dict) and o.get("resolution") == "hourly" and "name" in o]


def write_results(book, head, run: Run, cases: list[RunCase], names: list[CaseNames]) -> None:
    from .api import annual_values, output_names

    outputs = (run.document.get("workflow") or {}).get("outputs") or []
    units = {o.get("name"): o.get("unit", "") for o in outputs if isinstance(o, dict)}
    recorded = output_names(run.document)
    headings = ["Building", "Version", "Engine", "Weather", *(output_heading(n, units.get(n, "")) for n in recorded)]
    headings += ["Energy performance, primary energy (kWh/m² per year)", "Energy class", "Status"]
    sheet = table_sheet(book, head, "Results", headings)
    number = book.add_format({"num_format": "#,##0.0"})
    for line, (case, name) in enumerate(zip(cases, names, strict=True), 1):
        energy = case.energy or {}
        values, rated = annual_values(energy), energy.get("energy_class") or {}
        status = {RunCase.SUCCEEDED: "Finished", RunCase.FAILED: f"Failed: {case.error or 'no reason given'}"}
        row = [name.building, name.version, name.engine, name.weather, *(values.get(n) for n in recorded)]
        row += [rated.get("etal_kwh_m2"), rated.get("letter"), status.get(case.status, "Not run yet")]
        write_row(sheet, line, row, number)


def write_packages(book, head, cases: list[RunCase], names: list[CaseNames]) -> None:
    headings = [*PACKAGE_COLUMNS.values(), "Energy performance, primary energy (kWh/m² per year)", "Energy class"]
    sheet = table_sheet(book, head, "Results", [*headings, "Error"])
    number = book.add_format({"num_format": "#,##0.0"})
    line = 0
    for case, name in zip(cases, names, strict=True):
        for row in case.rows or [{}]:
            line += 1
            rated = row.get("energyClass") or {}
            shown = {**row, "building": name.building, "engine": name.engine}
            cells = [shown.get(field) for field in PACKAGE_COLUMNS]
            write_row(sheet, line, [*cells, rated.get("etal_kwh_m2"), rated.get("letter"), case.error], number)


def table_sheet(book, head, title: str, headings: list[str]):
    sheet = book.add_worksheet(title)
    for column, heading in enumerate(headings):
        sheet.set_column(column, column, 34 if heading in ("Version", "Measures", "Status") else 20)
    sheet.freeze_panes(1, 1)
    sheet.write_row(0, 0, headings, head)
    return sheet


def write_row(sheet, line: int, values: list[Any], number) -> None:
    for column, value in enumerate(values):
        if isinstance(value, float):
            sheet.write_number(line, column, value, number)
        elif isinstance(value, int):
            sheet.write_number(line, column, value)
        elif isinstance(value, list):
            sheet.write_string(line, column, "; ".join(map(str, value)))
        elif value:
            sheet.write_string(line, column, str(value))


def write_hourly(book, head, name: str, bundles: dict[int, Bundle], titles: list[str], names: list[CaseNames]) -> None:
    """One result: the hours in the first column, then one column per case."""
    result = HOURLY[name]
    hours = next(iter(bundles.values())).hours
    same_year = all(bundle.hours == hours for bundle in bundles.values())
    columns: list[tuple[str, np.ndarray | None]] = []
    if name == OUTDOOR:
        # Every building in one weather file shares its outdoor temperature.
        weather = {names[position].weather: bundle for position, bundle in bundles.items()}
        columns = [(title, bundle.values(name)) for title, bundle in weather.items()]
    else:
        columns = [(titles[position], bundle.values(name)) for position, bundle in bundles.items()]
    columns = [(title, values) for title, values in columns if values is not None]
    length = max(len(values) for _, values in columns)

    sheet = book.add_worksheet(result.sheet)
    sheet.set_column(0, 0, 17, book.add_format({"num_format": "yyyy-mm-dd hh:mm" if same_year else "0"}))
    shown = book.add_format({"num_format": "0.0" if result.unit == "°C" else "0.000"})
    sheet.set_column(1, len(columns), 18, shown)
    sheet.freeze_panes(1, 1)
    sheet.write_row(0, 0, ["Hour" if same_year else "Hour of the year", *(title for title, _ in columns)], head)
    # Six decimals keep the year's sum exact to a fraction of a watt-hour.
    data = [np.round(np.asarray(values, dtype=float), 6).tolist() for _, values in columns]
    for row in range(length):
        if same_year:
            sheet.write_datetime(row + 1, 0, datetime.fromisoformat(hours[row]))
        else:
            sheet.write_number(row + 1, 0, row + 1)
        for column, values in enumerate(data, 1):
            if row < len(values):
                sheet.write_number(row + 1, column, values[row])


def write_about(book, head, run: Run, sheets: list[tuple[str, str, str]], hourly: bool, left_out: list[str]) -> None:
    sheet = table_sheet(book, head, "About", ["Sheet", "Unit", "What it holds"])
    sheet.set_column(2, 2, 110)
    lines = [list(row) for row in sheets]
    if hourly:
        lines.append([])
        lines.append(
            ["Hours", "", "Each value covers the hour that starts at the time shown, in the weather file's time."]
        )
    if left_out:
        lines.append(["Left out", "", f"To keep this file small enough to open: {', '.join(left_out)}."])
    lines += [[], ["Project", "", run.study.project.name]]
    if run.finished_at:
        lines.append(["Calculated", "", run.finished_at.strftime("%Y-%m-%d %H:%M UTC")])
    if run.versions:
        lines.append(["Calculated with", "", ", ".join(f"{name} {version}" for name, version in run.versions.items())])
    for line, values in enumerate(lines, 1):
        for column, value in enumerate(values):
            if value:
                sheet.write_string(line, column, value)


def filename(run: Run) -> str:
    name = re.sub(r"[^\w-]+", "-", run.study.project.name).strip("-").lower()[:60]
    return f"{name or 'study'}-results.xlsx"
