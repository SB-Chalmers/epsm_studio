# SPDX-License-Identifier: MIT
import pytest
from django.db import DatabaseError


@pytest.mark.django_db
def test_ready_when_migrated(client):
    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.get("/api/ready").json() == {"status": "ready"}


@pytest.mark.django_db
def test_not_ready_with_pending_migrations(client, monkeypatch):
    from django.db.migrations.executor import MigrationExecutor

    monkeypatch.setattr(MigrationExecutor, "migration_plan", lambda self, targets: [("accounts", "0002")])
    response = client.get("/api/ready")
    assert response.status_code == 503
    assert "not applied" in response.json()["reason"]


def test_not_ready_without_database(client, monkeypatch):
    from django.db.migrations import executor

    def broken(*args, **kwargs):
        raise DatabaseError("down")

    monkeypatch.setattr(executor.MigrationExecutor, "__init__", broken)
    assert client.get("/api/ready").status_code == 503


def test_health_only_answers_get(client):
    assert client.post("/api/health").status_code == 405
