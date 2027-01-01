# SPDX-License-Identifier: MIT
"""The open catalogue API: EPSM Data for anyone, without signing in, for reading only.

It is a separate API from the one the Studio pages use (``workspace/api.py``), so it has
no way to reach accounts, projects or the constructions people save. Only GET is defined;
every other method is answered with 405. The addresses are described in docs/catalogue-api.md.
"""

from __future__ import annotations

from contextlib import contextmanager
from hashlib import sha256
from typing import Any, Literal

from django.http import HttpRequest
from django.utils.cache import get_conditional_response
from ninja import NinjaAPI, Query, Router, Schema
from ninja.errors import HttpError, ValidationError

from . import content
from .schedules import FIRST_YEAR, LAST_YEAR, NoSchedules, schedules

Category = Literal["multi_family", "single_family", "office", "school"]
Standard = Literal["sveby", "measured"]
Era = Literal["SE.01", "SE.02", "SE.03", "SE.04", "SE.05", "SE.06", "SE.07"]


class OpenAPI(NinjaAPI):
    """Answers that any website may read, and that browsers may keep for an hour."""

    def create_response(self, request, data, *, status=None, temporal_response=None):
        response = super().create_response(request, data, status=status, temporal_response=temporal_response)
        response["Access-Control-Allow-Origin"] = "*"
        if response.status_code != 200:
            return response
        version = content.version()
        response["X-EPSM-Data-Version"] = version["epsm_data_version"]
        response["Access-Control-Expose-Headers"] = "X-EPSM-Data-Version, ETag"
        response["Cache-Control"] = "public, max-age=3600"
        response["ETag"] = f'"{_digest(response.content)}"'
        return get_conditional_response(request, etag=response["ETag"], response=response)


def _digest(body: bytes) -> str:
    return sha256(body).hexdigest()[:32]


api = OpenAPI(
    title="EPSM catalogue",
    version="1",
    description="Swedish building archetypes, constructions, materials, operation and systems from EPSM Data.",
    urls_namespace="open-catalogue",
    openapi_url="/catalogue/openapi.json",
    docs_url=None,
)


@api.exception_handler(content.NotInCatalogue)
def not_in_catalogue(request, exc):
    return api.create_response(
        request, {"code": "NOT_FOUND", "message": f"The catalogue has no '{exc.args[0]}'."}, status=404
    )


@api.exception_handler(HttpError)
def refused(request, exc: HttpError):
    return api.create_response(request, {"code": "INVALID_INPUT", "message": str(exc)}, status=exc.status_code)


@api.exception_handler(NoSchedules)
def no_schedules(request, exc):
    message = "This server can't make schedules for this operating profile yet. Its inputs are in the profile itself."
    return api.create_response(request, {"code": "NOT_FOUND", "message": message}, status=404)


@api.exception_handler(ValidationError)
def invalid(request, exc: ValidationError):
    body = {"code": "INVALID_INPUT", "message": "Some values are not valid.", "detail": exc.errors}
    return api.create_response(request, body, status=422)


# ---------------------------------------------------------------- what the lists hold


class MaterialOut(Schema):
    id: str
    name: str
    roughness: str
    conductivity_w_mk: float
    density_kg_m3: float
    specific_heat_j_kgk: float
    thermal_absorptance: float
    solar_absorptance: float
    visible_absorptance: float
    gwp_kgco2e_per_kg: float | None
    gwp_source: str | None
    notes: list[str]


class WindowOut(Schema):
    id: str
    name: str
    u_value_w_m2k: float
    g_value: float
    visible_transmittance: float
    mass_kg_m2: float | None
    gwp_kgco2e_per_m2: float | None
    gwp_source: str | None
    notes: list[str]


class ShareOut(Schema):
    material_id: str
    material_name: str
    area_fraction: float


class LayerOut(Schema):
    id: str
    name: str
    thickness_m: float
    roughness: str
    conductivity_w_mk: float
    density_kg_m3: float
    specific_heat_j_kgk: float
    thermal_absorptance: float
    solar_absorptance: float
    visible_absorptance: float
    gwp_kgco2e_per_m2: float | None
    gwp_unknown_for: list[str]
    materials: list[ShareOut]


class ConstructionOut(Schema):
    id: str
    name: str
    role: str
    u_value_w_m2k: float
    gwp_kgco2e_per_m2: float | None
    gwp_unknown_for: list[str]
    thickness_m: float | None
    layer_order: str | None
    window: WindowOut | None
    layers: list[LayerOut]


class OldLayerOut(Schema):
    id: str
    material_id: str | None
    glazing_id: str | None
    material_name: str
    thickness_m: float | None
    conductivity_w_mk: float | None
    layer_order: int
    is_glazing_layer: bool


class OldConstructionOut(Schema):
    id: str
    name: str
    element_type: Literal["wall", "roof", "floor", "ceiling", "window"]
    is_window: bool
    u_value_w_m2k: float
    gwp_kgco2e_per_m2: float | None
    cost_sek_per_m2: float | None
    date_created: str | None
    date_modified: str | None
    source: str
    layers: list[OldLayerOut]


class OldMaterialOut(Schema):
    id: str
    name: str
    roughness: str
    thickness_m: float
    conductivity_w_mk: float
    density_kg_m3: float
    specific_heat_j_kgk: float
    thermal_absorptance: float
    solar_absorptance: float
    visible_absorptance: float
    gwp_kgco2e_per_m2: float | None
    cost_sek_per_m2: float | None
    wall_allowed: bool
    roof_allowed: bool
    floor_allowed: bool
    window_layer_allowed: bool
    date_created: str | None
    date_modified: str | None
    source: str


# ---------------------------------------------------------------- the old EPSM's addresses


@api.get("/constructions/", response=list[OldConstructionOut], tags=["old EPSM addresses"])
def old_constructions(request: HttpRequest):
    """Walls, roofs, floors and windows, as the old EPSM listed them."""
    return content.old_constructions()


@api.get("/materials/", response=list[OldMaterialOut], tags=["old EPSM addresses"])
def old_materials(request: HttpRequest):
    """Materials with a thickness, as the old EPSM listed them."""
    return content.old_materials()


# ---------------------------------------------------------------- the catalogue

catalogue = Router(tags=["catalogue"])


@contextmanager
def profile_choice():
    """Pass on EPSM Data's own reason when a use, standard and era don't go together."""
    try:
        yield
    except ValueError as error:
        raise HttpError(422, str(error)) from error


@catalogue.get("/")
def index(request: HttpRequest) -> dict[str, Any]:
    """What is here, and which version of EPSM Data it comes from."""
    here = "/api/catalogue"
    return content.version() | {
        "description": "Swedish building archetypes and everything they ship with, from EPSM Data. For reading only.",
        "documentation": "https://github.com/SB-Chalmers/epsm_studio/blob/main/docs/catalogue-api.md",
        "embodied_carbon": content.CARBON_BASIS,
        "addresses": {
            "archetypes": f"{here}/archetypes",
            "construction_sets": f"{here}/construction-sets",
            "constructions": f"{here}/constructions",
            "materials": f"{here}/materials",
            "windows": f"{here}/windows",
            "operating_profiles": f"{here}/operating-profiles",
            "hvac": f"{here}/hvac",
            "renovation_packages": f"{here}/renovation-packages",
            "renovation_measures": f"{here}/renovation-measures",
            "reference_datasets": f"{here}/reference",
            "openapi": f"{here}/openapi.json",
        },
    }


@catalogue.get("/archetypes")
def list_archetypes(request: HttpRequest, category: Category | None = None, year: int | None = Query(None, ge=1)):
    """The archetypes, all of them or those of a building type (``category``) or construction ``year``."""
    return content.archetypes_for(category, year)


@catalogue.get("/archetypes/{archetype_id}")
def get_archetype(request: HttpRequest, archetype_id: str):
    """One archetype and the renovation states it has."""
    return content.pick({item["id"]: item for item in content.archetypes()}, archetype_id)


@catalogue.get("/archetypes/{archetype_id}/{state}")
def get_archetype_state(request: HttpRequest, archetype_id: str, state: str):
    """Everything one archetype ships with in one state (existing, standard, advanced, or default for new build)."""
    return content.archetype(archetype_id, state)


@catalogue.get("/construction-sets")
def list_construction_sets(request: HttpRequest):
    return list(content.construction_sets().values())


@catalogue.get("/construction-sets/{set_id}")
def get_construction_set(request: HttpRequest, set_id: str):
    return content.pick(content.construction_sets(), set_id)


@catalogue.get("/constructions", response=list[ConstructionOut])
def list_constructions(request: HttpRequest, role: str | None = None):
    """Every construction, or those of one building part (``role``, such as ``EXT_WALL``)."""
    return [item for item in content.constructions().values() if role in (None, item["role"])]


@catalogue.get("/constructions/{construction_id}", response=ConstructionOut)
def get_construction(request: HttpRequest, construction_id: str):
    return content.pick(content.constructions(), construction_id)


@catalogue.get("/materials", response=list[MaterialOut])
def list_materials(request: HttpRequest):
    return list(content.materials().values())


@catalogue.get("/materials/{material_id}", response=MaterialOut)
def get_material(request: HttpRequest, material_id: str):
    return content.pick(content.materials(), material_id)


@catalogue.get("/windows", response=list[WindowOut])
def list_windows(request: HttpRequest):
    return list(content.windows().values())


@catalogue.get("/windows/{window_id}", response=WindowOut)
def get_window(request: HttpRequest, window_id: str):
    return content.pick(content.windows(), window_id)


@catalogue.get("/operating-profiles")
def list_operating_profiles(request: HttpRequest):
    """How each building use is operated: set points, people, electricity, hot water and airflow."""
    return [content.operating_profile(use) for use in content.OPERATING_USES]


@catalogue.get("/operating-profiles/{use}")
def get_operating_profile(request: HttpRequest, use: str, standard: Standard = "sveby", era: Era | None = None):
    """One use's profile: Sveby's normal use, or operation as measured in the Swedish stock."""
    with profile_choice():
        return content.operating_profile(use, standard, era)


@catalogue.get("/operating-profiles/{use}/schedules")
def get_schedules(
    request: HttpRequest,
    use: str,
    year: int = Query(2025, ge=FIRST_YEAR, le=LAST_YEAR),
    standard: Standard = "sveby",
    era: Era | None = None,
):
    """The hourly schedules a simulation of ``year`` uses."""
    with profile_choice():
        return schedules(use, year, standard, era)


@catalogue.get("/hvac")
def list_hvac(request: HttpRequest):
    """The ventilation systems archetypes use, with their heat recovery."""
    return list(content.hvac().values())


@catalogue.get("/hvac/{template_id}")
def get_hvac(request: HttpRequest, template_id: str):
    return content.pick(content.hvac(), template_id)


@catalogue.get("/renovation-packages")
def list_packages(request: HttpRequest):
    """The ready-made renovation packages and the measures they are made of."""
    return list(content.export()["renovation"]["packages"].values())


@catalogue.get("/renovation-measures")
def list_measures(request: HttpRequest):
    return list(content.export()["renovation"]["candidates"].values())


@catalogue.get("/reference")
def list_reference(request: HttpRequest):
    """The reference datasets behind the archetypes: profiles, heating systems, costs, service lives and more."""
    return [f"{folder}/{name}" for folder, files in content.export()["reference"].items() for name in files]


@catalogue.get("/reference/{folder}/{name}")
def get_reference(request: HttpRequest, folder: str, name: str):
    return content.pick(content.pick(content.export()["reference"], folder), name)


api.add_router("/catalogue", catalogue)
