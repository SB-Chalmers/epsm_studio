# SPDX-License-Identifier: MIT
"""Constructions students make in the Material Database, one account each."""

import uuid

from django.conf import settings
from django.db import models


class Construction(models.Model):
    """A building type's construction set with one building part changed.

    ``edits`` is what the student changed; ``construction_set`` is epsm_data's
    ``construction_set_to_dict`` of the result, rebuilt by the server from the
    edits on every save, with ``version_id`` set to this record's ``id``.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="constructions")
    name = models.CharField(max_length=200)
    archetype = models.CharField(max_length=40)
    state = models.CharField(max_length=20)
    part = models.CharField(max_length=40)
    edits = models.JSONField(default=list)
    construction_set = models.JSONField()
    u_value = models.FloatField()
    base_u_value = models.FloatField()
    data_version = models.CharField(max_length=40)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name", "created_at"]
