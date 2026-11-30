#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Guard the original training exercise while the general building picker grows."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1] / "public/study-authoring/notebook/studies"
# These transport assets precede the expanded picker. Their identities and source
# qualifications are retained; a student's later edits belong to their draft.
ORIGINAL_ASSETS = {
    "training-pilot.study.json": "56fd420a15a84c9d92047193708e8a88e953e6478c6b85a2937027dfc5feca6a",
    "training-pilot.workflow.json": "c5cf36e9738a31f5239bd73d5fee5133abf0f70afeb9dbe52b7362bf1815aab7",
    "training-pilot.zip": "a3452b0127c98e425df2f3cd7c9d01483f2bf77845e287c73452b7db405b3e5b",
    "training-full.study.json": "63b2bceeb2ab1e0f97b01a0476fbed07b825b66097a218c6c395414d687eeebc",
    "training-full.workflow.json": "da753a638a52c0fd67a99d03ce6b12f4e92962cb74f583bb73bb3eaa55fddac5",
    "training-full.zip": "492b66979de76b279adba20a03a6edc088ccbd5641008651e0d7d6c92d4920cd",
}


class TrainingBuildingContract(unittest.TestCase):
    def test_original_training_transport_bytes_remain_unchanged(self):
        for name, expected in ORIGINAL_ASSETS.items():
            with self.subTest(asset=name):
                self.assertEqual(hashlib.sha256((ROOT / name).read_bytes()).hexdigest(), expected)

    def test_original_three_shape_protocol_remains_distinct_from_the_new_picker(self):
        for name, designs, evaluations in (("pilot", 6, 60), ("full", 6000, 60000)):
            study = json.loads((ROOT / f"training-{name}.study.json").read_text())
            workflow = study["workflow"]
            with self.subTest(configuration=name):
                self.assertEqual([row["id"] for row in workflow["subjects"]],
                                 ["rectangle", "l-shape", "u-shape"])
                self.assertEqual(workflow["sampling"]["method"], "lhs")
                self.assertFalse(workflow["baseline"])
                self.assertEqual(study["protocol"]["expected_building_designs"], designs)
                self.assertEqual(study["protocol"]["expected_evaluations"], evaluations)
                self.assertEqual({row["scope"] for row in workflow["parameters"]}, {"per_building"})
                for subject in workflow["subjects"]:
                    geometry = subject["building"]["building"]["geometry"]
                    self.assertEqual(geometry["roof"]["shape"], "flat")
                    self.assertEqual(len(geometry["parts"]), 1)


if __name__ == "__main__":
    unittest.main()
