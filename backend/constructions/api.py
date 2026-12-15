# SPDX-License-Identifier: MIT
"""Check, save, rename and delete the constructions a student makes.

Every value is checked by epsm_data (``authoring.check``); the server rebuilds
the construction set from the edits on each save, so a saved record never holds
values epsm_data didn't build. Another account's records answer 404.
"""

from __future__ import annotations

from typing import Any

from django.http import HttpRequest
from ninja import Router, Schema, Status

from workspace.api import StudioHttpError

from . import authoring
from .models import Construction

router = Router(tags=["constructions"])


class EditsIn(Schema):
    archetype: str
    state: str = "existing"
    part: str
    edits: list[dict[str, Any]] = []


class ConstructionIn(EditsIn):
    name: str


class RenameIn(Schema):
    name: str


def checked(payload: EditsIn, *, name: str = "", record_id=None) -> authoring.Checked:
    try:
        return authoring.check(
            payload.archetype, payload.state, payload.part, payload.edits, name=name, record_id=record_id
        )
    except authoring.AuthoringUnavailable as error:
        raise StudioHttpError(503, "UNAVAILABLE", str(error)) from error
    except authoring.AuthoringError as error:
        raise StudioHttpError(422, "INVALID_INPUT", str(error)) from error


def named(value: str) -> str:
    name = value.strip()
    if not name:
        raise StudioHttpError(422, "INVALID_INPUT", "Give your construction a name.")
    return name[:200]


def construction_out(record: Construction) -> dict:
    return {
        "id": str(record.id),
        "name": record.name,
        "archetype": record.archetype,
        "state": record.state,
        "part": record.part,
        "edits": record.edits,
        "uValue": record.u_value,
        "baseUValue": record.base_u_value,
        "dataVersion": record.data_version,
        "constructionSet": record.construction_set,
        "createdAt": record.created_at.isoformat(),
        "updatedAt": record.updated_at.isoformat(),
    }


def own(request: HttpRequest, construction_id: str) -> Construction:
    record = Construction.objects.filter(id=construction_id, owner=request.user).first()
    if record is None:
        raise StudioHttpError(404, "NOT_FOUND", "Construction not found in your workspace.")
    return record


@router.post("/check")
def check(request: HttpRequest, payload: EditsIn):
    result = checked(payload)
    return {"uValue": result.u_value, "baseUValue": result.base_u_value, "layers": result.layers}


@router.get("")
def list_constructions(request: HttpRequest):
    return [construction_out(record) for record in Construction.objects.filter(owner=request.user)]


@router.post("", response={201: dict})
def create_construction(request: HttpRequest, payload: ConstructionIn):
    name = named(payload.name)
    record = Construction(owner=request.user, name=name, archetype=payload.archetype, state=payload.state)
    result = checked(payload, name=name, record_id=record.id)
    record.part = payload.part
    record.edits = payload.edits
    record.construction_set = result.construction_set
    record.u_value = result.u_value
    record.base_u_value = result.base_u_value
    record.data_version = result.data_version
    record.save()
    return Status(201, construction_out(record))


@router.patch("/{construction_id}")
def rename_construction(request: HttpRequest, construction_id: str, payload: RenameIn):
    record = own(request, construction_id)
    record.name = named(payload.name)
    result = checked(
        EditsIn(archetype=record.archetype, state=record.state, part=record.part, edits=record.edits),
        name=record.name,
        record_id=record.id,
    )
    record.construction_set = result.construction_set
    record.save()
    return construction_out(record)


@router.delete("/{construction_id}", response={204: None})
def delete_construction(request: HttpRequest, construction_id: str):
    own(request, construction_id).delete()
    return Status(204, None)
