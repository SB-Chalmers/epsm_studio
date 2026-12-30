# SPDX-License-Identifier: MIT
"""Find real buildings on the map: a live, read-only search of the EPSM data lake.

``STUDIO_LAKE_URL`` names the lake (epsm_db) with an account that can only read.
Studio takes a few plain facts per building, the outline, height, construction
year and building use, and nothing about owners, addresses or energy
certificates. What a student picks is copied into the project, so projects and
studies keep working when the lake is off.

The query reads epsm_db's published ``gis`` views directly: the web image has no
need for the package's data-frame and file tools.
"""

from __future__ import annotations

import json
import logging
import math

import psycopg
from django.conf import settings
from django.http import HttpRequest
from ninja import Router
from psycopg.rows import dict_row

from workspace.api import StudioHttpError

router = Router(tags=["buildings"])
logger = logging.getLogger(__name__)

MAX_AREA_KM2 = 4.0
MAX_BUILDINGS = 1500
CONNECT_SECONDS = 5
QUERY_SECONDS = 15

# A building's wall height is the area-weighted mean over its measured parts, and
# a part's is the eave of a pitched roof or else its representative height: the
# choice epsm_db.height_checks.body_height and EPSM's records make.
QUERY = """
WITH box AS (SELECT ST_Transform(ST_MakeEnvelope(%(west)s, %(south)s, %(east)s, %(north)s, 4326), 3006) AS geom),
found AS (
  SELECT f.fid, f.building_id, f.construction_year, f.building_type, b.geom
  FROM box JOIN gis.model_buildings b ON b.geom && box.geom AND ST_Intersects(b.geom, box.geom)
  JOIN gis.model_facts f ON f.fid = b.building_id
  WHERE b.geometry_valid
  ORDER BY f.fid LIMIT %(limit)s
)
SELECT found.building_id AS id, found.construction_year AS year, found.building_type AS type,
  ST_AsGeoJSON(ST_Transform(outline.geom, 4326), 7) AS outline,
  heights.height, heights.parts
FROM found
CROSS JOIN LATERAL (
  SELECT part.geom FROM ST_Dump(found.geom) part ORDER BY ST_Area(part.geom) DESC LIMIT 1
) outline
LEFT JOIN LATERAL (
  SELECT sum(ST_Area(c.geom) * measured.height) / nullif(sum(ST_Area(c.geom)), 0) AS height, count(*) AS parts
  FROM gis.model_components c JOIN gis.component_heights h ON h.fid = c.component_id
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN h.roof_form = 'pitched_ridge' AND h.eave_height_m >= 2
        AND (h.ridge_height_m IS NULL OR h.ridge_height_m - h.eave_height_m >= 0.1) THEN h.eave_height_m
      ELSE h.representative_height_m END AS height
  ) measured
  WHERE c.building_id = found.fid AND h.height_status = 'determined' AND measured.height > 0
) heights ON true
ORDER BY found.fid
"""


def area_km2(west: float, south: float, east: float, north: float) -> float:
    """The box's area, near enough to limit a search."""
    width = (east - west) * 111.32 * math.cos(math.radians((south + north) / 2))
    return width * (north - south) * 110.57


def building_out(row: dict) -> dict:
    outer, *holes = (ring[:-1] for ring in json.loads(row["outline"])["coordinates"])
    return {
        "id": str(row["id"]),
        "footprint": outer,
        "holes": holes,
        "heightM": None if row["height"] is None else round(float(row["height"]), 1),
        "heightParts": row["parts"] or 0,
        "year": row["year"],
        "type": row["type"],
    }


@router.get("/source")
def building_source(request: HttpRequest):
    """Whether this server is connected to the data lake at all."""
    return {"available": bool(settings.STUDIO_LAKE_URL)}


@router.get("")
def find_buildings(request: HttpRequest, west: float, south: float, east: float, north: float):
    """The buildings that touch a box given in longitude and latitude."""
    if not settings.STUDIO_LAKE_URL:
        raise StudioHttpError(503, "UNAVAILABLE", "This Studio server isn't connected to the building data.")
    if not (-180 <= west < east <= 180 and -90 < south < north < 90):
        raise StudioHttpError(422, "INVALID_INPUT", "Draw the area again: its corners don't make a box.")
    if area_km2(west, south, east, north) > MAX_AREA_KM2:
        raise StudioHttpError(
            422, "AREA_TOO_LARGE", f"This area is too large. Draw one smaller than about {MAX_AREA_KM2:.0f} km²."
        )
    box = {"west": west, "south": south, "east": east, "north": north, "limit": MAX_BUILDINGS + 1}
    try:
        with psycopg.connect(
            settings.STUDIO_LAKE_URL,
            connect_timeout=CONNECT_SECONDS,
            options=f"-c default_transaction_read_only=on -c statement_timeout={QUERY_SECONDS * 1000}",
            row_factory=dict_row,
        ) as connection:
            status = connection.execute(
                "SELECT published_revision, refresh_needed FROM gis.publication_status"
            ).fetchone()
            ready = status and status["published_revision"] is not None and not status["refresh_needed"]
            rows = connection.execute(QUERY, box).fetchall() if ready else []
    except psycopg.errors.QueryCanceled as error:
        message = "The building data took too long to answer. Draw a smaller area, or try again."
        raise StudioHttpError(503, "UNAVAILABLE", message) from error
    except psycopg.Error as error:
        # The error can name the lake's address or account, so only its kind is logged.
        logger.warning("The data lake did not answer: %s", type(error).__name__)
        message = "The building data can't be reached right now. Try again later, or draw your own building."
        raise StudioHttpError(503, "UNAVAILABLE", message) from None
    if not ready:
        message = "The building data is being updated. Try again later, or draw your own building."
        raise StudioHttpError(503, "UNAVAILABLE", message)
    if len(rows) > MAX_BUILDINGS:
        raise StudioHttpError(
            422, "AREA_TOO_LARGE", f"There are more than {MAX_BUILDINGS} buildings here. Draw a smaller area."
        )
    return {"revision": status["published_revision"], "buildings": [building_out(row) for row in rows]}
