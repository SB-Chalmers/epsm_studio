#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Validate actual browser exports through installed public EPSM owner readers.

EPSM_STUDIO_OWNER_PYTHON is mandatory. Missing owner dependencies fail this gate;
they never turn it into a skipped/pass result. No sampler, physical preview,
preparation, weather acquisition or numerical engine is invoked.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def read_json(path):
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError(f"Duplicate key {key!r} in {path}")
            result[key] = value
        return result
    return json.loads(Path(path).read_text(encoding="utf-8-sig"), object_pairs_hook=pairs,
                      parse_constant=lambda value: (_ for _ in ()).throw(ValueError(value)))


def validate(study_path, workflow_path):
    from jsonschema import Draft202012Validator
    from epsm import Building
    from epsm_core import AirflowSpec, ScheduleSpec
    from epsm_data import construction_set_from_dict, construction_set_to_dict
    from epsm_studies import Study, StudySpec
    from epsm_workflows import WorkflowSpec

    study_data, workflow_data = read_json(study_path), read_json(workflow_path)
    if canonical(study_data.get("workflow")) != canonical(workflow_data):
        raise ValueError("Browser StudySpec and WorkflowSpec exports do not contain the same workflow")
    study_schema = Study("Browser export schema").schema()
    workflow_schema = WorkflowSpec.schema()
    Draft202012Validator.check_schema(study_schema)
    Draft202012Validator.check_schema(workflow_schema)
    Draft202012Validator(study_schema).validate(study_data)
    Draft202012Validator(workflow_schema).validate(workflow_data)
    spec = StudySpec.from_dict(study_data)
    study = Study.from_dict(spec.to_dict())
    restored_study = Study.from_dict(study.to_dict())
    assert canonical(study.to_dict()) == canonical(restored_study.to_dict()), "Unstable composed Study roundtrip"
    workflow = WorkflowSpec.from_dict(workflow_data)
    restored_workflow = WorkflowSpec.from_dict(workflow.to_dict())
    assert canonical(workflow.to_dict()) == canonical(restored_workflow.to_dict()), "Unstable Workflow roundtrip"
    # StudySpec deliberately retains an opaque workflow record. Normalize both
    # through its owner before comparison: JSON/JavaScript represents 1.0 as 1,
    # while typed owner fields can serialize that same quantity as 1.0 again.
    # Neither the browser nor this checker derives a replacement owner identity.
    embedded = WorkflowSpec.from_dict(study.spec.workflow).to_dict()
    assert canonical(embedded) == canonical(workflow.to_dict()), "Composed owner readers disagree on workflow"
    counts = {"buildings": 0, "constructionSets": 0, "airflow": 0, "schedules": 0}

    def construction(value):
        restored = construction_set_from_dict(value)
        assert canonical(construction_set_to_dict(restored)) == canonical(value), "ConstructionSet lost fields"
        counts["constructionSets"] += 1

    def airflow(value):
        restored = AirflowSpec.model_validate(value)
        assert AirflowSpec.model_validate(restored.model_dump(mode="json")) == restored
        counts["airflow"] += 1

    def schedule(value):
        restored = ScheduleSpec.model_validate(value)
        assert ScheduleSpec.model_validate(restored.model_dump(mode="json")) == restored
        counts["schedules"] += 1

    for row in [*workflow_data.get("subjects", []), *workflow_data.get("scenarios", [])]:
        value = row.get("building")
        if value is not None:
            restored = Building.from_dict(value)
            assert canonical(restored.to_dict()) == canonical(value), "Complete Building roundtrip lost owner data"
            counts["buildings"] += 1
            if restored.construction_set is not None:
                construction(construction_set_to_dict(restored.construction_set))
    for row in workflow_data.get("parameters", []):
        binding = row.get("binding", "")
        choices = list(row.get("choices") or [])
        if row.get("baseline") not in (None, "inherit"):
            choices.append(row["baseline"])
        for value in choices:
            if not isinstance(value, dict):
                continue
            if binding == "envelope.construction_set":
                construction(value)
            elif binding == "hvac.airflow":
                airflow(value)
            elif binding.startswith("operation.") and "values" in value:
                schedule(value)
    for binding, record in workflow_data.get("model_inputs", {}).items():
        value = record.get("value")
        if not isinstance(value, dict):
            continue
        if binding == "envelope.construction_set":
            construction(value)
        elif binding == "hvac.airflow":
            airflow(value)
        elif binding.startswith("operation.") and "values" in value:
            schedule(value)
    return {"status": "passed", "operation": "public-owner-browser-export-roundtrip", "studyId": study.id,
            "workflowId": workflow.id, "composedSchema": "passed", "publicReaders": counts,
            "engineExecuted": False, "previewExecuted": False, "planPrepared": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--study", required=True, type=Path)
    parser.add_argument("--workflow", required=True, type=Path)
    parser.add_argument("--owner-worker", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.owner_worker:
        print(canonical(validate(args.study, args.workflow)))
        return 0
    interpreter = os.environ.get("EPSM_STUDIO_OWNER_PYTHON")
    if not interpreter:
        parser.error("EPSM_STUDIO_OWNER_PYTHON must name a compatible installed owner Python; this mandatory gate cannot be skipped")
    path = Path(interpreter)
    if not path.is_file():
        parser.error("EPSM_STUDIO_OWNER_PYTHON does not name an existing interpreter")
    result = subprocess.run([str(path), "-I", "-B", str(Path(__file__).resolve()), "--owner-worker",
                             "--study", str(args.study.resolve()), "--workflow", str(args.workflow.resolve())],
                            text=True, capture_output=True, check=False)
    if result.stdout:
        print(result.stdout, end="")
    if result.stderr:
        print(result.stderr, end="", file=sys.stderr)
    return result.returncode


if __name__ == "__main__":
    raise SystemExit(main())
