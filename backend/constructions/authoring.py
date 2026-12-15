# SPDX-License-Identifier: MIT
"""Copy a building type's constructions and change one building part, with epsm_data.

A student starts from the construction set EPSM Data gives one archetype and
state, the same set record assembly gives a drawn building of that type and
year, and changes layers of one opaque building part: a layer's thickness, the
material of a single-material layer, or a new material made on the spot. The
result is built with epsm_data's own classes, which validate every value, and
returned as ``construction_set_to_dict`` for epsm_workflows'
``envelope.construction_set`` binding. Studio adds no physics rules here.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

EDITABLE_PARTS = (
    "EXT_WALL",
    "ROOF",
    "TOP_FLOOR",
    "GROUND_FLOOR",
    "BASEMENT_WALL",
    "BASEMENT_FLOOR",
    "INTERMEDIATE_FLOOR",
    "INT_WALL_NONLOADBEARING",
)
"""Opaque building parts. Windows are set through the study's window inputs."""

STATES = ("existing", "standard", "advanced")

NEW_MATERIAL_SURFACE = {"thermal_absorptance": 0.9, "solar_absorptance": 0.7, "visible_absorptance": 0.7}
"""Surface properties of a new material: EPSM Data's usual values for opaque materials."""


class AuthoringUnavailable(RuntimeError):
    """epsm_data is not installed in this server."""


class AuthoringError(ValueError):
    """The edits can't be applied; the message is shown to the student."""


@dataclass(frozen=True)
class Checked:
    construction_set: dict
    u_value: float
    base_u_value: float
    layers: list[dict]
    data_version: str


def epsm_data():
    try:
        import epsm_data
        import epsm_data.catalogue
        import epsm_data.domain
    except ImportError as error:
        raise AuthoringUnavailable("Authoring constructions needs EPSM Data on the Studio server.") from error
    return epsm_data


def _domain():
    """EPSM Data's domain types (building parts, materials), outside its short top level."""
    return epsm_data().domain


@lru_cache(maxsize=1)
def catalogue():
    return epsm_data().Catalogue.load()


def data_version() -> str:
    from importlib.metadata import version

    return version("epsm_data")


def _base(archetype: str, state: str, part: str):
    if state not in STATES:
        raise AuthoringError(f"Choose one of the states {', '.join(STATES)}.")
    if part not in EDITABLE_PARTS:
        raise AuthoringError("Only walls, roofs and floors can be edited. Windows are set in the study's inputs.")
    try:
        selected = catalogue().get(archetype, state=state)
    except KeyError as error:
        raise AuthoringError(f"EPSM Data has no building type {archetype!r}.") from error
    construction_set = selected.construction_set
    element = construction_set.elements.get(_domain().BuildingElement(part))
    if element is None:
        raise AuthoringError("This building type has no such building part.")
    return construction_set, element


def _renamed(name: str, thickness_m: float) -> str:
    stem = re.sub(r",\s*[\d.]+\s*mm$", "", name)
    return f"{stem}, {thickness_m * 1000:g} mm"


def _new_material(spec: dict[str, Any]):
    if "id" in spec:
        material = catalogue().materials.get(spec["id"])
        if material is None or not isinstance(material, _domain().OpaqueMaterial):
            raise AuthoringError(f"EPSM Data has no opaque material {spec['id']!r}.")
        return material
    name = str(spec.get("name") or "").strip()
    return _domain().OpaqueMaterial(
        name=name,
        json_id=f"studio:{uuid.uuid4()}",
        boverket_id=None,
        material_type="studio",
        roughness=_domain().Roughness.MEDIUM_ROUGH,
        density=spec.get("density"),
        specific_heat=spec.get("specific_heat"),
        conductivity=spec.get("conductivity"),
        uuid=uuid.uuid4(),
        **NEW_MATERIAL_SURFACE,
    )


def _edited_layer(layer, edit: dict[str, Any]):
    thickness = edit.get("thickness_m")
    material = edit.get("material")
    if material is not None:
        if layer.is_composite:
            raise AuthoringError(f"{layer.name} mixes materials; change its thickness instead.")
        replacement = _new_material(material)
        depth = thickness if thickness is not None else layer.thickness
        layer = layer.with_changes(
            name=_renamed(replacement.name, depth),
            materials=(layer.materials[0].with_changes(material=replacement, thickness=depth),),
            thickness=depth,
        )
    elif thickness is not None:
        layer = layer.with_changes(
            name=_renamed(layer.name, thickness),
            thickness=thickness,
            materials=tuple(part.with_changes(thickness=thickness) for part in layer.materials),
        )
    return layer


def layer_rows(element) -> list[dict]:
    """The element's layers from the outside (or upper side) in, as the editor lists them."""
    rows = []
    for c, component in enumerate(element.components):
        for s, slot in enumerate(component.layers):
            layer = slot.layer
            rows.append(
                {
                    "component": c,
                    "layer": s,
                    "name": layer.name,
                    "thicknessM": layer.thickness,
                    "composite": layer.is_composite,
                    "materials": [
                        {
                            "id": part.material.json_id,
                            "name": part.material.name,
                            "fraction": part.area_fraction,
                            "conductivity": part.material.conductivity,
                        }
                        for part in layer.materials
                    ],
                }
            )
    return rows


def check(archetype: str, state: str, part: str, edits: list[dict[str, Any]], *, name: str = "", record_id=None):
    """Apply ``edits`` to one building part of an archetype's construction set.

    Each edit names a layer by ``component`` and ``layer`` index (as
    ``layer_rows`` lists them) and gives ``thickness_m``, ``material`` (``{"id":
    <catalogue material>}`` or ``{"name", "conductivity", "density",
    "specific_heat"}``) or both. Raises ``AuthoringError`` with epsm_data's own
    message when a value is not valid.
    """
    data = epsm_data()
    construction_set, element = _base(archetype, state, part)
    components = [list(component.layers) for component in element.components]
    try:
        for edit in edits:
            c, s = edit.get("component"), edit.get("layer")
            known = isinstance(c, int) and 0 <= c < len(components)
            if not (known and isinstance(s, int) and 0 <= s < len(components[c])):
                raise AuthoringError("An edit names a layer this building part doesn't have.")
            slot = components[c][s]
            components[c][s] = slot.with_changes(layer=_edited_layer(slot.layer, edit))
        new_components = tuple(
            component.with_changes(layers=tuple(slots))
            for component, slots in zip(element.components, components, strict=True)
        )
        edited = element.with_changes(components=new_components, name=name.strip() or element.name)
        changes = {"version_id": uuid.UUID(str(record_id))} if record_id else {}
        result = construction_set.with_element(_domain().BuildingElement(part), edited).with_changes(**changes)
        u_value = edited.u_value
    except AuthoringError:
        raise
    except (ValueError, TypeError) as error:
        raise AuthoringError(str(error)) from error
    return Checked(
        construction_set=data.catalogue.construction_set_to_dict(result),
        u_value=u_value,
        base_u_value=element.u_value,
        layers=layer_rows(edited),
        data_version=data_version(),
    )
