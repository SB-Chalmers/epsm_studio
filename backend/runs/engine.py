# SPDX-License-Identifier: MIT
"""The EPSM side of a run, kept behind a small interface.

The worker image has the EPSM packages; the web image does not, so nothing here
imports them at module level. Tests swap in another engine through
``STUDIO_RUN_ENGINE``.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from collections.abc import Collection
from dataclasses import dataclass, field
from importlib import metadata
from pathlib import Path
from typing import Any, Protocol

from django.conf import settings

from . import renovation

EPSM_PACKAGES = ("epsm", "epsm_core", "epsm_data", "epsm_rc", "epsm_lca", "epsm_workflows", "smhi2epw")


class NotReady(Exception):
    """The study can't run yet. The message says what is missing, in plain words."""


@dataclass(frozen=True)
class CaseOutcome:
    finished: bool
    message: str = ""


VERA_GUIDE_URL = "https://github.com/SB-Chalmers/epsm_studio/blob/main/docs/vera-guide.md"


def too_many_cases(total: int, limit: int) -> str:
    return (
        f"This study has {total} cases. Studio runs at most {limit} in one run. "
        "Run fewer buildings, versions or engines at a time, ask your teacher for a higher limit, "
        f"or run the study on Vera: {VERA_GUIDE_URL}"
    )


@dataclass(frozen=True)
class CaseRecord:
    """One case: what it calculates, how it went and, when it succeeded, its energy."""

    index: int
    building_id: str
    scenario_id: str
    engine: str
    weather_id: str
    status: str
    error: str = ""
    energy: dict[str, Any] | None = None
    bundle: str = ""
    # What this case changes from the building as it is: per input binding, the
    # value, or for a construction set the saved construction it came from.
    parameters: dict[str, Any] = field(default_factory=dict)
    # A package study's rows for this case (runs.renovation.shape_row); None otherwise.
    rows: list[dict[str, Any]] | None = None


def parameter_summary(parameters: dict[str, Any]) -> dict[str, Any]:
    """Keep a case's input values short enough to store and show: a whole
    construction set becomes the `version_id` of the construction it came from,
    a whole operation the `programme_id` of the student's programme."""
    from programmes.authoring import programme_id

    summary = {}
    for binding, value in parameters.items():
        if isinstance(value, dict) and binding == "operation":
            found = programme_id(value)
            value = {"programme_id": found} if found else None
        elif isinstance(value, dict):
            value = {"version_id": value["version_id"]} if isinstance(value.get("version_id"), str) else None
        elif not isinstance(value, (str, int, float, bool)) and value is not None:
            value = None
        summary[binding] = value
    return summary


@dataclass(frozen=True)
class Progress:
    total: int
    succeeded: int
    failed: int


class Engine(Protocol):
    def prepare(self, document: dict[str, Any], directory: Path, *, max_cases: int) -> int:
        """Freeze the study's cases in ``directory`` and return how many there are."""

    def pending(self, directory: Path, *, retry_failed: bool) -> list[int]:
        """Return the cases that still need to run."""

    def run_case(self, directory: Path, index: int, *, timeout: float, retry_failed: bool) -> CaseOutcome:
        """Run one case in its own process, stopping it after ``timeout`` seconds."""

    def progress(self, directory: Path) -> Progress: ...

    def versions(self) -> dict[str, str]: ...

    def cases(self, directory: Path, only: Collection[int] | None = None) -> list[CaseRecord]:
        """The run's cases in plan order, with results where they exist: every case, or those in ``only``."""


class EpsmWorkflowsEngine:
    """Runs a study document through epsm_workflows' prepared execution."""

    def prepare(self, document: dict[str, Any], directory: Path, *, max_cases: int) -> int:
        from epsm_workflows import WorkflowSpec

        directory.mkdir(parents=True, exist_ok=True)
        write_rating_inputs(document, directory)
        if renovation.block(document) is not None:
            # cases() maps result rows back to Data's package ids from it.
            (directory / "document.json").write_text(json.dumps(document))
        if (directory / "plan" / "manifest.json").exists():
            return self.progress(directory).total
        workflow = document["workflow"]
        stand_in = getattr(settings, "STUDIO_WEATHER_EPW", None)
        if stand_in:
            # Development and test only (settings.STUDIO_WEATHER_EPW): one EPW for every weather entry.
            weather = [{**item, "request": {"kind": "epw", "path": stand_in}} for item in workflow.get("weather") or []]
            workflow = {**workflow, "weather": weather}
        else:
            workflow = {**workflow, "weather": with_weather_cache(workflow.get("weather") or [])}
        try:
            spec = WorkflowSpec.from_dict(workflow)
        except ValueError as error:
            raise NotReady(f"The study could not be read: {error}") from error
        # Preparing costs time and memory for every case, so refuse an oversized
        # study from its design before preparing it.
        if renovation.block(document) is not None:
            # A package study runs one case per building, weather and engine;
            # each case evaluates the baseline and every package.
            variants = 1
        else:
            try:
                variants = len(spec.samples()) + (1 if workflow.get("baseline") else 0)
            except ValueError as error:
                raise NotReady(f"The study could not be read: {error}") from error
        estimate = variants * max(len(workflow.get("subjects") or []), 1) * max(len(workflow.get("weather") or []), 1)
        estimate *= max(len(workflow.get("engines") or []), 1)
        if estimate > max_cases:
            raise NotReady(too_many_cases(estimate, max_cases))
        try:
            # Turns drawn buildings into Core buildings and fetches the chosen
            # SMHI weather with smhi2epw, into this run's own directory.
            shutil.rmtree(directory / "inputs", ignore_errors=True)
            spec.resolve_inputs(directory=directory / "inputs")
        except Exception as error:
            raise NotReady(f"The study's buildings or weather could not be prepared: {error}") from error
        try:
            manifest = spec.prepare(directory / "plan")
        except ValueError as error:
            raise NotReady(str(error)) from error
        return len(manifest["case_ids"])

    def pending(self, directory: Path, *, retry_failed: bool) -> list[int]:
        from epsm_workflows import execution

        return list(execution.pending(directory / "plan", retry_failed=retry_failed))

    def run_case(self, directory: Path, index: int, *, timeout: float, retry_failed: bool) -> CaseOutcome:
        command = [
            sys.executable,
            "-m",
            "epsm_workflows.execution",
            "run",
            str(directory / "plan"),
            "--index",
            str(index),
        ]
        if retry_failed:
            command.append("--retry-failed")
        try:
            subprocess.run(command, check=False, timeout=timeout, capture_output=True)
        except subprocess.TimeoutExpired:
            return CaseOutcome(False, f"Case {index + 1} took longer than {timeout:.0f} seconds and was stopped.")
        return CaseOutcome(True)

    def progress(self, directory: Path) -> Progress:
        from epsm_workflows import execution

        counts = execution.status(directory / "plan")
        return Progress(counts["total"], counts["succeeded"], counts["failed"])

    def cases(self, directory: Path, only: Collection[int] | None = None) -> list[CaseRecord]:
        from epsm_workflows import execution
        from epsm_workflows.portfolio import PORTFOLIO_HANDLER

        plan = directory / "plan"
        results = execution.read_results(plan, require_success=False)
        rating = read_rating_inputs(directory)
        ids = None
        if json.loads((plan / "manifest.json").read_text())["handler"] == PORTFOLIO_HANDLER:
            document = json.loads((directory / "document.json").read_text())
            ids = renovation.package_ids(document, renovation.standard_names(document))
        records = []
        for index, result in enumerate(results):
            if only is not None and index not in only:
                continue
            case = json.loads((plan / "cases" / f"{index:06d}.json").read_text())
            axes = case.get("inputs", {}).get("axes", {})
            status, error, energy, bundle, rows = "unfinished", "", None, "", None
            if result is not None:
                status = result["status"]
                error = (result.get("error") or {}).get("message", "")
                reference = result.get("result")
                if ids is not None:
                    if status == "succeeded" and isinstance(reference, dict):
                        rows = [renovation.shape_row(row, ids) for row in reference.get("rows") or []]
                elif status == "succeeded" and isinstance(reference, dict) and reference.get("path"):
                    bundle = f"plan/{reference['path']}"
                    building = str(axes.get("building_id", ""))
                    energy = energy_summary(directory / bundle, rating.get(building))
            records.append(
                CaseRecord(
                    index=index,
                    building_id=str(axes.get("building_id", "")),
                    scenario_id=str(axes.get("scenario_id") or ""),
                    engine=str(axes.get("engine", "")),
                    weather_id=str(axes.get("weather_id") or ""),
                    status=status,
                    error=error,
                    energy=energy,
                    bundle=bundle,
                    parameters=parameter_summary(case.get("inputs", {}).get("parameters") or {}),
                    rows=rows,
                )
            )
        return records

    def versions(self) -> dict[str, str]:
        found = {}
        for name in EPSM_PACKAGES:
            try:
                found[name] = metadata.version(name)
            except metadata.PackageNotFoundError:
                continue
        return found


RATING_FILE = "energy-class-inputs.json"
"""Per building, what Boverket's energy class needs and the study's cases don't carry."""


def write_rating_inputs(document: dict[str, Any], directory: Path) -> None:
    """Keep each building's type and the site's municipality for the energy class of its cases."""
    import json

    municipality = str((document.get("site") or {}).get("municipality_code") or "")
    types = {}
    for subject in (document.get("workflow") or {}).get("subjects") or []:
        model = ((subject or {}).get("source") or {}).get("model") or {}
        if isinstance(subject.get("id"), str) and isinstance(model.get("type"), str):
            types[subject["id"]] = {"building_type": model["type"], "municipality_code": municipality}
    (directory / RATING_FILE).write_text(json.dumps(types))


def read_rating_inputs(directory: Path) -> dict[str, dict[str, str]]:
    import json

    path = directory / RATING_FILE
    return json.loads(path.read_text()) if path.exists() else {}


def energy_class(data: dict[str, Any], rating: dict[str, str] | None) -> dict[str, Any]:
    """Boverket's energy performance number and class for one saved energy result, from epsm.

    Returns epsm's answer, or ``{"unavailable": reason}`` in plain words. Studio does
    no energy arithmetic here: ``EnergyResult.energy_class`` weights and classifies.
    """
    if not rating or not rating.get("municipality_code"):
        return {"unavailable": "Choose the site's municipality on the project page to see the energy class."}
    try:
        from epsm.results import EnergyResult
    except ImportError:
        return {"unavailable": "The energy class needs EPSM on the Studio worker."}
    if not hasattr(EnergyResult, "energy_class"):
        return {"unavailable": "This Studio worker's EPSM version can't give the energy class yet."}
    result = EnergyResult(
        engine=data.get("engine", ""),
        scalars=data.get("scalars") or {},
        hourly={},
        units=data.get("units") or {},
        diagnostics=data.get("diagnostics") or {},
        artifacts={},
        delivered_by_carrier=data.get("delivered_by_carrier") or {},
        requirements=data.get("requirements") or [],
        boundary=data.get("boundary", "space_heating_and_fans"),
        annual=data.get("annual", True),
    )
    try:
        return result.energy_class(rating["building_type"], municipality_code=rating["municipality_code"])
    except (ValueError, KeyError) as error:
        return {"unavailable": str(error)}


def with_weather_cache(weather: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Point every SMHI download at settings.STUDIO_WEATHER_CACHE.

    smhi2epw caches what it downloads in ``.smhi_cache`` under the working
    directory by default, which the worker image doesn't let it write.
    """
    cache = str(settings.STUDIO_WEATHER_CACHE)
    shown = []
    for item in weather:
        request = (item or {}).get("request") or {}
        if request.get("kind") == "amy_batch":
            options = {**(request.get("compiler_options") or {}), "cache_dir": cache}
            item = {**item, "request": {**request, "compiler_options": options}}
        shown.append(item)
    return shown


def energy_summary(bundle: Path, rating: dict[str, str] | None = None) -> dict[str, Any]:
    """The energy part of a saved evaluation bundle, without its hourly arrays.

    Completeness and the annual total follow ``epsm.results.EnergyResult``: a total is
    given only for complete, whole-year results, and is otherwise None. With
    ``rating`` (the building's type and the site's municipality), it also carries
    Boverket's energy class from ``energy_class``.
    """
    from epsm.io import load_bundle_metadata

    data = load_bundle_metadata(bundle)["energy"]
    delivered = data.get("delivered_by_carrier") or {}
    requirements = data.get("requirements") or []
    complete = not requirements and (data.get("diagnostics") or {}).get("accepted", True)
    annual = data.get("annual", True)
    return {
        "energy_class": energy_class(data, rating),
        "engine": data.get("engine", ""),
        "complete": complete,
        "annual": annual,
        "boundary": data.get("boundary", ""),
        "requirements": requirements,
        "annual_delivered_energy_kwh": sum(delivered.values()) if complete and annual else None,
        "delivered_by_carrier": delivered,
        "scalars": data.get("scalars") or {},
        "units": data.get("units") or {},
    }
