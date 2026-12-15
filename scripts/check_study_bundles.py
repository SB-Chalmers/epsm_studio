# SPDX-License-Identifier: MIT
"""Check study bundles written by Studio against the EPSM packages.

Usage: python scripts/check_study_bundles.py BUNDLE.study.json [...]

Each bundle must
- validate against the published study schema: epsm_studies' envelope composed
  with epsm_workflows' generated workflow schema;
- load with ``StudySpec.from_dict`` and ``WorkflowSpec.from_dict``;
- pass ``WorkflowSpec.check(cases=False)`` (the authoring checks) with no diagnostics other than inputs that
  are resolved when a run starts (buildings and weather).
"""

import json
import sys
from pathlib import Path

import jsonschema
from epsm_studies import StudySpec
from epsm_workflows import WorkflowSpec

RESOLVED_AT_RUN = {"unresolved_subject", "unresolved_weather"}


def problems(bundle: dict, validator: jsonschema.protocols.Validator) -> list[str]:
    found = [f"schema: {error.json_path}: {error.message[:200]}" for error in validator.iter_errors(bundle)]
    if found:
        return found
    StudySpec.from_dict(bundle)
    workflow = WorkflowSpec.from_dict(bundle["workflow"])
    # epsm_workflows renamed validate() to check(); the pinned worker revision
    # (worker/epsm-packages.json) still has validate() until the pins move together.
    report = workflow.check(cases=False) if hasattr(workflow, "check") else workflow.validate()
    return [
        f"workflow: {item['code']}: {item.get('message', '')}"
        for item in report["diagnostics"]
        if item["code"] not in RESOLVED_AT_RUN
    ]


def main(paths: list[str]) -> int:
    if not paths:
        print(__doc__)
        return 2
    schema = StudySpec.schema(workflow_schema=WorkflowSpec.schema())
    validator = jsonschema.validators.validator_for(schema)(schema)
    failed = 0
    for path in paths:
        try:
            found = problems(json.loads(Path(path).read_text()), validator)
        except (ValueError, KeyError) as error:
            found = [f"load: {error}"]
        print(f"{'FAIL' if found else 'ok  '} {Path(path).name}")
        for line in found:
            print(f"     {line}")
        failed += bool(found)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
