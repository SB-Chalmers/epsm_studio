# epsm_studio guide

Run commands from the repository root unless stated otherwise. For how the parts
fit together, read [how Studio works](architecture.md).

## Run the frontend on its own (demo mode)

Use Node.js 22 LTS (22.12 or newer) and npm.

```sh
cd frontend
npm ci
npm run dev
```

Open the loopback URL printed by Vite. Projects and studies are kept in this
browser, and studies can be downloaded but not run. OpenFreeMap tiles need
network access; drawings, tables and project recovery still work when tiles fail.

## Run the whole set-up

`deploy/compose.dev.yml` starts PostgreSQL, the backend, a worker and a Caddy proxy
on port 8080, with a development sign-in. `deploy/compose.saml.yml` adds a test
identity provider. The [backend guide](../backend/README.md) lists the commands,
settings and API.

## Repository layout

| Path | Purpose |
| --- | --- |
| [frontend/](../frontend/README.md) | React app, typed client for demo and server mode, tests |
| [backend/](../backend/README.md) | Django API: accounts and SAML, projects and studies, runs and their queue |
| [worker/](../worker/Dockerfile) | Worker image: backend code plus the pinned EPSM packages (`epsm-packages.json`) |
| [deploy/](deployment/compose.md) | Compose files for development, staging and production, backup and restore |
| [docs/](architecture.md) | How Studio works, deployment, images, CI and the design manual |
| [design/pocket-cad/](../design/pocket-cad/README.md) | Versioned tokens, fonts, icons, offline specimen and asset checks |
| [records/](../records/2026-10-rebuild/README.md) | Dated plans kept as a record |

## Checks

From `frontend/`: `npm ci`, `npm test`, `npm run build`, and for the browser
journeys `npx playwright install chromium` then `npm run test:e2e`.

From `backend/`, with PostgreSQL running: `pip install -e ".[dev]"`, then
`python -m pytest` and `ruff check .` (details in the [backend guide](../backend/README.md)).

From the repository root:

```sh
python3 design/pocket-cad/scripts/check_assets.py
python3 design/pocket-cad/scripts/sync_readme_assets.py --repos epsm_studio --check
```

The design checks use Python 3.10 or newer and its standard library. The frontend
imports the canonical Pocket CAD tokens and theme and bundles the supplied fonts
and icons; their sources and licences stay in the design kit. EPSM Viewer comes
from npm (`@sb-chalmers/epsm-viewer`, exact version, published with
provenance); the build copies its notices into `dist/licenses/`.

## Contributing and attribution

Read [CONTRIBUTING.md](../CONTRIBUTING.md). EPSM-owned source is available under the
[MIT licence](../LICENSE.md); bundled fonts keep their own licences and provenance.

Developed at Chalmers University of Technology. Lead developer: Sanjay Somanath;
principal investigator: Alexander Hollberg; contributors: Yinan Yu, Dag Wästberg.
Funding: Swedish Energy Agency, project P2024-04053. Project partners: Lindholmen
Science Park AB, Sinom AB and Stiftelsen Chalmers Industriteknik.
