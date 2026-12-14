# SPDX-License-Identifier: MIT
"""Install the pinned EPSM packages from GitHub in one pip call.

Usage: python install_epsm.py epsm-packages.json

Reads a GitHub token from /run/secrets/github_token when it exists, for the
packages whose repositories are private. The token is used only for this
install and never written into the image.
"""

import json
import subprocess
import sys
from pathlib import Path

SECRET = Path("/run/secrets/github_token")


def requirements(pins: dict[str, str], token: str) -> list[str]:
    auth = f"x-access-token:{token}@" if token else ""
    return [f"{name} @ git+https://{auth}github.com/SB-Chalmers/{name}@{rev}" for name, rev in pins.items()]


def main(path: str) -> int:
    pins = json.loads(Path(path).read_text())["packages"]
    token = SECRET.read_text().strip() if SECRET.exists() else ""
    command = [sys.executable, "-m", "pip", "install", "--no-cache-dir", *requirements(pins, token)]
    return subprocess.run(command, check=False).returncode


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
