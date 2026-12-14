# Frontend prototype

Implemented 20 October 2026 on the fresh Studio rebuild. This milestone makes
the complete research workflow reviewable before adding production services.

## What works

The Pocket CAD light theme, bundled canonical fonts/icons and responsive shell
cover login, home, projects, materials, settings and about. CID login enters a demonstration account without an identity-provider
request. The footer identifies illustrative data and browser storage throughout.

Project setup supports hypothetical metre-grid drawing, actual-site geographic
drawing and selecting a Gothenburg portfolio from a real OpenFreeMap basemap.
Rectangle/simple polygon editing, vertices, undo/redo, orientation, target/context
boundaries, inclusion controls and a synchronized building table/3D preview are
available. Boundary roles are explicit metadata. Candidate selection retains
whole intersecting footprints. Tile failures preserve drawing and table access.
Outside the sample area users can draw custom buildings; factual evidence is
unavailable. Synthetic-context IDs match Core's documented presets, while their
displayed geometry remains illustrative.

Building preparation separates source evidence, catalogue assumptions and user
overrides. It includes missing values, multipart geometry, qualified/shared/
conflicting EPC evidence, individual assignments, fill-missing group edits,
explicit replacement summaries and override reset. Construction layers are
read-only. An EPC observation is comparison evidence, not modelled energy.

Studies start from one question on Home or a project: Assess, Compare or
Explore. Each leads to its recipes, and each recipe starts an epsm_studies
`epsm-study-spec/1` document whose workflow is written the way
`WorkflowSpec.template()` writes it. The study notebook walks through numbered
steps, one control per value, and ends with **Download study bundle**: one JSON
file that `StudySpec.from_dict()` reads. A project's **Studies** tab lists its
saved studies. The prototype's made-up baseline runs, job queue, results pages
and server telemetry are removed. Running studies from Studio comes with the
backend and workers (see the [plan](plan.md)), and will start from the same
study document.

## Storage and evaluation identities

All demonstration behaviour crosses the asynchronous `StudioClient` boundary;
UI components do not import fixture records. Versioned IndexedDB records include
the active demo session and account-owned projects, preferences, package drafts
and recoverable authoring state. Switching accounts/logout clears transient
selection and checks ownership before returning records. Reset affects only the
current account's workspace. Browser storage can be cleared by the browser and
does not establish a security boundary or a server save.

Authoring recovery is separate from committing an input revision. Saving changed
inputs increments the project revision. Study drafts are saved per account and
project, one record per study.

Studio consumes the built `epsm_viewer` artifact pinned under
[`frontend/vendor/`](../../frontend/vendor/README.md), including source revision,
digests and licences. The adapter emits `epsm.scene/1` massing for visual preview.
Core remains the future authority for physical geometry and model readiness.
Builds also carry the canonical font/icon licences and Viewer provenance under
`dist/licenses/`. The pinned renderer retains its own light display controls; a package-owned theme
API remains future Viewer work.

## Verification and integration boundary

Unit/component checks cover ownership, recovery, revisions, geometry/readiness,
EPC/bulk edits, the study document and bundle, and the study entry points.
Playwright journeys cover custom/map setup, reload, account switching, the
catalogue, and starting a study through to downloading its bundle. CI builds the
frontend and checks the canonical design assets.

There are no live Python calculations, building-data requests, SAML handoffs,
weather generation, production queue or server-resource inspection. All evidence,
and catalogue entries are illustrative. The
OpenFreeMap basemap is the only public data service used by the prototype;
attribution remains visible.

Next milestones in the [production plan](plan.md) replace the client adapter
incrementally: backend persistence and enforced ownership, real SSO, curated Data
catalogue and Database evidence, Core model construction/readiness, smhi2epw
weather and bounded durable scientific jobs. Production deployment and legacy
retirement remain separate milestones.
