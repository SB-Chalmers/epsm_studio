#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Snapshot public catalogue metadata, never weather observations or EPW data.

SMHI metadata describes hourly-temperature stations, not complete EPW coverage.
OneBuilding's global TMYx KML indexes describe actual downloadable ZIP assets;
other national and future-weather datasets are outside this snapshot's scope.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import gzip
import hashlib
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import unquote, urljoin, urlparse
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

FRONTEND = Path(__file__).resolve().parents[1]
SMHI_URL = "https://opendata-download-metobs.smhi.se/api/version/latest/parameter/1.json"
ONEBUILDING = "https://climate.onebuilding.org/"
REGIONS = ["WMO_Region_1_Africa", "WMO_Region_2_Asia", "WMO_Region_3_South_America",
           "WMO_Region_4_North_and_Central_America", "WMO_Region_5_Southwest_Pacific",
           "WMO_Region_6_Europe", "WMO_Region_7_Antarctica"]


def iso_ms(value):
    return datetime.fromtimestamp(value / 1000, timezone.utc).isoformat().replace("+00:00", "Z")


def candidate_years(start_ms, end_ms, *, current_year):
    """Closed year spans only; these do not establish observation completeness."""
    start = datetime.fromtimestamp(start_ms / 1000, timezone.utc)
    end = datetime.fromtimestamp(end_ms / 1000, timezone.utc)
    first = start.year if (start.month, start.day, start.hour, start.minute) == (1, 1, 0, 0) else start.year + 1
    last = end.year if (end.month, end.day, end.hour, end.minute) >= (12, 31, 23, 0) else end.year - 1
    return list(range(max(1999, first), min(current_year - 1, last) + 1))


def smhi_stations(payload, *, current_year):
    stations = []
    for row in payload["station"]:
        url = next(link["href"] for link in row["link"] if link.get("type") == "application/json")
        stations.append({"id": f"smhi:{row['id']}", "provider": "smhi", "stationId": row["id"],
            "name": row["name"], "latitude": row["latitude"], "longitude": row["longitude"],
            "elevationM": row["height"], "active": row["active"], "sourceUrl": url, "records": [],
            "observedFrom": iso_ms(row["from"]), "observedTo": iso_ms(row["to"]),
            "candidateYears": candidate_years(row["from"], row["to"], current_year=current_year),
            "candidateYearsQualification": "Candidate complete calendar spans from hourly-temperature station metadata, 1999 onward. Hourly completeness and other required meteorological variables have not been checked; no EPW has been generated.",
            "qualification": "SMHI hourly-temperature observation source for possible AMY generation. A station date span is not verified EPW availability.",
            "observationParameter": {"id": 1, "name": payload["title"], "summary": payload.get("summary"), "unit": payload.get("unit")}})
    return stations


class LinkParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            href = dict(attrs).get("href", "")
            if href.lower().endswith(".kml") and "TMYx" in href:
                self.links.append(href)


def decode_kml(data):
    # A published South America index declares UTF-8 but contains a legacy
    # single-byte accented character in a Bolivian archive URL. Preserve valid
    # UTF-8 and explicitly record every legacy-byte display correction.
    text = data.decode("utf-8-sig", errors="surrogateescape")
    corrections = len(re.findall("[\udc80-\udcff]", text))
    text = re.sub("[\udc80-\udcff]", lambda match: bytes([ord(match[0]) - 0xDC00]).decode("cp1252"), text)
    return text, corrections


def parse_onebuilding_kml(data, source_url):
    """Extract source-provided point coordinates and actual archive links."""
    root = ET.fromstring(decode_kml(data)[0])
    rows = []
    ignored_markers = 0
    for mark in root.iter():
        if mark.tag.rsplit("}", 1)[-1] != "Placemark":
            continue
        children = {child.tag.rsplit("}", 1)[-1]: child for child in mark}
        description = children.get("description")
        text = unescape(description.text or "") if description is not None else ""
        match = re.search(r"https?://[^\s<>\"']+\.zip", text)
        if match is None:
            ignored_markers += 1
            continue
        archive = match.group(0)
        parsed = urlparse(archive)
        if parsed.hostname not in {"climate.onebuilding.org", "www.climate.onebuilding.org"}:
            raise ValueError("Unexpected archive host in OneBuilding KML")
        filename = unquote(Path(parsed.path).name)
        identity = re.fullmatch(r"(.+)_TMYx(?:\.(\d{4})-(\d{4}))?\.zip", filename)
        if identity is None:
            raise ValueError(f"Unexpected TMYx filename: {filename}")
        point = next((node.text for node in mark.iter() if node.tag.rsplit("}", 1)[-1] == "coordinates"), None)
        if point is None:
            raise ValueError(f"Missing coordinates for {filename}")
        longitude, latitude, *height = [float(value) for value in point.strip().split(",")]
        period_match = re.search(r"Period of Record\s*=\s*(\d{4})-(\d{4})", text)
        record_period = [int(value) for value in period_match.groups()] if period_match else None
        source_period = [int(identity[2]), int(identity[3])] if identity[2] else record_period
        record = {"id": filename.removesuffix(".zip"), "label": "TMYx" + (f" · {identity[2]}–{identity[3]}" if identity[2] else " · full record"),
                  "kind": "tmy", "dataset": "TMYx", "url": archive, "format": "zip",
                  "contains": "EPW and companion weather formats", "sourceUrl": source_url,
                  "latitude": latitude, "longitude": longitude, "elevationM": height[0] if height else None}
        if source_period:
            record["sourcePeriod"] = source_period
        if record_period:
            record["recordPeriod"] = record_period
        name_node = children.get("name")
        rows.append({"id": "onebuilding:" + identity[1], "provider": "onebuilding",
            "name": name_node.text if name_node is not None else identity[1], "country": identity[1].split("_", 1)[0],
            "latitude": latitude, "longitude": longitude, "elevationM": height[0] if height else None,
            "sourceUrl": source_url, "records": [record],
            "qualification": "Listed TMYx archive, containing a typical meteorological year. Source periods are not AMY years. Archive content has not been downloaded or owner-validated."})
    return rows, ignored_markers


def merge_onebuilding(rows):
    merged = {}
    for row in rows:
        if row["id"] not in merged:
            merged[row["id"]] = {**row, "records": []}
        existing = merged[row["id"]]
        urls = {record["url"] for record in existing["records"]}
        existing["records"].extend(record for record in row["records"] if record["url"] not in urls)
    for row in merged.values():
        row["records"].sort(key=lambda record: (record.get("sourcePeriod", [0, 0])[-1], record.get("sourcePeriod", [0, 0])[0], record["id"]), reverse=True)
        latest = row["records"][0]
        row.update(latitude=latest["latitude"], longitude=latest["longitude"], elevationM=latest["elevationM"],
                   coordinateRecordId=latest["id"])
        locations = {(record["latitude"], record["longitude"]) for record in row["records"]}
        if len(locations) > 1:
            row["coordinateQualification"] = "Published dataset variants have different source coordinates. This map point uses the most recent listed source-period record; each record retains its own source coordinates."
    return sorted(merged.values(), key=lambda row: (row.get("country", ""), row["name"], row["id"]))


def build(cache_dir, *, output, refresh=False):
    cache_dir.mkdir(parents=True, exist_ok=True)
    receipts = []

    def fetch(url):
        cache = cache_dir / (hashlib.sha256(url.encode()).hexdigest()[:16] + Path(urlparse(url).path).suffix)
        if refresh or not cache.exists():
            request = Request(url, headers={"User-Agent": "EPSM-Studio-weather-catalogue/1 (catalogue metadata only)"})
            with urlopen(request, timeout=90) as response:
                data = response.read()
            cache.write_bytes(data)
        else:
            data = cache.read_bytes()
        receipts.append({"url": url, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data),
                         "retrievedAt": datetime.fromtimestamp(cache.stat().st_mtime, timezone.utc).isoformat().replace("+00:00", "Z")})
        return data

    now = datetime.now(timezone.utc)
    smhi = json.loads(fetch(SMHI_URL))
    smhi_rows = smhi_stations(smhi, current_year=now.year)
    urls = set()
    for region in REGIONS:
        url = urljoin(ONEBUILDING, region + "/default.html")
        parser = LinkParser()
        parser.feed(fetch(url).decode("utf-8-sig"))
        urls.update(urljoin(url, path) for path in parser.links)
    rows, feed_reports = [], []
    for url in sorted(urls):
        data = fetch(url)
        extracted, markers = parse_onebuilding_kml(data, url)
        rows.extend(extracted)
        feed_reports.append({"url": url, "archiveEntries": len(extracted), "nonArchiveMarkers": markers,
                             "legacyByteDisplayCorrections": decode_kml(data)[1]})
    tmy_rows = merge_onebuilding(rows)
    document = {"format": "epsm-studio-weather-catalogue/1", "retrievedAt": now.isoformat().replace("+00:00", "Z"),
        "coordinates": {"type": "geographic", "units": "degrees", "geojsonAxisOrder": "longitude,latitude",
                        "qualification": "KML locations use WGS84 longitude/latitude. SMHI API latitude and longitude are retained unchanged. No projected metric coordinates are inferred."},
        "sources": [
            {"id": "onebuilding", "label": "Climate.OneBuilding · global TMYx", "sourceUrl": ONEBUILDING,
             "status": "snapshot", "scope": "Global TMYx indexes linked from all seven WMO region pages, including separate Canada, USA and Russia indexes. Other national, future and design-year datasets are outside this snapshot.",
             "qualification": "Catalogue metadata only. Listed ZIP archives contain TMY EPWs; files have not been downloaded, parsed or applied to a study. This is not every dataset hosted by OneBuilding.",
             "stationCount": len(tmy_rows), "recordCount": sum(len(row["records"]) for row in tmy_rows),
             "feedCount": len(feed_reports), "feeds": feed_reports},
            {"id": "smhi", "label": "SMHI · observation stations for AMY", "sourceUrl": SMHI_URL,
             "status": "snapshot", "scope": "All stations returned by SMHI meteorological observations parameter 1: hourly air temperature.",
             "qualification": "Observation spans and candidate years are not verified EPW availability. AMY generation, hourly quality/completeness and all required variables need separate owner processing.",
             "stationCount": len(smhi_rows), "recordCount": 0, "upstreamUpdatedAt": iso_ms(smhi["updated"])}],
        "stations": [*tmy_rows, *sorted(smhi_rows, key=lambda row: row["name"])],
        "provenance": {"generator": "build-weather-catalogue.py", "metadataOnly": True,
                       "weatherFilesDownloaded": False, "epwGenerated": False, "executionOccurred": False,
                       "sources": receipts}}
    output.parent.mkdir(parents=True, exist_ok=True)
    encoded = (json.dumps(document, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    if output.suffix != ".gz":
        raise ValueError("Catalogue output must use .json.gz to avoid shipping a large uncompressed asset")
    output.write_bytes(gzip.compress(encoded, mtime=0))
    return document


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache-dir", type=Path, default=Path("/private/tmp/epsm-weather-catalogue-source"))
    parser.add_argument("--output", type=Path, default=FRONTEND / "public/weather-catalogue/catalogue.json.gz")
    parser.add_argument("--refresh", action="store_true")
    args = parser.parse_args()
    result = build(args.cache_dir, output=args.output, refresh=args.refresh)
    print(json.dumps({"output": str(args.output), "sources": [{key: source[key] for key in ("id", "stationCount", "recordCount")} for source in result["sources"]]}))
