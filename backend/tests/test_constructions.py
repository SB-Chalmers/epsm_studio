# SPDX-License-Identifier: MIT
"""Constructions students make: checked and built by epsm_data, private per account."""

import json

import pytest

from tests.test_workspace_api import signed_in

epsm_data = pytest.importorskip("epsm_data")
pytestmark = pytest.mark.django_db

THICKER_INSULATION = {
    "archetype": "mf_se02",
    "state": "existing",
    "part": "EXT_WALL",
    "edits": [{"component": 2, "layer": 0, "thickness_m": 0.245}],
}


def post(client, path, body):
    return client.post(path, json.dumps(body), content_type="application/json")


def test_check_returns_the_edited_layers_and_u_value():
    client = signed_in()
    response = post(client, "/api/constructions/check", THICKER_INSULATION)
    assert response.status_code == 200, response.content
    body = response.json()
    assert body["uValue"] < body["baseUValue"]
    assert body["layers"][2]["name"].endswith("245 mm") and body["layers"][2]["thicknessM"] == 0.245


def test_epsm_data_messages_are_returned_as_they_are():
    client = signed_in()
    new_material = {"name": "Hemp", "conductivity": 0.001, "density": 100, "specific_heat": 1700}
    body = {**THICKER_INSULATION, "edits": [{"component": 3, "layer": 0, "material": new_material}]}
    response = post(client, "/api/constructions/check", body)
    assert response.status_code == 422
    message = "Conductivity outside realistic range (0.01-400 W/mK)."
    assert response.json() == {"code": "INVALID_INPUT", "message": message}
    windows = post(client, "/api/constructions/check", {**THICKER_INSULATION, "part": "WINDOW"})
    assert windows.status_code == 422 and "Windows are set in the study's inputs" in windows.json()["message"]


def test_saved_construction_round_trips_through_epsm_data_and_stays_private():
    client = signed_in()
    response = post(client, "/api/constructions", {**THICKER_INSULATION, "name": "  Thick wall  "})
    assert response.status_code == 201, response.content
    saved = response.json()
    assert saved["name"] == "Thick wall" and saved["uValue"] < saved["baseUValue"]
    restored = epsm_data.catalogue.construction_set_from_dict(saved["constructionSet"])
    assert str(restored.version_id) == saved["id"]
    assert restored.elements[epsm_data.domain.BuildingElement.EXT_WALL].name == "Thick wall"
    assert [item["id"] for item in client.get("/api/constructions").json()] == [saved["id"]]

    other = signed_in("demo-sam")
    assert other.get("/api/constructions").json() == []
    assert other.delete(f"/api/constructions/{saved['id']}").status_code == 404

    path = f"/api/constructions/{saved['id']}"
    renamed = client.patch(path, {"name": "Wall, 245 mm"}, content_type="application/json")
    assert renamed.json()["constructionSet"]["elements"]["EXT_WALL"]["name"] == "Wall, 245 mm"
    assert client.delete(f"/api/constructions/{saved['id']}").status_code == 204
    assert client.get("/api/constructions").json() == []


def test_a_construction_needs_a_name():
    client = signed_in()
    response = post(client, "/api/constructions", {**THICKER_INSULATION, "name": " "})
    assert response.status_code == 422 and response.json()["message"] == "Give your construction a name."
