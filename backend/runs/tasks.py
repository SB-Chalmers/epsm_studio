# SPDX-License-Identifier: MIT
"""Procrastinate tasks. Start workers with ``python manage.py procrastinate worker``."""

from __future__ import annotations

import logging

from django.conf import settings
from procrastinate.contrib.django import app

from .runner import execute

logger = logging.getLogger(__name__)


@app.task(name="runs.run_study", queue="runs")
def run_study(run_id: str, retry_failed: bool = False) -> None:
    execute(run_id, retry_failed=retry_failed)


@app.periodic(cron="*/2 * * * *")
@app.task(name="runs.recover_stalled", queue="runs", queueing_lock="recover-stalled")
async def recover_stalled(timestamp: int) -> None:
    """Requeue runs whose worker stopped sending heartbeats, for example after it was killed."""
    stalled = await app.job_manager.get_stalled_jobs(
        queue="runs",
        task_name="runs.run_study",
        seconds_since_heartbeat=settings.STUDIO_STALLED_AFTER_SECONDS,
    )
    for job in stalled:
        logger.warning(
            "Requeueing run job %s after its worker stopped",
            job.id,
            extra={"epsm_event": "studio.run.requeued", "epsm_context": {"job_id": job.id}},
        )
        await app.job_manager.retry_job(job)
