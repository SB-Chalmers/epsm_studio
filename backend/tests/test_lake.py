# SPDX-License-Identifier: MIT
"""Real buildings on the map: a read-only search of the data lake, with the lake faked."""

import json
import sys

import psycopg
import pytest

from tests.test_workspace_api import signed_in
from workspace import api  # noqa: F401 (loads the routers, lake.api among them)

lake = sys.modules["lake.api"]

pytestmark = pytest.mark.django_db

URL = "postgres://reader:secret@lake.example:5432/lake"
BOX = {"west": 11.963, "south": 57.696, "east": 11.971, "north": 57.701}
RING = [[11.96, 57.69], [11.97, 57.69], [11.97, 57.7], [11.96, 57.69]]
HOLE = [[11.962, 57.691], [11.963, 57.691], [11.963, 57.692], [11.962, 57.691]]


class FakeLake:
    """Stands in for a psycopg connection: the publication status, then the buildings."""

    def __init__(self, rows=(), refresh_needed=False, error=None):
        self.rows, self.refresh_needed, self.error = list(rows), refresh_needed, error
        self.box = None

    def __call__(self, url, **options):
        assert url == URL
        assert "default_transaction_read_only=on" in options["options"]
        if self.error:
            raise self.error
        return self

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def execute(self, query, values=None):
        self.box = values
        return self

    def fetchone(self):
        return {"published_revision": 7, "refresh_needed": self.refresh_needed}

    def fetchall(self):
        return self.rows


def row(**changes):
    outline = json.dumps({"type": "Polygon", "coordinates": [RING, HOLE]})
    return {"id": "a", "year": 1965, "type": "multi_family", "outline": outline, "height": 9.04, "parts": 2, **changes}


@pytest.fixture
def connect(monkeypatch, settings):
    settings.STUDIO_LAKE_URL = URL

    def use(fake):
        monkeypatch.setattr(lake.psycopg, "connect", fake)
        return fake

    return use


def test_a_search_gives_each_building_its_plain_facts(connect):
    fake = connect(FakeLake([row(), row(id="b", year=None, height=None, parts=None, type="unknown")]))
    body = signed_in().get("/api/buildings", BOX).json()
    assert body["revision"] == 7
    assert body["buildings"][0] == {
        "id": "a",
        "footprint": RING[:-1],
        "holes": [HOLE[:-1]],
        "heightM": 9.0,
        "heightParts": 2,
        "year": 1965,
        "type": "multi_family",
    }
    assert body["buildings"][1]["heightM"] is None and body["buildings"][1]["year"] is None
    assert fake.box["west"] == BOX["west"] and fake.box["limit"] == lake.MAX_BUILDINGS + 1


def test_only_signed_in_people_can_search(client, connect):
    connect(FakeLake([row()]))
    assert client.get("/api/buildings", BOX).status_code == 401
    assert client.get("/api/buildings/source").status_code == 401


def test_a_server_without_a_lake_says_so(settings):
    settings.STUDIO_LAKE_URL = None
    client = signed_in()
    assert client.get("/api/buildings/source").json() == {"available": False}
    assert client.get("/api/buildings", BOX).status_code == 503


def test_large_areas_and_crowded_ones_are_refused(connect, monkeypatch):
    connect(FakeLake([row(), row(id="b")]))
    client = signed_in()
    assert client.get("/api/buildings", {**BOX, "east": 12.5}).json()["code"] == "AREA_TOO_LARGE"
    assert client.get("/api/buildings", {**BOX, "east": BOX["west"]}).json()["code"] == "INVALID_INPUT"
    assert client.get("/api/buildings", {**BOX, "north": "nan"}).status_code == 422
    monkeypatch.setattr(lake, "MAX_BUILDINGS", 1)
    assert client.get("/api/buildings", BOX).json()["code"] == "AREA_TOO_LARGE"


@pytest.mark.parametrize(
    ("fake", "words"),
    [
        (FakeLake(error=psycopg.OperationalError("connection to lake.example as reader failed")), "can't be reached"),
        (FakeLake(error=psycopg.errors.QueryCanceled("statement timeout")), "too long"),
        (FakeLake(refresh_needed=True), "being updated"),
    ],
)
def test_a_lake_that_does_not_answer_is_explained_without_its_address(connect, caplog, fake, words):
    connect(fake)
    response = signed_in().get("/api/buildings", BOX)
    assert response.status_code == 503
    assert words in response.json()["message"]
    assert "lake.example" not in response.content.decode() + caplog.text
