# SPDX-License-Identifier: MIT
"""Package studies: the renovation block is checked, and cases carry one row per package and stage."""

import pytest

from runs import renovation
from tests.test_runs import fake_engine, start  # noqa: F401
from tests.test_workspace_api import STUDY, new_project, signed_in

pytestmark = pytest.mark.django_db

PACKAGES = {
    "packages": [
        {"kind": "standard", "package_id": "envelope"},
        {"kind": "measures", "name": "Walls only", "measures": ["insulate_wall.stone_wool_200"]},
        {
            "kind": "staged",
            "name": "Walls now, heat pump later",
            "stages": [
                {
                    "year": 2027,
                    "package": {"kind": "measures", "name": "Walls", "measures": ["insulate_wall.stone_wool_200"]},
                },
                {"year": 2035, "package": {"kind": "standard", "package_id": "heat_pump"}},
            ],
        },
    ],
    "period_years": 50,
    "discount_rate": 0.03,
}


def package_study(client, block, **test):
    project = new_project(client)
    workflow = {**STUDY["workflow"], "renovation": block}
    body = {"recipeId": "compare", "document": {**STUDY, "workflow": workflow, "test": test}}
    study = client.post(f"/api/projects/{project['id']}/studies", body, content_type="application/json").json()
    return f"/api/projects/{project['id']}/studies/{study['id']}"


def test_a_package_run_gives_rows_per_package_and_stage(django_capture_on_commit_callbacks):
    client = signed_in()
    run = start(client, package_study(client, PACKAGES, cases=["ok", "fail"]), django_capture_on_commit_callbacks)
    assert run["kind"] == "packages"
    cases = client.get(f"/api/runs/{run['id']}/cases").json()
    rows = cases[0]["rows"]
    assert [(r["package"], r["stage"]) for r in rows] == [
        ("Baseline", 0),
        ("Envelope", 1),
        ("Walls only", 1),
        ("Walls now, heat pump later", 1),
        ("Walls now, heat pump later", 2),
    ]
    assert [r["package_id"] for r in rows] == [None, "envelope", None, None, "heat_pump"]
    assert all(set(r["coverage"]) == set(renovation.COVERAGE_KEYS) for r in rows)
    assert rows[1]["coverage"]["carbon_b4"] == "excluded"  # not given: stays a key
    assert rows[1]["carbon_c_kgco2e"] is None  # unknown, never 0
    assert rows[2]["measures"] == ["insulate_wall.stone_wool_200"]
    assert "rows" not in cases[1]  # the failed case has none

    response = client.get(f"/api/runs/{run['id']}/results.csv")
    lines = response.content.decode().splitlines()
    assert lines[0].startswith("case,weather,case_status,building,package,package_id,stage,stage_name,year,status")
    assert "coverage_replacement_cost" in lines[0]
    assert len(lines) == 1 + 5 + 1  # header, five rows, one line for the failed case
    assert lines[2].split(",")[4:7] == ["Envelope", "envelope", "1"]


def test_a_variant_run_says_so():
    client = signed_in()
    project = new_project(client)
    assert renovation.kind(STUDY) == "variants"
    assert renovation.check(STUDY) is None
    del project


@pytest.mark.parametrize(
    ("block", "message"),
    [
        ({"packages": []}, "at least one renovation package"),
        ({"packages": [{"kind": "standard", "package_id": "nope"}]}, "no package 'nope'"),
        ({"packages": [{"kind": "measures", "name": "X", "measures": ["no.such"]}]}, "no measure 'no.such'"),
        ({"packages": [{"kind": "measures", "name": "X", "measures": []}]}, "at least one measure"),
        (
            {
                "packages": [
                    {"kind": "standard", "package_id": "envelope"},
                    {"kind": "standard", "package_id": "envelope"},
                ]
            },
            "its own name",
        ),
        (
            {
                "packages": [
                    {
                        "kind": "staged",
                        "name": "S",
                        "stages": [
                            {"year": 2030, "package": {"kind": "standard", "package_id": "envelope"}},
                            {"year": 2030, "package": {"kind": "standard", "package_id": "heat_pump"}},
                        ],
                    }
                ]
            },
            "years must increase",
        ),
        ({"packages": [{"kind": "standard", "package_id": "envelope"}], "discount_rate": 0.5}, "discount rate"),
    ],
)
def test_bad_packages_are_refused_before_the_run_starts(block, message, django_capture_on_commit_callbacks):
    pytest.importorskip("epsm_data")
    client = signed_in()
    study = package_study(client, block)
    response = client.post(f"{study}/runs")
    assert response.status_code == 422
    assert message in response.json()["message"]
