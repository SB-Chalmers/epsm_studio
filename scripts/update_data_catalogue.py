# SPDX-License-Identifier: MIT
"""Copy EPSM Data's catalogue export for the worker's epsm_data pin into Studio.

It also writes ``epsm-data-u-values.json``: the nominal U-value of each
building part of each building type and state, from EPSM Data's own
``Archetype.envelope_u_values``, so the Material Database shows the values
EPSM Data computes instead of computing them again.

Usage:
    python scripts/update_data_catalogue.py           # write the file
    python scripts/update_data_catalogue.py --check   # fail if it is out of date

The Material Database tab reads ``frontend/src/data/epsm-data-catalogue.json``:
the versioned export EPSM Data writes with ``epsm-catalogue --export`` and
attaches to each release. Studio has no exporter of its own. Run this with
the packages in ``worker/epsm-packages.json`` installed, and again whenever the
epsm_data pin changes. Once the pinned revision is a release, the file is the
same as that release's ``catalogue-export`` asset.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "frontend" / "src" / "data" / "epsm-data-catalogue.json"
U_VALUES = ROOT / "frontend" / "src" / "data" / "epsm-data-u-values.json"
PINS = ROOT / "worker" / "epsm-packages.json"
# Fields that identify the export's content; the rest is the content itself.
IDENTITY = ("format", "format_version", "epsm_data_version", "source_revision", "content_sha256", "renovation_sha256", "reference_sha256")


def export(target: Path) -> dict:
    """Write EPSM Data's export for the pinned revision to ``target`` and return it."""
    revision = json.loads(PINS.read_text())["packages"]["epsm_data"]
    command = ["epsm-catalogue", "--export", str(target), "--revision", revision, "--overwrite"]
    subprocess.run(command, check=True, stdout=subprocess.DEVNULL)
    return json.loads(target.read_text())


def u_values(data: dict) -> dict:
    """Nominal U-values by building type, state and building part, in W/(m² K)."""
    from epsm_data import Catalogue

    catalogue = Catalogue.load()
    archetypes = {}
    for archetype_id in catalogue.ids():
        states = {}
        for state in data["catalogue"]["archetypes"][archetype_id]["states"]:
            values = catalogue.get(archetype_id, state=None if state == "default" else state).envelope_u_values
            states[state] = {role: round(value, 3) for role, value in sorted(values.items())}
        archetypes[archetype_id] = states
    return {
        "epsm_data_version": data["epsm_data_version"],
        "source_revision": data["source_revision"],
        "note": "Archetype.envelope_u_values: ground and basement parts are the material layers only, without the soil.",
        "archetypes": archetypes,
    }


def write_json(path: Path, value: dict) -> None:
    path.write_text(json.dumps(value, indent=1, ensure_ascii=False) + "\n")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="fail if the file is out of date")
    args = parser.parse_args(argv)
    if not args.check:
        data = export(TARGET)
        write_json(U_VALUES, u_values(data))
        print(f"wrote {TARGET.relative_to(ROOT)} (EPSM Data {data['epsm_data_version']}, {data['source_revision'][:8]})")
        return 0
    with tempfile.TemporaryDirectory() as folder:
        fresh = export(Path(folder) / "catalogue-export.json")
    saved = json.loads(TARGET.read_text())
    changed = [field for field in IDENTITY if saved.get(field) != fresh.get(field)]
    if not U_VALUES.exists() or json.loads(U_VALUES.read_text()) != u_values(fresh):
        changed.append(U_VALUES.name)
    if changed:
        print(
            f"{TARGET.relative_to(ROOT)} does not match the pinned epsm_data ({', '.join(changed)} differ). "
            "Run scripts/update_data_catalogue.py.",
            file=sys.stderr,
        )
        return 1
    print(f"{TARGET.relative_to(ROOT)} matches EPSM Data {fresh['epsm_data_version']} ({fresh['source_revision'][:8]})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
