#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Offline notebook publication checks; physical validation stays with the owners."""
from copy import deepcopy
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest

sys.dont_write_bytecode = True
SCRIPTS = Path(__file__).resolve().parent
ROOT = SCRIPTS.parent / "public/study-authoring"
spec = importlib.util.spec_from_file_location("notebook_asset_builder", SCRIPTS / "build-notebook-assets.py")
builder = importlib.util.module_from_spec(spec)
assert spec.loader
spec.loader.exec_module(builder)


class NotebookAssets(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.library = builder.read_json(ROOT / "notebook-library.json")

    def test_all_published_bytes_and_portable_inputs_are_retained(self):
        self.assertEqual(builder.check(ROOT)["status"], "passed")
        for name, size in (("pilot", 2), ("full", 2000)):
            row = self.library["studies"][name]
            self.assertEqual(row["samplesPerShape"], size)
            self.assertEqual(row["expectedDesigns"], size * 3)
            self.assertEqual(row["expectedEvaluations"], size * 30)
            self.assertFalse(self.library["provenance"]["newExecutionOccurred"])

    def test_coupled_packages_are_complete_objects_not_independent_u_ranges(self):
        document = builder.read_json(builder.asset(ROOT, self.library["studies"]["pilot"]["workflowUrl"]))
        parameters = {row["binding"]: row for row in document["parameters"]}
        self.assertEqual(parameters["envelope.construction_set"]["choices"], [row["value"] for row in self.library["fabric"]])
        self.assertEqual(parameters["hvac.airflow"]["choices"], [row["value"] for row in self.library["airflow"]])
        self.assertEqual(parameters["operation.occupancy_fraction"]["choices"], [row["value"] for row in self.library["schedules"]])
        self.assertEqual(document["outputs"], self.library["outputs"])
        self.assertEqual({row["name"] for row in document["outputs"]}, {"space_heating_demand_kwh", "delivered_energy"})

    def test_woodfibre_replaces_one_material_without_changing_depth_or_history(self):
        change = self.library["alternateConstruction"]
        baseline = builder.read_json(builder.asset(ROOT, change["baselineSubjectUrl"]))["building"]
        alternative = builder.read_json(builder.asset(ROOT, change["alternateSubjectUrl"]))["building"]
        self.assertEqual(baseline["lineage"], alternative["lineage"])
        self.assertEqual(alternative["lineage"]["stages"], [])
        self.assertIsNone(alternative["baseline_inventory"])
        choices = {row["id"]: deepcopy(row["value"]) for row in self.library["constructionAlternatives"]}
        before, after = choices[change["baselineId"]], choices[change["woodfibreId"]]
        before.pop("version_id"); after.pop("version_id")
        a = before["elements"]["EXT_WALL"]["components"][0]["layers"][0]["layer"]
        b = after["elements"]["EXT_WALL"]["components"][0]["layers"][0]["layer"]
        self.assertEqual(a["thickness"], b["thickness"])
        self.assertEqual(b["materials"][0]["material"]["json_id"], "epsm:mf_se02_existing:woodfiber_board")
        self.assertEqual(b["materials"][0]["material"]["density"], 230)
        self.assertEqual(b["materials"][0]["material"]["conductivity"], .07)
        b["materials"][0]["material"] = a["materials"][0]["material"]
        self.assertEqual(before, after)
        self.assertEqual(change["sourceEvidence"]["mapping_status"], "reviewed_proxy")

    def test_weather_labels_keep_station_and_simulation_calendar_distinct(self):
        by_id = {row["id"]: row for row in self.library["weather"]}
        self.assertEqual(by_id["udevala-tmy"]["station"], "Ljungskile")
        self.assertIn("udevala", by_id["udevala-tmy"]["label"])
        for row in by_id.values():
            self.assertEqual(row["simulationCalendar"], 2023)
            self.assertEqual(row["request"]["kind"], "tmy")
            self.assertTrue(row["request"]["path"].startswith("weather/"))

    def test_original_archive_is_a_separate_unchanged_source(self):
        source = self.library["verifiedExample"]
        index = json.loads((SCRIPTS.parent / "public" / source["indexUrl"].lstrip("/")).read_text())
        self.assertEqual(index["archiveId"], source["archiveId"])
        self.assertEqual(index["studyId"], source["studyId"])
        self.assertEqual(index["coverage"]["planned"], 6)
        self.assertIn("Independent", source["qualification"])

    def test_owner_check_cannot_pass_when_interpreter_is_not_configured(self):
        env = {key: value for key, value in os.environ.items() if key != "EPSM_STUDIO_OWNER_PYTHON"}
        result = subprocess.run([sys.executable, str(SCRIPTS / "check-notebook-roundtrip.py"),
                                 "--study", str(ROOT / "notebook/studies/training-pilot.study.json"),
                                 "--workflow", str(ROOT / "notebook/studies/training-pilot.workflow.json")],
                                env=env, text=True, capture_output=True, check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("mandatory gate cannot be skipped", result.stderr)


if __name__ == "__main__":
    unittest.main()
