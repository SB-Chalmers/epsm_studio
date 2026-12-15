# SPDX-License-Identifier: MIT
"""The run queue, behind a two-method interface.

Studio uses Procrastinate (PostgreSQL only, no Redis). Everything else in the
backend talks to ``run_queue()``, so moving to another queue such as Celery
means writing one more class here and changing ``STUDIO_RUN_QUEUE``.
"""

from __future__ import annotations

from functools import cache
from typing import Protocol

from django.conf import settings
from django.db import transaction
from django.utils.module_loading import import_string

from .models import Run


class RunQueue(Protocol):
    def enqueue(self, run: Run, *, retry_failed: bool = False) -> None:
        """Queue a run. Called inside the transaction that saved it."""

    def withdraw(self, run: Run) -> None:
        """Take a run off the queue if no worker has picked it up yet."""

    def others_waiting(self) -> bool:
        """Whether another run is waiting for a worker."""


@cache
def run_queue() -> RunQueue:
    return import_string(settings.STUDIO_RUN_QUEUE)()


class ProcrastinateQueue:
    """Queue runs as Procrastinate jobs, in the same transaction as the run row."""

    def enqueue(self, run: Run, *, retry_failed: bool = False) -> None:
        from .tasks import run_study

        job_id = run_study.configure(lock=run.id, queueing_lock=run.id).defer(run_id=run.id, retry_failed=retry_failed)
        Run.objects.filter(id=run.id).update(queue_job_id=str(job_id))

    def withdraw(self, run: Run) -> None:
        from procrastinate.contrib.django import app

        if run.queue_job_id:
            app.job_manager.cancel_job_by_id(int(run.queue_job_id))

    def others_waiting(self) -> bool:
        from procrastinate.contrib.django.models import ProcrastinateJob

        return ProcrastinateJob.objects.filter(queue_name="runs", task_name="runs.run_study", status="todo").exists()


class InlineQueue:
    """Run straight away in the web process once the transaction commits. Tests and demos only."""

    def enqueue(self, run: Run, *, retry_failed: bool = False) -> None:
        from .runner import execute

        transaction.on_commit(lambda: execute(run.id, retry_failed=retry_failed))

    def withdraw(self, run: Run) -> None:
        return None

    def others_waiting(self) -> bool:
        return False
