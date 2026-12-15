# SPDX-License-Identifier: MIT
"""Copy the list of Swedish municipalities into Studio, from the installed EPSM packages.

Usage:
    python scripts/update_municipalities.py           # write the file
    python scripts/update_municipalities.py --check   # fail if it is out of date

The project page lets a student name the site's municipality, which Boverket's
energy class needs for its geographic factor Fgeo. Names come from epsm_db
(SCB's municipality boundaries) and the codes are those with an Fgeo in
epsm_data (BFS 2026:9), so every choice can be classed. Run this with the
packages in ``worker/epsm-packages.json`` installed, and again after a pin change.
"""

from __future__ import annotations

import argparse
import json
import sys
from importlib.resources import files
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "frontend" / "src" / "data" / "municipalities.json"


def build() -> dict:
    from epsm_data.profiles import load_standard_record

    names = json.loads(files("epsm_db").joinpath("municipality_names.json").read_text())
    fgeo = load_standard_record("fgeo_bfs_2026_9")["fgeo_by_municipality"]
    missing = sorted(set(fgeo) - set(names["municipalities"]))
    if missing:
        raise SystemExit(f"epsm_db has no name for municipality codes {', '.join(missing)}")
    return {
        "source": f"Names: epsm_db ({names['source']}, {names['reference_release']}). Codes: Fgeo in BFS 2026:9.",
        "municipalities": [
            {"code": code, "name": names["municipalities"][code]}
            for code in sorted(fgeo, key=lambda code: names["municipalities"][code])
        ],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="fail if the committed file is out of date")
    args = parser.parse_args(argv)
    text = json.dumps(build(), ensure_ascii=False, indent=1) + "\n"
    if args.check:
        if not TARGET.exists() or TARGET.read_text() != text:
            print(f"{TARGET.relative_to(ROOT)} is out of date: run scripts/update_municipalities.py", file=sys.stderr)
            return 1
        return 0
    TARGET.write_text(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
