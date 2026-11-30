#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Local prototype bridge from dimension forms to public EPSM building inputs.

Reads one JSON request from stdin and writes one JSON response. Geometry is
authored and validated by Core on the server; the browser never constructs a
scientific polygon, roof shell or physical element. No workflow is prepared,
no weather is read and no numerical engine is run. The retained teaching
library is read only when no existing subject is supplied.
"""
from __future__ import annotations

import argparse
from copy import deepcopy
import hashlib
from importlib.metadata import version
import json
import math
from pathlib import Path
import re
import sys

sys.dont_write_bytecode = True
FRONTEND = Path(__file__).resolve().parent.parent
BASE = FRONTEND / "public/study-authoring/notebook/subjects/rectangle.json"
FORMAT = "epsm-studio-building-authoring/1"


def field(key, label, default, unit="m", *, minimum=.5, maximum=500, step=.5):
    return {"key": key, "label": label, "default": default, "unit": unit,
            "min": minimum, "max": maximum, "step": step}


COMMON_FIELDS = [field("lengthM", "Length", 20), field("widthM", "Width", 12),
                 field("storeys", "Storeys", 3, "", minimum=1, maximum=50, step=1),
                 field("floorHeightM", "Floor-to-floor height", 2.8, minimum=1, maximum=10, step=.1),
                 field("orientationDeg", "Orientation", 0, "°", minimum=0, maximum=359.9, step=1)]
SHAPES = [
    {"id": "rectangle", "label": "Rectangle", "description": "One rectangular footprint.", "fields": []},
    {"id": "l-shape", "label": "L shape", "description": "Upper-right corner removed from the outer rectangle.",
     "fields": [field("cutLengthM", "Cut length", 6), field("cutWidthM", "Cut depth", 6)]},
    {"id": "u-shape", "label": "U shape", "description": "Centred notch open toward the back of the plan.",
     "fields": [field("notchLengthM", "Notch width", 8), field("notchDepthM", "Notch depth", 6)]},
    {"id": "t-shape", "label": "T shape", "description": "Centred stem and a full-width crossbar.",
     "fields": [field("stemWidthM", "Stem width", 6), field("barDepthM", "Crossbar depth", 4)]},
    {"id": "h-shape", "label": "H shape", "description": "Two equal side wings joined by a centred bridge.",
     "fields": [field("wingWidthM", "Side wing width", 3), field("bridgeDepthM", "Bridge depth", 4)]},
    {"id": "courtyard", "label": "Courtyard", "description": "A centred enclosed open courtyard; its area is excluded from the footprint.",
     "fields": [field("courtyardLengthM", "Courtyard length", 10), field("courtyardWidthM", "Courtyard width", 6)]},
    {"id": "multipart", "label": "Multipart", "description": "An east-side annex with its own storey count; a zero gap joins the blocks.",
     "fields": [field("annexLengthM", "Annex length", 10), field("annexWidthM", "Annex width", 8),
                field("annexStoreys", "Annex storeys", 2, "", minimum=1, maximum=50, step=1),
                field("annexGapM", "Gap between parts", 0, minimum=0, maximum=100, step=.5)]},
]
ROOFS = [
    {"id": "flat", "label": "Flat", "description": "Compact flat roof.", "qualification": "No pitch or direction is applied.",
     "topology": "compact", "pitchDefault": None, "direction": False},
    {"id": "mono_pitch", "label": "Mono-pitch", "description": "A single sloping roof plane.", "qualification": "Unconditioned cold attic; direction is the upslope azimuth.",
     "topology": "cold_attic", "pitchDefault": 10, "direction": True},
    {"id": "gable", "label": "Gable", "description": "Two slopes meeting along a ridge.", "qualification": "Unconditioned cold attic; direction is the ridge azimuth.",
     "topology": "cold_attic", "pitchDefault": 30, "direction": True},
    {"id": "hip", "label": "Hip", "description": "Slopes on every side of the plan.", "qualification": "Unconditioned cold attic; the owner geometry backend constructs the roof.",
     "topology": "cold_attic", "pitchDefault": 30, "direction": False},
]
QUALIFICATIONS = [
    "Illustrative geometry in local metres; dimensions and heights are authored assumptions, not surveyed observations.",
    "The preview is an owner geometry inspection, not physical preflight or evidence of engine readiness.",
    "Existing complete illustrative fabric, operation and thermal airflow definitions are retained; no material equipment inventory is inferred.",
    "Pitched roofs use an unconditioned cold attic. Roof pitch is geometric and does not change the conditioned storey heights.",
    "Courtyard ground/foundation and roof support still require engine-specific preflight before execution.",
    "Touching multipart blocks use flat roofs here. Pitched multipart roofs need explicitly separated parts; intersecting roofs are not inferred.",
]


def descriptor():
    return {"format": FORMAT, "commonFields": deepcopy(COMMON_FIELDS), "shapes": deepcopy(SHAPES),
            "roofs": deepcopy(ROOFS), "qualifications": QUALIFICATIONS,
            "operations": ["Footprint.rectangle", "Footprint.l_shape", "Footprint.u_shape",
                           "Footprint", "BuildingPart", "GeometrySpec.from_footprint", "RoofSpec",
                           "Building.from_dict", "Building.geometry", "Building.scene"],
            "executionOccurred": False}


def finite_number(value, *, label, minimum=None, maximum=None, integer=False):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError(f"{label} must be a finite number")
    if minimum is not None and value < minimum or maximum is not None and value > maximum:
        raise ValueError(f"{label} must be between {minimum} and {maximum}")
    if integer and int(value) != value:
        raise ValueError(f"{label} must be a whole number")
    return int(value) if integer else float(value)


def normalize(request):
    if not isinstance(request, dict):
        raise ValueError("Expected a JSON object")
    shape = next((row for row in SHAPES if row["id"] == request.get("shape", "rectangle")), None)
    if shape is None:
        raise ValueError("Unknown footprint shape")
    values = request.get("dimensions", {})
    if not isinstance(values, dict):
        raise ValueError("Dimensions must be an object")
    dimensions = {}
    for row in [*COMMON_FIELDS, *shape["fields"]]:
        dimensions[row["key"]] = finite_number(values.get(row["key"], row["default"]), label=row["label"],
            minimum=row["min"], maximum=row["max"], integer=row["key"] in {"storeys", "annexStoreys"})
    roof = request.get("roof", {"shape": "flat"})
    if not isinstance(roof, dict):
        raise ValueError("Roof must be an object")
    roof_kind = next((row for row in ROOFS if row["id"] == roof.get("shape", "flat")), None)
    if roof_kind is None:
        raise ValueError("Unknown roof shape")
    normalized_roof = {"shape": roof_kind["id"], "pitchDeg": None, "directionDeg": None}
    if roof_kind["id"] != "flat":
        normalized_roof["pitchDeg"] = finite_number(roof.get("pitchDeg") if roof.get("pitchDeg") is not None else roof_kind["pitchDefault"],
            label="Roof pitch", minimum=.1, maximum=79.9)
        if roof_kind["direction"] and roof.get("directionDeg") is not None:
            normalized_roof["directionDeg"] = finite_number(roof["directionDeg"], label="Roof direction", minimum=0, maximum=359.9)
    if not isinstance(request.get("partRoofs", False), bool):
        raise ValueError("partRoofs must be a boolean")
    normalized = {"shape": shape["id"], "dimensions": dimensions, "roof": normalized_roof}
    # The default response remains unchanged from the retained geometry
    # catalogue. Explicit part roofs make a complete parts choice self-contained
    # when a workflow samples accepted footprint/roof pairs as one marginal.
    if request.get("partRoofs", False):
        normalized["partRoofs"] = True
    return normalized


def footprint_for(shape, d):
    from epsm_core import Footprint
    length, width = d["lengthM"], d["widthM"]
    if shape == "rectangle":
        return Footprint.rectangle(length, width)
    if shape == "l-shape":
        return Footprint.l_shape(length, width, d["cutLengthM"], d["cutWidthM"])
    if shape == "u-shape":
        return Footprint.u_shape(length, width, d["notchLengthM"], d["notchDepthM"])
    if shape == "t-shape":
        stem, bar = d["stemWidthM"], d["barDepthM"]
        if not 0 < stem < length or not 0 < bar < width:
            raise ValueError("T shape stem width and crossbar depth must be smaller than the corresponding outer dimensions")
        left, right, base = (length - stem) / 2, (length + stem) / 2, width - bar
        return Footprint(exterior=((left, 0), (right, 0), (right, base), (length, base),
                                   (length, width), (0, width), (0, base), (left, base)))
    if shape == "h-shape":
        wing, bridge = d["wingWidthM"], d["bridgeDepthM"]
        if not 0 < 2 * wing < length or not 0 < bridge < width:
            raise ValueError("H shape needs two positive side wings with space between them and a bridge shallower than the outer width")
        lower, upper = (width - bridge) / 2, (width + bridge) / 2
        return Footprint(exterior=((0, 0), (wing, 0), (wing, lower), (length - wing, lower),
                                   (length - wing, 0), (length, 0), (length, width),
                                   (length - wing, width), (length - wing, upper),
                                   (wing, upper), (wing, width), (0, width)))
    if shape == "courtyard":
        court_length, court_width = d["courtyardLengthM"], d["courtyardWidthM"]
        if not 0 < court_length < length or not 0 < court_width < width:
            raise ValueError("The courtyard must fit strictly inside the outer footprint")
        x, y = (length - court_length) / 2, (width - court_width) / 2
        return Footprint(exterior=((0, 0), (length, 0), (length, width), (0, width)),
                         holes=(((x, y), (x + court_length, y), (x + court_length, y + court_width), (x, y + court_width)),))
    raise ValueError("Multipart uses explicit owner BuildingPart records")


def author(request):
    from epsm import Building
    from epsm_core import BuildingPart, Footprint, GeometrySpec, RoofSpec
    normalized = normalize(request)
    d, roof_input = normalized["dimensions"], normalized["roof"]
    roof = RoofSpec(shape=roof_input["shape"], pitch_deg=roof_input["pitchDeg"], direction_deg=roof_input["directionDeg"])
    options = {"orientation_deg": d["orientationDeg"], "roof": roof, "source_crs": "local_metres"}
    if normalized["shape"] == "multipart":
        length, width = d["lengthM"], d["widthM"]
        annex_length, annex_width = d["annexLengthM"], d["annexWidthM"]
        annex_x = length + d["annexGapM"]
        y = (width - annex_width) / 2
        geometry = GeometrySpec(parts=(
            BuildingPart(identifier="main", footprint=Footprint.rectangle(length, width),
                         storey_elevations_m=tuple(i * d["floorHeightM"] for i in range(d["storeys"] + 1)), outline_kind="illustrative"),
            BuildingPart(identifier="annex", footprint=Footprint(exterior=((annex_x, y), (annex_x + annex_length, y),
                         (annex_x + annex_length, y + annex_width), (annex_x, y + annex_width))),
                         storey_elevations_m=tuple(i * d["floorHeightM"] for i in range(d["annexStoreys"] + 1)), outline_kind="illustrative"),
        ), **options)
    else:
        geometry = GeometrySpec.from_footprint(footprint_for(normalized["shape"], d),
            storeys=d["storeys"], storey_height_m=d["floorHeightM"], outline_kind="illustrative", **options)
    if normalized.get("partRoofs", False):
        geometry = geometry.updated(parts=tuple(part.updated(roof=roof) for part in geometry.parts))
    subject = deepcopy(request.get("subject")) if request.get("subject") is not None else json.loads(BASE.read_text())
    if not isinstance(subject, dict) or not isinstance(subject.get("building"), dict):
        raise ValueError("The base subject must contain a complete owner building")
    identifier = request.get("id", subject.get("id") if request.get("subject") else "studio-" + normalized["shape"])
    if not isinstance(identifier, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", identifier):
        raise ValueError("The subject identifier must use 1–100 letters, numbers, hyphens or underscores")
    building = Building.from_dict(subject["building"])
    building.identifier = identifier
    building.geometry = geometry
    # Reconstructing through the public reader verifies every nested physical
    # definition and rebuilt physical element before anything is applied.
    document = building.to_dict()
    if Building.from_dict(document).to_dict() != document:
        raise ValueError("The authored building did not round-trip through its public reader")
    scene = building.scene()
    group = request.get("group", subject.get("group") if request.get("subject") else identifier)
    if group is not None and (not isinstance(group, str) or not group.strip() or len(group) > 100):
        raise ValueError("Group must be a nonempty name of up to 100 characters")
    label = request.get("name", next(row["label"] for row in SHAPES if row["id"] == normalized["shape"]))
    if not isinstance(label, str) or not label.strip() or len(label) > 200:
        raise ValueError("Name must be a nonempty label of up to 200 characters")
    subject.update(id=identifier, building=document, group=group,
                   location={"kind": "hypothetical", "crs": "local_metres"}, source=None)
    return {"ok": True, "format": FORMAT, "subject": subject, "label": label, "request": normalized, "scene": scene,
            "summary": {"footprintAreaM2": geometry.footprint_area_m2,
                        "conditionedFloorAreaM2": geometry.conditioned_floor_area_m2,
                        "partCount": len(geometry.parts)},
            "qualifications": QUALIFICATIONS,
            "owner": {"epsm": version("epsm"), "epsm_core": version("epsm_core"),
                      "documentValidated": True, "physicalPreflight": False,
                      "preparedPlan": False, "executionOccurred": False}}


def inspect_subject(request):
    """Inspect an existing subject without reauthoring its geometry or identity.

    Recognition only supplies a recoverable form. A positive match requires a
    uniform-height supported outline at the same local origin; complex or
    imported geometry remains previewable with an explicit replacement choice.
    """
    from epsm import Building
    subject = deepcopy(request.get("subject"))
    if not isinstance(subject, dict) or not isinstance(subject.get("building"), dict):
        raise ValueError("Inspection needs a complete owner subject")
    building = Building.from_dict(subject["building"])
    geometry = building.geometry
    if geometry is None:
        raise ValueError("The subject has no geometry to inspect")
    scene = building.scene()
    dimensions = None
    shape = None

    def elevations(part):
        values = part.storey_elevations_m
        height = values[1] - values[0]
        if any(abs(values[index] - index * height) > 1e-8 for index in range(len(values))):
            return None
        return {"storeys": len(values) - 1, "floorHeightM": height}

    def near(a, b):
        return abs(a - b) < 1e-8

    if (geometry.source_crs == "local_metres" and geometry.zoning.mode == "per_storey"
            and geometry.basement_depth_m == 0 and not geometry.party_walls
            and all(part.roof is None and part.conditioned for part in geometry.parts)
            and geometry.roof.topology == ("compact" if geometry.roof.shape == "flat" else "cold_attic")):
        if len(geometry.parts) == 1:
            part = geometry.parts[0]
            polygon = part.footprint.polygon
            left, bottom, length, width = polygon.bounds
            height = elevations(part)
            if near(left, 0) and near(bottom, 0) and height:
                basic = {"lengthM": length, "widthM": width, **height, "orientationDeg": geometry.orientation_deg}
                xs = sorted(set(x for x, _ in part.footprint.exterior))
                ys = sorted(set(y for _, y in part.footprint.exterior))
                candidates = [("rectangle", {})]
                if len(xs) == 3 and len(ys) == 3:
                    candidates.append(("l-shape", {"cutLengthM": length - xs[1], "cutWidthM": width - ys[1]}))
                if len(xs) == 4 and len(ys) == 3:
                    candidates.extend([
                        ("u-shape", {"notchLengthM": xs[2] - xs[1], "notchDepthM": width - ys[1]}),
                        ("t-shape", {"stemWidthM": xs[2] - xs[1], "barDepthM": width - ys[1]}),
                    ])
                if len(xs) == 4 and len(ys) == 4:
                    candidates.append(("h-shape", {"wingWidthM": xs[1], "bridgeDepthM": ys[2] - ys[1]}))
                if len(part.footprint.holes) == 1:
                    ring = part.footprint.holes[0]
                    court_x, court_y = [x for x, _ in ring], [y for _, y in ring]
                    candidates.append(("courtyard", {"courtyardLengthM": max(court_x) - min(court_x),
                                                       "courtyardWidthM": max(court_y) - min(court_y)}))
                for candidate, extra in candidates:
                    candidate_dimensions = {**basic, **extra}
                    try:
                        if footprint_for(candidate, candidate_dimensions).polygon.equals(polygon):
                            shape, dimensions = candidate, candidate_dimensions
                            break
                    except ValueError:
                        continue
        elif len(geometry.parts) == 2 and {part.identifier for part in geometry.parts} == {"main", "annex"}:
            parts = {part.identifier: part for part in geometry.parts}
            main, annex = parts["main"], parts["annex"]
            ml, mb, mr, mt = main.footprint.polygon.bounds
            al, ab, ar, at = annex.footprint.polygon.bounds
            main_elevations, annex_elevations = elevations(main), elevations(annex)
            from epsm_core import Footprint
            if (near(ml, 0) and near(mb, 0) and al >= mr and main_elevations and annex_elevations
                    and near(main_elevations["floorHeightM"], annex_elevations["floorHeightM"])
                    and near(ab, (mt - (at - ab)) / 2)
                    and Footprint.rectangle(mr, mt).polygon.equals(main.footprint.polygon)
                    and near(annex.footprint.area_m2, (ar - al) * (at - ab))):
                shape = "multipart"
                dimensions = {"lengthM": mr, "widthM": mt, **main_elevations,
                              "orientationDeg": geometry.orientation_deg,
                              "annexLengthM": ar - al, "annexWidthM": at - ab,
                              "annexStoreys": annex_elevations["storeys"], "annexGapM": al - mr}
    roof = geometry.roof
    normalized = None
    if shape:
        try:
            normalized = normalize({"shape": shape, "dimensions": dimensions,
                "roof": {"shape": roof.shape, "pitchDeg": roof.pitch_deg, "directionDeg": roof.direction_deg}})
        except ValueError:
            # Valid owner inputs outside this prototype's form range remain
            # inspectable; opening them must never clamp or rescale geometry.
            pass
    return {"ok": True, "format": FORMAT, "subject": subject, "request": normalized,
            "editable": normalized is not None, "scene": scene, "qualifications": QUALIFICATIONS,
            "summary": {"footprintAreaM2": geometry.footprint_area_m2,
                        "conditionedFloorAreaM2": geometry.conditioned_floor_area_m2,
                        "partCount": len(geometry.parts)},
            "owner": {"epsm": version("epsm"), "epsm_core": version("epsm_core"),
                      "documentValidated": True, "physicalPreflight": False,
                      "preparedPlan": False, "executionOccurred": False}}


def export_catalogue(path):
    """Publish additive default input/inspection assets without editing the handoff."""
    root = Path(path).resolve()
    original = BASE.parent.parent.parent.resolve()
    if root == original or original in root.parents:
        raise ValueError("Building previews must be published outside the retained study-authoring library")
    root.mkdir(parents=True, exist_ok=True)
    library = descriptor()

    def write(name, value):
        (root / name).write_text(json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n")

    for row in library["shapes"]:
        result = author({"shape": row["id"]})
        row["defaultRequest"] = result["request"]
        row["sceneUrl"] = f"/building-authoring/{row['id']}.scene.json"
        row["subjectUrl"] = f"/building-authoring/{row['id']}.subject.json"
        write(f"{row['id']}.scene.json", result["scene"])
        write(f"{row['id']}.subject.json", result["subject"])
    for row in library["roofs"]:
        result = author({"shape": "rectangle", "roof": {"shape": row["id"]}})
        row["defaultRequest"] = result["request"]
        row["sceneUrl"] = f"/building-authoring/roof-{row['id']}.scene.json"
        write(f"roof-{row['id']}.scene.json", result["scene"])
    library["provenance"] = {
        "source": "Public EPSM/Core input readers, geometry setters and geometry inspection scenes",
        "baseSubject": "/study-authoring/notebook/subjects/rectangle.json",
        "baseSubjectSha256": hashlib.sha256(BASE.read_bytes()).hexdigest(),
        "epsm": version("epsm"), "epsm_core": version("epsm_core"),
        "originalTrainingModified": False, "physicalPreflight": False,
        "preparedPlan": False, "executionOccurred": False,
    }
    write("catalogue.json", library)
    return {"ok": True, "format": FORMAT, "catalogue": str(root / "catalogue.json"),
            "shapes": len(library["shapes"]), "roofs": len(library["roofs"]), "executionOccurred": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--describe", action="store_true", help="Return the form descriptor without importing the scientific owners")
    parser.add_argument("--export-catalogue", type=Path, help="Publish additive default shape and roof inspection assets")
    args = parser.parse_args()
    if args.describe:
        response = descriptor()
    else:
        try:
            if args.export_catalogue:
                response = export_catalogue(args.export_catalogue)
            else:
                request = json.load(sys.stdin, parse_constant=lambda value: (_ for _ in ()).throw(ValueError(f"Invalid number: {value}")))
                response = inspect_subject(request) if isinstance(request, dict) and request.get("operation") == "inspect" else author(request)
        except (ImportError, ModuleNotFoundError) as error:
            response = {"ok": False, "code": "owner_environment_unavailable", "error": str(error)}
        except Exception as error:
            response = {"ok": False, "code": "owner_rejected_input", "error": str(error)}
    print(json.dumps(response, ensure_ascii=False, allow_nan=False, separators=(",", ":")))
    return 0 if response.get("ok", True) else 1


if __name__ == "__main__":
    raise SystemExit(main())
