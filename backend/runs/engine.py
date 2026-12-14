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
from dataclasses import dataclass
from importlib import metadata
from pathlib import Path
from typing import Any, Protocol

EPSM_PACKAGES = ("epsm", "epsm_core", "epsm_data", "epsm_rc", "epsm_lca", "epsm_workflows", "smhi2epw")


class NotReady(Exception):
    """The study can't run yet. The message says what is missing, in plain words."""


@dataclass(frozen=True)
class CaseOutcome:
    finished: bool
    message: str = ""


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


class EpsmWorkflowsEngine:
    """Runs a study document through epsm_workflows' prepared execution."""

    def prepare(self, document: dict[str, Any], directory: Path) -> int:
        from epsm_workflows import WorkflowSpec

        if (directory / "plan" / "manifest.json").exists():
            return self.progress(directory).total
        directory.mkdir(parents=True, exist_ok=True)
        try:
            spec = WorkflowSpec.from_dict(document["workflow"])
        except ValueError as error:
            raise NotReady(f"The study could not be read: {error}") from error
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

    def versions(self) -> dict[str, str]:
        found = {}
        for name in EPSM_PACKAGES:
            try:
                found[name] = metadata.version(name)
            except metadata.PackageNotFoundError:
                continue
        return found
