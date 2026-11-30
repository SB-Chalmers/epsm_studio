#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Publish owner-authored notebook inputs; never prepare, expand or run a study.

Generation uses a compatible installed EPSM cohort and the supplied handoff.
The ordinary --check route is dependency-free and verifies retained bytes.
Only public Data/Core/Studies/Workflows readers and assignments are used.
"""
from __future__ import annotations

import argparse
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import shutil
import sys
from uuid import NAMESPACE_URL, uuid5
import zipfile

sys.dont_write_bytecode = True
FRONTEND = Path(__file__).resolve().parent.parent
OUTPUT = FRONTEND / "public/study-authoring"
PREFIX = "/study-authoring/"


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def read_json(path):
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError(f"Duplicate key {key!r}: {path}")
            result[key] = value
        return result
    return json.loads(Path(path).read_text(encoding="utf-8"), object_pairs_hook=pairs,
                      parse_constant=lambda value: (_ for _ in ()).throw(ValueError(value)))


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(canonical(value) + "\n", encoding="utf-8")


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def asset(root, url):
    if not isinstance(url, str) or not url.startswith(PREFIX):
        raise ValueError(f"Unexpected notebook asset: {url!r}")
    relative = Path(url.removeprefix(PREFIX))
    if relative.is_absolute() or ".." in relative.parts or any(c in url for c in "%?#"):
        raise ValueError(f"Unsafe notebook asset: {url}")
    target = root / relative
    if not target.is_file() or target.is_symlink():
        raise ValueError(f"Missing notebook asset: {url}")
    return target


def write_manifest(root):
    files = {p.relative_to(root).as_posix(): {"bytes": p.stat().st_size, "sha256": sha(p)}
             for p in sorted(root.rglob("*")) if p.is_file() and p.name != "MANIFEST.json"}
    write_json(root / "MANIFEST.json", {"format": "epsm-studio-authoring-manifest/1", "files": files})


def bundle(root, stem, study, workflow, weather):
    target = root / f"notebook/studies/{stem}.zip"
    items = {"study.json": (canonical(study) + "\n").encode(),
             "workflow.json": (canonical(workflow) + "\n").encode(),
             "NOTICE.txt": (root / "notebook/NOTICE.txt").read_bytes(),
             "README.txt": ("Portable authored inputs only. No prepared plan, execution or results.\n"
                            "Keep weather/ beside workflow.json. Resolve through the compatible owner\n"
                            "environment after relocation. The supplied TMYx uses a 2023 simulation\n"
                            "calendar; it is not actual weather observed in 2023.\n").encode()}
    for name in weather:
        items[f"weather/{name}.epw"] = (root / f"notebook/weather/{name}.epw").read_bytes()
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, contents in sorted(items.items()):
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            archive.writestr(info, contents)
    return PREFIX + target.relative_to(root).as_posix()


def check(root=OUTPUT):
    root = Path(root)
    manifest = read_json(root / "MANIFEST.json")
    actual = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file() and p.name != "MANIFEST.json"}
    if actual != set(manifest["files"]):
        raise ValueError("Unexpected or missing authoring assets")
    for name, row in manifest["files"].items():
        path = root / name
        if path.is_symlink() or path.stat().st_size != row["bytes"] or sha(path) != row["sha256"]:
            raise ValueError(f"Changed authoring asset: {name}")
    library = read_json(root / "notebook-library.json")
    assert library["format"] == "epsm-studio-notebook-library/1"
    assert [len(library[key]) for key in ("buildings", "fabric", "airflow", "schedules", "context", "weather")] == [3, 4, 12, 2, 3, 5]
    for row in library["buildings"]:
        assert read_json(asset(root, row["subjectUrl"]))["id"] == row["id"]
    for row in library["weather"]:
        path = asset(root, row["url"])
        assert path.read_text(encoding="utf-8-sig").splitlines()[0] == row["header"]
        assert row["station"] == row["header"].split(",")[1]
        assert not Path(row["request"]["path"]).is_absolute()
    for name, row in library["studies"].items():
        study = read_json(asset(root, row["studyUrl"]))
        workflow = read_json(asset(root, row["workflowUrl"]))
        assert canonical(study["workflow"]) == canonical(workflow), name
        assert workflow["sampling"]["samples"] == row["samplesPerShape"]
        assert row["expectedDesigns"] == 3 * row["samplesPerShape"]
        assert row["expectedEvaluations"] == 10 * row["expectedDesigns"]
        with zipfile.ZipFile(asset(root, row["bundleUrl"])) as archive:
            assert len(archive.namelist()) == 9
            assert read_json(asset(root, row["workflowUrl"])) == json.loads(archive.read("workflow.json"))
    alternate = library["alternateConstruction"]
    alternatives = {row["id"]: row for row in library["constructionAlternatives"]}
    a = deepcopy(alternatives[alternate["baselineId"]]["value"])
    b = deepcopy(alternatives[alternate["woodfibreId"]]["value"])
    a.pop("version_id"); b.pop("version_id")
    before = a["elements"][alternate["changedRole"]]["components"][0]["layers"][alternate["layer"]]["layer"]
    after = b["elements"][alternate["changedRole"]]["components"][0]["layers"][alternate["layer"]]["layer"]
    assert before["thickness"] == after["thickness"] == alternate["thicknessM"]
    assert after["materials"][0]["material"]["json_id"] == alternate["sourceMaterial"]["json_id"]
    # Only the material record differs. Depths, fractions and every other layer stay exact.
    after["materials"][0]["material"] = before["materials"][0]["material"]
    assert a == b
    for key in ("baselineSubjectUrl", "alternateSubjectUrl", "studyUrl", "workflowUrl"):
        asset(root, alternate[key])
    return {"status": "passed", "files": len(actual), "library": "owner-authored inputs", "executed": False}


def generate(root, handoff, candidate):
    from importlib.metadata import version
    from epsm import Building
    from epsm_core import AirflowSpec, ScheduleSpec
    from epsm_data import Catalogue, construction_set_from_dict, construction_set_to_dict
    from epsm_data.domain import BuildingElement
    from epsm_studies import Study
    from epsm_workflows import WorkflowSpec

    root.mkdir(parents=True, exist_ok=True)
    for source in sorted(candidate.rglob("*")):
        if source.is_file():
            target = root / source.relative_to(candidate)
            if target.exists() and target.read_bytes() != source.read_bytes():
                # Our generated manifest additionally covers the notebook assets.
                if source.name != "MANIFEST.json":
                    raise ValueError(f"Refusing to replace unrelated authoring asset: {target}")
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
    source = handoff / "specs"
    (root / "notebook").mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source / "NOTICE.txt", root / "notebook/NOTICE.txt")
    studies = {}
    workflows = {}
    for name, stem, count in (("pilot", "pilot", 2), ("full", "60000", 2000)):
        study = Study.from_dict(read_json(source / f"study-{stem}.json")).to_dict()
        workflow = WorkflowSpec.from_dict(study["workflow"]).to_dict()
        assert workflow == WorkflowSpec.from_dict(read_json(source / f"workflow-{stem}.json")).to_dict()
        for row in workflow["subjects"]:
            assert Building.from_dict(row["building"]).to_dict() == row["building"]
        # The canonical owner documents retain relative weather requests.
        assert all(not Path(w["request"]["path"]).is_absolute() for w in workflow["weather"])
        workflows[name] = workflow
        write_json(root / f"notebook/studies/training-{name}.study.json", study)
        write_json(root / f"notebook/studies/training-{name}.workflow.json", workflow)
        studies[name] = {"studyUrl": PREFIX + f"notebook/studies/training-{name}.study.json",
                         "workflowUrl": PREFIX + f"notebook/studies/training-{name}.workflow.json",
                         "samplesPerShape": count, "expectedDesigns": 3 * count,
                         "expectedEvaluations": 3 * count * 5 * 2}
    pilot = workflows["pilot"]
    parameters = {row["binding"]: row for row in pilot["parameters"]}
    buildings = []
    for subject in pilot["subjects"]:
        url = f"notebook/subjects/{subject['id']}.json"
        write_json(root / url, subject)
        buildings.append({"id": subject["id"], "label": {"rectangle": "Rectangle", "l-shape": "L shape", "u-shape": "U shape"}[subject["id"]],
                          "subjectUrl": PREFIX + url, "assumptions": ["Complete illustrative owner model; not a measured or calibrated building.",
                          "Shape proportions and concrete layers stay fixed while size, storeys and inputs vary."]})
    profiles = [(1.50, .85, 1.70, 3.0, .75), (.80, .40, .80, 2.4, .60), (.30, .20, .40, 1.6, .55), (.17, .10, .20, 1.1, .40)]
    fabric = []
    for index, (value, profile) in enumerate(zip(parameters["envelope.construction_set"]["choices"], profiles), 1):
        assert construction_set_to_dict(construction_set_from_dict(value)) == value
        wall, roof, ground, window, shgc = profile
        fabric.append({"id": f"fabric-{index}", "label": f"Fabric package {index}", "value": value,
                       "summary": f"Wall {wall:g} · roof {roof:g} · ground {ground:g} · window {window:g} W/(m² K); SHGC {shgc:g}",
                       "properties": {"wallU": wall, "roofU": roof, "groundU": ground, "windowU": window, "shgc": shgc},
                       "assumptions": ["Declared illustrative coupled choice; select the complete construction set.",
                                       "Opaque targets use Core's nominal 0.17 m² K/W films and actual thicknesses; no renovation event."]})
    airflow = []
    for index, value in enumerate(parameters["hvac.airflow"]["choices"]):
        assert AirflowSpec.model_validate(value).model_dump(mode="json") == value
        topology = value["topology"]
        airflow.append({"id": f"ventilation-{topology.lower()}-{index % 3 + 1}", "label": f"{topology} · package {index % 3 + 1}", "value": value,
                        "summary": f"Leakage {value['envelope_infiltration_ach']:g} ACH; " +
                                   (f"natural exchange {value['natural_exchange_ach']:g} ACH" if topology == "S" else
                                    f"mechanical flow {value['mechanical_vent_l_s_m2']:g} L/(s m²)") +
                                   (f"; recovery {100 * value['sensible_recovery_effectiveness']:g}%" if topology == "FTX" else ""),
                        "assumptions": ["Complete coupled thermal airflow choice; ACH is additional leakage on conditioned-zone volume, not n50.",
                                        "No installed HVAC material equipment inventory is inferred."]})
    schedules = []
    for index, value in enumerate(parameters["operation.occupancy_fraction"]["choices"]):
        assert ScheduleSpec.model_validate(value).model_dump(mode="json") == value
        schedules.append({"id": ["occupancy-constant", "occupancy-home-evenings"][index],
                          "label": ["Constant occupancy", "Home mornings and evenings"][index], "value": value,
                          "summary": ["100% throughout the day", "100% 00–07 and 17–24; 25% 07–17"][index]})
    context = [{"id": f"context-{i + 1}", "label": ["Spacious low-rise", "Dense low-rise", "Dense high-rise"][i], "value": value,
                "summary": "Generated after sampled geometry; sampled within the design, not another evaluation axis."}
               for i, value in enumerate(parameters["context.synthetic"]["choices"])]
    weather = []
    for assignment in pilot["weather"]:
        request = assignment["request"]
        filename = Path(request["path"]).name
        target = root / "notebook/weather" / filename
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source / request["path"], target)
        header = target.read_text(encoding="utf-8-sig").splitlines()[0]
        station = header.split(",")[1]
        city = filename.removesuffix(".epw")
        weather.append({"id": assignment["id"], "label": {"malmo": "Malmö", "goteborg": "Gothenburg", "udevala": "Ljungskile (file: udevala)", "stockholm": "Stockholm", "kiruna": "Kiruna"}[city],
                        "station": station, "header": header, "request": request,
                        "url": PREFIX + target.relative_to(root).as_posix(), "source": request["provider"],
                        "simulationCalendar": request["calendar_year"],
                        "assumptions": ["Supplied TMYx EPW; 2023 is the simulation calendar, not the observation year."]})
    for name, row in studies.items():
        document = read_json(asset(root, row["studyUrl"]))
        row["bundleUrl"] = bundle(root, "training-" + name, document, workflows[name], [Path(w["request"]["path"]).stem for w in weather])

    reference = Building(identifier="wall-material-study", preset="illustrative-reference")
    reference.assign_inputs(hvac=reference.hvac.with_changes(equipment=()))
    base = reference.construction_set
    catalogue = Catalogue.load()
    material = catalogue.materials["woodfiber_board"]
    wall = base.elements[BuildingElement.EXT_WALL]
    component = wall.components[0]
    slot = component.layers[0]
    layer = slot.layer
    assert layer.thickness == .15 and len(layer.materials) == 1
    changed_layer = layer.with_changes(materials=(layer.materials[0].with_changes(material=material),))
    changed_component = component.with_changes(layers=(slot.with_changes(layer=changed_layer), *component.layers[1:]))
    changed_wall = wall.with_changes(components=(changed_component, *wall.components[1:]))
    other = base.with_changes(version_id=uuid5(NAMESPACE_URL, "epsm-studio-notebook/woodfibre-same-depth/v1"),
                             elements={**base.elements, BuildingElement.EXT_WALL: changed_wall})
    alternate = Building.from_dict(reference.to_dict())
    alternate.assign_inputs(construction_set=other)
    baseline_subject = {"id": "wall-material-study", "group": None, "source": None, "location": {}, "building": reference.to_dict()}
    alternate_subject = {**baseline_subject, "building": alternate.to_dict()}
    write_json(root / "notebook/subjects/wall-material-baseline.json", baseline_subject)
    write_json(root / "notebook/subjects/wall-material-woodfibre.json", alternate_subject)
    comparison = WorkflowSpec.template("comparative")
    comparison.set("sampling.method", "explicit")
    comparison.add_subject(reference, id="wall-material-study")
    comparison.add_scenario("woodfibre-same-depth", alternate, subject="wall-material-study")
    comparison.add_weather(id=weather[1]["id"], request=weather[1]["request"])
    comparison.set("engines", pilot["engines"])
    comparison.set("engine_settings", pilot["engine_settings"])
    comparison.set("outputs", pilot["outputs"])
    biobased = Study("Same-depth wall material comparison", question="How does substituting wood-fibre board at the same thickness affect heating?", workflow=comparison,
                     protocol={"assumptions": ["Only the material in the external-wall first layer changes; its 0.15 m thickness and every other layer remain fixed.",
                                                "A physical alternative, not a renovation event. No installation/removal or embodied-impact completeness claim.",
                                                "The catalogue soft wood-fibre board has explicit representative thermal assumptions and a reviewed carbon family proxy."]})
    write_json(root / "notebook/studies/woodfibre.study.json", biobased.to_dict())
    write_json(root / "notebook/studies/woodfibre.workflow.json", comparison.to_dict())
    construction_alternatives = [
        {"id": "wall-baseline", "label": "Reference wall material", "value": construction_set_to_dict(base),
         "summary": "150 mm reference insulation; all remaining layers unchanged."},
        {"id": "wall-woodfibre", "label": "Wood-fibre board · same thickness", "value": construction_set_to_dict(other),
         "summary": "150 mm sourced soft wood-fibre board; all remaining layers unchanged."},
    ]
    material_evidence = catalogue.detailed.resolve_material("woodfiber_board")
    alternate_descriptor = {"baselineId": "wall-baseline", "woodfibreId": "wall-woodfibre", "changedRole": "EXT_WALL",
                            "component": component.name, "layer": 0, "thicknessM": layer.thickness,
                            "sourceMaterialId": "woodfiber_board", "sourceMaterial": material.to_dict(), "sourceEvidence": material_evidence,
                            "baselineSubjectUrl": PREFIX + "notebook/subjects/wall-material-baseline.json",
                            "alternateSubjectUrl": PREFIX + "notebook/subjects/wall-material-woodfibre.json",
                            "studyUrl": PREFIX + "notebook/studies/woodfibre.study.json",
                            "workflowUrl": PREFIX + "notebook/studies/woodfibre.workflow.json",
                            "assumptions": biobased.to_dict()["protocol"]["assumptions"]}
    verification = read_json(source / "verification.json")
    provenance = {"generatedBy": "build-notebook-assets.py", "source": "EPSM UI handoff 2026-10-22",
                  "handoffManifestSha256": sha(handoff / "handoff-manifest.json"),
                  "packages": {name: version(name) for name in ("epsm", "epsm_core", "epsm_data", "epsm_workflows", "epsm_studies")},
                  "qualification": "Unreleased compatible owner cohort. Authored/reader-validated inputs only; no engine, prepared plan or new physical preview.",
                  "sourceVerification": verification, "newExecutionOccurred": False}
    library = {"format": "epsm-studio-notebook-library/1", "provenance": provenance, "studies": studies,
               "buildings": buildings, "fabric": fabric, "airflow": airflow, "schedules": schedules, "context": context,
               "weather": weather, "constructionAlternatives": construction_alternatives, "alternateConstruction": alternate_descriptor,
               "engineSettings": pilot["engine_settings"], "outputs": pilot["outputs"],
               "assumptions": read_json(asset(root, studies["pilot"]["studyUrl"]))["protocol"]["assumptions"],
               "verifiedExample": {"archiveId": "f040579cdc04749c63e4c25a61ba641e85059aee7eed966858f40a54d70937e6",
                                   "studyId": "cb9b49445af6f6d94e0dafdf04bcc14b89a2d2d25e58aef75cfbb86847f7ca2e",
                                   "indexUrl": "/study-platform/examples/renovation-paired/index.json",
                                   "qualification": "Independent original six-evaluation archive. Never results of this training setup."}}
    write_json(root / "notebook-library.json", library)
    write_manifest(root)
    return check(root)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--handoff", type=Path)
    parser.add_argument("--candidate-authoring-root", type=Path)
    args = parser.parse_args()
    if args.check:
        result = check(args.output)
    else:
        if not args.handoff or not args.candidate_authoring_root:
            parser.error("Generation requires --handoff and --candidate-authoring-root with compatible installed owners")
        result = generate(args.output, args.handoff, args.candidate_authoring_root)
    print(canonical(result))


if __name__ == "__main__":
    main()
