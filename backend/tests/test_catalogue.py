# SPDX-License-Identifier: MIT
"""The open catalogue API: anyone can read it, nobody can write, and nothing private is in it."""

import json

import pytest
from django.test import Client

from catalogue import content

LISTS = ("archetypes", "construction-sets", "constructions", "materials", "windows", "operating-profiles", "hvac")
LISTS += ("renovation-packages", "renovation-measures", "reference")


@pytest.fixture
def client():
    return Client()


def get(client, address, status=200):
    response = client.get(address)
    assert response.status_code == status, response.content[:300]
    return response.json()


# No test here uses the ``db`` fixture, so pytest-django fails any of them that reads the database.


@pytest.mark.parametrize("name", LISTS)
def test_every_list_is_open(client, name):
    assert get(client, f"/api/catalogue/{name}")


def test_index_names_the_version_and_addresses_that_work(client):
    index = get(client, "/api/catalogue/")
    assert index["epsm_data_version"] == content.version()["epsm_data_version"]
    for address in index["addresses"].values():
        get(client, address)


@pytest.mark.parametrize("address", ["/api/constructions/", "/api/materials/", "/api/catalogue/materials"])
@pytest.mark.parametrize("method", ["post", "put", "patch", "delete"])
def test_nothing_can_be_written(address, method):
    client = Client(enforce_csrf_checks=True)
    assert getattr(client, method)(address, data="{}", content_type="application/json").status_code == 405


def test_own_constructions_still_need_a_sign_in(client):
    assert client.get("/api/constructions").status_code == 401


def test_any_site_may_read_and_an_unchanged_answer_is_not_sent_again(client):
    first = client.get("/api/constructions/")
    assert first["Access-Control-Allow-Origin"] == "*"
    assert first["X-EPSM-Data-Version"]
    assert not first.cookies
    again = client.get("/api/constructions/", headers={"If-None-Match": first["ETag"]})
    assert again.status_code == 304
    assert again.content == b""


# ---------------------------------------------------------------- the old addresses


def test_constructions_have_what_heath_reads(client):
    """Heath (sawenchalmers/heath.js, EPSMService.ts) keys by name and takes the first of a type as default."""
    items = get(client, "/api/constructions/")
    assert {item["element_type"] for item in items} == {"wall", "roof", "floor", "window"}
    assert len({item["name"] for item in items}) == len(items)
    for item in items:
        assert item["u_value_w_m2k"] > 0
        assert item["gwp_kgco2e_per_m2"] > 0, item["name"]
        assert [layer["layer_order"] for layer in item["layers"]] == list(range(1, len(item["layers"]) + 1))
        assert all(layer["material_name"] for layer in item["layers"])


def test_the_default_of_each_type_is_a_new_building(client):
    items = get(client, "/api/constructions/")
    new = get(client, "/api/catalogue/archetypes/mf_se07/default")["construction_set"]["constructions"]
    first = {kind: next(i["id"] for i in items if i["element_type"] == kind) for kind in ("wall", "floor", "window")}
    assert first == {
        kind: new[role]["id"] for kind, role in (("wall", "EXT_WALL"), ("floor", "GROUND_FLOOR"), ("window", "WINDOW"))
    }


def test_old_lists_refer_to_each_other_and_add_up(client):
    materials = {item["id"]: item for item in get(client, "/api/materials/")}
    assert len({item["name"] for item in materials.values()}) == len(materials)
    for item in get(client, "/api/constructions/"):
        if item["is_window"]:
            continue
        layers = [materials[layer["material_id"]] for layer in item["layers"]]
        assert sum(layer["gwp_kgco2e_per_m2"] for layer in layers) == pytest.approx(item["gwp_kgco2e_per_m2"])
        # Only the surface resistances, 0.1 to 0.34 m²K/W, are not in the layers.
        resistance = sum(layer["thickness_m"] / layer["conductivity_w_mk"] for layer in layers)
        assert 0.09 < 1 / item["u_value_w_m2k"] - resistance < 0.35, item["name"]


# ---------------------------------------------------------------- embodied carbon


def test_carbon_of_a_layer_is_mass_times_boverkets_conservative_value():
    concrete = next(m for m in content.materials().values() if m["name"] == "Reinforced concrete, 2300 kg/m³")
    slab = next(layer for layer in content.layers().values() if layer["name"] == "Reinforced concrete, 200 mm")
    assert "Boverket" in concrete["gwp_source"]
    assert slab["gwp_kgco2e_per_m2"] == pytest.approx(0.2 * 2300 * concrete["gwp_kgco2e_per_kg"])


def test_an_unknown_value_is_empty_and_named(monkeypatch):
    monkeypatch.setattr(content, "_carbon", lambda record: {"gwp_kgco2e_per_kg": None, "source": None})
    clear()
    try:
        item = content.old_constructions()[0]
        assert item["gwp_kgco2e_per_m2"] is None
        assert content.constructions()[item["id"]]["gwp_unknown_for"]
    finally:
        monkeypatch.undo()
        clear()


def test_values_of_licensed_epds_are_never_served(client, tmp_path, monkeypatch):
    """Even when someone has fetched the EPD on the server, which fills it in EPSM Data."""
    from epsm_data.sources.epd import save_resolved

    identifier = next(i for i in content.catalogue().unresolved_epds)
    monkeypatch.setenv("EPSM_DATA_EPD_DIR", str(tmp_path))
    save_resolved(identifier, {"A1A3": 123.456789})
    clear()
    try:
        assert identifier not in content.catalogue().unresolved_epds
        addresses = ["/api/constructions/", "/api/materials/"]
        addresses += [f"/api/catalogue/{name}" for name in LISTS]
        addresses += [
            f"/api/catalogue/archetypes/{item['id']}/{state}"
            for item in content.archetypes()
            for state in item["states"]
        ]
        for address in addresses:
            assert b"123.45" not in client.get(address).content, address
        withheld = [m for m in content.materials().values() if m["gwp_kgco2e_per_kg"] is None]
        assert [identifier in m["gwp_source"] for m in withheld] == [True]
    finally:
        monkeypatch.undo()
        clear()


def clear():
    for name in vars(content).values():
        if hasattr(name, "cache_clear"):
            name.cache_clear()


# ---------------------------------------------------------------- archetypes


def test_every_archetype_and_state_opens(client):
    found = get(client, "/api/catalogue/archetypes")
    assert len(found) == 28
    for item in found:
        for state in item["states"]:
            archetype = get(client, f"/api/catalogue/archetypes/{item['id']}/{state}")
            assert archetype["construction_set"]["constructions"]["WINDOW"]["window"]["u_value_w_m2k"] > 0
            assert archetype["operating_profile"]["values"]
            assert archetype["hvac"]["values"]["airflow"]["topology"] in archetype["hvac_options"]
            assert archetype["envelope_performance"]
            assert archetype["window_to_wall_ratio"]["default_wwr"] > 0
            by_volume = archetype["envelope_performance"]["infiltration_reference_basis"] == "tabula_reference_volume"
            assert not by_volume or archetype["reference_height_m"] > 0


def test_archetype_values_are_epsm_datas(client):
    built = content.catalogue().get("school_se03", state="standard")
    archetype = get(client, "/api/catalogue/archetypes/school_se03/standard")
    sent = {role: item["u_value_w_m2k"] for role, item in archetype["construction_set"]["constructions"].items()}
    assert sent == pytest.approx(dict(built.envelope_u_values))


def test_archetypes_by_type_and_year(client):
    assert [a["id"] for a in get(client, "/api/catalogue/archetypes?category=office&year=1972")] == ["office_se02"]
    assert [a["id"] for a in get(client, "/api/catalogue/archetypes?category=school&year=1900")] == ["school_se01"]
    assert [a["id"] for a in get(client, "/api/catalogue/archetypes?category=school&year=2030")] == ["school_se07"]
    assert get(client, "/api/catalogue/archetypes?category=castle", 422)["code"] == "INVALID_INPUT"


@pytest.mark.parametrize(
    "address",
    [
        "archetypes/none",
        "archetypes/mf_se04/default",
        "constructions/none",
        "materials/none",
        "windows/none",
        "construction-sets/none",
        "operating-profiles/none",
        "operating-profiles/none/schedules",
        "hvac/none",
        "reference/none/none",
    ],
)
def test_what_is_not_there_answers_404(client, address):
    assert get(client, f"/api/catalogue/{address}", 404)["code"] == "NOT_FOUND"


# ---------------------------------------------------------------- operation


def test_measured_operation_needs_the_era_where_it_depends_on_it(client):
    address = "/api/catalogue/operating-profiles/multi_family?standard=measured"
    assert "era" in get(client, address, 422)["message"]
    assert get(client, f"{address}&era=SE.03")["values"]


@pytest.mark.parametrize("use", ["multi_family", "single_family", "office", "school", "preschool"])
def test_schedules_cover_the_year(client, use):
    for year, hours in ((2025, 8760), (2028, 8784)):
        answer = get(client, f"/api/catalogue/operating-profiles/{use}/schedules?year={year}")
        assert answer["hours"] == hours
        assert {"occupancy", "equipment", "domestic_hot_water", "heating_setpoint"} <= set(answer["schedules"])
        for schedule in answer["schedules"].values():
            assert len(schedule["values"]) == hours


def test_measured_schedules_differ_from_sveby(client):
    address = "/api/catalogue/operating-profiles/school/schedules"
    sveby, measured = get(client, address), get(client, f"{address}?standard=measured")
    assert sveby["schedules"]["occupancy"]["values"] != measured["schedules"]["occupancy"]["values"]
    homes = "/api/catalogue/operating-profiles/multi_family/schedules?standard=measured"
    assert get(client, homes, 422)["code"] == "INVALID_INPUT"


def test_an_office_is_empty_on_closed_days(client):
    answer = get(client, "/api/catalogue/operating-profiles/office/schedules?year=2025")
    assert len(answer["active_days"]) == 225
    assert "2025-01-01" not in answer["active_days"]
    occupancy = answer["schedules"]["occupancy"]["values"]
    assert sum(occupancy[:24]) == 0
    assert sum(1 for day in range(365) if sum(occupancy[day * 24 : day * 24 + 24])) == 225


def test_answers_are_plain_json(client):
    text = client.get("/api/catalogue/archetypes/office_se04/standard").content.decode()
    json.loads(text, parse_constant=lambda value: pytest.fail(f"{value} is not JSON"))
