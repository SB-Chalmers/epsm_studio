# SPDX-License-Identifier: MIT
"""Studio has one version: the frontend and the backend release together."""

import json
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_frontend_and_backend_share_one_version():
    backend = tomllib.loads((ROOT / "backend/pyproject.toml").read_text())["project"]["version"]
    frontend = json.loads((ROOT / "frontend/package.json").read_text())["version"]
    lock = json.loads((ROOT / "frontend/package-lock.json").read_text())
    assert frontend == backend
    assert lock["version"] == lock["packages"][""]["version"] == backend
