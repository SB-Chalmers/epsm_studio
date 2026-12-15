# SPDX-License-Identifier: MIT
"""Carry out one run. Safe to call again for the same run after a worker dies.

Finished cases are kept in the run's directory, so a second call carries on
where the first stopped instead of starting over.
"""

from __future__ import annotations

import logging
from functools import cache
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.module_loading import import_string

from .engine import Engine, NotReady
from .models import Run, RunCase

logger = logging.getLogger(__name__)


@cache
def engine() -> Engine:
    return import_string(settings.STUDIO_RUN_ENGINE)()


def run_directory(run: Run) -> Path:
    return Path(settings.STUDIO_RUNS_DIR) / run.id


def claim(run_id: str) -> Run | None:
    """Mark a queued or interrupted run as running. Returns None if there is nothing to do."""
    with transaction.atomic():
        run = Run.objects.select_for_update().filter(id=run_id).first()
        if run is None or run.status not in Run.ACTIVE:
            return None
        if run.cancel_requested:
            finish(run, Run.CANCELLED, "Cancelled before it started.")
            return None
        run.status = Run.RUNNING
        run.attempts += 1
        run.started_at = run.started_at or timezone.now()
        run.save(update_fields=["status", "attempts", "started_at", "updated_at"])
        return run


def finish(run: Run, status: str, reason: str = "") -> None:
    run.status = status
    run.reason = reason
    run.finished_at = timezone.now()
    run.save(update_fields=["status", "reason", "finished_at", "updated_at"])


def cancel_requested(run: Run) -> bool:
    return Run.objects.filter(id=run.id, cancel_requested=True).exists()


def record_progress(run: Run, directory: Path) -> None:
    work = engine()
    progress = work.progress(directory)
    records = work.cases(directory)
    with transaction.atomic():
        run.cases_total, run.cases_succeeded, run.cases_failed = progress.total, progress.succeeded, progress.failed
        run.save(update_fields=["cases_total", "cases_succeeded", "cases_failed", "updated_at"])
        RunCase.objects.filter(run=run).delete()
        RunCase.objects.bulk_create(
            RunCase(
                run=run,
                index=r.index,
                building_id=r.building_id,
                scenario_id=r.scenario_id,
                engine=r.engine,
                weather_id=r.weather_id,
                status=r.status,
                error=r.error,
                energy=r.energy,
                bundle=r.bundle,
                parameters=r.parameters,
            )
            for r in records
        )


def execute(run_id: str, *, retry_failed: bool = False) -> str | None:
    """Run every unfinished case of a run and record how it ended. Returns the final status."""
    run = claim(run_id)
    if run is None:
        return None
    try:
        return _execute(run, retry_failed=retry_failed)
    except Exception:
        logger.exception(
            "Run %s stopped with an error",
            run.id,
            extra={"epsm_event": "studio.run.error", "epsm_context": {"run_id": str(run.id)}},
        )
        finish(run, Run.FAILED, "Studio could not finish this run because of an error on the server.")
        return run.status


def _execute(run: Run, *, retry_failed: bool) -> str:
    directory = run_directory(run)
    work = engine()
    run.versions = work.versions()
    run.save(update_fields=["versions", "updated_at"])
    try:
        total = work.prepare(run.document, directory)
    except NotReady as error:
        finish(run, Run.FAILED, str(error))
        return run.status
    if total > settings.STUDIO_MAX_CASES_PER_RUN:
        finish(
            run,
            Run.FAILED,
            f"This study has {total} cases. Studio runs at most {settings.STUDIO_MAX_CASES_PER_RUN} in one run.",
        )
        return run.status
    record_progress(run, directory)
    for index in work.pending(directory, retry_failed=retry_failed):
        if cancel_requested(run):
            record_progress(run, directory)
            finish(run, Run.CANCELLED, "Cancelled. Finished cases are kept.")
            return run.status
        outcome = work.run_case(
            directory, index, timeout=settings.STUDIO_CASE_TIMEOUT_SECONDS, retry_failed=retry_failed
        )
        record_progress(run, directory)
        if not outcome.finished:
            finish(run, Run.FAILED, outcome.message)
            return run.status
    run.refresh_from_db()
    if run.cases_failed:
        finish(run, Run.FAILED, f"{run.cases_failed} of {run.cases_total} cases failed.")
    elif run.cases_succeeded < run.cases_total:
        finish(run, Run.FAILED, f"{run.cases_total - run.cases_succeeded} cases did not finish.")
    else:
        finish(run, Run.COMPLETED)
    logger.info(
        "Run %s ended %s",
        run.id,
        run.status,
        extra={
            "epsm_event": "studio.run.ended",
            "epsm_context": {"run_id": str(run.id)},
            "epsm_details": {
                "status": run.status,
                "cases_total": run.cases_total,
                "cases_succeeded": run.cases_succeeded,
            },
        },
    )
    return run.status
