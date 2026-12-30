# SPDX-License-Identifier: MIT
"""Start, follow, cancel and retry study runs."""

from __future__ import annotations

import csv
import tempfile
import zipfile
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.http import FileResponse, HttpRequest, HttpResponse
from ninja import Router, Status

from workspace.api import StudioHttpError, own_study

from . import renovation
from .models import Run, RunCase
from .queues import run_queue

router = Router(tags=["runs"])


def run_out(run: Run) -> dict:
    return {
        "id": run.id,
        "studyId": run.study_id,
        "projectId": run.study.project_id,
        "status": run.status,
        "reason": run.reason,
        "cancelRequested": run.cancel_requested,
        "attempts": run.attempts,
        "cases": {"total": run.cases_total, "succeeded": run.cases_succeeded, "failed": run.cases_failed},
        "versions": run.versions,
        "kind": renovation.kind(run.document),
        "outputs": output_names(run.document),
        "createdAt": run.created_at.isoformat(),
        "startedAt": run.started_at.isoformat() if run.started_at else None,
        "finishedAt": run.finished_at.isoformat() if run.finished_at else None,
    }


def own_run(request: HttpRequest, run_id: str, *, lock: bool = False) -> Run:
    runs = Run.objects.select_related("study")
    if lock:
        runs = runs.select_for_update(of=("self",))
    run = runs.filter(id=run_id, owner=request.user).first()
    if run is None:
        raise StudioHttpError(404, "NOT_FOUND", "This run could not be found.")
    return run


def check_active_limit(request: HttpRequest) -> None:
    active = Run.objects.filter(owner=request.user, status__in=Run.ACTIVE).count()
    if active >= settings.STUDIO_MAX_ACTIVE_RUNS:
        raise StudioHttpError(
            409,
            "TOO_MANY_RUNS",
            f"You already have {active} runs waiting or running. Wait for one to finish, or cancel one.",
        )


@router.post("/projects/{project_id}/studies/{study_id}/runs", response={201: dict})
def start_run(request: HttpRequest, project_id: str, study_id: str):
    study = own_study(request, project_id, study_id)
    problem = renovation.check(study.document)
    if problem:
        raise StudioHttpError(422, "INVALID_INPUT", problem)
    with transaction.atomic():
        check_active_limit(request)
        # The site's municipality goes with the frozen document: the worker reads
        # Boverket's Fgeo from it for each case's energy class.
        document = {**study.document, "site": {"municipality_code": study.project.municipality_code}}
        run = Run.objects.create(owner=request.user, study=study, document=document)
        run_queue().enqueue(run)
    run.refresh_from_db()
    return Status(201, run_out(run))


@router.get("/projects/{project_id}/studies/{study_id}/runs")
def list_runs(request: HttpRequest, project_id: str, study_id: str):
    study = own_study(request, project_id, study_id)
    return [run_out(r) for r in study.runs.select_related("study")]


@router.get("/runs/{run_id}")
def get_run(request: HttpRequest, run_id: str):
    return run_out(own_run(request, run_id))


@router.post("/runs/{run_id}/cancel")
def cancel_run(request: HttpRequest, run_id: str):
    """Stop a run. A waiting run stops at once; a running one stops after its current case."""
    with transaction.atomic():
        run = own_run(request, run_id, lock=True)
        if run.status not in Run.ACTIVE:
            raise StudioHttpError(409, "NOT_ACTIVE", "This run has already ended.")
        run.cancel_requested = True
        run.save(update_fields=["cancel_requested", "updated_at"])
        if run.status == Run.QUEUED:
            run_queue().withdraw(run)
            run.status, run.reason = Run.CANCELLED, "Cancelled before it started."
            run.save(update_fields=["status", "reason", "updated_at"])
    return run_out(run)


@router.post("/runs/{run_id}/retry")
def retry_run(request: HttpRequest, run_id: str):
    """Run the failed and unfinished cases of an ended run again. Finished cases are kept."""
    with transaction.atomic():
        run = own_run(request, run_id, lock=True)
        if run.status not in (Run.FAILED, Run.CANCELLED):
            raise StudioHttpError(409, "NOT_RETRYABLE", "Only a failed or cancelled run can be retried.")
        check_active_limit(request)
        run.status, run.reason, run.cancel_requested, run.finished_at = Run.QUEUED, "", False, None
        run.save(update_fields=["status", "reason", "cancel_requested", "finished_at", "updated_at"])
        run_queue().enqueue(run, retry_failed=True)
    run.refresh_from_db()
    return run_out(run)


# What epsm_workflows records when a study does not list its outputs.
DEFAULT_OUTPUTS = ["space_heating_demand_kwh", "delivered_energy"]


def output_names(document: dict) -> list[str]:
    """The names of the outputs a study records, once each, in its order."""
    outputs = (document.get("workflow") or {}).get("outputs")
    if not isinstance(outputs, list):
        return list(DEFAULT_OUTPUTS)
    names = [o.get("name") for o in outputs if isinstance(o, dict) and isinstance(o.get("name"), str)]
    return list(dict.fromkeys(names))


def annual_values(energy: dict) -> dict[str, float]:
    """Each output's value for the year, by output name, when the result covers a whole year.

    Engines report every annual output, and the annual total of every hourly
    energy output, as a scalar named after the output. Delivered energy comes
    from the energy summary, and only when it is complete.
    """
    if not energy.get("annual", True):
        return {}
    values = {
        name: float(value)
        for name, value in (energy.get("scalars") or {}).items()
        if isinstance(value, (int, float)) and not isinstance(value, bool)
    }
    if isinstance(energy.get("annual_delivered_energy_kwh"), (int, float)):
        values["delivered_energy"] = float(energy["annual_delivered_energy_kwh"])
    return values


def case_out(case: RunCase) -> dict:
    energy = case.energy or {}
    out = {
        "index": case.index,
        "buildingId": case.building_id,
        "scenarioId": case.scenario_id,
        "parameters": case.parameters,
        "engine": case.engine,
        "weatherId": case.weather_id,
        "status": case.status,
        "error": case.error,
        "values": annual_values(energy),
        "annualDeliveredEnergyKwh": energy.get("annual_delivered_energy_kwh"),
        "missing": energy.get("requirements") or [],
        "deliveredByCarrierKwh": energy.get("delivered_by_carrier", {}),
        "complete": energy.get("complete"),
        "boundary": energy.get("boundary", ""),
        "energyClass": energy.get("energy_class"),
        "hasFiles": bool(case.bundle),
    }
    if case.rows is not None:
        out["rows"] = case.rows
    return out


@router.get("/runs/{run_id}/cases")
def list_cases(request: HttpRequest, run_id: str):
    """Every case of a run: what it calculated, how it went and its energy."""
    return [case_out(c) for c in own_run(request, run_id).cases.all()]


CASE_COLUMNS = ["case", "building", "version", "engine", "weather", "status"]
CLASS_COLUMNS = ["energy_performance_kwh_m2", "energy_class"]
END_COLUMNS = ["boundary", "complete", "error"]


def csv_column(name: str) -> str:
    """The CSV heading of an output: its name, with the unit for delivered energy."""
    return "delivered_energy_kwh" if name == "delivered_energy" else name


@router.get("/runs/{run_id}/results.csv")
def results_csv(request: HttpRequest, run_id: str):
    """The run's cases as CSV, one row per case and one column per output of the study.

    Each output's value is for the whole year, in the unit its name ends with.
    """
    run = own_run(request, run_id)
    names = output_names(run.document)
    response = HttpResponse(content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="run-{run.id[:8]}-results.csv"'
    writer = csv.writer(response)
    if renovation.kind(run.document) == "packages":
        write_package_rows(writer, run)
        return response
    writer.writerow([*CASE_COLUMNS, *map(csv_column, names), *CLASS_COLUMNS, *END_COLUMNS])
    for case in run.cases.all():
        energy = case.energy or {}
        values = annual_values(energy)
        rated = energy.get("energy_class") or {}
        writer.writerow(
            [
                case.index + 1,
                case.building_id,
                case.scenario_id,
                case.engine,
                case.weather_id,
                case.status,
                *(values.get(name, "") for name in names),
                rated.get("etal_kwh_m2", ""),
                rated.get("letter", ""),
                energy.get("boundary", ""),
                energy.get("complete", ""),
                case.error,
            ]
        )
    return response


PACKAGE_CASE_COLUMNS = ["case", "weather", "case_status"]


def csv_cell(value) -> object:
    if value is None:
        return ""
    if isinstance(value, list):
        return "; ".join(map(str, value))
    return value


def write_package_rows(writer, run: Run) -> None:
    """A package study's CSV: one line per building, package and stage, with epsm's columns."""
    coverage = [f"coverage_{key}" for key in renovation.COVERAGE_KEYS]
    writer.writerow(
        [*PACKAGE_CASE_COLUMNS, *renovation.ROW_FIELDS, *coverage, "energy_performance_kwh_m2", "energy_class", "error"]
    )
    for case in run.cases.all():
        rows = case.rows or [{}]
        for row in rows:
            rated = row.get("energyClass") or {}
            writer.writerow(
                [
                    case.index + 1,
                    case.weather_id,
                    case.status,
                    *(csv_cell(row.get(name)) for name in renovation.ROW_FIELDS),
                    *(csv_cell((row.get("coverage") or {}).get(key)) for key in renovation.COVERAGE_KEYS),
                    rated.get("etal_kwh_m2", ""),
                    rated.get("letter", ""),
                    case.error,
                ]
            )


@router.get("/runs/{run_id}/results.xlsx")
def results_workbook(request: HttpRequest, run_id: str):
    """The run's results as an Excel workbook: the results table and one sheet per hourly result."""
    from . import workbook

    run = own_run(request, run_id)
    file = tempfile.SpooledTemporaryFile(max_size=50 * 1024 * 1024)
    workbook.write_workbook(run, Path(settings.STUDIO_RUNS_DIR) / run.id, file)
    file.seek(0)
    return FileResponse(
        file,
        as_attachment=True,
        filename=workbook.filename(run),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


@router.get("/runs/{run_id}/files.zip")
def results_files(request: HttpRequest, run_id: str):
    """The saved evaluation bundles of the run's finished cases, as one zip file."""
    run = own_run(request, run_id)
    root = (Path(settings.STUDIO_RUNS_DIR) / run.id).resolve()
    bundles = [c.bundle for c in run.cases.exclude(bundle="")]
    if not bundles or not root.is_dir():
        raise StudioHttpError(404, "NOT_FOUND", "This run has no result files yet.")
    archive = tempfile.SpooledTemporaryFile(max_size=50 * 1024 * 1024)
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as bundle_zip:
        for relative in bundles:
            folder = (root / relative).resolve()
            if not folder.is_relative_to(root) or not folder.is_dir():
                continue
            for path in sorted(folder.rglob("*")):
                if path.is_file() and not path.is_symlink():
                    bundle_zip.write(path, path.relative_to(root).as_posix())
    archive.seek(0)
    return FileResponse(archive, as_attachment=True, filename=f"run-{run.id[:8]}-files.zip")
