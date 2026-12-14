# SPDX-License-Identifier: MIT
"""Start, follow, cancel and retry study runs."""

from __future__ import annotations

from django.conf import settings
from django.db import transaction
from django.http import HttpRequest
from ninja import Router, Status

from workspace.api import StudioHttpError, own_study

from .models import Run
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
    with transaction.atomic():
        check_active_limit(request)
        run = Run.objects.create(owner=request.user, study=study, document=study.document)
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
