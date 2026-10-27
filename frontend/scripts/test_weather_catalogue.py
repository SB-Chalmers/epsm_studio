#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Offline checks for weather catalogue provenance and availability semantics."""
from datetime import datetime, timezone
import gzip
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("weather_catalogue", Path(__file__).with_name("build-weather-catalogue.py"))
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


def milliseconds(value):
    return int(datetime.fromisoformat(value).replace(tzinfo=timezone.utc).timestamp() * 1000)


class WeatherCatalogue(unittest.TestCase):
    def test_candidate_years_are_closed_spans_and_do_not_include_partial_years(self):
        self.assertEqual(builder.candidate_years(milliseconds("1997-06-01"), milliseconds("2001-10-22"), current_year=2001), [1999, 2000])
        self.assertEqual(builder.candidate_years(milliseconds("2023-01-01"), milliseconds("2025-12-31T23:59:59"), current_year=2026), [2023, 2024, 2025])
        self.assertEqual(builder.candidate_years(milliseconds("2026-01-01"), milliseconds("2026-10-22"), current_year=2026), [])

    def test_kml_uses_published_archive_urls_and_distinguishes_nominal_from_record_periods(self):
        raw = b'''<kml xmlns="http://earth.google.com/kml/2.1"><Document><Placemark><name>Metadata marker</name></Placemark><Placemark><name>Example station</name><description><![CDATA[Period of Record=2015-2025 URL https://climate.onebuilding.org/WMO_Region_6_Europe/SWE_Sweden/SWE_Example.123456_TMYx.2011-2025.zip]]></description><Point><coordinates>12.2,57.8,20</coordinates></Point></Placemark></Document></kml>'''
        rows, markers = builder.parse_onebuilding_kml(raw, "https://climate.onebuilding.org/example.kml")
        self.assertEqual(markers, 1)
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(row["latitude"], 57.8)
        self.assertEqual(row["longitude"], 12.2)
        self.assertEqual(row["records"][0]["kind"], "tmy")
        self.assertEqual(row["records"][0]["sourcePeriod"], [2011, 2025])
        self.assertEqual(row["records"][0]["recordPeriod"], [2015, 2025])
        self.assertTrue(row["records"][0]["url"].endswith(".zip"))
        self.assertEqual(len(builder.merge_onebuilding(rows + rows)[0]["records"]), 1)

    def test_source_coordinate_changes_are_retained_per_dataset(self):
        base = {"id": "onebuilding:example", "provider": "onebuilding", "name": "Example", "country": "SWE",
                "latitude": 57, "longitude": 12, "elevationM": 20}
        old = {**base, "records": [{"id": "older", "url": "old.zip", "sourcePeriod": [2004, 2018], "latitude": 57, "longitude": 12, "elevationM": 20}]}
        new = {**base, "records": [{"id": "newer", "url": "new.zip", "sourcePeriod": [2011, 2025], "latitude": 57.1, "longitude": 12.1, "elevationM": 21}]}
        station = builder.merge_onebuilding([old, new])[0]
        self.assertEqual(station["latitude"], 57.1)
        self.assertEqual(station["coordinateRecordId"], "newer")
        self.assertEqual(station["records"][1]["latitude"], 57)
        self.assertIn("different source coordinates", station["coordinateQualification"])

    def test_legacy_source_bytes_are_corrected_without_mangling_valid_utf8(self):
        text, corrections = builder.decode_kml("Göteborg ".encode("utf-8") + b"Potos\xed")
        self.assertEqual(text, "Göteborg Potosí")
        self.assertEqual(corrections, 1)

    def test_snapshot_has_world_tmyx_scope_and_all_hourly_temperature_stations(self):
        path = ROOT / "public/weather-catalogue/catalogue.json.gz"
        self.assertLess(path.stat().st_size, 3_000_000)
        self.assertFalse(path.with_suffix("").exists())
        document = json.loads(gzip.decompress(path.read_bytes()))
        self.assertEqual(document["format"], "epsm-studio-weather-catalogue/1")
        self.assertTrue(document["provenance"]["metadataOnly"])
        self.assertFalse(document["provenance"]["weatherFilesDownloaded"])
        self.assertFalse(document["provenance"]["epwGenerated"])
        self.assertFalse(document["provenance"]["executionOccurred"])
        stations = document["stations"]
        self.assertEqual(len(stations), len({row["id"] for row in stations}))
        by_provider = {provider: [row for row in stations if row["provider"] == provider] for provider in ("onebuilding", "smhi")}
        self.assertGreater(len(by_provider["onebuilding"]), 15000)
        self.assertGreater(len(by_provider["smhi"]), 900)
        for source in document["sources"]:
            self.assertEqual(source["stationCount"], len(by_provider[source["id"]]))
            self.assertEqual(source["recordCount"], sum(len(row["records"]) for row in by_provider[source["id"]]))
            self.assertEqual(source["status"], "snapshot")
            self.assertTrue(source["qualification"])
        onebuilding = next(source for source in document["sources"] if source["id"] == "onebuilding")
        self.assertIn("outside this snapshot", onebuilding["scope"])
        self.assertGreaterEqual(onebuilding["feedCount"], 9)
        for row in stations:
            self.assertTrue(-90 <= row["latitude"] <= 90)
            self.assertTrue(-180 <= row["longitude"] <= 180)
            self.assertTrue(row["sourceUrl"].startswith("https://"))
            if row["provider"] == "smhi":
                self.assertEqual(row["records"], [])
                self.assertIn("not verified EPW availability", row["qualification"])
                self.assertEqual(row["observationParameter"]["id"], 1)
                self.assertTrue(all(1999 <= year < int(document["retrievedAt"][:4]) for year in row["candidateYears"]))
            else:
                self.assertGreater(len(row["records"]), 0)
                for record in row["records"]:
                    self.assertEqual(record["kind"], "tmy")
                    self.assertEqual(record["dataset"], "TMYx")
                    self.assertEqual(record["format"], "zip")
                    self.assertTrue(record["url"].startswith("https://climate.onebuilding.org/"))
                    self.assertTrue(record["url"].endswith(".zip"))
                    self.assertNotIn("year", record)

    def test_offline_basemap_is_unchanged_public_domain_crs84_source(self):
        for name, max_size in (("land", 300_000), ("countries", 1_000_000)):
            path = ROOT / f"public/weather-catalogue/{name}.geojson"
            data = path.read_bytes()
            receipt = json.loads(path.with_name(f"{name}.provenance.json").read_text())
            self.assertEqual(hashlib.sha256(data).hexdigest(), receipt["sha256"])
            self.assertLess(len(data), max_size)
            self.assertEqual(receipt["license"]["name"], "Public domain")
            self.assertTrue(receipt["sourceUrl"].startswith("https://raw.githubusercontent.com/nvkelso/natural-earth-vector/"))
            geojson = json.loads(data)
            self.assertEqual(geojson["type"], "FeatureCollection")
            self.assertEqual(geojson["crs"]["properties"]["name"], "urn:ogc:def:crs:OGC:1.3:CRS84")
            if name == "countries":
                sweden = next(feature for feature in geojson["features"] if feature["properties"].get("ISO_A3") == "SWE")
                self.assertEqual(sweden["properties"]["ADMIN"], "Sweden")


if __name__ == "__main__":
    unittest.main()
