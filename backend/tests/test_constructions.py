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


STONE_WOOL = "material:8c0e602f796d38cb"


def test_layers_can_be_added_removed_and_moved_in_order():
    client = signed_in()
    edits = [
        # Extra stone wool on the room side of the studs, then drop the wind sheathing.
        {"op": "insert", "component": 3, "layer": 0, "material": {"id": STONE_WOOL}, "thickness_m": 0.05},
        {"op": "remove", "component": 1, "layer": 0},
        # The emptied component is gone, so the studs are now component 1: move them outside the brick.
        {"op": "move", "component": 1, "layer": 0, "by": -1},
    ]
    response = post(client, "/api/constructions/check", {**THICKER_INSULATION, "edits": edits})
    assert response.status_code == 200, response.content
    body = response.json()
    names = [row["name"] for row in body["layers"]]
    assert names == [
        "Timber frame with stone wool batts, 95 mm",
        "Clay brick and mortar facing, 125 mm",
        "Stone wool batts, 50 mm",
        "Gypsum plasterboard, 9.5 mm",
        "Gypsum plasterboard, 12.5 mm",
    ]
    assert [(row["component"], row["layer"]) for row in body["layers"]] == [(0, 0), (0, 1), (1, 0), (1, 1), (1, 2)]
    assert body["uValue"] < body["baseUValue"]


def test_moving_a_layer_swaps_it_with_its_neighbour_and_back():
    client = signed_in()
    there = [{"op": "move", "component": 0, "layer": 0, "by": 1}]
    moved = post(client, "/api/constructions/check", {**THICKER_INSULATION, "edits": there}).json()["layers"]
    assert [row["name"] for row in moved[:2]] == [
        "Gypsum wind sheathing board, 9.5 mm",
        "Clay brick and mortar facing, 125 mm",
    ]
    back = [*there, {"op": "move", "component": 0, "layer": 1, "by": -1}]
    restored = post(client, "/api/constructions/check", {**THICKER_INSULATION, "edits": back}).json()
    names = [row["name"] for row in restored["layers"][:2]]
    assert names == ["Clay brick and mortar facing, 125 mm", "Gypsum wind sheathing board, 9.5 mm"]
    assert restored["uValue"] == pytest.approx(restored["baseUValue"])


def test_saved_layer_changes_rebuild_the_same_construction():
    client = signed_in()
    edits = [{"op": "insert", "component": 0, "layer": 1, "material": {"id": STONE_WOOL}, "thickness_m": 0.1}]
    body = {**THICKER_INSULATION, "edits": edits, "name": "Wall with outside insulation"}
    saved = post(client, "/api/constructions", body)
    assert saved.status_code == 201, saved.content
    wall = epsm_data.catalogue.construction_set_from_dict(saved.json()["constructionSet"]).elements[
        epsm_data.domain.BuildingElement.EXT_WALL
    ]
    outer = wall.components[0].layers
    assert [slot.layer.name for slot in outer] == ["Clay brick and mortar facing, 125 mm", "Stone wool batts, 100 mm"]
    assert [slot.position for slot in outer] == [0, 1]
    assert wall.u_value == pytest.approx(saved.json()["uValue"])


@pytest.mark.parametrize(
    ("edits", "message"),
    [
        ([{"op": "move", "component": 0, "layer": 0, "by": -1}], "This layer is already on that side"),
        ([{"op": "move", "component": 0, "layer": 0, "by": 2}], "A layer moves one place at a time"),
        ([{"op": "insert", "component": 0, "layer": 0, "material": {"id": STONE_WOOL}}], "A new layer needs"),
        ([{"op": "remove", "component": 9, "layer": 0}], "An edit names a layer this building part doesn't have."),
        ([{"op": "merge", "component": 0, "layer": 0}], "Unknown edit 'merge'."),
        ([{"op": "remove", "component": 0, "layer": 0}] * 5, "A building part needs at least one layer."),
    ],
)
def test_layer_changes_that_cannot_be_made_say_why(edits, message):
    response = post(signed_in(), "/api/constructions/check", {**THICKER_INSULATION, "edits": edits})
    assert response.status_code == 422 and response.json()["message"].startswith(message)
