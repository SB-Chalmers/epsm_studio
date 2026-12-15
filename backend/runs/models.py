# SPDX-License-Identifier: MIT
"""One durable record per study run."""

from uuid import uuid4

from django.conf import settings
from django.db import models


def run_id() -> str:
    return str(uuid4())


class Run(models.Model):
    """A study run: the frozen study document and where its run has got to.

    The document is copied when the run is created, so later edits to the study
    never change what a run did. ``versions`` records the EPSM packages that ran it.
    """

    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"
    STATUSES = [(s, s) for s in (QUEUED, RUNNING, COMPLETED, FAILED, CANCELLED)]
    ACTIVE = (QUEUED, RUNNING)

    id = models.CharField(primary_key=True, max_length=36, default=run_id, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="runs")
    study = models.ForeignKey("workspace.Study", on_delete=models.CASCADE, related_name="runs")
    document = models.JSONField()
    status = models.CharField(max_length=20, choices=STATUSES, default=QUEUED)
    reason = models.TextField(blank=True)
    cancel_requested = models.BooleanField(default=False)
    attempts = models.PositiveIntegerField(default=0)
    cases_total = models.PositiveIntegerField(default=0)
    cases_succeeded = models.PositiveIntegerField(default=0)
    cases_failed = models.PositiveIntegerField(default=0)
    versions = models.JSONField(default=dict)
    queue_job_id = models.CharField(max_length=60, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True)
    finished_at = models.DateTimeField(null=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["owner", "status"])]

    def __str__(self) -> str:
        return f"Run {self.id} ({self.status})"


class RunCase(models.Model):
    """One case of a run as the worker last saw it: which building, version and engine, and its energy."""

    SUCCEEDED = "succeeded"
    FAILED = "failed"
    UNFINISHED = "unfinished"

    run = models.ForeignKey(Run, on_delete=models.CASCADE, related_name="cases")
    index = models.PositiveIntegerField()
    building_id = models.CharField(max_length=200)
    scenario_id = models.CharField(max_length=200, blank=True)
    engine = models.CharField(max_length=40)
    weather_id = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=20)
    error = models.TextField(blank=True)
    # The engine's energy summary: delivered energy per carrier, the annual total,
    # boundary and completeness, and named scalars with their units.
    energy = models.JSONField(null=True)
    # The case's saved evaluation bundle, relative to the run's directory.
    bundle = models.CharField(max_length=500, blank=True)
    # What the case changes, per input binding (see runs.engine.parameter_summary).
    parameters = models.JSONField(default=dict, blank=True)
    # A package study's result rows for this case (runs.renovation.shape_row):
    # the baseline, then each package's stages. None for a study of variants.
    rows = models.JSONField(null=True, blank=True)

    class Meta:
        ordering = ["run", "index"]
        constraints = [models.UniqueConstraint(fields=["run", "index"], name="one_row_per_case")]
