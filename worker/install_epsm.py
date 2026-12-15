# SPDX-License-Identifier: MIT
"""Install the pinned EPSM packages from GitHub in one pip call.

Usage: python install_epsm.py epsm-packages.json [package ...]

Name packages to install only those, at the same pins (the backend image takes
epsm_data alone).

All EPSM repositories are public, so no token is needed.
"""

import json
import subprocess
import sys
from pathlib import Path


def requirements(pins: dict[str, str]) -> list[str]:
    return [f"{name} @ git+https://github.com/SB-Chalmers/{name}@{rev}" for name, rev in pins.items()]


def main(path: str, *only: str) -> int:
    pins = json.loads(Path(path).read_text())["packages"]
    unknown = set(only) - set(pins)
    if unknown:
        sys.exit(f"Not pinned in {path}: {', '.join(sorted(unknown))}")
    if only:
        pins = {name: rev for name, rev in pins.items() if name in only}
    command = [sys.executable, "-m", "pip", "install", "--no-cache-dir", *requirements(pins)]
    return subprocess.run(command, check=False).returncode


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
