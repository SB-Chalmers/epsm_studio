# SPDX-License-Identifier: MIT
"""Check a footprint a student draws, with epsm_core.

The Buildings step sends the outline in local metres (north up) with the
number of storeys and the storey height. epsm_core reads the outline as a
``Footprint`` and extrudes it with ``GeometrySpec.from_footprint``, the same
steps epsm_workflows takes for a ``drawn`` subject, so an outline that passes
here is one the packages accept. Studio adds no geometry rules: the answer is
Core's figures, or Core's message when it refuses the outline.
"""

from __future__ import annotations

from django.http import HttpRequest
from ninja import Field, Router, Schema
from pydantic import ValidationError

from workspace.api import StudioHttpError

router = Router(tags=["footprints"])


class FootprintIn(Schema):
    exterior: list[list[float]]
    holes: list[list[list[float]]] = []
    storeys: int = Field(1, ge=1)
    storeyHeightM: float = Field(3.0, gt=0)


def core():
    try:
        import epsm_core
        from epsm_core import Footprint
        from epsm_core.specs import GeometrySpec
    except ImportError as error:
        message = "Checking footprints needs EPSM Core on the Studio server."
        raise StudioHttpError(503, "UNAVAILABLE", message) from error
    return epsm_core, Footprint, GeometrySpec


def core_message(error: Exception) -> str:
    """The first message Core gives, without pydantic's framing."""
    if isinstance(error, ValidationError):
        first = error.errors()[0]["msg"]
        return first.removeprefix("Value error, ")
    return str(error)


@router.post("/check")
def check(request: HttpRequest, payload: FootprintIn):
    epsm_core, Footprint, GeometrySpec = core()
    try:
        footprint = Footprint.model_validate({"exterior": payload.exterior, "holes": payload.holes})
        geometry = GeometrySpec.from_footprint(
            footprint, storeys=payload.storeys, storey_height_m=payload.storeyHeightM
        )
    except (ValueError, TypeError) as error:
        raise StudioHttpError(422, "INVALID_INPUT", core_message(error)) from error
    return {
        "footprintAreaM2": geometry.footprint_area_m2,
        "perimeterM": footprint.polygon.length,
        "floorAreaM2": geometry.conditioned_floor_area_m2,
        "volumeM3": geometry.conditioned_volume_m3,
        "heightM": payload.storeys * payload.storeyHeightM,
        "coreVersion": epsm_core.__version__,
    }
