# Studio frontend

React, TypeScript and Vite frontend for EPSM Studio. Choose Assess, Compare or
Explore, then keep Setup, Run and Results inside each study. Projects can start
without buildings. Study drafts and unapplied editor text are recovered separately
in account-scoped IndexedDB. This is browser demonstration isolation, not server
authorisation.

Scientific execution is not connected. Verified RC/EnergyPlus examples open as
separate studies with original inputs and portable downloads. The old timed
simulator and synthetic resource telemetry are retired; existing illustrative
records remain read-only recovery evidence. Studio does not rank or statistically
analyse results.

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

- `src/domain/` defines frontend transport/editing contracts and presentation
  exports; owner schemas retain scientific validation responsibility.
- `src/data/` implements asynchronous clients and versioned browser storage.
  Pinned capabilities and verified example metadata come from `public/study-platform/`.
- `src/state/` handles the active demonstration account and preferences.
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
