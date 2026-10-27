# EPSM Studio

<!-- EPSM introduction: Pocket CAD -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/epsm_studio-dark.png">
  <img src="docs/assets/brand/epsm_studio.png" width="64" height="64" alt="EPSM Studio — building model workspace">
</picture>

Author building studies, inspect retained evidence and export data from EPSM’s web application.

[Explore the EPSM platform](https://github.com/SB-Chalmers/epsm/blob/main/docs/platform.md)

[Visual design manual](docs/design/README.md)
<!-- /EPSM introduction -->

Studio's frontend uses **Assess / Compare / Explore** as entry points to four
recipes: performance, scenario comparisons, input effects and independent
uncertainty. An adaptive eight-chapter notebook keeps the question, complete
building inputs, experiment, conditions, outputs, review and delivery together.
Students author through forms and export actual Studies/Workflows documents.
The building picker includes seven footprint families, shape-specific dimensions,
independent roof choices and Pocket CAD views of actual owner geometry. The
original three-shape training preset stays intact; custom geometry starts in a copy.

Applied documents, recoverable form edits and unresolved catalogue selections
remain separate. Notebook storage uses a fresh account-scoped namespace; earlier
storage and original owner fixtures remain untouched. The Material Database is
retained. Map/drawing, overview and legacy-history routes are retired.

Execution choices appear after Review. Server playback and Local/Vera kits are
explicit prototypes, with no engine run, prepared plan or job submission. Authored
studies have no numerical results. Independent demonstration data and the original
verified six-evaluation archive retain their own identities. DuckDB export remains
a future owner operation.

See the current [notebook prototype](docs/rebuild/notebook-prototype.md).
The earlier journey/capability documents and spatial prototype guide remain
historical integration evidence.

## Run the frontend

Use Node.js 22 LTS (22.12 or newer) and npm.

```sh
cd frontend
npm ci
npm run dev
```

Open the loopback URL printed by Vite. Existing study forms and catalogue browsing
need no backend, Docker service or credentials. Creating or inspecting geometry
uses a local owner bridge, enabled with a compatible platform Python environment:

```sh
EPSM_STUDIO_OWNER_PYTHON=/absolute/path/to/compatible/python npm run dev
```

The bridge is available in local development/preview servers. It constructs and
inspects geometry through public owner APIs; it does not run engines. The separate
owner acceptance gate also requires that compatible environment. See
[frontend setup](frontend/README.md) for the boundary and verification commands.

```sh
npm run check
npm run build
npm run preview
```

## Repository layout

| Path | Purpose |
| --- | --- |
| [frontend/](frontend/README.md) | React prototype, typed asynchronous client, IndexedDB storage and tests |
| [backend/](backend/README.md) | Scope for the future Django API, SAML and worker integration; no server code yet |
| [docs/rebuild/](docs/rebuild/plan.md) | Delivery plan, architecture, student journeys and cache/recovery policy |
| [docs/design/](docs/design/README.md) | Current Pocket CAD visual design manual and reference screens |
| [design/pocket-cad/](design/pocket-cad/README.md) | Versioned tokens, fonts, icons, offline specimen and asset checks |
| [.github/workflows/ci.yml](.github/workflows/ci.yml) | Unit/component tests, Playwright journeys, build and design-asset validation |

## Delivery order

Follow the [rebuild plan](docs/rebuild/plan.md). The frontend prototype establishes
the interactions first. Subsequent milestones introduce a minimal backend and
database, Chalmers SSO, enforced private user workspaces, a versioned material
catalogue and bounded queued simulations through installed EPSM packages.
See the [architecture](docs/rebuild/architecture.md),
[student journeys](docs/rebuild/student-journeys.md) and
[cache policy](docs/rebuild/cache-policy.md) for the planned contracts.

The legacy application, database dumps, keys, environment files, deployment
scripts and documentation site have been removed from this branch. Their tracked
source remains in Git history; the pre-cleanup scaffold is commit `f089d03`.
`apps/studio/` was a temporary separation from the old app; the new frontend now
lives directly in `frontend/`. Cleaning this checkout does not retire the remote
legacy service. Production cutover and server cleanup are later delivery steps.

## Checks

From `frontend/`, run `npm ci`, `npm test` and `npm run build`. Browser checks use
`npx playwright install chromium` followed by `npm run test:e2e`.
From the repository root, run:

```sh
python3 design/pocket-cad/scripts/check_assets.py
python3 frontend/scripts/build-study-fixtures.py --check
python3 -m unittest discover -s frontend/scripts -p test_study_fixtures.py
python3 design/pocket-cad/scripts/sync_readme_assets.py --repos epsm_studio --check
```

The design checks use Python 3.10 or newer and its standard library. They do not
require sibling repositories. The frontend imports the canonical Pocket CAD
tokens/theme and bundles the supplied fonts and icons; their sources and licences
remain in the design kit. The pinned Viewer artifact includes its own provenance
and notices under `frontend/vendor/`.

## Contributing and attribution

Read [CONTRIBUTING.md](CONTRIBUTING.md). EPSM-owned source is available under the
[MIT licence](LICENSE.md); bundled fonts retain their own licences and provenance.

Developed at Chalmers University of Technology. Lead developer: Sanjay Somanath;
principal investigator: Alexander Hollberg; contributor: Yinan Yu. Funding:
Swedish Energy Agency, project P2024-04053. Project partners: Lindholmen Science
Park AB, Sinom AB and Stiftelsen Chalmers Industriteknik.
