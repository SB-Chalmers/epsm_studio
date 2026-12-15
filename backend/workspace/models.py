# SPDX-License-Identifier: MIT
"""Private projects and saved studies, owned by one account each."""

from uuid import uuid4

from django.conf import settings
from django.db import models


def project_id() -> str:
    return f"project-{uuid4()}"


def study_id() -> str:
    return str(uuid4())


class Project(models.Model):
    """A project as the Studio frontend edits it: a place, its buildings and their values.

    Buildings and boundaries are kept as the JSON the frontend sends. ``revision``
    goes up on every saved change, so two tabs can't overwrite each other.
    """

    id = models.CharField(primary_key=True, max_length=60, default=project_id, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="projects")
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    route = models.CharField(max_length=20, choices=[("custom", "custom"), ("map", "map")])
    site_type = models.CharField(max_length=20, choices=[("hypothetical", "hypothetical"), ("actual", "actual")])
    location = models.JSONField()
    # Four-digit Swedish municipality code of the site: Boverket's Fgeo for the energy class.
    municipality_code = models.CharField(max_length=4, blank=True, default="")
    # "location" when Studio picked the code from the site's location, "user" once
    # the user chose (or cleared) it themselves, so a pick never replaces their choice.
    municipality_source = models.CharField(
        max_length=10, blank=True, default="", choices=[("", ""), ("location", "location"), ("user", "user")]
    )
    context_preset = models.CharField(max_length=40, default="none")
    target_boundary = models.JSONField(null=True, blank=True)
    context_boundary = models.JSONField(null=True, blank=True)
    buildings = models.JSONField(default=list)
    context_buildings = models.JSONField(default=list)
    revision = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]


class Study(models.Model):
    """A saved study: its recipe and its ``epsm-study-spec/1`` document."""

    id = models.CharField(primary_key=True, max_length=60, default=study_id, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="studies")
    recipe_id = models.CharField(max_length=40)
    document = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]
