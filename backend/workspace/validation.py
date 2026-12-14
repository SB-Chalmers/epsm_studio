# SPDX-License-Identifier: MIT
"""A shape check for saved study documents.

Studio stores only documents the packages can read. This checks the outer shape
of an ``epsm-study-spec/1`` document. Full workflow validation is
``WorkflowSpec.validate()`` in epsm_workflows (#37).
"""

import json

MAX_DOCUMENT_BYTES = 2_000_000
TEMPLATES = {"comparative", "lhs", "monte_carlo"}


def check_study_document(document: object) -> str | None:
    """Return a plain reason the document can't be saved, or None when it can."""
    if not isinstance(document, dict):
        return "A study must be a JSON object."
    if document.get("format") != "epsm-study-spec/1":
        return "A study must use the epsm-study-spec/1 format."
    metadata, protocol, workflow = document.get("metadata"), document.get("protocol"), document.get("workflow")
    if not isinstance(metadata, dict) or not isinstance(metadata.get("name"), str):
        return "A study needs a name."
    if not isinstance(protocol, dict) or not isinstance(protocol.get("question", ""), str):
        return "A study's question must be text."
    if not isinstance(workflow, dict) or workflow.get("format") != "epsm-workflow/1":
        return "A study's workflow must use the epsm-workflow/1 format."
    if workflow.get("template") not in TEMPLATES:
        return f"A study's workflow template must be one of {', '.join(sorted(TEMPLATES))}."
    if not isinstance(document.get("reporting", {}), dict):
        return "A study's reporting section must be a JSON object."
    if len(json.dumps(document)) > MAX_DOCUMENT_BYTES:
        return "This study is too large to save."
    return None
