# EPSM Studio

<!-- EPSM introduction: Pocket CAD -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/welcome/epsm_studio-dark.png">
  <img src="docs/assets/welcome/epsm_studio.png" width="160" height="160" alt="EPSM Studio — A scientific workspace window containing the shared editable building cell.">
</picture>

Explore buildings and renovation studies in a visual workspace. EPSM Studio
brings projects, building models, studies and results into a web interface, and
runs studies with the EPSM packages on a server.

**[Explore the EPSM platform →](https://github.com/SB-Chalmers/epsm/blob/main/docs/platform.md)**
<!-- /EPSM introduction -->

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

Open the local URL printed by Vite and use the demo sign-in. This is demo mode:
projects and studies are saved in this browser and studies can't be run. Map tiles
need internet access. To run the full set-up (backend, worker, database and a test
sign-in), see [the backend guide](backend/README.md).

Run `npm test` and `npm run build` from `frontend/` to check the application.

## Documentation

- [Student guide](docs/student-guide.md) and [teacher guide](docs/teacher-guide.md), and [running a large study on Vera](docs/vera-guide.md)
- [How Studio works](docs/architecture.md)
- [Frontend setup and checks](frontend/README.md)
- [Backend, API and workers](backend/README.md)
- [Running Studio on a server](docs/deployment/compose.md)
- [Design manual](docs/design/README.md)
- [Detailed guide and contributing](docs/guide.md)
- [Container images](docs/images.md)
- [Accessibility](docs/accessibility.md)
- [Release notes](RELEASE_NOTES.md)

## How to cite

If you use EPSM Studio in research, please cite the version you used. GitHub's
"Cite this repository" button gives the reference from [CITATION.cff](CITATION.cff).

Researchers outside the core team who want to contribute: see
[Contributing as an outside researcher](https://github.com/SB-Chalmers/epsm_development/blob/main/docs/contributing-for-researchers.md).

## License

EPSM-owned source uses the [MIT license](LICENSE.md). Bundled fonts keep their own
licenses and provenance in the design kit; EPSM Viewer comes from npm
(`@sb-chalmers/epsm-viewer`), and the build copies its notices into `dist/licenses/`.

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
