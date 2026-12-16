# SPDX-License-Identifier: MIT
"""Operating programmes students make: built and checked by EPSM Core, private per account."""

import json

import pytest

from tests.test_workspace_api import signed_in

pytest.importorskip("epsm_core")
pytest.importorskip("epsm_data")
pytestmark = pytest.mark.django_db


def post(client, path, body):
    return client.post(path, json.dumps(body), content_type="application/json")


def start(client, use="office"):
    response = client.get(f"/api/programmes/start?use={use}")
    assert response.status_code == 200, response.content
    return response.json()


def test_a_programme_starts_from_the_use_as_core_resolves_it():
    client = signed_in()
    office = start(client)
    assert set(office["schedules"]) == {
        "occupancy_fraction",
        "equipment_fraction",
        "lighting_fraction",
        "dhw_fraction",
        "heating_setpoint",
    }
    assert all(len(day) == 24 for week in office["schedules"].values() for day in week.values())
    assert (
        max(office["schedules"]["occupancy_fraction"]["weekday"])
        > 0
        == max(office["schedules"]["occupancy_fraction"]["sunday"])
    )
    homes = start(client, "multi_family")
    # A home's week is the year's average, so a repeating week adds up to the same year.
    checked = post(
        client, "/api/programmes/check", {"use": "multi_family", **{k: homes[k] for k in ("values", "schedules")}}
    ).json()
    assert checked["totals"]["equipment_kwh_m2"] == pytest.approx(checked["baseTotals"]["equipment_kwh_m2"], abs=0.05)
    assert client.get("/api/programmes/start?use=hospital").status_code == 422


def test_checking_a_programme_returns_core_totals_and_core_messages():
    client = signed_in()
    office = start(client)
    late = office["schedules"]["occupancy_fraction"]["weekday"][:]
    late[18:21] = [1.0, 1.0, 1.0]
    body = {
        "use": "office",
        "values": {"equipment_gain_w_m2": 5.0},
        "schedules": {"occupancy_fraction": {**office["schedules"]["occupancy_fraction"], "weekday": late}},
    }
    response = post(client, "/api/programmes/check", body)
    assert response.status_code == 200, response.content
    totals = response.json()["totals"]
    assert totals["occupied_hours"] > response.json()["baseTotals"]["occupied_hours"]
    assert totals["equipment_kwh_m2"] < response.json()["baseTotals"]["equipment_kwh_m2"]

    too_many = {
        **body,
        "schedules": {"occupancy_fraction": {**office["schedules"]["occupancy_fraction"], "weekday": [1.4] * 24}},
    }
    assert post(client, "/api/programmes/check", too_many).json() == {
        "code": "INVALID_INPUT",
        "message": "occupancy_fraction must lie in [0,1]",
    }
    short = {
        **body,
        "schedules": {"occupancy_fraction": {"weekday": [1.0] * 23, "saturday": [0.0] * 24, "sunday": [0.0] * 24}},
    }
    assert (
        post(client, "/api/programmes/check", short).json()["message"]
        == "Each day of a schedule needs 24 hourly values."
    )
    cooling = {**body, "schedules": {"cooling_setpoint": office["schedules"]["heating_setpoint"]}}
    assert "can't change cooling_setpoint" in post(client, "/api/programmes/check", cooling).json()["message"]


def test_a_saved_programme_is_an_operation_the_workflow_binding_takes_and_stays_private():
    from epsm_core.building import OperationProfile

    from programmes.authoring import programme_id

    client = signed_in()
    office = start(client)
    response = post(
        client,
        "/api/programmes",
        {
            "use": "office",
            "name": "  Late office  ",
            "values": {"occupant_density_per_m2": 0.1},
            "schedules": office["schedules"],
        },
    )
    assert response.status_code == 201, response.content
    saved = response.json()
    assert saved["name"] == "Late office" and saved["values"] == {"occupant_density_per_m2": 0.1}
    operation = OperationProfile.model_validate(saved["operation"])
    assert operation.occupant_density_per_m2 == 0.1 and operation.occupancy_fraction.declared_years == set()
    assert programme_id(saved["operation"]) == saved["id"]
    assert [item["id"] for item in client.get("/api/programmes").json()] == [saved["id"]]

    other = signed_in("demo-sam")
    assert other.get("/api/programmes").json() == []
    assert other.delete(f"/api/programmes/{saved['id']}").status_code == 404

    renamed = client.patch(
        f"/api/programmes/{saved['id']}", {"name": "Evening office"}, content_type="application/json"
    )
    assert renamed.json()["name"] == "Evening office" and renamed.json()["operation"] == saved["operation"]
    assert (
        post(client, "/api/programmes", {"use": "office", "name": " "}).json()["message"]
        == "Give your programme a name."
    )
    assert client.delete(f"/api/programmes/{saved['id']}").status_code == 204
    assert client.get("/api/programmes").json() == []
