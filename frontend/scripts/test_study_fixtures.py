#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Offline fixture integrity and export safety; no scientific packages needed."""
from __future__ import annotations

import csv
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location("study_fixture_builder", Path(__file__).with_name("build-study-fixtures.py"))
assert SPEC and SPEC.loader
builder = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(builder)


class StudyFixtures(unittest.TestCase):
    def test_committed_owner_snapshots_results_and_original_archive(self):
        result = builder.check()
        self.assertEqual(result["archiveFiles"], 297)
        self.assertEqual(result["hourlyRows"], 6 * 8760)

    def test_checksum_failure_names_the_modified_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            original = b'{"unchanged":true}\n'
            (root / "sample.json").write_bytes(b'{"unchanged":false}')
            manifest = {"format": "epsm-studio-study-fixture-manifest/1", "archiveId": builder.ARCHIVE_ID,
                        "files": {"sample.json": {"bytes": len(original), "sha256": hashlib.sha256(original).hexdigest()}}}
            (root / "MANIFEST.json").write_text(json.dumps(manifest), encoding="utf-8")
            with self.assertRaisesRegex(AssertionError, "Changed fixture: sample.json"):
                builder.check(root)

    def test_csv_is_safe_for_names_without_changing_numeric_or_unknown_values(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "export.csv"
            builder.write_csv(path, ["name", "value", "missing"], [["  =HYPERLINK(\"example\")", -12.5, None], ["@formula", 0, None]])
            with path.open(newline="", encoding="utf-8") as stream:
                rows = list(csv.DictReader(stream))
            self.assertEqual(rows[0], {"name": "'  =HYPERLINK(\"example\")", "value": "-12.5", "missing": ""})
            self.assertEqual(rows[1]["name"], "'@formula")
            self.assertEqual(rows[1]["value"], "0")

    def test_unsafe_paths_and_duplicate_json_cannot_be_imported(self):
        for path in ("../escape", "/absolute", "a/../../b", "a\\b"):
            self.assertFalse(builder.safe_relative(path))
        self.assertTrue(builder.safe_relative("examples/renovation-paired/spec.json"))
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "bad.json"
            path.write_text('{"id":"first","id":"second"}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Duplicate JSON key"):
                builder.read_json(path)

    def test_unexecuted_recipes_do_not_acquire_verified_results(self):
        available = {recipe["id"] for recipe in builder.RECIPES if recipe["exampleAvailable"]}
        self.assertEqual(available, {"performance", "alternatives", "engines"})
        index = builder.read_json(builder.OUTPUT / f"{builder.PREFIX}/index.json")
        self.assertEqual({row["weather"] for row in index["evaluations"]}, {"goteborg-2023"})
        self.assertTrue(all(row["parameters"] == {} for row in index["evaluations"]))
        spec = builder.read_json(builder.OUTPUT / f"{builder.PREFIX}/spec.json")
        self.assertEqual(spec["workflow"]["template"], "comparative")
        self.assertEqual(spec["id"], builder.STUDY_ID)


if __name__ == "__main__":
    unittest.main()
