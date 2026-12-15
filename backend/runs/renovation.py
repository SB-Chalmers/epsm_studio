# SPDX-License-Identifier: MIT
"""Package studies: buildings × renovation packages × stages through ``epsm.evaluate``.

A study whose workflow has a ``renovation`` block compares the existing building
with renovation packages from EPSM Data, run on the workers through
``epsm_workflows.portfolio``. This module checks the block, turns it into EPSM
packages on the worker, and shapes epsm's result rows for the API. Nothing here
imports EPSM at module level: the web image has only epsm_data.
"""

from __future__ import annotations

from functools import lru_cache
from itertools import pairwise
from typing import Any

MAX_PACKAGES = 8
DEFAULT_PERIOD_YEARS = 50
# Sanjay's default for epsm.evaluate (15 Dec 2026): 3 % real.
DEFAULT_DISCOUNT_RATE = 0.03

# epsm.portfolio_results.COLUMNS that Studio keeps per row, in this order.
ROW_FIELDS = (
    "building",
    "package",
    "package_id",
    "stage",
    "stage_name",
    "year",
    "status",
    "measures",
    "engine",
    "reference_area_m2",
    "delivered_kwh",
    "delivered_kwh_m2",
    "energy_saving_kwh",
    "carbon_a1_a5_kgco2e",
    "carbon_b4_kgco2e",
    "carbon_b6_kgco2e",
    "carbon_c_kgco2e",
    "carbon_total_kgco2e",
    "carbon_saving_kgco2e",
    "carbon_payback_years",
    "investment",
    "energy_cost_per_year",
    "global_cost",
    "cost_payback_years",
    "currency",
    "missing",
    "not_applicable",
    "limits",
)
COVERAGE_KEYS = (
    "energy",
    "carbon_a1_a5",
    "carbon_b4",
    "carbon_b6",
    "carbon_c",
    "investment",
    "energy_cost",
    "replacement_cost",
)
LIST_FIELDS = ("measures", "missing", "not_applicable", "limits")


def block(document: dict[str, Any]) -> dict[str, Any] | None:
    """The study's renovation block, or None for a study of variants."""
    workflow = document.get("workflow") if isinstance(document, dict) else None
    value = workflow.get("renovation") if isinstance(workflow, dict) else None
    return value if value is not None else None


def kind(document: dict[str, Any]) -> str:
    return "packages" if block(document) is not None else "variants"


@lru_cache(maxsize=1)
def _known_ids() -> tuple[set[str], set[str]] | None:
    """Data's package and candidate ids at the installed pin, or None without Data."""
    try:
        from epsm_data import Catalogue, RenovationCatalogue
    except ImportError:
        return None
    renovations = RenovationCatalogue.load(Catalogue.load())
    packages = {p.package_id for p in renovations.packages}
    candidates = {c.candidate_id for c in renovations}
    return packages, candidates


def _check_simple(package: Any, where: str, known) -> str | None:
    if not isinstance(package, dict):
        return f"{where} must be a package."
    if package.get("kind") == "standard":
        package_id = package.get("package_id")
        if not isinstance(package_id, str) or not package_id:
            return f"{where} needs the id of one of EPSM Data's packages."
        if known is not None and package_id not in known[0]:
            return f"{where}: EPSM Data has no package {package_id!r}. Choose one of {', '.join(sorted(known[0]))}."
        return None
    if package.get("kind") == "measures":
        name, measures = package.get("name"), package.get("measures")
        if not isinstance(name, str) or not name.strip():
            return f"{where} needs a name."
        if not isinstance(measures, list) or not measures or not all(isinstance(m, str) and m for m in measures):
            return f"{where} ({name}) needs at least one measure."
        if len(set(measures)) != len(measures):
            return f"{where} ({name}) lists a measure twice."
        if known is not None:
            unknown = [m for m in measures if m not in known[1]]
            if unknown:
                return f"{where} ({name}): EPSM Data has no measure {unknown[0]!r}."
        return None
    return f"{where} must be a standard package or a list of measures."


def check(document: dict[str, Any], *, ids: bool = True) -> str | None:
    """Return a plain reason the renovation block can't run, or None when it can.

    With ``ids``, package and measure ids are checked against the EPSM Data
    catalogue installed with the backend (the worker's pin).
    """
    value = block(document)
    if value is None:
        return None
    if not isinstance(value, dict):
        return "The study's renovation packages must be a JSON object."
    packages = value.get("packages")
    if not isinstance(packages, list) or not packages:
        return "Choose at least one renovation package to compare with the building as it is."
    if len(packages) > MAX_PACKAGES:
        return f"A study compares at most {MAX_PACKAGES} packages."
    period = value.get("period_years", DEFAULT_PERIOD_YEARS)
    if isinstance(period, bool) or not isinstance(period, int) or not 1 <= period <= 100:
        return "The assessment period must be a whole number of years between 1 and 100."
    start = value.get("start_year")
    if start is not None and (isinstance(start, bool) or not isinstance(start, int) or not 1900 <= start <= 2200):
        return "The start year must be a calendar year."
    rate = value.get("discount_rate", DEFAULT_DISCOUNT_RATE)
    if isinstance(rate, bool) or not isinstance(rate, (int, float)) or not 0 <= rate <= 0.2:
        return "The discount rate must be between 0 and 0.2 (0 to 20 %)."
    known = _known_ids() if ids else None
    names = []
    for number, package in enumerate(packages, 1):
        where = f"Package {number}"
        if isinstance(package, dict) and package.get("kind") == "staged":
            name, stages = package.get("name"), package.get("stages")
            if not isinstance(name, str) or not name.strip():
                return f"{where} needs a name."
            if not isinstance(stages, list) or len(stages) < 2:
                return f"{where} ({name}) needs at least two stages; use a single package otherwise."
            years = []
            for step, stage in enumerate(stages, 1):
                year = stage.get("year") if isinstance(stage, dict) else None
                if isinstance(year, bool) or not isinstance(year, int) or not 1900 <= year <= 2200:
                    return f"{where} ({name}), stage {step} needs a calendar year."
                years.append(year)
                problem = _check_simple(stage.get("package"), f"{where} ({name}), stage {step}", known)
                if problem:
                    return problem
            if any(later <= earlier for earlier, later in pairwise(years)):
                return f"{where} ({name}): stage years must increase."
            if start is not None and years[0] < start:
                return f"{where} ({name}) starts in {years[0]}, before the study's start year {start}."
            names.append(name)
            continue
        problem = _check_simple(package, where, known)
        if problem:
            return problem
        names.append(package.get("name") or package.get("package_id"))
    if len(set(names)) != len(names):
        return "Give each package its own name."
    return None


def _simple(package: dict[str, Any]):
    from epsm import RenovationPackage

    if package["kind"] == "standard":
        return RenovationPackage.standard(package["package_id"])
    return RenovationPackage(package["name"], package["measures"])


def to_epsm(document: dict[str, Any]) -> list:
    """The study's packages as epsm ``RenovationPackage`` and ``StagedPackage`` (worker only)."""
    from epsm import StagedPackage

    packages = []
    for package in block(document)["packages"]:
        if package["kind"] == "staged":
            packages.append(
                StagedPackage(package["name"], [(s["year"], _simple(s["package"])) for s in package["stages"]])
            )
        else:
            packages.append(_simple(package))
    return packages


def options(document: dict[str, Any]) -> dict[str, Any]:
    value = block(document) or {}
    return {
        "period": value.get("period_years", DEFAULT_PERIOD_YEARS),
        "discount_rate": value.get("discount_rate", DEFAULT_DISCOUNT_RATE),
    }


def package_ids(document: dict[str, Any], names: dict[str, str] | None = None) -> dict[tuple[str, int], str]:
    """Data package id per (package name, stage), for standard packages and stages.

    ``names`` gives Data's name per package id (epsm names a standard package
    after Data's record); a single package's rows are stage 1.
    """
    names = names or {}
    found = {}
    for package in (block(document) or {}).get("packages", []):
        if package.get("kind") == "standard":
            package_id = package["package_id"]
            found[(names.get(package_id, package_id), 1)] = package_id
        elif package.get("kind") == "staged":
            for step, stage in enumerate(package.get("stages", []), 1):
                inner = stage.get("package") or {}
                if inner.get("kind") == "standard":
                    found[(package["name"], step)] = inner["package_id"]
    return found


def standard_names(document: dict[str, Any]) -> dict[str, str]:
    """epsm's name for each standard package the study names (worker only)."""
    from epsm import RenovationPackage

    found = {}
    for package in (block(document) or {}).get("packages", []):
        inner = (
            [s.get("package") or {} for s in package.get("stages", [])]
            if package.get("kind") == "staged"
            else [package]
        )
        for item in inner:
            if item.get("kind") == "standard":
                found[item["package_id"]] = RenovationPackage.standard(item["package_id"]).name
    return found


def _plain(value):
    if isinstance(value, float) and value != value:  # NaN is unknown
        return None
    if isinstance(value, tuple):
        return [_plain(v) for v in value]
    if isinstance(value, list):
        return [_plain(v) for v in value]
    if isinstance(value, dict):
        return {k: _plain(v) for k, v in value.items()}
    return value


def shape_row(row: dict[str, Any], ids: dict[tuple[str, int], str]) -> dict[str, Any]:
    """One epsm result row as the API gives it: Studio's fields, coverage always complete."""
    shaped = {}
    for name in ROW_FIELDS:
        value = _plain(row.get(name))
        if name in LIST_FIELDS:
            value = [str(v) for v in value or []]
        shaped[name] = value
    if row.get("package") == "Baseline":
        shaped["package_id"] = None
    else:
        shaped["package_id"] = ids.get((row.get("package"), row.get("stage")))
    # epsm's rows carry coverage as a dict; its data frame splits it into coverage_* columns.
    coverage = row.get("coverage") if isinstance(row.get("coverage"), dict) else {}
    shaped["coverage"] = {
        key: _plain(coverage.get(key, row.get(f"coverage_{key}"))) or "excluded" for key in COVERAGE_KEYS
    }
    return shaped
