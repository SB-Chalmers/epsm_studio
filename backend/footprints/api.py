# SPDX-License-Identifier: MIT
"""Check a footprint a student draws, with epsm_core.

The Buildings step sends the outline in local metres (north up) with the
number of storeys, the storey height and, for a pitched roof, the roof as a
drawn subject's ``geometry.roof`` holds it. epsm_core reads the outline as a
``Footprint``, the roof as a ``RoofSpec`` and extrudes it with
``GeometrySpec.from_footprint``, the same steps epsm_workflows takes for a
``drawn`` subject, so an outline that passes here is one the packages accept.
Studio adds no geometry rules: the answer is Core's figures, or Core's message
when it refuses the outline.
"""

from __future__ import annotations

from typing import Any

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
    roof: dict[str, Any] | None = None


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


def roof_spec(roof: dict[str, Any]):
    """Core's roof for a drawn subject's ``geometry.roof``, as epsm_workflows reads it."""
    from epsm_core.specs import RoofSpec

    values = dict(roof)
    values.setdefault("topology", "compact" if values.get("shape", "flat") == "flat" else "cold_attic")
    return RoofSpec.model_validate(values)


def roof_figures(geometry, height: float) -> tuple[float, float]:
    """The area of Core's roof surfaces and the height of their highest point."""
    from epsm_core.physical_geometry import physical_elements
    from epsm_core.roofs import roof_faces
    from epsm_data.domain.enums import BuildingElement as Role

    part = geometry.parts[0]
    roof = geometry.roof_for(part)
    if roof.shape == "flat":
        return geometry.footprint_area_m2, height
    elements = physical_elements(geometry, None, None)
    area = sum(element.area_m2 for element in elements if element.role == Role.ROOF)
    ridge = max(vertex[2] for face in roof_faces(part.footprint.polygon, roof, height) for vertex in face)
    return area, ridge


@router.post("/check")
def check(request: HttpRequest, payload: FootprintIn):
    epsm_core, Footprint, GeometrySpec = core()
    try:
        footprint = Footprint.model_validate({"exterior": payload.exterior, "holes": payload.holes})
        options = {"roof": roof_spec(payload.roof)} if payload.roof else {}
        geometry = GeometrySpec.from_footprint(
            footprint, storeys=payload.storeys, storey_height_m=payload.storeyHeightM, **options
        )
        roof_area, ridge = roof_figures(geometry, payload.storeys * payload.storeyHeightM)
    except (ValueError, TypeError, ImportError) as error:
        raise StudioHttpError(422, "INVALID_INPUT", core_message(error)) from error
    return {
        "roofAreaM2": roof_area,
        "ridgeHeightM": ridge,
        "footprintAreaM2": geometry.footprint_area_m2,
        "perimeterM": footprint.polygon.length,
        "floorAreaM2": geometry.conditioned_floor_area_m2,
        "volumeM3": geometry.conditioned_volume_m3,
        "heightM": payload.storeys * payload.storeyHeightM,
        "coreVersion": epsm_core.__version__,
    }
