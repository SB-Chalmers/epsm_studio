# SPDX-License-Identifier: MIT
"""Write the outputs Studio offers, from the EPSM packages the worker pins.

Usage:
    python scripts/export_output_catalogue.py           # write the file
    python scripts/export_output_catalogue.py --check   # fail if it is out of date

Studio cannot call Python, so the Outputs step reads
``frontend/src/study/output-catalogue.json``. This script builds it from Core's
release catalogue (``epsm_core.outputs.release_output_capabilities()``, with Core's
labels and descriptions) and records, for each engine, whether the output is
available and, if not, what it needs (``epsm_rc.output_capabilities()`` for
EPSM RC). Run it with the packages in ``worker/epsm-packages.json`` installed,
and again whenever those pins change.

``--check`` compares the engines that are installed, so CI can check the
EnergyPlus part without building epsm_rc.
"""

from __future__ import annotations

import argparse
import json
import sys
from importlib.metadata import version
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "frontend" / "src" / "study" / "output-catalogue.json"
FORMAT = "epsm-studio-output-catalogue/1"


def _availability(entry: dict) -> dict:
    found = {"available": bool(entry.get("available"))}
    if entry.get("reason"):
        found["reason"] = entry["reason"]
    return found


def _rows(catalogue: dict) -> dict[tuple[str, str], dict]:
    rows = {(entry["name"], entry["resolution"]): entry for entry in catalogue["outputs"]}
    for entry in catalogue.get("derived_outputs", []):
        for resolution in entry["resolutions"]:
            rows[(entry["name"], resolution)] = {**entry, "resolution": resolution}
    return rows


def engine_catalogues() -> dict[str, dict[tuple[str, str], dict]]:
    """Each installed engine's outputs, keyed by name and resolution."""
    from epsm_core.outputs import release_output_capabilities

    engines = {"energyplus": _rows(release_output_capabilities("energyplus"))}
    try:
        from epsm_rc import output_capabilities
    except ImportError:
        return engines
    rc = output_capabilities()
    # RC reports delivered energy through Core's delivery outputs, so it can give
    # Core's derived delivered energy whenever those are available.
    derived = release_output_capabilities("energyplus").get("derived_outputs", [])
    engines["epsm_rc"] = _rows({**rc, "derived_outputs": derived})
    return engines


def build(engines: dict[str, dict[tuple[str, str], dict]]) -> dict:
    """The catalogue Studio reads: Core's outputs, with each engine's availability."""
    core = engines["energyplus"]
    outputs = []
    for (name, resolution), entry in core.items():
        outputs.append(
            {
                "name": name,
                "resolution": resolution,
                "label": entry["label"],
                "description": entry["description"],
                "unit": entry["unit"],
                **({"derived": True} if "source" in entry else {}),
                "engines": {
                    engine: _availability(rows[(name, resolution)])
                    for engine, rows in engines.items()
                    if (name, resolution) in rows
                },
            }
        )
    packages = {"epsm_core": version("epsm_core")}
    if "epsm_rc" in engines:
        packages["epsm_rc"] = version("epsm_rc")
    return {
        "format": FORMAT,
        "comment": "Written by scripts/export_output_catalogue.py from the worker's EPSM pins. Do not edit by hand.",
        "packages": packages,
        "outputs": outputs,
    }


def _only(catalogue: dict, engines: set[str]) -> dict:
    """The catalogue reduced to the given engines, for --check."""
    reduced = json.loads(json.dumps(catalogue))
    reduced["packages"] = {k: v for k, v in reduced["packages"].items() if k != "epsm_rc" or "epsm_rc" in engines}
    for output in reduced["outputs"]:
        output["engines"] = {k: v for k, v in output["engines"].items() if k in engines}
    return reduced


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="fail if the file is out of date")
    args = parser.parse_args(argv)
    engines = engine_catalogues()
    fresh = build(engines)
    if not args.check:
        TARGET.write_text(json.dumps(fresh, indent=2, ensure_ascii=False) + "\n")
        print(f"wrote {TARGET.relative_to(ROOT)} ({len(fresh['outputs'])} outputs, engines: {', '.join(engines)})")
        return 0
    saved = json.loads(TARGET.read_text())
    if _only(saved, set(engines)) != fresh:
        print(
            f"{TARGET.relative_to(ROOT)} does not match the installed EPSM packages "
            "(compared engines: " + ", ".join(engines) + "). Run scripts/export_output_catalogue.py.",
            file=sys.stderr,
        )
        return 1
    print(f"{TARGET.relative_to(ROOT)} matches the installed packages (engines: {', '.join(engines)})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
