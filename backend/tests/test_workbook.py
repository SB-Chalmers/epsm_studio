# SPDX-License-Identifier: MIT
"""Download Excel: the results table and one sheet per hourly result."""

import io
import json
from datetime import datetime

import numpy as np
import openpyxl
import pytest

from runs import workbook
from runs.models import Run, RunCase
from tests.test_runs import fake_engine, start  # noqa: F401 (the fixture)
from tests.test_workspace_api import STUDY, new_project, signed_in

pytestmark = pytest.mark.django_db

HOURS = 48


def save_bundle(folder, hourly, *, year=2024):
    """A bundle as epsm.io.save_evaluation_bundle writes it, as far as the workbook reads it."""
    (folder / "arrays").mkdir(parents=True)
    start_hour = np.datetime64(f"{year}-01-01T00", "h")
    np.save(folder / "arrays/time-axis.npy", (start_hour + np.arange(HOURS).astype("timedelta64[h]")).astype(str))
    references = {}
    for index, (name, values) in enumerate(hourly.items()):
        references[name] = {"path": f"arrays/hourly-{index:04d}.npy"}
        np.save(folder / references[name]["path"], np.asarray(values, dtype=float))
    manifest = {"arrays": {"hourly": references, "time_axis": {"path": "arrays/time-axis.npy"}}}
    (folder / "manifest.json").write_text(json.dumps(manifest))
    rows = ["header"] * 8 + [f"{year},1,1,{h % 24 + 1},60,flags,{-5 + h / 10},0" for h in range(HOURS)]
    (folder / "weather.epw").write_text("\n".join(rows))


def finished_run(client, capture, tmp_path, cases):
    """A finished run whose cases have the given building, version, engine and hourly results."""
    buildings = [{"id": "b1", "name": "Landala 01"}, {"id": "b2", "name": "Landala 02"}]
    project = new_project(client, buildings=buildings)
    outputs = [
        {"name": "space_heating_demand_kwh", "resolution": "hourly", "unit": "kWh"},
        {"name": "delivered_energy", "resolution": "annual", "unit": "kWh"},
    ]
    document = {**STUDY, "workflow": {**STUDY["workflow"], "outputs": outputs}, "test": {"cases": ["ok"] * len(cases)}}
    body = {"recipeId": "compare", "document": document}
    study = client.post(f"/api/projects/{project['id']}/studies", body, content_type="application/json").json()
    run = start(client, f"/api/projects/{project['id']}/studies/{study['id']}", capture)
    for index, (building, parameters, engine, hourly) in enumerate(cases):
        RunCase.objects.filter(run_id=run["id"], index=index).update(
            building_id=building,
            scenario_id="sample-000000" if parameters else "baseline",
            parameters=parameters,
            engine=engine,
        )
        if hourly:
            save_bundle(tmp_path / run["id"] / f"plan/artifacts/{index}/bundle", hourly)
    return run


def download(client, run):
    response = client.get(f"/api/runs/{run['id']}/results.xlsx")
    assert response.status_code == 200
    assert response["Content-Disposition"] == 'attachment; filename="landala-results.xlsx"'
    return openpyxl.load_workbook(io.BytesIO(b"".join(response.streaming_content)))


def test_each_hourly_result_has_a_sheet_with_hours_down_and_buildings_across(
    django_capture_on_commit_callbacks, tmp_path
):
    client = signed_in()
    first = {"space_heating_demand_kwh": np.arange(HOURS), "indoor_temperature_c": np.full(HOURS, 21)}
    second = {"space_heating_demand_kwh": np.arange(HOURS) * 2, "indoor_temperature_c": np.full(HOURS, 20)}
    cases = [("b1", {}, "epsm_rc", first), ("b2", {}, "epsm_rc", second)]
    book = download(client, finished_run(client, django_capture_on_commit_callbacks, tmp_path, cases))
    assert book.sheetnames == [
        "Results",
        "Heating demand (kWh)",
        "Indoor temperature (°C)",
        "Outdoor temperature (°C)",
        "About",
    ]
    heating = list(book["Heating demand (kWh)"].values)
    assert heating[0] == ("Hour", "Landala 01", "Landala 02")
    assert heating[1] == (datetime(2024, 1, 1, 0), 0, 0)
    assert heating[-1] == (datetime(2024, 1, 2, 23), 47, 94)
    assert len(heating) == HOURS + 1
    assert list(book["Outdoor temperature (°C)"].values)[11] == (datetime(2024, 1, 1, 10), -4)
    results = list(book["Results"].values)
    assert results[0][:4] == ("Building", "Version", "Engine", "Weather")
    assert "Delivered energy (kWh/year)" in results[0]
    assert results[1][:3] == ("Landala 01", "As it is", "EPSM RC")
    assert results[1][-1] == "Finished"


def test_versions_and_engines_get_their_own_columns(django_capture_on_commit_callbacks, tmp_path):
    client = signed_in()
    zones = {
        "Zone Mean Air Temperature::A": np.full(HOURS, 20),
        "Zone Mean Air Temperature::B": np.full(HOURS, 22),
        "space_heating_demand_kwh": np.ones(HOURS),
    }
    windows = {"facade.glazing.u_value_w_m2k": 0.9}
    rc = {"space_heating_demand_kwh": np.ones(HOURS)}
    cases = [("b1", {}, "epsm_rc", rc), ("b1", windows, "energyplus", zones), ("b2", {}, "epsm_rc", None)]
    book = download(client, finished_run(client, django_capture_on_commit_callbacks, tmp_path, cases))
    head = next(book["Heating demand (kWh)"].values)
    # The third case saved no files: it is in the results table, not in the hourly sheets.
    assert head == ("Hour", "Landala 01 · As it is · EPSM RC", "Landala 01 · Window U-value 0.9 W/(m²·K) · EnergyPlus")
    # Only EnergyPlus gave a temperature here: the average of its zones.
    assert list(book["Indoor temperature (°C)"].values)[1][1:] == (21,)


def test_the_workbook_is_private_and_works_without_hourly_values(django_capture_on_commit_callbacks, tmp_path):
    client = signed_in()
    cases = [("b1", {}, "epsm_rc", None)]
    run = finished_run(client, django_capture_on_commit_callbacks, tmp_path, cases)
    assert download(client, run).sheetnames == ["Results", "About"]
    assert signed_in("demo-sam").get(f"/api/runs/{run['id']}/results.xlsx").status_code == 404


def test_a_very_large_study_keeps_the_results_it_records(django_capture_on_commit_callbacks, tmp_path, monkeypatch):
    client = signed_in()
    hourly = {"cooling_demand_kwh": np.zeros(HOURS), "space_heating_demand_kwh": np.ones(HOURS)}
    cases = [("b1", {}, "epsm_rc", hourly), ("b2", {}, "epsm_rc", hourly)]
    monkeypatch.setattr(workbook, "MAX_COLUMNS", 2)
    book = download(client, finished_run(client, django_capture_on_commit_callbacks, tmp_path, cases))
    assert book.sheetnames == ["Results", "Heating demand (kWh)", "About"]
    text = " ".join(str(cell) for row in book["About"].values for cell in row if cell)
    assert "Cooling demand (kWh), Outdoor temperature (°C)" in text


def test_text_from_users_is_never_a_formula(django_capture_on_commit_callbacks, tmp_path):
    client = signed_in()
    run = finished_run(client, django_capture_on_commit_callbacks, tmp_path, [("=1+1", {}, "epsm_rc", None)])
    cell = download(client, run)["Results"]["A2"]
    assert (cell.value, cell.data_type) == ("=1+1", "s")


def test_sheet_names_fit_excel():
    sheets = [result.sheet for result in workbook.HOURLY.values()]
    assert len(set(sheets)) == len(sheets)
    assert all(len(sheet) <= 31 and not set(sheet) & set("[]:*?/\\") for sheet in sheets)


def test_a_package_study_gets_its_results_table(django_capture_on_commit_callbacks):
    from tests.test_package_runs import PACKAGES, package_study

    client = signed_in()
    run = start(client, package_study(client, PACKAGES), django_capture_on_commit_callbacks)
    assert Run.objects.get(id=run["id"]).cases.first().rows
    response = client.get(f"/api/runs/{run['id']}/results.xlsx")
    book = openpyxl.load_workbook(io.BytesIO(b"".join(response.streaming_content)))
    assert book.sheetnames == ["Results", "About"]
    rows = list(book["Results"].values)
    assert rows[0][:3] == ("Building", "Package", "Stage") and rows[1][1] == "Baseline"
