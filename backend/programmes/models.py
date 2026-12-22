# SPDX-License-Identifier: MIT
"""Operating programmes students make in the Material Database, one account each."""

import uuid

from django.conf import settings
from django.db import models


class Programme(models.Model):
    """A building use's operation with the student's values and hourly schedules.

    ``values`` and ``schedules`` are what the student set; ``operation`` is EPSM
    Core's ``OperationProfile`` built from them by the server on every save, as
    epsm_workflows' ``operation`` binding takes it.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="programmes")
    name = models.CharField(max_length=200)
    use = models.CharField(max_length=40)
    values = models.JSONField(default=dict)
    schedules = models.JSONField(default=dict)
    operation = models.JSONField()
    totals = models.JSONField(default=dict)
    versions = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name", "created_at"]
