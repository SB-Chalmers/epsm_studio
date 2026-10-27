# Studio frontend

React, TypeScript and Vite frontend for EPSM Studio. Assess, Compare and Explore
open four recipes over a shared eight-chapter notebook. Scientific documents,
unapplied form text and unresolved catalogue selections stay separate. New
notebooks use `epsm-studio-notebook-v1`; the existing session, catalogue and previous
storage are retained. Browser accounts demonstrate isolation, not server security.

Scientific execution is not connected. Authored setups have no results; independent
demonstration fixtures and the unchanged verified RC/EnergyPlus archive have their
own inputs and identities. Delivery playback and launcher ZIPs are labelled
prototypes. There is no counterfeit DuckDB exporter.

## Run and verify

Use Node.js 22 LTS (22.12+) and npm, from this directory:

```sh
npm ci
npm run dev
```

Open the loopback URL printed by Vite. Existing owner documents, study forms and
catalogue browsing work without Python. The expanded building geometry picker
uses a local owner bridge; start it with the compatible interpreter to create,
edit or inspect generated buildings:

```sh
EPSM_STUDIO_OWNER_PYTHON=/absolute/path/to/compatible/python npm run dev
```

The bridge is included in Vite development and preview servers, not in a static
production bundle. It calls public Core/EPSM geometry readers and setters only;
it does not run physical preflight, sampling, preparation or engines. Missing
owner prerequisites remain visible, with existing documents retained. No database
credentials or Docker services are needed. Building map/drawing routes remain deferred. Conditions has a separate weather-station map.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run preview
```

The separate **mandatory owner acceptance gate** captures real browser downloads
and validates them with `StudySpec.from_dict`, `WorkflowSpec.from_dict`, composed
schemas, stable owner serialization and complete Building/ConstructionSet/Airflow/
Schedule public readers. It fails when the owner environment is missing; frontend
tests alone never establish this acceptance.

```sh
EPSM_STUDIO_OWNER_PYTHON=/absolute/path/to/compatible/python npm run test:owner
# Or run the frontend and owner browser projects together:
EPSM_STUDIO_OWNER_PYTHON=/absolute/path/to/compatible/python npm run test:e2e:all
python3 scripts/test_notebook_assets.py
python3 scripts/test_notebook_building_contract.py
EPSM_STUDIO_OWNER_PYTHON=/absolute/path/to/compatible/python python3 scripts/test_notebook_building_author.py
python3 scripts/build-notebook-assets.py --check
```

The verified local cohort on 22 October 2026 was EPSM 0.4, Core 0.8.2, Data 0.6,
Workflows 0.4 and Studies 0.4 with the supplied training-platform candidate features.
Version numbers alone do not substitute for the reader/schema checks. No owner
gate runs simulations, sample expansion, physical preview or preparation.

`build` checks TypeScript and writes the production bundle to ignored `dist/`.
Playwright starts a local server on port 4173, or reuses one during development.
Frontend CI runs UI checks and the canonical design-asset validation. Owner
acceptance is the explicit `test:owner` gate in the compatible integration
environment. Earlier route tests are preserved in `e2e/historical/`; they are
superseded by the active notebook journeys and retained scientific contract tests.

## Boundaries

- `src/domain/` defines frontend transport/editing contracts and presentation
  exports; owner schemas retain scientific validation responsibility.
- `src/data/` implements asynchronous clients and versioned browser storage.
  Pinned capabilities and verified example metadata come from `public/study-platform/`.
- `src/state/` handles the active demonstration account and preferences.
- `src/notebook/` contains the four-recipe presentation registry, prototype adapter,
  recovery state, form editors and independent evidence/delivery surfaces.
- `src/components/` contains shared controls, geographic/grid editing, the Viewer
  scene adapter and retained evidence inspector. `src/pages/` owns routes and study interactions.
- `vendor/` contains the pinned built Viewer artifact, source revision, digests
  and notices. No sibling checkout is a runtime dependency.

The canonical [Pocket CAD theme](../design/pocket-cad/README.md) is imported from
its source and bundled with supplied fonts and icons. Preserve its source files,
font licences and provenance. EPSM-owned application source uses the repository
[MIT licence](../LICENSE.md).

See the current [student study journey](../docs/rebuild/student-study-journey.md)
and [capability matrix](../docs/rebuild/study-capabilities.md) for persistence,
revision semantics, example provenance and integration boundaries. The earlier
[prototype guide](../docs/rebuild/frontend-prototype.md) retains spatial/catalogue
documentation and clearly marked historical simulation behavior.


The Conditions station browser loads its catalogue on demand from the compressed
`public/weather-catalogue/catalogue.json.gz` metadata snapshot. The loader accepts
HTTP-decoded JSON as well as raw gzip; only raw gzip requires browser
`DecompressionStream` support. If unavailable, supplied EPWs remain usable and
the catalogue reports the missing capability. No weather ZIP, AMY compilation or
future morphing runs while browsing. Refresh metadata explicitly with
`scripts/build-weather-catalogue.py`; its source URLs, hashes, scope and encoding
qualifications are retained in the snapshot. Offline checks use
`python3 scripts/test_weather_catalogue.py`. The basemap uses local Natural Earth
GeoJSON and its public-domain provenance receipts. Catalogue selections remain
unapplied until the missing Studio weather resolution operations are integrated.
