# SPDX-License-Identifier: MIT
import pytest
from django.test import Client

STUDY = {
    "format": "epsm-study-spec/1",
    "metadata": {"name": "Wall study"},
    "protocol": {"question": "Which wall uses the least energy?"},
    "workflow": {"format": "epsm-workflow/1", "template": "comparative", "baseline": True},
    "reporting": {},
}
pytestmark = pytest.mark.django_db


def signed_in(account="demo-alex") -> Client:
    client = Client(enforce_csrf_checks=True)
    token = client.get("/api/csrf").json()["csrfToken"]
    client.defaults["HTTP_X_CSRFTOKEN"] = token
    assert client.post("/api/dev/sign-in", {"accountId": account}, content_type="application/json").status_code == 200
    client.defaults["HTTP_X_CSRFTOKEN"] = client.cookies["csrftoken"].value
    return client


def new_project(client, **extra):
    body = {"name": "Landala", "route": "custom", "siteType": "hypothetical", **extra}
    response = client.post("/api/projects", body, content_type="application/json")
    assert response.status_code == 201, response.content
    return response.json()


def test_session_and_sign_out():
    client = signed_in()
    assert client.get("/api/session").json()["name"] == "Alex Lind"
    assert client.get("/api/session").json()["initials"] == "AL"
    client.post("/api/session/sign-out")
    assert client.get("/api/session").json() is None
    assert client.get("/api/projects").json()["code"] == "AUTH_REQUIRED"


def test_writes_need_the_csrf_token():
    client = signed_in()
    del client.defaults["HTTP_X_CSRFTOKEN"]
    response = client.post(
        "/api/projects", {"name": "x", "route": "custom", "siteType": "hypothetical"}, content_type="application/json"
    )
    assert response.status_code == 403


def test_projects_are_private_to_their_owner():
    alex, sam = signed_in(), signed_in("demo-sam")
    project = new_project(alex, location=[12.0, 57.7])
    assert project["location"] == [12.0, 57.7]
    assert [p["id"] for p in alex.get("/api/projects").json()] == [project["id"]]
    assert sam.get("/api/projects").json() == []
    url = f"/api/projects/{project['id']}"
    assert sam.get(url).status_code == 404
    assert sam.patch(url, {"expectedRevision": 1, "name": "stolen"}, content_type="application/json").status_code == 404
    assert sam.delete(url).status_code == 404
    assert alex.get(url).json()["name"] == "Landala"


def test_revisions_stop_a_stale_save():
    client = signed_in()
    project = new_project(client)
    url = f"/api/projects/{project['id']}"
    saved = client.patch(
        url, {"expectedRevision": 1, "name": "First edit", "buildings": [{"id": "b1"}]}, content_type="application/json"
    ).json()
    assert saved["revision"] == 2 and saved["buildings"] == [{"id": "b1"}]
    stale = client.patch(url, {"expectedRevision": 1, "name": "Second"}, content_type="application/json")
    assert stale.status_code == 409 and stale.json()["code"] == "REVISION_CONFLICT"
    blank = client.patch(url, {"expectedRevision": 2, "name": " "}, content_type="application/json")
    assert blank.status_code == 422


def test_new_projects_start_in_the_gothenburg_sample_area():
    assert new_project(signed_in())["location"] == [11.9665, 57.6983]


def test_studies_are_saved_listed_and_private():
    alex, sam = signed_in(), signed_in("demo-sam")
    project = new_project(alex)
    base = f"/api/projects/{project['id']}/studies"
    study = alex.post(base, {"recipeId": "compare", "document": STUDY}, content_type="application/json").json()
    changed = {**STUDY, "metadata": {"name": "Window study"}}
    saved = alex.put(f"{base}/{study['id']}", {"document": changed}, content_type="application/json").json()
    assert saved["document"]["metadata"]["name"] == "Window study"
    assert [s["id"] for s in alex.get(base).json()] == [study["id"]]
    assert sam.get(base).status_code == 404
    assert sam.get(f"{base}/{study['id']}").status_code == 404
    assert alex.delete(f"{base}/{study['id']}").status_code == 204
    assert alex.get(base).json() == []


@pytest.mark.parametrize(
    "document,reason",
    [
        ({**STUDY, "format": "other"}, "epsm-study-spec/1"),
        ({**STUDY, "metadata": {}}, "needs a name"),
        ({**STUDY, "workflow": {"format": "epsm-workflow/1", "template": "grid"}}, "template"),
    ],
)
def test_studies_the_packages_cant_read_are_refused(document, reason):
    client = signed_in()
    project = new_project(client)
    response = client.post(
        f"/api/projects/{project['id']}/studies",
        {"recipeId": "compare", "document": document},
        content_type="application/json",
    )
    assert response.status_code == 422
    assert reason in response.json()["message"]


def test_settings_are_per_account():
    alex, sam = signed_in(), signed_in("demo-sam")
    assert alex.patch("/api/settings", {"density": "compact"}, content_type="application/json").json() == {
        "density": "compact",
        "reducedMotion": False,
    }
    assert sam.get("/api/settings").json()["density"] == "comfortable"


def test_unknown_demo_account_is_refused():
    client = Client()
    response = client.post("/api/dev/sign-in", {"accountId": "nobody"}, content_type="application/json")
    assert response.status_code == 422


def test_a_project_names_its_municipality_by_code(monkeypatch):
    from workspace import municipality

    monkeypatch.setattr(municipality, "municipality_for_location", lambda location: None)
    client = signed_in()
    assert new_project(client)["municipalityCode"] == ""
    project = new_project(client, municipalityCode="0180")
    assert project["municipalityCode"] == "0180"
    url = f"/api/projects/{project['id']}"
    bad = client.patch(url, {"expectedRevision": project["revision"], "municipalityCode": "Göteborg"},
                       content_type="application/json")  # fmt: skip
    assert bad.status_code == 422 and "municipality" in bad.json()["message"]


@pytest.fixture
def lookup(monkeypatch):
    """Stand-in for epsm_data's municipality boundaries: west of 12°E is Göteborg."""
    from workspace import municipality

    def fake(location):
        return "1480" if location[0] < 12 else None

    monkeypatch.setattr(municipality, "municipality_for_location", fake)


def test_the_municipality_defaults_from_the_location(lookup):
    client = signed_in()
    project = new_project(client, location=[11.97, 57.70])
    assert (project["municipalityCode"], project["municipalitySource"]) == ("1480", "location")
    url = f"/api/projects/{project['id']}"
    moved = client.patch(url, {"expectedRevision": project["revision"], "location": [13.0, 55.6]},
                         content_type="application/json").json()  # fmt: skip
    assert (moved["municipalityCode"], moved["municipalitySource"]) == ("", "")


def test_the_users_choice_is_never_replaced(lookup):
    client = signed_in()
    project = new_project(client, location=[11.97, 57.70])
    url = f"/api/projects/{project['id']}"
    chosen = client.patch(url, {"expectedRevision": project["revision"], "municipalityCode": "1481"},
                          content_type="application/json").json()  # fmt: skip
    assert (chosen["municipalityCode"], chosen["municipalitySource"]) == ("1481", "user")
    moved = client.patch(url, {"expectedRevision": chosen["revision"], "location": [11.5, 57.7]},
                         content_type="application/json").json()  # fmt: skip
    assert moved["municipalityCode"] == "1481"
    given = new_project(client, location=[11.97, 57.70], municipalityCode="0180")
    assert (given["municipalityCode"], given["municipalitySource"]) == ("0180", "user")


def test_no_boundaries_means_no_default(monkeypatch):
    from workspace import municipality

    monkeypatch.setattr(municipality, "municipality_for_location", lambda location: None)
    project = new_project(signed_in(), location=[11.97, 57.70])
    assert (project["municipalityCode"], project["municipalitySource"]) == ("", "")


def test_lookup_ignores_unusable_locations():
    from workspace.municipality import municipality_for_location

    assert municipality_for_location(None) is None
    assert municipality_for_location(["x", 1]) is None
