# Pinned EPSM Data catalogue

Source: epsm_data 0.6.0, Git revision `bc8449402b9e0dbe0ea85ff76c954cf36d209f86`. The exporter reads the tracked package inputs without modifying that checkout. `PROVENANCE.json` records their SHA-256 hashes and generated artifact checksums. Native format-4 records remain unchanged inside `/catalogue/epsm-data-native.json`; the display graph is an adapter, not a native exchange format.

The pinned Data checkout contains no tracked LICENSE/COPYING file and no pyproject licence declaration. `LICENSE-exporter.txt` is the Studio MIT licence for this exporter and its wrapper code only; it does not assign a new licence to Data records or underlying datasets. Original source references, citations, caveats, names, identifiers and notes remain in the native payload and source metadata.

Boverket climate database: publisher Boverket, Sweden; version 02.07.000; source https://api.boverket.se/klimatdatabas/api/Klimat/v2/GetAllResources/02.07.000/en/json; retrieved 2026-09-17. GWP-GHG AR4 factors retain kg CO2e/kg units and original module labels. A5.1 is the published installation-waste factor, not all of A5. Modern family proxies do not establish historic product identity. Unknown conversion density and biogenic carbon remain unknown. Window family links do not provide mass or area carbon factors.

Other underlying sources, accepted assumptions and unresolved caveats are retained in `sourceDefinitions` and each native archetype. Composed constructions, calibration targets, nominal export and simulation/LCA readiness remain distinct. Native HVAC is not inferred; no resolved glazing panes exist in this catalogue.

Regenerate: `PYTHONDONTWRITEBYTECODE=1 python3 scripts/export-data-catalogue.py /path/to/epsm_data`. Check source reproducibility by adding `--check`. Run `python3 scripts/export-data-catalogue.py --check` for dependency-free committed-artifact checks.
