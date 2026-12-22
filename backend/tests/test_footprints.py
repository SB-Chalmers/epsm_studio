# SPDX-License-Identifier: MIT
"""Footprints a student draws: checked and extruded by epsm_core."""

import json

import pytest

from tests.test_workspace_api import signed_in

pytest.importorskip("epsm_core")
pytestmark = pytest.mark.django_db

RECTANGLE = {"exterior": [[0, 0], [20, 0], [20, 12], [0, 12]], "storeys": 3, "storeyHeightM": 3}


def post(client, body):
    return client.post("/api/footprints/check", json.dumps(body), content_type="application/json")


def test_core_extrudes_the_outline():
    response = post(signed_in(), RECTANGLE)
    assert response.status_code == 200, response.content
    body = response.json()
    assert body["footprintAreaM2"] == pytest.approx(240)
    assert body["perimeterM"] == pytest.approx(64)
    assert body["floorAreaM2"] == pytest.approx(720)
    assert body["volumeM3"] == pytest.approx(2160)
    assert body["heightM"] == pytest.approx(9)
    assert body["coreVersion"]


def test_core_messages_are_returned_as_they_are():
    client = signed_in()
    crossing = post(client, {**RECTANGLE, "exterior": [[0, 0], [10, 10], [10, 0], [0, 10]]})
    assert crossing.status_code == 422
    assert crossing.json() == {
        "code": "INVALID_INPUT",
        "message": "Footprint must be a valid polygon with nonintersecting rings",
    }
    line = post(client, {**RECTANGLE, "exterior": [[0, 0], [1, 0]]})
    assert line.status_code == 422 and "three distinct vertices" in line.json()["message"]


def test_storeys_must_be_positive():
    assert post(signed_in(), {**RECTANGLE, "storeys": 0}).status_code == 422


def test_signed_out_requests_are_refused():
    from django.test import Client

    assert post(Client(), RECTANGLE).status_code == 401


def test_a_flat_roof_covers_the_footprint():
    body = post(signed_in(), RECTANGLE).json()
    assert body["roofAreaM2"] == pytest.approx(240)
    assert body["ridgeHeightM"] == pytest.approx(9)


def test_core_builds_a_pitched_roof_on_a_cold_attic():
    body = post(signed_in(), {**RECTANGLE, "roof": {"shape": "gable", "pitch_deg": 30}}).json()
    # Two slopes at 30 degrees cover the footprint: 240 / cos(30°).
    assert body["roofAreaM2"] == pytest.approx(240 / 0.8660254, rel=1e-3)
    assert body["ridgeHeightM"] > 9
    # The attic is unheated: the heated floor area and volume stay those of the storeys.
    assert body["floorAreaM2"] == pytest.approx(720)
    assert body["volumeM3"] == pytest.approx(2160)


def test_courtyards_reach_core():
    courtyard = {**RECTANGLE, "holes": [[[6, 4], [6, 8], [14, 8], [14, 4]]]}
    body = post(signed_in(), courtyard).json()
    assert body["footprintAreaM2"] == pytest.approx(240 - 32)


def test_bad_roofs_get_cores_message():
    response = post(signed_in(), {**RECTANGLE, "roof": {"shape": "gable", "pitch_deg": 85}})
    assert response.status_code == 422
    assert "80" in response.json()["message"]
