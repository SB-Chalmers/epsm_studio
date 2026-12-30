# Studio frontend

React, TypeScript and Vite app for EPSM Studio: projects drawn on a grid or picked
on a map, building preparation, and the study journey from a question to a run and
its results.

Studio builds in one of two modes, chosen when it is built:

- **Demo** (the default for `npm run dev`): projects, studies and drafts are kept
  in account-scoped IndexedDB in this browser. This is demonstration isolation,
  not server authorisation.
- **Server** (`VITE_STUDIO_API=server`, the default for the container image):
  projects, studies and settings are saved by the [backend](../backend/README.md)
  at `/api`. Unsaved form drafts stay in this browser, kept apart per account.

To run server mode locally, start the backend on port 8000 and then
`VITE_STUDIO_API=server npm run dev`. Vite forwards `/api` to
`http://127.0.0.1:8000`, or to `STUDIO_BACKEND_URL` when set.

## Run and verify

Use Node.js 22 LTS (22.12+) and npm, from this directory:

```sh
npm ci
npm run dev
```

Open the loopback URL printed by Vite. No Python, backend, database credentials or
Docker services are required. OpenFreeMap needs network access; drawing and table
fallbacks remain usable when tiles fail.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run preview
```

`build` checks TypeScript and writes the production bundle to ignored `dist/`.
Playwright starts a local server on port 4173, or reuses one during development.
CI runs the same checks plus the canonical design-asset validation.

## Boundaries

- `src/domain/` defines frontend contracts, readiness, comparisons and exports.
- `src/data/` implements the asynchronous `StudioClient`: deterministic fixtures
  and versioned browser storage in demo mode, the backend API in server mode
  (`httpClient.ts`, `runs.ts`). Components do not import fixtures.
- `src/study/` holds the study journey and writes the study document
  (`document.ts`, `subjects.ts`, `inputs.ts`, `weather.ts`, `engines.ts`).
- `src/state/` handles the active demonstration account and preferences.
- `src/components/` contains shared controls, geographic/grid editing, the Viewer
  scene adapter and charts. `src/pages/` owns routes and workflow interactions.
- The 3D preview uses EPSM Viewer from npm, `@sb-chalmers/epsm-viewer`, pinned
  to an exact version and published with provenance (`npm audit signatures`).
  Its licence and notices, with Three.js's, are copied into `dist/licenses/`.

The canonical [Pocket CAD theme](../design/pocket-cad/README.md) is imported from
its source and bundled with supplied fonts and icons. Preserve its source files,
font licences and provenance. EPSM-owned application source uses the repository
[MIT licence](../LICENSE.md).

See [how Studio works](../docs/architecture.md) for the study document and runs.
