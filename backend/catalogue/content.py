# SPDX-License-Identifier: MIT
"""What the open catalogue API serves, read from the installed epsm_data package.

Nothing here touches the database or a user's work: every function reads the
catalogue that ships with EPSM Data, and keeps the answer in memory because it
can't change while the server runs. Values are EPSM Data's own. Two figures are
worked out here from them: the properties of a layer made of several materials
(the same area-weighted averages as EPSM Data's handover to Core) and the
embodied carbon per square metre.

EPD International's terms don't allow its values to be passed on, so they are
never served, even if someone has fetched them on the server.
"""

from __future__ import annotations

import re
from functools import cache, lru_cache
from typing import Any

from epsm_data import Catalogue
from epsm_data.catalogue.export import catalogue_export
from epsm_data.catalogue.keys import plain
from epsm_data.domain import WindowElement
from epsm_data.profiles import select_operating_profile
from epsm_data.sources.records import boverket_carbon_modules

STATES = {
    "existing": "As built",
    "standard": "Standard renovation",
    "advanced": "Advanced renovation",
    "default": "New build",
}
OPERATING_USES = ("multi_family", "single_family", "office", "school", "preschool")
LICENSED = re.compile(r"EPD-IES-|environdec|S-P-\d")
CARBON_BASIS = (
    "Production of every layer (EN 15804 modules A1-A3), with Boverket's conservative values where Boverket "
    "has the product. Empty when the value of at least one product is unknown."
)


class NotInCatalogue(KeyError):
    """The address names something the catalogue doesn't have."""


def pick(records, identifier: str):
    try:
        return records[identifier]
    except KeyError:
        raise NotInCatalogue(identifier) from None


@cache
def catalogue() -> Catalogue:
    return Catalogue.load()


@cache
def export() -> dict[str, Any]:
    """EPSM Data's own portable export. It leaves out the values of every EPD."""
    return catalogue_export(catalogue())


def version() -> dict[str, str]:
    data = export()
    return {"epsm_data_version": data["epsm_data_version"], "content_sha256": data["content_sha256"]}


def source() -> str:
    return f"EPSM Data {export()['epsm_data_version']}"


# ---------------------------------------------------------------- embodied carbon


def _carbon(record: dict[str, Any]) -> dict[str, Any]:
    """The production carbon per kg of a material or window, and where it comes from."""
    if record.get("non_product"):
        return {"gwp_kgco2e_per_kg": 0.0, "source": "Not a product, such as an air gap"}
    data = catalogue()
    if record.get("boverket_id"):
        resource = data.boverket_resources[str(record["boverket_id"])]
        return {
            "gwp_kgco2e_per_kg": boverket_carbon_modules(resource).get("A1-A3 Conservative"),
            "source": f"Boverket's climate database {resource['Version']}, "
            f"{resource['ResourceId']}: {resource['Name']}",
        }
    identifier = record.get("carbon_reference_id")
    if not identifier:
        return {"gwp_kgco2e_per_kg": None, "source": None}
    reference = data.carbon_references[identifier]
    if LICENSED.search(f"{identifier} {reference.url}") and identifier not in data.unresolved_epds:
        # Resolved on this machine from the EPD itself. An unresolved one holds a public value instead.
        return {"gwp_kgco2e_per_kg": None, "source": f"{identifier}: the value can't be passed on, see the EPD"}
    value = reference.modules.get("A1A3") if reference.unit == "kg" else None
    return {"gwp_kgco2e_per_kg": value, "source": f"{reference.name}. {reference.method}"}


# ---------------------------------------------------------------- materials, windows and layers


@cache
def materials() -> dict[str, dict[str, Any]]:
    """Every opaque material, without a thickness."""
    result = {}
    for identifier, record in export()["catalogue"]["materials"].items():
        if record["kind"] != "opaque":
            continue
        properties = record["properties"]
        carbon = _carbon(record)
        result[identifier] = {
            "id": identifier,
            "name": record["name"],
            "roughness": properties["roughness"],
            "conductivity_w_mk": properties["conductivity"],
            "density_kg_m3": properties["density"],
            "specific_heat_j_kgk": properties["specific_heat"],
            "thermal_absorptance": properties["thermal_absorptance"],
            "solar_absorptance": properties["solar_absorptance"],
            "visible_absorptance": properties["visible_absorptance"],
            "gwp_kgco2e_per_kg": carbon["gwp_kgco2e_per_kg"],
            "gwp_source": carbon["source"],
            "notes": record.get("notes", []),
        }
    return dict(sorted(result.items(), key=lambda item: item[1]["name"]))


@cache
def windows() -> dict[str, dict[str, Any]]:
    """Every whole window: frame and glass together."""
    result = {}
    for identifier, record in export()["catalogue"]["materials"].items():
        if record["kind"] != "window":
            continue
        carbon = _carbon(record)
        per_kg, mass = carbon["gwp_kgco2e_per_kg"], _window_mass(record)
        result[identifier] = {
            "id": identifier,
            "name": record["name"],
            "u_value_w_m2k": record["properties"]["u_value"],
            "g_value": record["properties"]["shgc"],
            "visible_transmittance": record["properties"]["vt"],
            "mass_kg_m2": mass,
            "gwp_kgco2e_per_m2": None if per_kg is None or mass is None else per_kg * mass,
            "gwp_source": carbon["source"],
            "notes": record.get("notes", []),
        }
    return dict(sorted(result.items(), key=lambda item: item[1]["name"]))


def _window_mass(record: dict[str, Any]) -> float | None:
    resource = catalogue().boverket_resources.get(str(record.get("boverket_id")), {})
    masses = [c["Value"] for c in resource.get("Conversions", ()) if c["Field"] == "Area" and c["Unit"] == "kg/m²"]
    return masses[0] if len(masses) == 1 else None


@cache
def layers() -> dict[str, dict[str, Any]]:
    """Every layer: one or more materials side by side, at a thickness."""
    result = {}
    for identifier, record in export()["catalogue"]["layers"].items():
        shares = [
            {
                "material_id": part["material_id"],
                "material_name": materials()[part["material_id"]]["name"],
                "area_fraction": part["area_fraction"],
            }
            for part in record["materials"]
        ]
        parts = [(materials()[share["material_id"]], share["area_fraction"]) for share in shares]
        thickness = record["thickness"]

        def mean(key, parts=parts):
            return sum(material[key] * fraction for material, fraction in parts)

        density = mean("density_kg_m3")
        heat = sum(m["density_kg_m3"] * m["specific_heat_j_kgk"] * fraction for m, fraction in parts)
        unknown = [m["name"] for m, _ in parts if m["gwp_kgco2e_per_kg"] is None]
        carbon = [m["density_kg_m3"] * (m["gwp_kgco2e_per_kg"] or 0) * fraction * thickness for m, fraction in parts]
        result[identifier] = {
            "id": identifier,
            "name": record["name"],
            "thickness_m": thickness,
            "roughness": parts[0][0]["roughness"],
            "conductivity_w_mk": mean("conductivity_w_mk"),
            "density_kg_m3": density,
            "specific_heat_j_kgk": heat / density,
            "thermal_absorptance": mean("thermal_absorptance"),
            "solar_absorptance": mean("solar_absorptance"),
            "visible_absorptance": mean("visible_absorptance"),
            "gwp_kgco2e_per_m2": None if unknown else sum(carbon),
            "gwp_unknown_for": unknown,
            "materials": shares,
        }
    return result


# ---------------------------------------------------------------- constructions


@cache
def construction_sets() -> dict[str, dict[str, Any]]:
    """The walls, floors, roof and windows that belong together in one archetype and state."""
    sections = export()["catalogue"]
    return {
        identifier: {
            "id": identifier,
            "name": record["name"],
            "constructions": {
                role: {
                    "id": element,
                    "name": sections["elements"][element]["name"],
                    "u_value_w_m2k": constructions()[element]["u_value_w_m2k"],
                    "gwp_kgco2e_per_m2": constructions()[element]["gwp_kgco2e_per_m2"],
                }
                for role, element in record["elements"].items()
            },
        }
        for identifier, record in sections["construction_sets"].items()
    }


@cache
def constructions() -> dict[str, dict[str, Any]]:
    """Every wall, floor, roof and window construction with its layers."""
    sections, elements = export()["catalogue"], catalogue().elements
    result = {}
    for identifier, record in sections["elements"].items():
        element = elements[identifier]
        common = {"id": identifier, "name": record["name"], "role": record["role"]}
        if isinstance(element, WindowElement):
            window = windows()[record["window_material_id"]]
            result[identifier] = common | {
                "u_value_w_m2k": element.u_value,
                "gwp_kgco2e_per_m2": window["gwp_kgco2e_per_m2"],
                "gwp_unknown_for": [] if window["gwp_kgco2e_per_m2"] is not None else [window["name"]],
                "thickness_m": None,
                "layer_order": None,
                "window": window,
                "layers": [],
            }
            continue
        slots = [
            slot["layer_id"]
            for component in record["components"]
            for slot in sorted(sections["components"][component]["layers"], key=lambda slot: slot["position"])
        ]
        stack = [layers()[layer] for layer in slots]
        unknown = [name for layer in stack for name in layer["gwp_unknown_for"]]
        result[identifier] = common | {
            "u_value_w_m2k": element.u_value,
            "gwp_kgco2e_per_m2": None if unknown else sum(layer["gwp_kgco2e_per_m2"] for layer in stack),
            "gwp_unknown_for": sorted(set(unknown)),
            "thickness_m": sum(layer["thickness_m"] for layer in stack),
            "layer_order": record.get("side_convention") or "outside_to_inside",
            "window": None,
            "layers": stack,
        }
    return result


# ---------------------------------------------------------------- archetypes


def _years(era: str) -> dict[str, int | None]:
    first, last = catalogue().dimensions["eras"][era]
    # The first era has no real start: EPSM Data writes year 1 for "up to 1960".
    return {"from": first if first > 1 else None, "to": last}


def archetypes() -> list[dict[str, Any]]:
    return [
        {
            "id": identifier,
            "name": record["name"],
            "category": record["category"],
            "era": record["era"],
            "built": _years(record["era"]),
            "states": list(record["states"]),
        }
        for identifier, record in export()["catalogue"]["archetypes"].items()
    ]


def archetypes_for(category: str | None = None, year: int | None = None) -> list[dict[str, Any]]:
    """The archetypes of a building type, of a construction year, or of both."""

    def matches(item):
        first, last = item["built"]["from"], item["built"]["to"]
        built = year is None or ((first is None or year >= first) and (last is None or year <= last))
        return built and category in (None, item["category"])

    return [item for item in archetypes() if matches(item)]


@lru_cache(maxsize=256)
def archetype(identifier: str, state: str) -> dict[str, Any]:
    """Everything one archetype ships with in one renovation state."""
    data = catalogue()
    record = pick(export()["catalogue"]["archetypes"], identifier)
    config = pick(record["states"], state)
    asked = None if state == "default" else state
    built = data.get(identifier, state=asked)
    nominal = data.nominal_metadata(identifier, state=asked)
    shell = config.get("weather_shell_element_id")
    return {
        "id": identifier,
        "name": record["name"],
        "category": record["category"],
        "era": record["era"],
        "built": _years(record["era"]),
        "state": state,
        "state_name": STATES[state],
        "representative_construction_year": built.construction_year,
        "construction_set": {
            "id": config["construction_set_id"],
            "name": construction_sets()[config["construction_set_id"]]["name"],
            "constructions": {
                role: constructions()[element["id"]]
                for role, element in construction_sets()[config["construction_set_id"]]["constructions"].items()
            },
        },
        "roof": {
            "topology": config.get("roof_topology"),
            "weather_shell": constructions()[shell] if shell else None,
        },
        "boundary_details": plain(config.get("boundary_details", {})),
        "envelope_performance": plain(vars(built.envelope_performance)),
        "reference_height_m": nominal.get("reference_height_m"),
        "window_to_wall_ratio": plain(data.facade_assumptions(identifier)),
        "operating_profile": _profile(built.operating_profile) | {"use": record["category"]},
        "hvac": _hvac(built.hvac_template),
        "hvac_options": {
            system: _hvac(template) for system, template in data.ventilation_options(identifier, state=asked).items()
        },
        "source_references": plain(built.source_references),
        "notes": plain(built.notes),
    }


# ---------------------------------------------------------------- operation and systems


def _profile(profile) -> dict[str, Any]:
    document = plain(profile.to_dict())
    return {
        "id": document["profile_id"],
        "values": document["values"],
        "source_references": document["source_references"],
        "notes": document["notes"],
    }


def operating_profile(use: str, standard: str = "sveby", era: str | None = None) -> dict[str, Any]:
    if use not in OPERATING_USES:
        raise NotInCatalogue(use)
    return _profile(select_operating_profile(use, standard=standard, era=era)) | {"use": use}


def _hvac(template) -> dict[str, Any]:
    document = plain(template.to_dict())
    return {
        "id": document["template_id"],
        "values": document["values"],
        "source_references": document["source_references"],
        "notes": document["notes"],
    }


@cache
def hvac() -> dict[str, dict[str, Any]]:
    """The systems archetypes can have. EPSM Data's illustrative example is left out."""
    templates = catalogue().hvac_templates.items()
    return {key: _hvac(template) for key, template in templates if key.startswith("epsm.ventilation.")}


# ---------------------------------------------------------------- the old EPSM's lists

OLD_TYPES = {
    "EXT_WALL": "wall",
    "ROOF": "roof",
    "TOP_FLOOR": "roof",
    "GROUND_FLOOR": "floor",
    "INTERMEDIATE_FLOOR": "floor",
    "WINDOW": "window",
}
"""The old list's types. An attic floor is the insulated part of a pitched roof, so it is a roof here.
Basement and partition walls are left out: the old types can't tell them from external walls."""


@cache
def old_constructions() -> list[dict[str, Any]]:
    """The constructions in the shape the old EPSM gave at ``/api/constructions/``.

    Readers of the old list take the first construction of a type as their default, so the
    order matters: what a new multi-family building has comes first, then the others by age.
    """
    order: dict[str, None] = {}
    sets = construction_sets()
    records = export()["catalogue"]["archetypes"].values()
    for category in ("multi_family", "office", "school", "single_family"):
        for record in sorted((r for r in records if r["category"] == category), key=lambda r: r["era"], reverse=True):
            for config in record["states"].values():
                chosen = sets[config["construction_set_id"]]["constructions"]
                for role in OLD_TYPES:
                    if role in chosen:
                        order.setdefault(chosen[role]["id"])
    return [_old_construction(constructions()[identifier]) for identifier in order]


def _old_construction(item: dict[str, Any]) -> dict[str, Any]:
    window = item["window"]
    if window:
        stack = [
            {
                "id": f"{item['id']}/1",
                "material_id": None,
                "glazing_id": window["id"],
                "material_name": window["name"],
                "thickness_m": None,
                "conductivity_w_mk": None,
                "layer_order": 1,
                "is_glazing_layer": True,
            }
        ]
    else:
        stack = [
            {
                "id": f"{item['id']}/{position}",
                "material_id": layer["id"],
                "glazing_id": None,
                "material_name": layer["name"],
                "thickness_m": layer["thickness_m"],
                "conductivity_w_mk": layer["conductivity_w_mk"],
                "layer_order": position,
                "is_glazing_layer": False,
            }
            for position, layer in enumerate(item["layers"], start=1)
        ]
    return {
        "id": item["id"],
        "name": item["name"],
        "element_type": OLD_TYPES[item["role"]],
        "is_window": window is not None,
        "u_value_w_m2k": item["u_value_w_m2k"],
        "gwp_kgco2e_per_m2": item["gwp_kgco2e_per_m2"],
        "cost_sek_per_m2": None,
        "date_created": None,
        "date_modified": None,
        "source": source(),
        "layers": stack,
    }


@cache
def old_materials() -> list[dict[str, Any]]:
    """The materials in the shape the old EPSM gave at ``/api/materials/``.

    The old EPSM's materials had a thickness, which is what EPSM Data calls a layer. Their
    identifiers are the ``material_id`` of the layers in ``old_constructions``.
    """
    used: dict[str, set[str]] = {}
    for item in old_constructions():
        for layer in item["layers"]:
            if layer["material_id"]:
                used.setdefault(layer["material_id"], set()).add(item["element_type"])
    keys = (
        "id",
        "name",
        "roughness",
        "thickness_m",
        "conductivity_w_mk",
        "density_kg_m3",
        "specific_heat_j_kgk",
        "thermal_absorptance",
        "solar_absorptance",
        "visible_absorptance",
        "gwp_kgco2e_per_m2",
    )
    return [
        {key: layers()[identifier][key] for key in keys}
        | {
            "cost_sek_per_m2": None,
            "wall_allowed": "wall" in types,
            "roof_allowed": "roof" in types,
            "floor_allowed": "floor" in types,
            "window_layer_allowed": False,
            "date_created": None,
            "date_modified": None,
            "source": source(),
        }
        for identifier, types in sorted(used.items(), key=lambda entry: layers()[entry[0]]["name"])
    ]
