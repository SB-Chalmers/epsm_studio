# SPDX-License-Identifier: MIT
"""Start, check, save, rename and delete the operating programmes a student makes.

Every value is checked by EPSM Core (``authoring.check``); the server rebuilds
the operation from the student's values and schedules on each save, so a saved
record never holds an operation EPSM Core didn't build. Another account's
records answer 404.
"""

from __future__ import annotations

from typing import Any

from django.http import HttpRequest
from ninja import Router, Schema, Status

from workspace.api import StudioHttpError

from . import authoring
from .models import Programme

router = Router(tags=["programmes"])


class ProgrammeEdits(Schema):
    use: str
    values: dict[str, float] = {}
    schedules: dict[str, dict[str, Any]] = {}


class ProgrammeIn(ProgrammeEdits):
    name: str


class RenameIn(Schema):
    name: str


def guarded(call, *args, **kwargs):
    try:
        return call(*args, **kwargs)
    except authoring.AuthoringUnavailable as error:
        raise StudioHttpError(503, "UNAVAILABLE", str(error)) from error
    except authoring.AuthoringError as error:
        raise StudioHttpError(422, "INVALID_INPUT", str(error)) from error


def named(value: str) -> str:
    name = value.strip()
    if not name:
        raise StudioHttpError(422, "INVALID_INPUT", "Give your programme a name.")
    return name[:200]


def programme_out(record: Programme) -> dict:
    return {
        "id": str(record.id),
        "name": record.name,
        "use": record.use,
        "values": record.values,
        "schedules": record.schedules,
        "operation": record.operation,
        "totals": record.totals,
        "versions": record.versions,
        "createdAt": record.created_at.isoformat(),
        "updatedAt": record.updated_at.isoformat(),
    }


def own(request: HttpRequest, programme_id: str) -> Programme:
    record = Programme.objects.filter(id=programme_id, owner=request.user).first()
    if record is None:
        raise StudioHttpError(404, "NOT_FOUND", "Programme not found in your workspace.")
    return record


@router.get("/start")
def start(request: HttpRequest, use: str):
    """The use's values and week as the editor opens them."""
    return guarded(authoring.starting_point, use)


@router.post("/check")
def check(request: HttpRequest, payload: ProgrammeEdits):
    result = guarded(authoring.check, payload.use, payload.values, payload.schedules)
    return {"totals": result.totals, "baseTotals": result.base_totals}


@router.get("")
def list_programmes(request: HttpRequest):
    return [programme_out(record) for record in Programme.objects.filter(owner=request.user)]


@router.post("", response={201: dict})
def create_programme(request: HttpRequest, payload: ProgrammeIn):
    record = Programme(owner=request.user, name=named(payload.name), use=payload.use)
    result = guarded(authoring.check, payload.use, payload.values, payload.schedules, record_id=record.id)
    record.values = payload.values
    record.schedules = payload.schedules
    record.operation = result.operation
    record.totals = result.totals
    record.versions = result.versions
    record.save()
    return Status(201, programme_out(record))


@router.patch("/{programme_id}")
def rename_programme(request: HttpRequest, programme_id: str, payload: RenameIn):
    record = own(request, programme_id)
    record.name = named(payload.name)
    record.save(update_fields=["name", "updated_at"])
    return programme_out(record)


@router.delete("/{programme_id}", response={204: None})
def delete_programme(request: HttpRequest, programme_id: str):
    own(request, programme_id).delete()
    return Status(204, None)
