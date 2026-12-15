# SPDX-License-Identifier: MIT
"""The EPSM side of a run, kept behind a small interface.

The worker image has the EPSM packages; the web image does not, so nothing here
imports them at module level. Tests swap in another engine through
``STUDIO_RUN_ENGINE``.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from collections.abc import Collection
from dataclasses import dataclass, field
from importlib import metadata
from pathlib import Path
from typing import Any, Protocol

from django.conf import settings

EPSM_PACKAGES = ("epsm", "epsm_core", "epsm_data", "epsm_rc", "epsm_lca", "epsm_workflows", "smhi2epw")


class NotReady(Exception):
    """The study can't run yet. The message says what is missing, in plain words."""


@dataclass(frozen=True)
class CaseOutcome:
    finished: bool
    message: str = ""


def too_many_cases(total: int) -> str:
    return f"This study has {total} cases. Studio runs at most {settings.STUDIO_MAX_CASES_PER_RUN} in one run."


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


def parameter_summary(parameters: dict[str, Any]) -> dict[str, Any]:
    """Keep a case's input values short enough to store and show: a whole
    construction set becomes the `version_id` of the construction it came from."""
    summary = {}
    for binding, value in parameters.items():
        if isinstance(value, dict):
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
    def prepare(self, document: dict[str, Any], directory: Path) -> int:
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

    def prepare(self, document: dict[str, Any], directory: Path) -> int:
        from epsm_workflows import WorkflowSpec

        if (directory / "plan" / "manifest.json").exists():
            return self.progress(directory).total
        directory.mkdir(parents=True, exist_ok=True)
        workflow = document["workflow"]
        stand_in = getattr(settings, "STUDIO_WEATHER_EPW", None)
        if stand_in:
            # Development and test only (settings.STUDIO_WEATHER_EPW): one EPW for every weather entry.
            weather = [{**item, "request": {"kind": "epw", "path": stand_in}} for item in workflow.get("weather") or []]
            workflow = {**workflow, "weather": weather}
        try:
            spec = WorkflowSpec.from_dict(workflow)
        except ValueError as error:
            raise NotReady(f"The study could not be read: {error}") from error
        # Preparing costs time and memory for every case, so refuse an oversized
        # study from its design before preparing it.
        try:
            variants = len(spec.samples()) + (1 if workflow.get("baseline") else 0)
        except ValueError as error:
            raise NotReady(f"The study could not be read: {error}") from error
        estimate = variants * max(len(workflow.get("subjects") or []), 1) * max(len(workflow.get("weather") or []), 1)
        estimate *= max(len(workflow.get("engines") or []), 1)
        if estimate > settings.STUDIO_MAX_CASES_PER_RUN:
            raise NotReady(too_many_cases(estimate))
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
        import json

        from epsm_workflows import execution

        plan = directory / "plan"
        results = execution.read_results(plan, require_success=False)
        records = []
        for index, result in enumerate(results):
            if only is not None and index not in only:
                continue
            case = json.loads((plan / "cases" / f"{index:06d}.json").read_text())
            axes = case.get("inputs", {}).get("axes", {})
            status, error, energy, bundle = "unfinished", "", None, ""
            if result is not None:
                status = result["status"]
                error = (result.get("error") or {}).get("message", "")
                reference = result.get("result")
                if status == "succeeded" and isinstance(reference, dict) and reference.get("path"):
                    bundle = f"plan/{reference['path']}"
                    energy = energy_summary(directory / bundle)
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


def energy_summary(bundle: Path) -> dict[str, Any]:
    """The energy part of a saved evaluation bundle, without its hourly arrays.

    Completeness and the annual total follow ``epsm.results.EnergyResult``: a total is
    given only for complete, whole-year results, and is otherwise None.
    """
    from epsm.io import load_bundle_metadata

    data = load_bundle_metadata(bundle)["energy"]
    delivered = data.get("delivered_by_carrier") or {}
    requirements = data.get("requirements") or []
    complete = not requirements and (data.get("diagnostics") or {}).get("accepted", True)
    annual = data.get("annual", True)
    return {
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
