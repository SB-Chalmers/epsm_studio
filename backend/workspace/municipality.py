# SPDX-License-Identifier: MIT
"""Default a project's municipality from its location.

epsm_data finds the municipality whose boundary contains the point (SCB's CC0
boundaries, point-in-polygon). Studio only uses it as a default: the user can
always pick another one, and their choice is never replaced.
"""

import logging
from typing import Any

log = logging.getLogger(__name__)


def municipality_for_location(location: Any) -> str | None:
    """The four-digit code of the municipality at ``[lon, lat]``, or None.

    None when the point is outside Sweden, the location is unusable, or the
    installed epsm_data has no municipality boundaries yet.
    """
    try:
        lon, lat = float(location[0]), float(location[1])
    except (TypeError, ValueError, IndexError, KeyError):
        return None
    try:
        from epsm_data.municipalities import municipality_for_point
    except ImportError:
        return None
    try:
        found = municipality_for_point(lon, lat)
    except (FileNotFoundError, ValueError) as error:
        log.info("No municipality for the location: %s", error, extra={"epsm_event": "studio.municipality.unavailable"})
        return None
    return found.code if found else None
