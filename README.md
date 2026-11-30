# EPSM Studio

<!-- EPSM introduction: Pocket CAD -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/welcome/epsm_studio-dark.png">
  <img src="docs/assets/welcome/epsm_studio.png" width="160" height="160" alt="EPSM Studio — A scientific workspace window containing the shared editable building cell.">
</picture>

Explore buildings and renovation studies in a visual workspace. EPSM Studio
brings projects, building models, scenarios and results into a web interface.
The current frontend prototype uses demonstration data and browser storage;
authentication, weather and calculations are illustrative, and production
services and scientific execution are planned.

**[Explore the EPSM platform →](https://github.com/SB-Chalmers/epsm/blob/main/docs/platform.md)**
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

[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)](https://github.com/SB-Chalmers/epsm_studio/actions/workflows/ci.yml) [![Releases](https://img.shields.io/badge/releases-GitHub-181717?logo=github&logoColor=white)](https://github.com/SB-Chalmers/epsm_studio/releases) [![Issues](https://img.shields.io/badge/issues-GitHub-181717?logo=github&logoColor=white)](https://github.com/SB-Chalmers/epsm_studio/issues)

## Getting started

Use Node.js 22.12 or newer and npm. Clone the repository to begin:

```sh
git clone https://github.com/SB-Chalmers/epsm_studio.git
cd epsm_studio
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

Run `npm test` and `npm run build` from `frontend/` to check the application.
From the repository root, the design and fixture checks are:

```sh
python3 design/pocket-cad/scripts/check_assets.py
python3 frontend/scripts/build-study-fixtures.py --check
python3 -m unittest discover -s frontend/scripts -p test_study_fixtures.py
python3 design/pocket-cad/scripts/sync_readme_assets.py --repos epsm_studio --check
```

## Documentation

- [Frontend setup and checks](frontend/README.md)
- [Prototype capabilities and limits](docs/rebuild/frontend-prototype.md)
- [Architecture and delivery plan](docs/rebuild/plan.md)
- [Design manual](docs/design/README.md)
- [Detailed guide and contributing](docs/guide.md)

## License

EPSM-owned source uses the [MIT license](LICENSE.md). Bundled fonts and Viewer
assets retain their own licenses and provenance in the design kit and `frontend/vendor/`.

## People and support

Developed at Chalmers University of Technology as part of the EPSM research platform.

**Funding**: Swedish Energy Agency (Project ID: P2024-04053)

**Partners**:

- Lindholmen Science Park AB
- Sinom AB
- Stiftelsen Chalmers Industriteknik

**Team**:

- **Lead Developer**: Sanjay Somanath
- **Principal Investigator**: Alexander Hollberg
- **Contributors**: Yinan Yu, Dag Wästberg

<p align="center">
  <img src="docs/assets/welcome/logos.png" width="100%" alt="Chalmers University of Technology, Chalmers Industriteknik, Sinom, Lindholmen Science Park and Swedish Energy Agency logos">
</p>
