# SPDX-License-Identifier: MIT
import io

import pytest
from django.core.management.base import CommandError

from runs import queues, runner
from runs.models import Run
from tests.fake_engine import FakeEngine
from tests.test_workspace_api import STUDY, new_project, signed_in

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def fake_engine(settings, tmp_path):
    settings.STUDIO_RUN_ENGINE = "tests.fake_engine.FakeEngine"
    settings.STUDIO_RUN_QUEUE = "runs.queues.InlineQueue"
    settings.STUDIO_RUNS_DIR = str(tmp_path)
    runner.engine.cache_clear()
    queues.run_queue.cache_clear()
    FakeEngine.calls, FakeEngine.before_case = [], None
    yield
    runner.engine.cache_clear()
    queues.run_queue.cache_clear()


def new_study(client, **test):
    project = new_project(client)
    body = {"recipeId": "compare", "document": {**STUDY, "test": test}}
    study = client.post(f"/api/projects/{project['id']}/studies", body, content_type="application/json").json()
    return f"/api/projects/{project['id']}/studies/{study['id']}"


def start(client, study_url, capture):
    with capture(execute=True):
        response = client.post(f"{study_url}/runs")
    assert response.status_code == 201, response.content
    return client.get(f"/api/runs/{response.json()['id']}").json()


def test_a_run_completes_and_records_versions(django_capture_on_commit_callbacks):
    client = signed_in()
    run = start(client, new_study(client, cases=["ok", "ok"]), django_capture_on_commit_callbacks)
    assert run["status"] == "completed"
    assert run["cases"] == {"total": 2, "succeeded": 2, "failed": 0}
    assert run["versions"] == {"epsm_workflows": "test"}
    assert run["attempts"] == 1


def test_a_study_that_is_not_ready_fails_with_its_reason(django_capture_on_commit_callbacks):
    client = signed_in()
    run = start(
        client, new_study(client, not_ready="Choose weather for the study."), django_capture_on_commit_callbacks
    )
    assert run["status"] == "failed"
    assert run["reason"] == "Choose weather for the study."


def test_failed_cases_fail_the_run_and_retry_reruns_only_them(django_capture_on_commit_callbacks):
    client = signed_in()
    run = start(client, new_study(client, cases=["ok", "fail"]), django_capture_on_commit_callbacks)
    assert run["status"] == "failed" and run["reason"] == "1 of 2 cases failed."
    with django_capture_on_commit_callbacks(execute=True):
        retried = client.post(f"/api/runs/{run['id']}/retry").json()
    assert retried["status"] == "queued"
    run = client.get(f"/api/runs/{run['id']}").json()
    assert run["status"] == "completed" and run["attempts"] == 2
    assert [c[1:] for c in FakeEngine.calls] == [(0, False), (1, False), (1, True)]


def test_a_case_that_runs_too_long_fails_the_run(django_capture_on_commit_callbacks, settings):
    settings.STUDIO_CASE_TIMEOUT_SECONDS = 5
    client = signed_in()
    run = start(client, new_study(client, cases=["slow"]), django_capture_on_commit_callbacks)
    assert run["status"] == "failed"
    assert run["reason"] == "Case 1 took longer than 5 seconds and was stopped."


def test_too_many_cases_are_refused(django_capture_on_commit_callbacks, settings):
    settings.STUDIO_MAX_CASES_PER_RUN = 2
    client = signed_in()
    run = start(client, new_study(client, cases=["ok"] * 3), django_capture_on_commit_callbacks)
    assert run["status"] == "failed"
    assert (
        "at most 2 in one run" in run["reason"]
        and "ask your teacher" in run["reason"]
        and "vera-guide.md" in run["reason"]
    )
    assert FakeEngine.calls == []


def test_an_account_can_have_its_own_case_limit(django_capture_on_commit_callbacks, settings):
    from django.core.management import call_command

    from accounts.models import User

    settings.STUDIO_MAX_CASES_PER_RUN = 2
    client = signed_in()
    user = User.objects.get(id=client.session["_auth_user_id"])
    out = io.StringIO()
    call_command("run_limit", user.username, set=3, stdout=out)
    assert "3 cases per run" in out.getvalue() and "Default for every other account: 2" in out.getvalue()
    run = start(client, new_study(client, cases=["ok"] * 3), django_capture_on_commit_callbacks)
    assert run["status"] == "completed", run["reason"]
    call_command("run_limit", user.username, default=True, stdout=io.StringIO())
    user.refresh_from_db()
    assert user.max_cases_per_run is None and user.case_limit == 2
    with pytest.raises(CommandError, match="No account is called"):
        call_command("run_limit", "nobody@example.com", set=10)
    with pytest.raises(CommandError, match="Name the accounts"):
        call_command("run_limit", set=10)


def test_cancel_a_waiting_run_and_a_running_one(django_capture_on_commit_callbacks):
    client = signed_in()
    study = new_study(client, cases=["ok", "ok", "ok"])
    waiting = client.post(f"{study}/runs").json()  # on-commit callback not executed: still queued
    cancelled = client.post(f"/api/runs/{waiting['id']}/cancel").json()
    assert cancelled["status"] == "cancelled"
    assert client.post(f"/api/runs/{waiting['id']}/cancel").status_code == 409

    def cancel_after_first(index):
        if index == 0:
            Run.objects.filter(status="running").update(cancel_requested=True)

    FakeEngine.before_case = cancel_after_first
    run = start(client, study, django_capture_on_commit_callbacks)
    assert run["status"] == "cancelled"
    assert run["cases"]["succeeded"] == 1


def test_an_interrupted_run_carries_on_where_it_stopped(django_capture_on_commit_callbacks):
    client = signed_in()
    study = new_study(client, cases=["ok", "ok"])

    def die_on_second(index):
        if index == 1:
            raise KeyboardInterrupt("worker killed")

    FakeEngine.before_case = die_on_second
    with pytest.raises(KeyboardInterrupt):
        start(client, study, django_capture_on_commit_callbacks)
    run = Run.objects.get()
    assert run.status == "running"
    FakeEngine.before_case = None
    assert runner.execute(run.id) == "completed"
    run.refresh_from_db()
    assert run.attempts == 2 and run.cases_succeeded == 2
    assert [c[1] for c in FakeEngine.calls] == [0, 1, 1]


def test_active_runs_are_limited_per_person(settings):
    settings.STUDIO_MAX_ACTIVE_RUNS = 1
    alex, sam = signed_in(), signed_in("demo-sam")
    first = new_study(alex)
    assert alex.post(f"{first}/runs").status_code == 201
    refused = alex.post(f"{first}/runs")
    assert refused.status_code == 409 and refused.json()["code"] == "TOO_MANY_RUNS"
    assert sam.post(f"{new_study(sam)}/runs").status_code == 201


def test_runs_are_private(django_capture_on_commit_callbacks):
    alex, sam = signed_in(), signed_in("demo-sam")
    study = new_study(alex)
    run = start(alex, study, django_capture_on_commit_callbacks)
    assert sam.get(f"/api/runs/{run['id']}").status_code == 404
    assert sam.post(f"/api/runs/{run['id']}/retry").status_code == 404
    assert sam.get(f"{study}/runs").status_code == 404
    assert [r["id"] for r in alex.get(f"{study}/runs").json()] == [run["id"]]


def test_a_server_error_fails_the_run_with_a_plain_reason(django_capture_on_commit_callbacks):
    client = signed_in()

    def explode(index):
        raise RuntimeError("bug")

    FakeEngine.before_case = explode
    run = start(client, new_study(client), django_capture_on_commit_callbacks)
    assert run["status"] == "failed"
    assert "error on the server" in run["reason"]


def test_cases_and_csv_show_each_case_and_its_energy(django_capture_on_commit_callbacks):
    client = signed_in()
    run = start(client, new_study(client, cases=["ok", "fail"]), django_capture_on_commit_callbacks)
    cases = client.get(f"/api/runs/{run['id']}/cases").json()
    assert [c["status"] for c in cases] == ["succeeded", "failed"]
    assert cases[0]["annualDeliveredEnergyKwh"] == 1000.0
    assert cases[0]["values"] == {"space_heating_demand_kwh": 1200.0, "delivered_energy": 1000.0}
    assert cases[0]["missing"] == []
    assert cases[0]["deliveredByCarrierKwh"] == {"district_heating": 1000.0}
    assert cases[1]["annualDeliveredEnergyKwh"] is None and cases[1]["error"] == "Engine stopped: no heating system"
    response = client.get(f"/api/runs/{run['id']}/results.csv")
    assert response["Content-Type"].startswith("text/csv")
    rows = response.content.decode().splitlines()
    assert rows[0].startswith(
        "case,building,version,engine,weather,status,space_heating_demand_kwh,delivered_energy_kwh,"
        "energy_performance_kwh_m2,energy_class,boundary"
    )
    assert rows[1].startswith("1,b1,baseline,epsm_rc,smhi-2024,succeeded,1200.0,1000.0,98.5,D,")
    assert cases[0]["energyClass"]["letter"] == "D" and cases[1]["energyClass"] is None
    assert "Engine stopped" in rows[2]
    sam = signed_in("demo-sam")
    assert sam.get(f"/api/runs/{run['id']}/cases").status_code == 404
    assert sam.get(f"/api/runs/{run['id']}/results.csv").status_code == 404
    assert sam.get(f"/api/runs/{run['id']}/files.zip").status_code == 404


def test_csv_has_one_column_per_output_the_study_records(django_capture_on_commit_callbacks):
    client = signed_in()
    project = new_project(client)
    outputs = [
        {"name": "cooling_demand_kwh", "resolution": "annual", "unit": "kWh"},
        {"name": "space_heating_demand_kwh", "resolution": "hourly", "unit": "kWh"},
        {"name": "space_heating_demand_kwh", "resolution": "annual", "unit": "kWh"},
    ]
    document = {**STUDY, "workflow": {**STUDY["workflow"], "outputs": outputs}, "test": {"cases": ["ok"]}}
    body = {"recipeId": "compare", "document": document}
    study = client.post(f"/api/projects/{project['id']}/studies", body, content_type="application/json").json()
    run = start(client, f"/api/projects/{project['id']}/studies/{study['id']}", django_capture_on_commit_callbacks)
    rows = client.get(f"/api/runs/{run['id']}/results.csv").content.decode().splitlines()
    assert rows[0] == (
        "case,building,version,engine,weather,status,cooling_demand_kwh,space_heating_demand_kwh,"
        "energy_performance_kwh_m2,energy_class,boundary,complete,error"
    )
    assert rows[1].startswith("1,b1,baseline,epsm_rc,smhi-2024,succeeded,,1200.0,")


def test_files_zip_holds_only_the_case_bundles(django_capture_on_commit_callbacks, tmp_path):
    import io
    import zipfile

    client = signed_in()
    run = start(client, new_study(client, cases=["ok"]), django_capture_on_commit_callbacks)
    assert client.get(f"/api/runs/{run['id']}/files.zip").status_code == 404  # no files written yet
    bundle = tmp_path / run["id"] / "plan" / "artifacts" / "0" / "bundle"
    bundle.mkdir(parents=True)
    (bundle / "manifest.json").write_text("{}")
    (tmp_path / run["id"] / "secret.txt").write_text("not part of the results")
    response = client.get(f"/api/runs/{run['id']}/files.zip")
    assert response.status_code == 200
    names = zipfile.ZipFile(io.BytesIO(b"".join(response.streaming_content))).namelist()
    assert names == ["plan/artifacts/0/bundle/manifest.json"]


def test_weather_stand_in_replaces_every_weather_request(monkeypatch, settings, tmp_path):
    """Development and test stacks without SMHI access run with one EPW instead."""
    import sys
    import types

    from runs.engine import EpsmWorkflowsEngine, NotReady

    seen = {}

    class Spec:
        @staticmethod
        def from_dict(workflow):
            seen["weather"] = workflow["weather"]
            raise ValueError("stop here")

    monkeypatch.setitem(sys.modules, "epsm_workflows", types.SimpleNamespace(WorkflowSpec=Spec))
    settings.STUDIO_WEATHER_EPW = "/data/gbg.epw"
    request = {"kind": "amy_batch", "provider": "smhi", "years": [2024]}
    document = {"workflow": {"weather": [{"id": "smhi-2024", "request": request}]}}
    with pytest.raises(NotReady):
        EpsmWorkflowsEngine().prepare(document, tmp_path / "run", max_cases=200)
    assert seen["weather"] == [{"id": "smhi-2024", "request": {"kind": "epw", "path": "/data/gbg.epw"}}]
    assert document["workflow"]["weather"][0]["request"] == request


def test_smhi_weather_is_cached_in_the_writable_weather_cache(monkeypatch, settings, tmp_path):
    """smhi2epw's default cache (.smhi_cache in the working directory) isn't writable in the worker image."""
    import sys
    import types

    from runs.engine import EpsmWorkflowsEngine, NotReady

    seen = {}

    class Spec:
        @staticmethod
        def from_dict(workflow):
            seen["weather"] = workflow["weather"]
            raise ValueError("stop here")

    monkeypatch.setitem(sys.modules, "epsm_workflows", types.SimpleNamespace(WorkflowSpec=Spec))
    settings.STUDIO_WEATHER_EPW = None
    settings.STUDIO_WEATHER_CACHE = str(tmp_path / "weather-cache")
    request = {"kind": "amy_batch", "provider": "smhi", "years": [2024], "compiler_options": {"solar_source": "auto"}}
    own = {"kind": "epw", "path": "/data/own.epw"}
    document = {"workflow": {"weather": [{"id": "smhi-2024", "request": request}, {"id": "own", "request": own}]}}
    with pytest.raises(NotReady):
        EpsmWorkflowsEngine().prepare(document, tmp_path / "run", max_cases=200)
    options = {"solar_source": "auto", "cache_dir": str(tmp_path / "weather-cache")}
    assert seen["weather"] == [
        {"id": "smhi-2024", "request": {**request, "compiler_options": options}},
        {"id": "own", "request": own},
    ]
    assert "cache_dir" not in document["workflow"]["weather"][0]["request"]["compiler_options"]


def test_smhi2epw_accepts_the_weather_cache_option():
    """compile_amy_batch refuses unknown compiler options, so check the name against the installed smhi2epw."""
    batch = pytest.importorskip("smhi2epw.compiler")
    assert "cache_dir" in batch.EPWConfig.__dataclass_fields__


def test_a_finished_run_logs_an_event_with_its_run(django_capture_on_commit_callbacks, caplog):
    client = signed_in()
    with caplog.at_level("INFO", logger="runs.runner"):
        run = start(client, new_study(client, cases=["ok"]), django_capture_on_commit_callbacks)
    [record] = [r for r in caplog.records if getattr(r, "epsm_event", None) == "studio.run.ended"]
    assert record.epsm_context == {"run_id": run["id"]}
    assert record.epsm_details == {"status": "completed", "cases_total": 1, "cases_succeeded": 1}


def test_a_case_keeps_a_short_summary_of_what_it_changes():
    from runs.engine import parameter_summary

    construction_set = {"elements": {"EXTERNAL_WALL": {}}, "version_id": "c-1", "valid_from_year": None}
    assert parameter_summary(
        {
            "envelope.construction_set": construction_set,
            "hvac.airflow.envelope_infiltration_l_s_m2": 0.8,
            "unknown.list": [1, 2],
            "operation": {"occupancy_fraction": {"source": "Studio programme p-1", "values": [1.0] * 24}},
        }
    ) == {
        "operation": {"programme_id": "p-1"},
        "envelope.construction_set": {"version_id": "c-1"},
        "hvac.airflow.envelope_infiltration_l_s_m2": 0.8,
        "unknown.list": None,
    }


def test_a_long_run_takes_turns_with_waiting_runs(django_capture_on_commit_callbacks, settings, monkeypatch):
    settings.STUDIO_RUN_SLICE_SECONDS = 0
    monkeypatch.setattr(queues.InlineQueue, "others_waiting", lambda self: True)
    client = signed_in()
    run = start(client, new_study(client, cases=["ok", "ok", "ok"]), django_capture_on_commit_callbacks)
    # One case per turn: the run went back in the queue after each case and carried on.
    assert run["status"] == "completed"
    assert run["cases"] == {"total": 3, "succeeded": 3, "failed": 0}
    assert run["attempts"] == 3
    assert [index for _, index, _ in FakeEngine.calls] == [0, 1, 2]


def test_a_run_keeps_its_worker_when_nobody_is_waiting(django_capture_on_commit_callbacks, settings):
    settings.STUDIO_RUN_SLICE_SECONDS = 0
    client = signed_in()
    run = start(client, new_study(client, cases=["ok", "ok", "ok"]), django_capture_on_commit_callbacks)
    assert run["status"] == "completed" and run["attempts"] == 1


def test_cancelling_between_turns_keeps_finished_cases(django_capture_on_commit_callbacks, settings, monkeypatch):
    settings.STUDIO_RUN_SLICE_SECONDS = 0
    monkeypatch.setattr(queues.InlineQueue, "others_waiting", lambda self: True)
    client = signed_in()

    def cancel_after_first(index):
        if index == 0:
            Run.objects.update(cancel_requested=True)

    FakeEngine.before_case = cancel_after_first
    run = start(client, new_study(client, cases=["ok", "ok", "ok"]), django_capture_on_commit_callbacks)
    assert run["status"] == "cancelled"
    assert run["reason"] == "Cancelled before it carried on. Finished cases are kept."
    assert run["cases"]["succeeded"] == 1


def test_deleting_a_project_removes_its_run_files(django_capture_on_commit_callbacks, settings, tmp_path):
    from pathlib import Path

    client = signed_in()
    study_url = new_study(client, cases=["ok"])
    run = start(client, study_url, django_capture_on_commit_callbacks)
    directory = Path(settings.STUDIO_RUNS_DIR) / run["id"]
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "result.txt").write_text("kept until the run is deleted")
    project_url = study_url.split("/studies/")[0]
    with django_capture_on_commit_callbacks(execute=True):
        assert client.delete(project_url).status_code in (200, 204)
    assert not directory.exists()


def test_the_classroom_load_test_refuses_production(settings):
    from django.core.management import CommandError, call_command

    settings.STUDIO_ENV = "production"
    with pytest.raises(CommandError, match="staging, not production"):
        call_command("classroom_load", "--from-study", "x")


def test_the_classroom_load_test_cleans_up_only_its_accounts():
    from django.contrib.auth import get_user_model
    from django.core.management import call_command

    users = get_user_model().objects
    users.create(username="load-student-00")
    users.create(username="someone-else")
    call_command("classroom_load", "--from-study", "x", "--cleanup")
    assert list(users.values_list("username", flat=True)) == ["someone-else"]


def test_a_run_carries_the_site_municipality(django_capture_on_commit_callbacks):
    client = signed_in()
    project = new_project(client)
    patch = {"expectedRevision": project["revision"], "municipalityCode": "1480"}
    response = client.patch(f"/api/projects/{project['id']}", patch, content_type="application/json")
    assert response.status_code == 200 and response.json()["municipalityCode"] == "1480"
    body = {"recipeId": "compare", "document": {**STUDY, "test": {"cases": ["ok"]}}}
    study = client.post(f"/api/projects/{project['id']}/studies", body, content_type="application/json").json()
    run = start(client, f"/api/projects/{project['id']}/studies/{study['id']}", django_capture_on_commit_callbacks)
    document = Run.objects.get(id=run["id"]).document
    assert document["site"] == {"municipality_code": "1480"}
    assert document["workflow"] == STUDY["workflow"]


def test_rating_inputs_name_each_buildings_type_and_the_municipality(tmp_path):
    from runs.engine import read_rating_inputs, write_rating_inputs

    model = {"type": "multi_family", "construction_year": 1965, "heating": "district_heat"}
    document = {
        "site": {"municipality_code": "1480"},
        "workflow": {"subjects": [{"id": "b1", "source": {"kind": "drawn", "model": model}}, {"id": "b2"}]},
    }
    write_rating_inputs(document, tmp_path)
    assert read_rating_inputs(tmp_path) == {"b1": {"building_type": "multi_family", "municipality_code": "1480"}}
    assert read_rating_inputs(tmp_path / "missing") == {}


def test_energy_class_comes_from_epsm_or_says_why_not(monkeypatch):
    import sys
    import types

    from runs.engine import energy_class

    rating = {"building_type": "multi_family", "municipality_code": "1480"}
    assert "municipality" in energy_class({}, {**rating, "municipality_code": ""})["unavailable"]
    assert "municipality" in energy_class({}, None)["unavailable"]

    seen = {}

    class EnergyResult:
        def __init__(self, **fields):
            seen["fields"] = fields

        def energy_class(self, building_type, *, municipality_code):
            if building_type == "barn":
                raise ValueError("Unsupported energy class category: 'barn'")
            return {"letter": "C", "building_type": building_type, "municipality_code": municipality_code}

    monkeypatch.setitem(sys.modules, "epsm.results", types.SimpleNamespace(EnergyResult=EnergyResult))
    data = {
        "engine": "epsm_rc",
        "scalars": {"dhw_carrier_input_kwh": 1.0},
        "delivered_by_carrier": {"electricity": 2.0},
    }
    assert energy_class(data, rating) == {"letter": "C", "building_type": "multi_family", "municipality_code": "1480"}
    assert seen["fields"]["delivered_by_carrier"] == {"electricity": 2.0} and seen["fields"]["hourly"] == {}
    assert energy_class(data, {**rating, "building_type": "barn"}) == {
        "unavailable": "Unsupported energy class category: 'barn'"
    }

    class Older:
        def __init__(self, **fields):
            pass

    monkeypatch.setitem(sys.modules, "epsm.results", types.SimpleNamespace(EnergyResult=Older))
    assert "can't give the energy class yet" in energy_class(data, rating)["unavailable"]
