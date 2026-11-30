#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Import pinned owner schemas and retained results; never execute a scientific engine.

The normal --check route uses only Python's standard library and committed files.
Generation additionally needs the pinned installed owner cohort and original receipt.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
from pathlib import Path, PurePosixPath
import sys
import tempfile
import zipfile

sys.dont_write_bytecode = True
FRONTEND = Path(__file__).resolve().parent.parent
OUTPUT = FRONTEND / "public/study-platform"
EXAMPLE = "renovation-paired"
PREFIX = f"examples/{EXAMPLE}"
URL = "/study-platform/"
SOURCE_EPSM = "3bcfc487b1fafd0c45d5bf9e30268ef89658d232"
ARCHIVE_ID = "f040579cdc04749c63e4c25a61ba641e85059aee7eed966858f40a54d70937e6"
STUDY_ID = "cb9b49445af6f6d94e0dafdf04bcc14b89a2d2d25e58aef75cfbb86847f7ca2e"
PACKAGES = {
    "epsm": ("0.4.0", SOURCE_EPSM),
    "epsm_data": ("0.6.0", "bc8449402b9e0dbe0ea85ff76c954cf36d209f86"),
    "epsm_core": ("0.8.2", "1ea867d849b808bc9f879f2fb740c54a51754295"),
    "epsm_rc": ("0.9.0", "8837d3e8afd2d5be70172fd88d74598f1eba74ff"),
    "epsm_lca": ("0.2.0", "00141d0500e717b4f18a9d69e158f0af2aae1934"),
    "epsm_db": ("0.3.0", "9e29a575f5495b76d5a8553bbe6e20dd4f0e1ff0"),
    "epsm_workflows": ("0.4.0", "433a8b6d461ad2016e6f8c046aeaeb16b2861787"),
    "epsm_studies": ("0.4.0", "d38ffc053cc4e9f88cb86e15018bf6ce309a65a9"),
    "smhi2epw": ("1.3.0", "6792b2a4d1bc6a7bdcd1bd77b35dd0ff704f2b29"),
}
ASSUMPTIONS = [
    "Synthetic teaching building; software handoff evidence, not measured-building validation.",
    "One supplied Goteborg 2023 EPW; all six evaluations retain their original calendar.",
    "Delivered energy covers space heating and ventilation fans; DHW, cooling and plug loads are separate.",
    "Impacts use the declared 30-year assessment and modules; teaching carrier/removal factors are explicitly assumed.",
    "RC and EnergyPlus have distinct physical treatments. Their difference does not establish prediction accuracy.",
    "This interface reopens retained results. Editing a scientific input does not execute or alter these evaluations.",
]
RECIPES = [
    {"id": "performance", "intent": "assess", "title": "Assess performance", "question": "How does this building perform?", "template": "lhs", "method": "Fixed configuration", "minimumInputs": ["At least one building", "One assigned weather artifact", "An engine and explicit settings", "Requested outputs"], "assumptions": ["All selected physical inputs are fixed.", "The fixed workflow uses no varying parameters.", "Engine readiness requires platform validation."], "resultsPreset": "building", "exampleAvailable": True},
    {"id": "alternatives", "intent": "compare", "title": "Compare alternatives", "question": "What changes if we alter the building or its operation?", "template": "comparative", "method": "Baseline plus explicit alternatives or a sampled candidate design", "minimumInputs": ["A reference building state", "At least one named alternative or varying parameter", "Weather and engine settings", "Selected baseline values"], "assumptions": ["Compare the same building, weather and engine for a baseline difference.", "Physical overrides alone do not create material renovation events.", "Material-backed alternatives retain their own installation/removal history."], "resultsPreset": "scenario", "exampleAvailable": True},
    {"id": "effects", "intent": "explore", "title": "Explore input effects", "question": "How do results change across these input ranges?", "template": "lhs", "method": "Latin hypercube or finite grid", "minimumInputs": ["A fixed building configuration", "Registered parameters with ranges or finite choices", "Sample count and seed for LHS", "Weather and engine settings"], "assumptions": ["Inputs are independent; LHS defaults to uniform marginals.", "Categories have no numerical distance and integers remain discrete.", "Output variation is not a formal sensitivity index.", "No executed example is supplied for this recipe."], "resultsPreset": "sample", "exampleAvailable": False},
    {"id": "uncertainty", "intent": "explore", "title": "Explore input uncertainty", "question": "How much do uncertain inputs affect the range of results?", "template": "monte_carlo", "method": "Independent Monte Carlo", "minimumInputs": ["A fixed building configuration", "Domains and an explicit distribution for every varying input", "Sample count, seed and bounds policy", "Weather and engine settings"], "assumptions": ["Only independent marginals are supported; correlation is unavailable.", "Truncate or validate bounds is an explicit assumption.", "A finite sample does not establish convergence or confidence intervals.", "No executed example is supplied for this recipe."], "resultsPreset": "sample", "exampleAvailable": False},
    {"id": "weather", "intent": "compare", "title": "Compare weather conditions", "question": "How do years, locations or climate scenarios affect performance?", "template": "lhs", "method": "Fixed physical states across assigned weather artifacts", "minimumInputs": ["At least one fixed building", "At least two weather cases with subject assignments", "Source year, location and scenario evidence", "Engine settings"], "assumptions": ["Source calendar years remain distinct from future climate periods.", "Supplied TMY files are supported; TMY generation is unavailable.", "AMY/morphing acquisition requires the provider tools and explicit resolution.", "No executed multiple-weather example is supplied."], "resultsPreset": "weather", "exampleAvailable": False},
    {"id": "engines", "intent": "compare", "title": "Compare engines", "question": "How differently do RC and EnergyPlus evaluate the same cases?", "template": "lhs", "method": "Paired RC and EnergyPlus evaluations", "minimumInputs": ["A shared resolved physical state", "The same weather bytes and intended calendar", "Explicit RC and EnergyPlus settings", "Common supported outputs"], "assumptions": ["Paired cases must share their physical and weather identities.", "Units, calendar and output coverage must agree.", "Engine differences are not evidence of accuracy."], "resultsPreset": "engine", "exampleAvailable": True},
]


def encoded(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n").encode("utf-8")


def read_json(path):
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError(f"Duplicate JSON key {key!r}: {path}")
            result[key] = value
        return result
    return json.loads(Path(path).read_text(encoding="utf-8"), object_pairs_hook=pairs,
                      parse_constant=lambda value: (_ for _ in ()).throw(ValueError(value)))


def sha(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def csv_cell(value):
    if value is None:
        return ""
    if isinstance(value, (dict, list)):
        value = json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def write_csv(path, fields, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream, quoting=csv.QUOTE_ALL, lineterminator="\r\n")
        writer.writerow(fields)
        for row in rows:
            writer.writerow([csv_cell(value) for value in row])


def json_file(root, path, data):
    target = root / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(encoded(data))


def fixture_url(path):
    return URL + path


def archive_zip(source, target):
    """Deterministic transport of original bytes; no modification or recomputation."""
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as bundle:
        for path in sorted(source.rglob("*")):
            if path.is_symlink():
                raise ValueError("Symlinks cannot enter the portable archive")
            if path.is_file():
                info = zipfile.ZipInfo("archive/" + path.relative_to(source).as_posix(), (1980, 1, 1, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o100644 << 16
                with bundle.open(info, "w", force_zip64=True) as out, path.open("rb") as original:
                    for chunk in iter(lambda: original.read(1024 * 1024), b""):
                        out.write(chunk)


def public_api_generation(root, source, receipt_path):
    """Read only installed public owner APIs; simulations/acquisition never occur."""
    from importlib.metadata import distribution, version
    from epsm import Building, Weather, output_capabilities
    from epsm_studies import Study, StudyResults
    from epsm_workflows import WorkflowSpec, inspect_plan

    receipt = read_json(receipt_path)
    assert receipt["status"] == "passed" and receipt["kind"] == "released-artifact-verification"
    for package, (expected_version, revision) in PACKAGES.items():
        assert version(package) == expected_version, f"Wrong installed {package} version"
        recorded = receipt["inventory"]["packages"][package]
        assert (recorded["version"], recorded["revision"]) == (expected_version, revision), package
        assert sha(Path(recorded["wheel"])) == recorded["sha256"], f"Changed source wheel: {package}"

    results = StudyResults.open(source / "archive")
    assert results.id == ARCHIVE_ID and results.spec.id == STUDY_ID
    verified = results.verify()
    assert verified["verified_files"] == 297
    coverage = results.coverage()
    assert coverage["complete"] and coverage["total"] == 6
    specification = results.spec.to_dict()
    retained = inspect_plan(source / "archive/execution")
    cases = {case["id"]: case for case in retained["cases"]}
    source_report = read_json(source / "study-compatibility-report.json")
    assert source_report["status"] == "passed" and source_report["study"]["archive_id"] == results.id
    provenance = {
        "format": "epsm-studio-study-source/1", "dataStatus": "verified-retained-example",
        "generatedBy": "build-study-fixtures.py", "executionOccurredAtImport": False,
        "originalVerification": "2026-10-21", "archiveId": results.id, "studyId": results.spec.id,
        "planId": results.plan_id, "verifiedFiles": verified["verified_files"],
        "sourceReceiptSha256": sha(receipt_path), "sourceReportSha256": sha(source / "study-compatibility-report.json"),
        "sourceArchiveManifestSha256": sha(source / "archive/manifest.json"),
        "packages": {name: {"version": row["version"], "revision": row["revision"], "wheelSha256": row["sha256"],
                             "source": "actual final development merge wheel" if name == "epsm" else "downloaded released peer wheel"}
                     for name, row in receipt["inventory"]["packages"].items()},
        "qualification": "EPSM is the tested final development merge 3bcfc487; peer packages are released artifacts. This fixture is not relabelled as an all-released EPSM cohort.",
        "energyplus": {key: value for key, value in source_report["energyplus"].items() if key != "path"},
        "assumptions": ASSUMPTIONS,
    }
    json_file(root, "provenance.json", provenance)
    notices = ["EPSM Studio study fixture distribution notice\n\nOwner result/input definitions retain their original qualifications. The teaching study is not measured-building evidence.\n"]
    for package in PACKAGES:
        notice = distribution(package).read_text("licenses/LICENSE")
        if not notice:
            notice = "No license notice file is included in this original release wheel. This importer does not infer or change its license.\n"
        notices.append(f"\n--- {package} {PACKAGES[package][0]} ---\n{notice}")
    (root / "NOTICE.txt").write_text("\n".join(notices), encoding="utf-8")
    json_file(root, "recipes.json", RECIPES)
    templates = {method: WorkflowSpec.template(method).to_dict() for method in ("lhs", "monte_carlo", "comparative")}
    for method, template in templates.items():
        json_file(root, f"templates/{method}.json", template)
    workflow_schema = WorkflowSpec.schema()
    study_schema = Study("Schema discovery").schema()
    json_file(root, "schemas/workflow.json", workflow_schema)
    json_file(root, "schemas/study.json", study_schema)
    bindings = {name: {**descriptor, "name": descriptor.get("title", name),
                        "description": descriptor.get("reason", descriptor.get("schema", {}).get("description", ""))}
                for name, descriptor in WorkflowSpec.capabilities().items()}
    json_file(root, "bindings.json", bindings)
    building = Building.from_dict(specification["workflow"]["subjects"][0]["building"])
    weather = Weather.from_dict(specification["workflow"]["weather"][0]["weather"])
    outputs = {engine: output_capabilities(building, weather=weather, engine=engine,
                    settings=specification["workflow"]["engine_settings"].get(engine, {}).get("settings"))
               for engine in specification["workflow"]["engines"]}
    json_file(root, "outputs.json", {"format": "epsm-studio-example-output-catalogue/1", "scope": "exact retained baseline inputs and settings only", "engines": outputs})
    json_file(root, "capabilities.json", {"format": "epsm-studio-study-capabilities/1", "provenance": {
        **provenance, "outputsUrl": fixture_url("outputs.json"), "provenanceUrl": fixture_url("provenance.json"),
        "validation": "Discovery metadata only. Arbitrary drafts need owner validation and execution."},
        "recipes": RECIPES, "bindings": bindings, "templates": templates,
        "studySchemaUrl": fixture_url("schemas/study.json"), "workflowSchemaUrl": fixture_url("schemas/workflow.json")})

    json_file(root, f"{PREFIX}/spec.json", specification)
    preview = {"format": "epsm-studio-retained-preview/1", "source": "retained-prepared-plan", "ready": True,
        "workflow_id": retained["manifest"]["environment"]["workflow_id"], "plan_id": results.plan_id,
        "case_count": len(cases), "diagnostics": [], "qualification": "Verified previously executed plan; this is not a fresh preflight of an edited draft.",
        "cases": [{"case_id": case["id"], "axes": case["inputs"]["axes"], "parameters": case["inputs"].get("parameters", {}), "state_id": case["inputs"].get("state_id")}
                  for case in retained["cases"]]}
    json_file(root, f"{PREFIX}/preview.json", preview)
    columns = [
        {"id": "space_heating_demand_kwh", "label": "Annual space heating demand", "unit": "kWh", "boundary": "Thermal heating demand over the retained weather calendar"},
        {"id": "space_heating_carrier_input_kwh", "label": "Heating carrier input", "unit": "kWh", "boundary": "Space heating carrier input; ventilation fans separate"},
        {"id": "ventilation_fan_electricity_kwh", "label": "Ventilation fan electricity", "unit": "kWh", "boundary": "Ventilation fan electricity over the retained weather calendar"},
        {"id": "material_gwp_kgco2e", "label": "Material impacts", "unit": "kg CO2e", "boundary": "Declared material history and modules; retained baseline convention"},
        {"id": "operational_gwp_kgco2e", "label": "Operational impacts", "unit": "kg CO2e", "boundary": "Declared 30-year heating/fan carrier assessment"},
        {"id": "total_gwp_kgco2e", "label": "Total declared impacts", "unit": "kg CO2e", "boundary": "Declared modules and 30-year assessment; not an undeclared whole-building total"},
    ]
    rows, designs, output_rows, attempt_rows, hourly_rows = [], [], [], [], []
    downloads = []
    base = root / PREFIX
    (base / "downloads").mkdir(parents=True, exist_ok=True)
    for entry in results.table():
        case_id = entry["case_id"]
        axes = entry["axes"]
        case = cases[case_id]
        metadata = results.evaluation_metadata(case_id)
        axis = results.time_axis(case_id)
        assert len(axis) == 8760
        units = metadata["energy"]["units"]
        signal = "space_heating_demand_kwh"
        values = results.hourly(case_id, signal)
        assert len(values) == len(axis) and units[signal] == "kWh"
        one_hourly = [[case_id, axes["building_id"], axes["scenario_id"], axes["weather_id"], axes["engine"], str(stamp), signal, float(value), units[signal], "local-standard-time", 2023]
                      for stamp, value in zip(axis, values)]
        hourly_rows.extend(one_hourly)
        hourly_name = f"hourly-{case_id}.csv"
        write_csv(base / "downloads" / hourly_name, HOURLY_FIELDS, one_hourly)
        signals = [{"name": name, "unit": units.get(name, "native owner unit"), "resolution": "hourly", "points": len(axis),
                    "downloadUrl": fixture_url(f"{PREFIX}/downloads/{hourly_name}") if name == signal else fixture_url(f"{PREFIX}/downloads/archive.zip"),
                    "transport": "csv" if name == signal else "native array in full archive"}
                   for name in metadata["energy"]["hourly_signals"]]
        detail = {"format": "epsm-studio-retained-case/1", "caseId": case_id, "evaluationId": entry["evaluation_id"],
                  "axes": axes, "parameters": case["inputs"].get("parameters", {}), "status": entry["status"],
                  "coverage": entry["producer_coverage"], "metadata": metadata, "attempts": list(results.attempts(case_id)),
                  "signals": signals, "calendar": {"hours": len(axis), "first": str(axis[0]), "last": str(axis[-1]), "convention": "local standard time", "calendarYear": 2023}}
        json_file(root, f"{PREFIX}/cases/{case_id}.json", detail)
        rows.append({"caseId": case_id, "evaluationId": entry["evaluation_id"], "attemptId": entry["attempt_id"],
            "building": axes["building_id"], "scenario": axes["scenario_id"], "sample": axes["sample_id"],
            "weather": axes["weather_id"], "engine": axes["engine"], "executionStatus": entry["status"],
            "engineAcceptance": "accepted" if entry["energy_accepted"] is True else "rejected" if entry["energy_accepted"] is False else "unknown",
            "lcaStatus": entry["lca_status"], "outputCoverage": entry["outputs"], "metrics": entry["metrics"],
            "parameters": case["inputs"].get("parameters", {}), "detailUrl": fixture_url(f"{PREFIX}/cases/{case_id}.json")})
        designs.append([case_id, axes["building_id"], axes["scenario_id"], axes["sample_id"], axes["weather_id"], axes["engine"], case["inputs"].get("state_id"), case["inputs"].get("parameters", {}), axes.get("pair_id"), axes.get("baseline_key")])
        output_rows.extend([case_id, name, data["required"], data["available"], entry["coverage_verified"]] for name, data in entry["outputs"].items())
        attempt_rows.extend([case_id, attempt["id"], attempt["status"], attempt.get("started_at"), attempt.get("finished_at"), attempt.get("runtime_sha256"), attempt.get("error", {})]
                            for attempt in results.attempts(case_id))
    fields = ["case_id", "building_id", "scenario_id", "sample_id", "weather_id", "engine", "execution_status", "engine_acceptance", "lca_status", *[c["id"] for c in columns]]
    write_csv(base / "downloads/summary.csv", fields, [[row["caseId"], row["building"], row["scenario"], row["sample"], row["weather"], row["engine"], row["executionStatus"], row["engineAcceptance"], row["lcaStatus"], *[row["metrics"].get(c["id"]) for c in columns]] for row in rows])
    write_csv(base / "downloads/design.csv", ["case_id", "building_id", "scenario_id", "sample_id", "weather_id", "engine", "physical_state_id", "parameters_json", "engine_pair_id", "baseline_pair_key"], designs)
    write_csv(base / "downloads/coverage.csv", ["case_id", "output", "required", "available", "producer_verified"], output_rows)
    write_csv(base / "downloads/attempts.csv", ["case_id", "attempt_id", "status", "started_at", "finished_at", "runtime_sha256", "error_json"], attempt_rows)
    write_csv(base / "downloads/hourly-heating.csv", HOURLY_FIELDS, hourly_rows)
    json_file(root, f"{PREFIX}/downloads/assessments.json", {"format": "epsm-studio-retained-assessments/1", "archiveId": results.id, "cases": [{"caseId": row["caseId"], "lca": results.evaluation_metadata(row["caseId"])["lca"]} for row in rows]})
    json_file(root, f"{PREFIX}/downloads/metadata.json", {"format": "epsm-studio-export-metadata/1", "provenance": provenance, "coverage": coverage, "metrics": columns, "timeAxis": "Original local-standard-time ISO labels; source calendar 2023", "missingValues": "CSV blanks and JSON null mean unknown, never zero", "csvTextSafety": "Potential spreadsheet formulas in text fields have a leading apostrophe; numeric values remain numeric", "signalCoverage": "Hourly CSV includes retained heating only. Other signals are in the complete native archive."})
    json_file(root, f"{PREFIX}/downloads/data-dictionary.json", {"format": "epsm-studio-data-dictionary/1", "tables": {"summary.csv": fields, "design.csv": ["One row per original prepared evaluation; scenario states are complete frozen buildings, not synthetic parameter values"], "coverage.csv": ["Requested-output availability and producer verification remain separate from execution status"], "attempts.csv": ["Original attempts with stable case/attempt/runtime identities"], "hourly-heating.csv": HOURLY_FIELDS}, "metrics": columns, "assumptions": ASSUMPTIONS})
    (base / "downloads/README.txt").write_text(EXPORT_README, encoding="utf-8")
    archive_zip(source / "archive", base / "downloads/archive.zip")
    named = [("summary", "Summary CSV", "summary.csv"), ("design", "Frozen design CSV", "design.csv"), ("coverage", "Output coverage CSV", "coverage.csv"), ("attempts", "Attempt history CSV", "attempts.csv"), ("hourly", "Hourly heating CSV", "hourly-heating.csv"), ("assessments", "Declared assessments JSON", "assessments.json"), ("metadata", "Units and provenance JSON", "metadata.json"), ("dictionary", "Data dictionary JSON", "data-dictionary.json"), ("readme", "Export guide", "README.txt"), ("archive", "Complete portable archive ZIP", "archive.zip")]
    for identifier, label, name in named:
        path = base / "downloads" / name
        downloads.append({"id": identifier, "label": label, "url": fixture_url(f"{PREFIX}/downloads/{name}"), "filename": name, "bytes": path.stat().st_size, "sha256": sha(path)})
    spec_path = root / PREFIX / "spec.json"
    downloads.append({"id": "spec", "label": "Frozen study specification JSON", "url": fixture_url(f"{PREFIX}/spec.json"), "filename": "study-spec.json", "bytes": spec_path.stat().st_size, "sha256": sha(spec_path)})
    index = {"format": "epsm-studio-retained-results/1", "exampleId": EXAMPLE, "archiveId": results.id, "studyId": results.spec.id, "planId": results.plan_id,
        "title": "Windows and wall insulation · paired engines", "provenance": provenance, "assumptions": ASSUMPTIONS,
        "coverage": {"planned": coverage["total"], "completed": coverage["succeeded"], "failed": coverage["failed"], "notRun": coverage["not_run"],
            "outputs": [{"name": name, "available": data["available"], "required": sum(bool(row["outputCoverage"][name]["required"]) for row in rows)} for name, data in coverage["outputs"].items()]},
        "columns": columns, "evaluations": rows, "downloads": downloads}
    json_file(root, f"{PREFIX}/index.json", index)
    json_file(root, "examples.json", [{"id": EXAMPLE, "title": index["title"], "description": "One synthetic teaching building, baseline → replacement windows → windows and wall insulation, Goteborg 2023 weather, RC and EnergyPlus. Six retained verified evaluations; no new run starts here.", "archiveId": results.id, "specUrl": fixture_url(f"{PREFIX}/spec.json"), "indexUrl": fixture_url(f"{PREFIX}/index.json"), "previewUrl": fixture_url(f"{PREFIX}/preview.json")}])
    json_file(root, "MANIFEST.json", {"format": "epsm-studio-study-fixture-manifest/1", "archiveId": results.id,
        "sourceArchiveManifestSha256": provenance["sourceArchiveManifestSha256"], "sourceReceiptSha256": provenance["sourceReceiptSha256"],
        "files": {path.relative_to(root).as_posix(): {"bytes": path.stat().st_size, "sha256": sha(path)} for path in sorted(root.rglob("*")) if path.is_file()}})


HOURLY_FIELDS = ["case_id", "building_id", "scenario_id", "weather_id", "engine", "timestamp", "signal", "value", "unit", "time_convention", "calendar_year"]
EXPORT_README = """EPSM Studio retained scientific example

These are retained real RC/EnergyPlus results for a synthetic teaching building,
not newly executed results for your current editable draft. The frozen spec and
complete archive describe the exact inputs. The source was tested on 21 Oct 2026.

summary.csv contains absolute owner metrics; design.csv links frozen physical
states and original baseline/engine pairs; coverage.csv separates availability
from execution; attempts.csv retains attempt evidence. hourly-heating.csv keeps
all 8,760 original local-standard-time values per evaluation, with explicit units.
Other native signals, logs, weather, factor evidence and frozen inputs are inside
archive.zip. Extract it and use StudyResults.open('archive') to inspect independently.

Delivered energy covers space heating plus ventilation fans. DHW, cooling and
plug loads are separate. Impacts retain declared modules and a 30-year assessment,
including explicitly assumed teaching carrier/removal factors. Missing data is
unknown, never zero. No ranking, fitting, sensitivity calculation or optimization
has been performed by Studio. Read metadata.json and data-dictionary.json before
combining rows. Potential spreadsheet formulas in text fields are apostrophe-prefixed.
"""


def safe_relative(name):
    path = PurePosixPath(name)
    return bool(name) and not path.is_absolute() and ".." not in path.parts and "\\" not in name


def check(root=OUTPUT):
    manifest = read_json(root / "MANIFEST.json")
    assert manifest["format"] == "epsm-studio-study-fixture-manifest/1" and manifest["archiveId"] == ARCHIVE_ID
    actual = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file() and p.name != "MANIFEST.json"}
    assert actual == set(manifest["files"]), "Missing or unexpected fixture files"
    for name, recorded in manifest["files"].items():
        assert safe_relative(name), f"Unsafe fixture path: {name}"
        path = root / name
        assert not path.is_symlink() and path.stat().st_size == recorded["bytes"] and sha(path) == recorded["sha256"], f"Changed fixture: {name}"
    caps = read_json(root / "capabilities.json")
    assert caps["format"] == "epsm-studio-study-capabilities/1"
    assert caps["recipes"] == read_json(root / "recipes.json") == RECIPES
    assert len({recipe["id"] for recipe in caps["recipes"]}) == 6
    for package, (version, revision) in PACKAGES.items():
        row = caps["provenance"]["packages"][package]
        assert (row["version"], row["revision"]) == (version, revision)
    for binding in ("geometry.heated_attic", "facade.actual_windows", "weather.tmy_generation", "operation.window_opening.behavior"):
        assert caps["bindings"][binding]["status"] == "unsupported"
    assert caps["bindings"]["facade.wwr"]["status"] == "supported"
    for name in ("lhs", "monte_carlo", "comparative"):
        assert caps["templates"][name] == read_json(root / f"templates/{name}.json")
    for key in ("studySchemaUrl", "workflowSchemaUrl"):
        assert caps[key].startswith(URL) and safe_relative(caps[key][len(URL):])
        schema = read_json(root / caps[key][len(URL):])
        assert schema["$schema"] == "https://json-schema.org/draft/2020-12/schema" if "$schema" in schema else "properties" in schema
    examples = read_json(root / "examples.json")
    assert len(examples) == 1 and examples[0]["id"] == EXAMPLE
    index = read_json(root / f"{PREFIX}/index.json")
    spec = read_json(root / f"{PREFIX}/spec.json")
    preview = read_json(root / f"{PREFIX}/preview.json")
    assert index["archiveId"] == ARCHIVE_ID and index["studyId"] == spec["id"] == STUDY_ID
    assert spec["workflow"]["template"] == "comparative" and not spec["workflow"]["parameters"]
    assert index["coverage"]["planned"] == index["coverage"]["completed"] == preview["case_count"] == 6
    assert index["coverage"]["failed"] == index["coverage"]["notRun"] == 0
    assert len(index["evaluations"]) == len({r["caseId"] for r in index["evaluations"]}) == 6
    assert {r["scenario"] for r in index["evaluations"]} == {"baseline", "windows", "windows-and-insulation"}
    assert {r["engine"] for r in index["evaluations"]} == {"epsm_rc", "energyplus"}
    for entry in index["evaluations"]:
        assert entry["executionStatus"] == "succeeded" and entry["engineAcceptance"] == "accepted" and entry["lcaStatus"] == "complete"
        assert all(v["available"] is True for v in entry["outputCoverage"].values())
        assert all(value is None or (isinstance(value, (int, float)) and math.isfinite(value)) for value in entry["metrics"].values())
        detail = read_json(root / entry["detailUrl"][len(URL):])
        assert detail["caseId"] == entry["caseId"] and detail["calendar"]["hours"] == 8760
    for download in index["downloads"]:
        path = root / download["url"][len(URL):]
        assert download["bytes"] == path.stat().st_size and download["sha256"] == sha(path)
    base = root / PREFIX / "downloads"
    for name, count in (("summary.csv", 6), ("design.csv", 6), ("coverage.csv", 18), ("attempts.csv", 6), ("hourly-heating.csv", 52560)):
        with (base / name).open(newline="", encoding="utf-8") as stream:
            assert sum(1 for _ in csv.DictReader(stream)) == count, name
    with zipfile.ZipFile(base / "archive.zip") as bundle:
        names = bundle.namelist()
        assert len(names) == len(set(names)) and all(safe_relative(name) and name.startswith("archive/") for name in names)
        archive_bytes = bundle.read("archive/manifest.json")
        assert hashlib.sha256(archive_bytes).hexdigest() == manifest["sourceArchiveManifestSha256"]
        archive = json.loads(archive_bytes)
        assert archive["id"] == ARCHIVE_ID and archive["study"] == spec and len(archive["files"]) == 297
        for name, expected in archive["files"].items():
            assert safe_relative(name)
            with bundle.open("archive/" + name) as stream:
                digest = hashlib.sha256()
                for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                    digest.update(chunk)
            assert digest.hexdigest() == expected, f"Changed native archive file: {name}"
    return {"status": "passed", "files": len(actual), "archiveFiles": 297, "evaluations": 6, "hourlyRows": 52560}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="Original verified study-platform scenario directory")
    parser.add_argument("--cohort-receipt", type=Path, help="Original final-epsm-dev-01 receipt.json")
    parser.add_argument("--check", action="store_true", help="Offline integrity check; with source, compare regeneration byte for byte")
    args = parser.parse_args()
    if args.source is None:
        if not args.check or args.cohort_receipt:
            parser.error("generation requires --source and --cohort-receipt; offline checking uses --check")
        print(json.dumps(check(), sort_keys=True))
        return
    if args.cohort_receipt is None:
        parser.error("--source requires --cohort-receipt")
    with tempfile.TemporaryDirectory(prefix="epsm-studio-study-import-") as temporary:
        staging = Path(temporary)
        public_api_generation(staging, args.source.resolve(), args.cohort_receipt.resolve())
        result = check(staging)
        if args.check:
            assert (staging / "MANIFEST.json").read_bytes() == (OUTPUT / "MANIFEST.json").read_bytes(), "Regenerated fixture differs"
            check()
        else:
            import shutil
            OUTPUT.mkdir(parents=True, exist_ok=True)
            for path in sorted(staging.rglob("*")):
                if path.is_file():
                    target = OUTPUT / path.relative_to(staging)
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(path, target)
        print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
