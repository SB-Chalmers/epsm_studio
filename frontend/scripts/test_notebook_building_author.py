#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Mandatory public-owner checks for dimensioned notebook building authoring.

Run with the compatible EPSM owner Python, not a dependency-free substitute.
Nothing is prepared, resolved against weather, simulated or submitted.
"""
from copy import deepcopy
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import unittest

sys.dont_write_bytecode = True
SCRIPTS = Path(__file__).resolve().parent
SOURCE = SCRIPTS / "notebook-building-author.py"
spec = importlib.util.spec_from_file_location("building_author", SOURCE)
bridge = importlib.util.module_from_spec(spec)
assert spec.loader
spec.loader.exec_module(bridge)


class BuildingAuthor(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # A missing compatible owner environment is a failed mandatory gate.
        from epsm import Building
        from epsm_workflows import WorkflowSpec
        from epsm_studies import StudySpec
        cls.Building, cls.WorkflowSpec, cls.StudySpec = Building, WorkflowSpec, StudySpec
        cls.base = json.loads(bridge.BASE.read_text())

    def test_seven_shapes_four_roofs_round_trip_actual_public_readers(self):
        from jsonschema import Draft202012Validator
        study_template = json.loads((bridge.FRONTEND / "public/study-authoring/notebook/studies/training-pilot.study.json").read_text())
        for shape in bridge.SHAPES:
            for roof in bridge.ROOFS:
                with self.subTest(shape=shape["id"], roof=roof["id"]):
                    result = bridge.author({"shape": shape["id"], "roof": {"shape": roof["id"]},
                                            "dimensions": {"annexGapM": 4}, "id": "student-building", "group": "student-group"})
                    building = result["subject"]["building"]
                    self.assertEqual(self.Building.from_dict(building).to_dict(), building)
                    study_document = deepcopy(study_template)
                    study_document.pop("id", None)
                    study_document["workflow"]["subjects"] = [result["subject"]]
                    study_document["workflow"].pop("id", None)
                    workflow = self.WorkflowSpec.from_dict(study_document["workflow"])
                    self.assertEqual(self.WorkflowSpec.from_dict(workflow.to_dict()).to_dict(), workflow.to_dict())
                    study = self.StudySpec.from_dict(study_document)
                    self.assertEqual(self.StudySpec.from_dict(study.to_dict()).to_dict(), study.to_dict())
                    Draft202012Validator(self.StudySpec.schema(self.WorkflowSpec.schema())).validate(study.to_dict())
                    self.assertEqual(result["scene"]["schema"], "epsm.scene/1")
                    self.assertTrue(result["scene"]["objects"])
                    self.assertFalse(result["owner"]["executionOccurred"])
                    self.assertFalse(result["owner"]["preparedPlan"])
                    self.assertFalse(result["owner"]["physicalPreflight"])
                    self.assertEqual(result["subject"]["id"], "student-building")
                    self.assertEqual(result["subject"]["group"], "student-group")
                    actual_roof = building["building"]["geometry"]["roof"]
                    self.assertEqual(actual_roof["shape"], roof["id"])
                    self.assertEqual(actual_roof["topology"], "compact" if roof["id"] == "flat" else "cold_attic")

    def test_dimensions_are_owned_geometry_and_complete_existing_inputs_survive(self):
        before = deepcopy(self.base)
        result = bridge.author({"shape": "courtyard", "dimensions": {"lengthM": 30, "widthM": 20,
                               "courtyardLengthM": 12, "courtyardWidthM": 8, "storeys": 4,
                               "floorHeightM": 3.2, "orientationDeg": 45}, "roof": {"shape": "gable", "pitchDeg": 22},
                                "subject": self.base})
        after = result["subject"]["building"]["building"]
        self.assertEqual(self.base, before)
        for key in ("construction_set", "operation", "hvac", "facade", "foundation", "context"):
            self.assertEqual(after[key], before["building"]["building"][key])
        self.assertAlmostEqual(result["summary"]["footprintAreaM2"], 30 * 20 - 12 * 8)
        self.assertAlmostEqual(result["summary"]["conditionedFloorAreaM2"], (30 * 20 - 12 * 8) * 4)
        self.assertEqual(after["geometry"]["parts"][0]["storey_elevations_m"], [0, 3.2, 6.4, 9.600000000000001, 12.8])
        self.assertEqual(after["geometry"]["orientation_deg"], 45)
        self.assertEqual(len(after["geometry"]["parts"][0]["footprint"]["holes"]), 1)

    def test_opening_existing_shapes_never_reauthors_or_changes_a_subject(self):
        for shape in ("rectangle", "l-shape", "u-shape"):
            subject = json.loads((bridge.BASE.parent / f"{shape}.json").read_text())
            before = deepcopy(subject)
            result = bridge.inspect_subject({"operation": "inspect", "subject": subject})
            self.assertEqual(result["subject"], before)
            self.assertEqual(subject, before)
            self.assertTrue(result["editable"])
            self.assertEqual(result["request"]["shape"], shape)
            self.assertEqual(result["request"]["dimensions"]["storeys"], 3)
            self.assertEqual(result["request"]["dimensions"]["floorHeightM"], 2.8)

    def test_authored_shapes_can_recover_form_dimensions(self):
        for shape in bridge.SHAPES:
            with self.subTest(shape=shape["id"]):
                result = bridge.author({"shape": shape["id"], "dimensions": {"annexGapM": 4},
                                        "roof": {"shape": "hip", "pitchDeg": 25}})
                inspected = bridge.inspect_subject({"subject": result["subject"]})
                self.assertEqual(inspected["subject"], result["subject"])
                self.assertTrue(inspected["editable"])
                self.assertEqual(inspected["request"], result["request"])

    def test_arbitrary_polygon_can_be_inspected_without_guessing_a_supported_form(self):
        from epsm_core import Footprint, GeometrySpec
        building = self.Building.from_dict(self.base["building"])
        building.geometry = GeometrySpec.from_footprint(Footprint(exterior=((0, 0), (20, 0), (14, 12), (0, 12))),
                                                        storeys=2, storey_height_m=3)
        subject = {**self.base, "building": building.to_dict()}
        result = bridge.inspect_subject({"subject": subject})
        self.assertFalse(result["editable"])
        self.assertIsNone(result["request"])
        self.assertEqual(result["subject"], subject)
        self.assertTrue(result["scene"]["objects"])

    def test_touching_parts_reject_inferred_intersecting_pitched_roofs(self):
        for roof in ("mono_pitch", "gable", "hip"):
            with self.subTest(roof=roof), self.assertRaisesRegex(ValueError, "Pitched roof on touching part"):
                bridge.author({"shape": "multipart", "roof": {"shape": roof}})

    def test_complete_part_roof_pairs_round_trip_with_existing_numeric_ranges(self):
        """Finite pairs stay within the design, rather than creating scenarios.

        This authors explicit geometry values and checks reader/schema contracts;
        it does not sample the workflow, expand evaluations or check readiness.
        """
        from epsm_core import GeometrySpec
        from epsm_workflows.bindings import apply_bindings
        from jsonschema import Draft202012Validator

        template = json.loads((bridge.FRONTEND / "public/study-authoring/notebook/studies/training-pilot.study.json").read_text())
        before = deepcopy(template)
        choices = []
        for shape in ("rectangle", "l-shape"):
            for roof in ("flat", "gable", "hip"):
                with self.subTest(shape=shape, roof=roof):
                    result = bridge.author({"shape": shape, "roof": {"shape": roof},
                                            "partRoofs": True, "id": "rectangle"})
                    self.assertTrue(result["request"]["partRoofs"])
                    building = self.Building.from_dict(result["subject"]["building"])
                    self.assertEqual(building.to_dict(), result["subject"]["building"])
                    geometry = building.geometry
                    self.assertEqual(GeometrySpec.model_validate(geometry.model_dump()).model_dump(), geometry.model_dump())
                    self.assertTrue(all(part.roof is not None and part.roof.shape == roof for part in geometry.parts))
                    self.assertTrue(all(geometry.roof_for(part).shape == roof for part in geometry.parts))
                    parts = [part.model_dump(mode="json") for part in geometry.parts]
                    choices.append(parts)
                    # Public input authoring checks the sibling shortcuts against
                    # the selected parts, without constructing sampled cases.
                    candidate = apply_bindings(self.Building.from_dict(self.base["building"]), {
                        "geometry.parts": parts, "geometry.footprint_area_m2": 300,
                        "geometry.storeys": 4, "geometry.floor_height_m": 3,
                    })
                    self.assertAlmostEqual(candidate.geometry.footprint_area_m2, 300)
                    self.assertEqual(candidate.geometry.parts[0].floors, 4)
                    self.assertEqual(candidate.geometry.parts[0].storey_elevations_m, (0, 3, 6, 9, 12))
                    self.assertEqual(candidate.geometry.roof_for(candidate.geometry.parts[0]).shape, roof)

        workflow = self.WorkflowSpec.from_dict(template["workflow"]).vary(
            "geometry.parts", choices=choices, kind="categorical", scope="per_building",
            selector={"subjects": ["rectangle"]},
        )
        document = workflow.to_dict()
        self.assertFalse(document["baseline"])
        self.assertEqual(document["sampling"], before["workflow"]["sampling"])
        self.assertEqual(document["scenarios"], before["workflow"]["scenarios"])
        self.assertEqual(self.WorkflowSpec.from_dict(document).to_dict(), document)
        original_parameters = {row["binding"]: row for row in before["workflow"]["parameters"]}
        for row in document["parameters"]:
            if row["binding"] != "geometry.parts":
                self.assertEqual(row, original_parameters[row["binding"]])
        pair_parameter = next(row for row in document["parameters"] if row["binding"] == "geometry.parts")
        self.assertEqual(pair_parameter["selector"], {"subjects": ["rectangle"]})
        self.assertEqual(len(pair_parameter["choices"]), 6)
        study_document = deepcopy(template)
        study_document.pop("id", None)
        study_document["workflow"] = document
        study = self.StudySpec.from_dict(study_document)
        self.assertEqual(self.StudySpec.from_dict(study.to_dict()).to_dict(), study.to_dict())
        Draft202012Validator(self.StudySpec.schema(self.WorkflowSpec.schema())).validate(study.to_dict())
        self.assertEqual(template, before)

    def test_explicit_part_roofs_preserve_multipart_owner_compatibility_checks(self):
        for roof in ("mono_pitch", "gable", "hip"):
            with self.subTest(roof=roof):
                with self.assertRaisesRegex(ValueError, "Pitched roof on touching part"):
                    bridge.author({"shape": "multipart", "roof": {"shape": roof}, "partRoofs": True})
                result = bridge.author({"shape": "multipart", "roof": {"shape": roof}, "partRoofs": True,
                                        "dimensions": {"annexGapM": 4}})
                building = self.Building.from_dict(result["subject"]["building"])
                self.assertEqual(len(building.geometry.parts), 2)
                self.assertTrue(all(part.roof.shape == roof for part in building.geometry.parts))
                self.assertEqual(building.to_dict(), result["subject"]["building"])

    def test_explicit_part_roofs_are_opt_in_and_require_a_boolean(self):
        for flag in (None, "true", 1):
            with self.subTest(flag=flag), self.assertRaisesRegex(ValueError, "partRoofs must be a boolean"):
                bridge.author({"partRoofs": flag})
        for request in ({}, {"partRoofs": False}):
            result = bridge.author(request)
            self.assertNotIn("partRoofs", result["request"])
            self.assertTrue(all(part["roof"] is None for part in result["subject"]["building"]["building"]["geometry"]["parts"]))

    def test_incomplete_or_impossible_dimension_buffers_do_not_get_applied(self):
        for request in ({"dimensions": {"lengthM": ""}}, {"dimensions": {"storeys": 2.5}},
                        {"dimensions": {"lengthM": float("nan")}}, {"dimensions": {"widthM": True}},
                        {"shape": "courtyard", "dimensions": {"courtyardLengthM": 30}},
                        {"shape": "h-shape", "dimensions": {"wingWidthM": 15}},
                        {"shape": "unknown"}, {"roof": {"shape": "unknown"}}):
            with self.subTest(request=request), self.assertRaises(ValueError):
                bridge.author(request)

    def test_flat_roof_discards_stale_pitched_editor_values(self):
        result = bridge.author({"roof": {"shape": "flat", "pitchDeg": 30, "directionDeg": 60}})
        roof = result["subject"]["building"]["building"]["geometry"]["roof"]
        self.assertIsNone(roof["pitch_deg"])
        self.assertIsNone(roof["direction_deg"])

    def test_cli_errors_are_structured_and_default_assets_are_honest(self):
        result = subprocess.run([sys.executable, str(SOURCE)], input='{"dimensions":{"lengthM":""}}',
                                text=True, capture_output=True, check=False)
        self.assertEqual(result.returncode, 1)
        response = json.loads(result.stdout)
        self.assertFalse(response["ok"])
        self.assertEqual(response["code"], "owner_rejected_input")
        library = json.loads((bridge.FRONTEND / "public/building-authoring/catalogue.json").read_text())
        self.assertEqual([row["id"] for row in library["shapes"]], [row["id"] for row in bridge.SHAPES])
        self.assertEqual(len(library["roofs"]), 4)
        self.assertFalse(library["provenance"]["originalTrainingModified"])
        self.assertFalse(library["provenance"]["executionOccurred"])


if __name__ == "__main__":
    unittest.main()
