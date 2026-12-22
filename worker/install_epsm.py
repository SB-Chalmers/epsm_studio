# SPDX-License-Identifier: MIT
"""Install the pinned EPSM packages from GitHub in one pip call.

Usage: python install_epsm.py epsm-packages.json [package ...]

Name packages to install only those, at the same pins (the backend image takes
epsm_data, epsm_core and smhi2epw). A package listed under "extras" is installed
with those extras, such as epsm_core[geometry] for hip roofs.

All EPSM repositories are public, so no token is needed.
"""

import json
import subprocess
import sys
from pathlib import Path


def requirements(pins: dict[str, str], extras: dict[str, list[str]] | None = None) -> list[str]:
    extras = extras or {}
    named = {name: f"{name}[{','.join(extras[name])}]" if extras.get(name) else name for name in pins}
    return [f"{named[name]} @ git+https://github.com/SB-Chalmers/{name}@{rev}" for name, rev in pins.items()]


def main(path: str, *only: str) -> int:
    document = json.loads(Path(path).read_text())
    pins, extras = document["packages"], document.get("extras", {})
    unknown = set(only) - set(pins)
    if unknown:
        sys.exit(f"Not pinned in {path}: {', '.join(sorted(unknown))}")
    if only:
        pins = {name: rev for name, rev in pins.items() if name in only}
    command = [sys.executable, "-m", "pip", "install", "--no-cache-dir", *requirements(pins, extras)]
    return subprocess.run(command, check=False).returncode


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
