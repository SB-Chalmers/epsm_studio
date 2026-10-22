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

Studio's frontend now guides students through **Assess / Compare / Explore**,
then keeps **Setup / Run / Results** inside each study. Six capability-backed
recipes use pinned owner schemas and templates. Flexible drafts stay unexecuted;
a retained six-evaluation RC/EnergyPlus example opens as a separate study with its
original question and inputs. Studio performs no statistical analysis or new simulation.

Projects can begin without buildings; add them when the study needs them. Applied
drafts and unapplied editor text are recovered separately in this browser. Results
show coverage and selected output columns, while exports retain all recorded
scalar data and complete hourly evidence. The old timed simulator, fake resource
telemetry and account-level scientific defaults are retired. Existing illustrative
records remain available through read-only recovery. There is no backend, real SSO
or connected scientific execution yet.

See the [student study journey](docs/rebuild/student-study-journey.md) and
[capability matrix](docs/rebuild/study-capabilities.md). The earlier
[prototype guide](docs/rebuild/frontend-prototype.md) documents the retained spatial
and catalogue surfaces; its old baseline/scenario flow is superseded by this journey.

## Run the frontend

Use Node.js 22 LTS (22.12 or newer) and npm.

```sh
cd frontend
npm ci
npm run dev
```

Open the loopback URL printed by Vite. No database, Python environment, Docker
service or credentials are needed. OpenFreeMap tiles require network access;
drawings, tables and project recovery remain available when tiles fail.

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
