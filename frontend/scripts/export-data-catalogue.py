#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Build/check Studio's pinned Data read model without modifying the Data checkout.

python3 scripts/export-data-catalogue.py /path/to/epsm_data [--check]
python3 scripts/export-data-catalogue.py --check  # offline artifact integrity, no Data import

The native payload remains authoritative. This adapter does not apply an archetype,
select installed HVAC, assess readiness or produce a simulation/LCA result.
"""
from __future__ import annotations

import argparse
from collections import Counter
from collections.abc import Mapping
import hashlib
import json
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
FRONTEND = Path(__file__).resolve().parent.parent
PIN = "bc8449402b9e0dbe0ea85ff76c954cf36d209f86"
SNAPSHOT = "src/data/catalogue-data.json"
NATIVE = "public/catalogue/epsm-data-native.json"
MANIFEST = "vendor/epsm_data-catalogue/PROVENANCE.json"
NOTICE = "vendor/epsm_data-catalogue/NOTICE.md"
LICENSE = "vendor/epsm_data-catalogue/LICENSE-exporter.txt"
NATIVE_URL = "/catalogue/epsm-data-native.json"
KIND_ORDER = {kind: n for n, kind in enumerate(("material", "glazing", "window", "layer", "component", "element", "construction-set", "archetype"))}


def encoded(value):
    def mapping(obj):
        if isinstance(obj, Mapping):
            return dict(obj)
        raise TypeError(f"Nonportable export value: {type(obj).__name__}")
    return (json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(",", ":"), default=mapping) + "\n").encode()


def digest(value):
    return hashlib.sha256(encoded(value)).hexdigest()


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args]).decode().strip()


def verify_checkout(root):
    if git(root, "rev-parse", "HEAD") != PIN:
        raise ValueError(f"Expected Data HEAD {PIN}; refusing an unreviewed release")
    paths = git(root, "ls-files", "src/epsm_data", "pyproject.toml", "MANIFEST.in").splitlines()
    if git(root, "diff", "--name-only", "HEAD", "--", *paths):
        raise ValueError("Pinned Data package inputs have local changes")
    if git(root, "ls-files", "--others", "--exclude-standard", "--", "src/epsm_data"):
        raise ValueError("Untracked Data package inputs could change the export")
    return [{"path": path, "sha256": hashlib.sha256((root / path).read_bytes()).hexdigest()} for path in sorted(paths)]


def validate_artifacts(snapshot, bundle):
    """Dependency-free structural verification, also run by CI against committed output."""
    for artifact in (snapshot, bundle):
        assert artifact["schemaVersion"] == 1 and artifact["dataRevision"] == PIN
        assert artifact["packageVersion"] and artifact["datasetId"]
    assert snapshot["packageVersion"] == bundle["packageVersion"]
    assert snapshot["datasetId"] == bundle["datasetId"]
    def native_pointer(path):
        value = bundle
        for key in path.strip("/").split("/"):
            value = value[int(key)] if isinstance(value, list) else value[key.replace("~1", "/").replace("~0", "~")]
        return value
    records = snapshot["records"]
    zones = list(bundle["sourceDefinitions"]["classificationDimensions"]["zones"])
    by_id = {record["id"]: record for record in records}
    assert len(by_id) == len(records), "Duplicate normalized identities"
    expected = {"material": "materials", "glazing": "glazing", "window": "windows", "layer": "layers", "component": "components", "element": "elements", "construction-set": "constructionSets", "archetype": "archetypes"}
    actual = Counter(record["kind"] for record in records)
    for kind, key in expected.items():
        assert snapshot["counts"][key] == actual[kind], (key, actual[kind])
    assert actual["material"] == 109 and actual["window"] == 152 and actual["glazing"] == 0
    assert actual["archetype"] == 97 and actual["construction-set"] == 97
    assert snapshot["counts"]["records"] == len(records)
    allowed = {"material": set(), "glazing": set(), "window": set(), "layer": set(), "component": {"layer"}, "element": {"component"}, "construction-set": {"element", "window"}, "archetype": {"construction-set"}}
    for record in records:
        assert record["isBuiltin"] is True and record["revision"] == 1 and record["status"] == "builtin"
        source = record["sourceCatalogue"]
        assert source["kind"] == "epsm_data" and source["readOnly"] is True and source["revision"] == PIN
        assert len(source["contentHash"]) == 64 and source["nativeId"]
        if "classification" in source:
            classification = source["classification"]
            assert classification["climateZones"] == ([] if classification["variant"] else zones), "Climate zones must retain canonical slot membership"
        if record["kind"] in ("material", "window"):
            library_kind = "materials" if record["kind"] == "material" else "windows"
            original = bundle["library"][library_kind][source["registryId"]]
        else:
            original = native_pointer(source.get("nativePath") or source["nativePaths"][0])
        assert digest(original) == source["contentHash"], f"Native content linkage differs: {record['id']}"
        if record["kind"] == "window":
            assert record["properties"] == {"uValue": original["u_value"], "shgc": original["shgc"], "vt": original["vt"]}
            assert "carbonReference" not in record, "Window mass-family factors cannot become area factors"
        if record["kind"] == "material":
            assert record["properties"]["density"] == original["density"]
            carbon = original["embodied_carbon"]
            if carbon is None:
                assert "carbonReference" not in record
            else:
                reference = record["carbonReference"]
                assert reference["unit"] == "kg CO₂e/kg" and reference["referenceDensity"] == carbon["conversion_factor"]
                assert reference["factors"]["typical"]["A1A3"] == carbon["A1_A3_typical"]
                assert reference["factors"]["conservative"]["A1A3"] == carbon["A1_A3_conservative"]
                assert reference["factors"]["conservative"]["A5.1"] == carbon["A5_conservative"]
        assert all(isinstance(value, (str, int, float)) and not isinstance(value, bool) for value in record["properties"].values())
        positions = [ref["position"] for ref in record.get("references", [])]
        assert len(set(positions)) == len(positions)
        for ref in record.get("references", []):
            assert ref["id"] in by_id and by_id[ref["id"]]["kind"] in allowed[record["kind"]], (record["id"], ref)
        if record["kind"] == "layer":
            slots = record["materialSlots"]
            assert abs(sum(slot["areaFraction"] for slot in slots) - 1) <= 1e-6
            assert all(by_id[slot["materialId"]]["kind"] == "material" and slot["thickness"] > 0 for slot in slots)
        if record["kind"] == "construction-set":
            roles = [ref["role"] for ref in record["references"]]
            assert len(set(roles)) == len(roles)
        if record["kind"] == "archetype":
            assert len(record["references"]) == 1
            assert all(value is not None for value in record.get("buildingSpecs", {}).values())
    visiting, visited = set(), set()
    def visit(identifier):
        assert identifier not in visiting, f"Cyclic normalized references: {identifier}"
        if identifier in visited:
            return
        visiting.add(identifier)
        record = by_id[identifier]
        for ref in record.get("references", []):
            visit(ref["id"])
        for slot in record.get("materialSlots", []):
            visit(slot["materialId"])
        visiting.remove(identifier)
        visited.add(identifier)
    for identifier in by_id:
        visit(identifier)
    entries = bundle["entries"]
    assert len(entries) == 97 and len({(entry["registryId"], entry["state"]) for entry in entries}) == 97
    assert len({entry["registryId"] for entry in entries if not entry["variant"]}) == 35
    assert sum(not entry["variant"] for entry in entries) == 95
    for entry in entries:
        native = entry["native"]
        assert native["format_version"] == 4
        archetype = native["archetype"]
        assert archetype["archetype_id"] and archetype["construction_set"]["version_id"]
        assert entry["contentHash"] == digest(native)
    assert len(bundle["library"]["materials"]) == 109 and len(bundle["library"]["windows"]) == 152
    assert len(bundle["library"]["operatingProfiles"]) == 4 and len(bundle["library"]["hvacTemplates"]) == 1


def build(root):
    source_files = verify_checkout(root)
    sys.path.insert(0, str(root / "src"))
    import epsm_data
    from epsm_data import Catalogue, archetype_from_dict, archetype_to_dict
    from epsm_data.serialization import element_to_dict
    catalogue = Catalogue.load()
    release = epsm_data.__version__
    details = catalogue.detailed
    native_materials = {key: value.to_dict() for key, value in sorted(catalogue.materials.items())}
    native_windows = {key: element_to_dict(value) for key, value in sorted(catalogue.windows.items())}
    resolved = {key: details.resolve_material(key) for key in sorted(details.materials)}
    sources = details.sources
    boverket = details.boverket_resources
    records = {}
    material_ids = {key: f"epsm-data:material:{key}" for key in native_materials}
    window_ids = {key: f"epsm-data:window:{key}" for key in native_windows}
    material_by_uuid = {}
    for key, material in native_materials.items():
        material_by_uuid.setdefault(material["uuid"], material_ids[key])

    def record(identifier, name, kind, category, properties, native, native_id, **source):
        result = {"id": identifier, "name": name, "kind": kind, "category": category,
                  "description": "Pinned Data library definition. Source assumptions and applicability remain explicit.",
                  "source": f"epsm_data {release} · pinned catalogue", "version": f"{release} @ {PIN[:12]}",
                  "properties": properties, "isBuiltin": True, "status": "builtin", "revision": 1,
                  "sourceCatalogue": {"kind": "epsm_data", "release": release, "revision": PIN,
                     "nativeId": native_id, "contentHash": digest(native), "readOnly": True,
                     "nativeArtifact": NATIVE_URL, **source}}
        records[identifier] = result
        return result

    def source_info(key):
        source = resolved[key]
        return {"registryId": key, "jsonId": source.get("json_id"), "honeybeeId": source["honeybee_id"],
                "boverketId": source.get("boverket_id"), "mappingStatus": source["mapping_status"],
                "sourceMetadata": {name: value for name, value in source.items() if name != "properties"},
                "notes": source.get("notes", []), "sourceReferences": [value for value in (source.get("source"), source.get("locator")) if value]}

    opaque_keys = {"conductivity": "conductivity", "density": "density", "specific_heat": "specificHeat", "roughness": "roughness", "thermal_absorptance": "thermalAbsorptance", "solar_absorptance": "solarAbsorptance", "visible_absorptance": "visibleAbsorptance"}
    for key, material in native_materials.items():
        item = record(material_ids[key], material["name"], "material", material["material_type"],
                      {target: material[source] for source, target in opaque_keys.items()}, material, key,
                      **source_info(key), nativeMaterialUuid=material["uuid"], quantityBasis="Resolved physical material density; kg CO₂e per kg when a source factor exists")
        native_carbon = material["embodied_carbon"]
        if native_carbon is not None:
            resource = boverket[str(native_carbon["resource_id"])]
            gwp = [value for value in resource["DataItems"] if value["PropertyCode"] == "GWP-GHG AR4" and value["PropertyUnitCode"] == "kg CO2 eq./kg"]
            assert len(gwp) == 1
            factors = {value["DataModuleCode"]: value["Value"] for value in gwp[0]["DataValueItems"]}
            assert factors["A5.1"] == native_carbon["A5_conservative"]
            source = sources["boverket_02_07"]
            item["carbonReference"] = {"resourceId": str(resource["ResourceId"]), "name": resource["Name"],
               "dataMaterialId": material["json_id"], "datasetVersion": resource.get("SourceVersion", source["version"]),
               "indicator": "GWP-GHG AR4", "unit": "kg CO₂e/kg", "mapping": f"Data registry mapping: {resolved[key]['mapping_status']}; source family reference, not product verification",
               "referenceDensity": native_carbon["conversion_factor"], "sourceUrl": source["url"], "dataRevision": PIN,
               "factors": {production: {"A1A3": factors[f"A1-A3 {label}"], "A4": factors.get("A4"), "A5.1": factors.get("A5.1")} for production, label in (("typical", "Typical"), ("conservative", "Conservative"))}}
            item["sourceCatalogue"]["sourceMetadata"]["nativeCarbon"] = native_carbon
            item["sourceCatalogue"]["sourceMetadata"]["carbonModuleMapping"] = {"A1A3": "A1-A3 Typical / A1-A3 Conservative", "A4": "A4", "A5.1": "A5.1 common published installation-waste factor; not complete A5"}
    for key, window in native_windows.items():
        item = record(window_ids[key], window["name"], "window", "Window", {"uValue": window["u_value"], "shgc": window["shgc"], "vt": window["vt"]}, window, key, **source_info(key), quantityBasis="Whole-window thermal/optical definition; no pane mass or area carbon factor inferred")
        item["description"] = "Data whole-window definition. Uw and optical values retain their independent source assumptions. A Boverket mass-family link does not establish window mass or a carbon factor per area."

    entries = []
    canonical = set(catalogue.ids())
    classifications = details.archetypes
    zone_memberships = {}
    for slot in catalogue.search():
        key = (slot.key.category, slot.key.era, slot.key.renovation_state)
        zone_memberships.setdefault(key, set()).add(slot.key.climate_zone)
    native_paths = {}
    def scoped(kind, native, path):
        identifier = f"epsm-data:{kind}:{digest(native)[:24]}"
        native_paths.setdefault(identifier, set()).add(path)
        return identifier
    for registry_id in sorted(catalogue.ids(include_variants=True)):
        classification = classifications[registry_id]
        for state in catalogue.renovation_states(registry_id) or (None,):
            archetype = catalogue.get(registry_id, state=state)
            native = archetype_to_dict(archetype)
            # The JSON boundary, rather than Python object identity, is the exchange contract.
            assert archetype_from_dict(json.loads(encoded(native))) == archetype
            assignment = {"archetypeId": registry_id, "category": classification["category"], "era": classification["era"], "state": state, "variant": registry_id not in canonical,
                "climateZones": sorted(zone_memberships.get((classification["category"], classification["era"], state), ())) if registry_id in canonical else []}
            entry_id = len(entries)
            entries.append({"registryId": registry_id, "state": state, "variant": registry_id not in canonical, "contentHash": digest(native), "native": native})
            path = f"/entries/{entry_id}/native/archetype"
            # Full source evidence lives once in the native entry. Repeating hundreds
            # of notes for each of its elements makes a needlessly large UI graph.
            source_references = native["archetype"]["source_references"]
            source_notes = native["archetype"]["notes"]
            context = {"classification": assignment, "nativePath": path,
                "evidencePath": path, "sourceReferenceCount": len(source_references), "noteCount": len(source_notes),
                "sourceReferences": [value for value in source_references if len(value) <= 800][:2],
                "notes": [value for value in source_notes if len(value) <= 1000][:3],
                "evidenceSummary": "Selected qualifications shown; complete source references and notes are retained in the native catalogue entry."}
            active = details.active_material_ids(registry_id, state)
            active_windows = [key for key in active if key in window_ids]
            refs = []
            for role, element in archetype.construction_set.elements.items():
                role = role.value
                element_native = native["archetype"]["construction_set"]["elements"][role]
                element_path = f"{path}/construction_set/elements/{role}"
                if "components" not in element_native:
                    assert len(active_windows) == 1
                    window_id = window_ids[active_windows[0]]
                    library = records[window_id]["properties"]
                    assert (library["uValue"], library["shgc"], library["vt"]) == (element.u_value, element.shgc, element.vt), (registry_id, state, active_windows, library, element)
                    refs.append({"id": window_id, "position": len(refs), "role": role})
                    native_paths.setdefault(window_id, set()).add(element_path)
                    continue
                component_refs = []
                for component_index, component in enumerate(element.components):
                    component_native = element_native["components"][component_index]
                    component_path = f"{element_path}/components/{component_index}"
                    layer_refs = []
                    for slot_index, slot in enumerate(component.layers):
                        layer = slot.layer
                        layer_native = component_native["layers"][slot_index]["layer"]
                        layer_path = f"{component_path}/layers/{slot_index}/layer"
                        identifier = scoped("layer", layer_native, layer_path)
                        if identifier not in records:
                            item = record(identifier, layer.name, "layer", "Composite" if layer.is_composite else "Homogeneous", {"Thickness (mm)": layer.thickness * 1000, "Composition": "Composite" if layer.is_composite else "Homogeneous"}, layer_native, layer.layer_code,
                                sourceMetadata={"layerCode": layer.layer_code, "isComposite": layer.is_composite}, quantityBasis="Per m² of assigned envelope role; each constituent retains its own depth and area share")
                            item["materialSlots"] = [{"materialId": material_by_uuid[str(part.material.uuid)], "areaFraction": part.area_fraction, "thickness": part.thickness} for part in layer.materials]
                        layer_refs.append({"id": identifier, "position": slot.position})
                    identifier = scoped("component", component_native, component_path)
                    if identifier not in records:
                        item = record(identifier, component.name, "component", component.application.value, {"Application": component.application.value, "Shearing layer": component.shearing_layer.value}, component_native, component.name, classification=assignment, nativePath=component_path, quantityBasis="Ordered outside-to-inside layer stack per m² of assigned envelope role")
                        item["references"] = layer_refs
                    component_refs.append({"id": identifier, "position": component_index})
                identifier = scoped("element", element_native, element_path)
                item = record(identifier, element.name, "element", role, {"Application": role, "uValue": element.u_value, **({"Construction year": element.age} if element.age is not None else {})}, element_native, element.name,
                    **{**context, "nativePath": element_path}, nominalUValue=element.u_value,
                    nominalUValueBasis="Data nominal layer assembly including conventional surface resistances; ground boundary requires separate treatment", quantityBasis="Per m² of assigned envelope role; not heated floor area")
                item["references"] = component_refs
                refs.append({"id": identifier, "position": len(refs), "role": role})
            construction = native["archetype"]["construction_set"]
            set_id = f"epsm-data:construction-set:{construction['version_id']}"
            set_item = record(set_id, f"{archetype.display_name} · construction set", "construction-set", assignment["category"], {**({"Valid from year": construction["valid_from_year"]} if construction["valid_from_year"] is not None else {}), "Native version ID": construction["version_id"]}, construction, construction["version_id"], **{**context, "nativePath": f"{path}/construction_set"})
            set_item["references"] = refs
            arch_id = f"epsm-data:archetype:{registry_id}:{state or 'single'}"
            item = record(arch_id, archetype.display_name, "archetype", assignment["category"], {"Category": assignment["category"], "Era": assignment["era"], "State": state or "single configuration", **({"Construction year (illustrative)": archetype.construction_year} if archetype.construction_year is not None else {})}, native["archetype"], archetype.archetype_id, **context,
                registryId=registry_id, nativeEntryId=f"{registry_id}:{state or 'single'}")
            item["references"] = [{"id": set_id, "position": 0, "role": "Construction set"}]
            specs = {key: native["archetype"][key] for key in ("operating_profile", "hvac_template", "envelope_performance") if native["archetype"][key] is not None}
            if specs:
                item["buildingSpecs"] = specs
    for identifier, paths in native_paths.items():
        records[identifier]["sourceCatalogue"]["nativePaths"] = sorted(paths)
    ordered = sorted(records.values(), key=lambda item: (KIND_ORDER[item["kind"]], item["id"]))
    kinds = Counter(item["kind"] for item in ordered)
    counts = {"records": len(ordered), "materials": kinds["material"], "glazing": kinds["glazing"], "windows": kinds["window"], "layers": kinds["layer"], "components": kinds["component"], "elements": kinds["element"], "constructionSets": kinds["construction-set"], "archetypes": kinds["archetype"], "canonicalArchetypes": len(canonical), "configurations": len(entries), "canonicalConfigurations": sum(not entry["variant"] for entry in entries), "operatingProfiles": len(catalogue.operating_profiles), "hvacTemplates": len(catalogue.hvac_templates), "renovationMeasures": len(catalogue.renovations.filter()), "classificationSlots": catalogue.summary()["slot_count"]}
    common = {"schemaVersion": 1, "packageVersion": release, "dataRevision": PIN, "datasetId": catalogue.dataset_id}
    snapshot = {**common, "counts": counts, "nativeArtifact": NATIVE_URL, "records": ordered}
    bundle = {**common, "entries": entries, "library": {"materials": native_materials, "windows": native_windows, "operatingProfiles": {key: value.to_dict() for key, value in sorted(catalogue.operating_profiles.items())}, "hvacTemplates": {key: value.to_dict() for key, value in sorted(catalogue.hvac_templates.items())}}, "sourceDefinitions": {"sources": sources, "materialRegistry": resolved, "classificationDimensions": dict(catalogue.dimensions)}}
    validate_artifacts(snapshot, bundle)
    notice = f"""# Pinned EPSM Data catalogue\n\nSource: epsm_data {release}, Git revision `{PIN}`. The exporter reads the tracked package inputs without modifying that checkout. `PROVENANCE.json` records their SHA-256 hashes and generated artifact checksums. Native format-4 records remain unchanged inside `/catalogue/epsm-data-native.json`; the display graph is an adapter, not a native exchange format.\n\nThe pinned Data checkout contains no tracked LICENSE/COPYING file and no pyproject licence declaration. `LICENSE-exporter.txt` is the Studio MIT licence for this exporter and its wrapper code only; it does not assign a new licence to Data records or underlying datasets. Original source references, citations, caveats, names, identifiers and notes remain in the native payload and source metadata.\n\nBoverket climate database: publisher Boverket, Sweden; version {sources['boverket_02_07']['version']}; source {sources['boverket_02_07']['url']}; retrieved {sources['boverket_02_07']['retrieved']}. GWP-GHG AR4 factors retain kg CO2e/kg units and original module labels. A5.1 is the published installation-waste factor, not all of A5. Modern family proxies do not establish historic product identity. Unknown conversion density and biogenic carbon remain unknown. Window family links do not provide mass or area carbon factors.\n\nOther underlying sources, accepted assumptions and unresolved caveats are retained in `sourceDefinitions` and each native archetype. Composed constructions, calibration targets, nominal export and simulation/LCA readiness remain distinct. Native HVAC is not inferred; no resolved glazing panes exist in this catalogue.\n\nRegenerate: `PYTHONDONTWRITEBYTECODE=1 python3 scripts/export-data-catalogue.py /path/to/epsm_data`. Check source reproducibility by adding `--check`. Run `python3 scripts/export-data-catalogue.py --check` for dependency-free committed-artifact checks.\n""".encode()
    outputs = {SNAPSHOT: encoded(snapshot), NATIVE: encoded(bundle), NOTICE: notice, LICENSE: (FRONTEND.parent / "LICENSE.md").read_bytes()}
    assert len(outputs[SNAPSHOT]) < 6_000_000, "UI snapshot exceeded its evidence-deduplication budget"
    manifest = {**common, "generator": "scripts/export-data-catalogue.py", "sourceFiles": source_files, "counts": counts,
        "sourceLicence": "No tracked Data licence file or pyproject licence declaration at the pinned revision; underlying source attribution retained, no relicensing inferred.",
        "outputs": [{"path": path, "sha256": hashlib.sha256(value).hexdigest(), "bytes": len(value)} for path, value in sorted(outputs.items())]}
    outputs[MANIFEST] = encoded(manifest)
    return outputs


def offline_check():
    manifest = json.loads((FRONTEND / MANIFEST).read_bytes())
    assert manifest["schemaVersion"] == 1 and manifest["dataRevision"] == PIN
    for artifact in manifest["outputs"]:
        path = FRONTEND / artifact["path"]
        assert path.resolve().is_relative_to(FRONTEND)
        value = path.read_bytes()
        assert hashlib.sha256(value).hexdigest() == artifact["sha256"] and len(value) == artifact["bytes"], f"Artifact changed: {artifact['path']}"
    assert (FRONTEND / SNAPSHOT).stat().st_size < 6_000_000, "UI snapshot exceeded its evidence-deduplication budget"
    validate_artifacts(json.loads((FRONTEND / SNAPSHOT).read_bytes()), json.loads((FRONTEND / NATIVE).read_bytes()))
    print(f"Pinned Data artifacts verified: {manifest['counts']['records']} graph records, 97 native format-4 configurations")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data_root", nargs="?", type=Path)
    parser.add_argument("--data-root", dest="named_data_root", type=Path, help="alias for the positional pinned Data checkout")
    parser.add_argument("--check", action="store_true", help="verify generated bytes; without data_root, check committed artifacts without importing Data")
    args = parser.parse_args()
    if args.data_root is not None and args.named_data_root is not None:
        parser.error("supply the Data checkout once")
    args.data_root = args.data_root or args.named_data_root
    if args.data_root is None:
        if not args.check:
            parser.error("supply the pinned Data checkout or use --check for offline verification")
        offline_check()
        return
    outputs = build(args.data_root.resolve())
    for path, value in outputs.items():
        target = FRONTEND / path
        if args.check:
            assert target.read_bytes() == value, f"Generated artifact differs: {path}"
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(value)
    offline_check()


if __name__ == "__main__":
    main()
