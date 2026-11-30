# Notebook prototype design QA

Final result: **passed** — 22 October 2026.

## References and captures

- Selected notebook reference: `/Users/ssanjay/.codex/generated_images/01a16213-abb0-7f10-b1cd-85652f3ac155/exec-63a6ded4-350f-48ee-bd26-fa7b88158092.png`.
- Implemented finite-grid state: [grid-desktop.png](docs/design/notebook-prototype/grid-desktop.png).
- Training LHS state: [training-desktop.png](docs/design/notebook-prototype/training-desktop.png).
- Mobile input discovery: [inputs-mobile.png](docs/design/notebook-prototype/inputs-mobile.png).
- Independent result source: [results-desktop.png](docs/design/notebook-prototype/results-desktop.png).
- Full side-by-side comparison: [comparison-desktop.png](docs/design/notebook-prototype/comparison-desktop.png).
- Focused outline/paper/control comparison: [comparison-focus.png](docs/design/notebook-prototype/comparison-focus.png).

The source is 1487 × 1058. It was fitted to 1440 × 1024 for the full comparison.
Implementation screenshots use a 1440 × 1024 CSS viewport at device scale 1;
mobile uses 390 × 844. The finite-grid method and Experiment design chapter are
matched. The focused comparison independently fits the indicated regions and is
for structure/typography assessment, not a pixel-difference claim. The browser
was also exercised interactively through the in-app browser. Its existing zoom
affected screenshot density, so reproducible isolated browser captures are the
comparison evidence; temporary viewport overrides were reset.

## Approved adaptations

The implemented outline, paper and explanatory margin follow the selected
notebook direction. Inter, IBM Plex Mono, native Pocket CAD icons, pale paper,
thin rules, charcoal controls and vermilion selection are retained. Diagrams
explain complete models → designs → weather → engines without pretending to
render an actual sampled case matrix.

The final approved plan supersedes reference-image behavior: counts appear only
in Review; delivery destinations appear only in Execution. Complete fabric
packages replace unsupported independent glazing edits. Baselines are explicit,
not automatically enabled. Eight chapters remain addressable, while irrelevant
chapters are optional. Header/project context and an unobtrusive global rail keep
Home, Projects and the existing Material Database available.

## Findings and repairs

1. The initial method form lacked an experiment diagram and selected-input
   summary. Added native diagrams, domain/sharing rows and edit links; recaptured.
2. The initial input browser showed every available input above applied values.
   Discovery now opens through search, a domain or Add input; selecting an input
   closes the catalogue and exposes its editor. The default page shows applied
   inputs. Multiword and synonym matching are supported.
3. Generic information notices used the old blue treatment. Notebook notices now
   use neutral Pocket CAD colours; selection stays restrained vermilion.
4. The first margin explanation described LHS for a finite grid. It now adapts to
   Grid, LHS, independent Monte Carlo or explicit designs; recaptured.
5. Former account-settings links conflicted with route cleanup. Preferences and
   account switching now use a compact dialog. Preserved catalogue isolation,
   source-inspection, keyboard-close and reload tests pass.
6. Project cards originally read earlier journey counts. They now use fresh
   notebook counts and expose no retired building links. Create, edit, duplicate
   and confirmed deletion were checked with earlier catalogue storage retained.

No unresolved P0/P1/P2 visual or interaction findings remain within this prototype
scope. Production execution, physical model readiness and scientific validation
are separate acceptance dimensions, not inferred from visual QA.

## Verification

- 186 unit/component tests passed.
- Combined active browser suite: 31 passed (12 UI journeys and 19 mandatory owner
  download/round-trip cases). Final method-copy screenshot recapture also passed.
- TypeScript and production build passed.
- Six notebook asset tests and five original study-fixture tests passed.
- Notebook manifest: 37 files verified; original `/study-platform` has no diff.
- Pocket CAD: seven asset checks plus local README asset synchronization passed.
- Keyboard input discovery, explicit reference confirmation, stale review,
  incomplete-field recovery, mobile overflow and independent evidence were
  exercised. No numerical engine, sample expansion, physical preview, prepared
  plan or real server/Vera submission ran.

Owner validation used the compatible Python environment at
`/private/tmp/epsm-training-platform-20261022/.venv/bin/python`. The explicit
`npm run test:owner` gate fails if `EPSM_STUDIO_OWNER_PYTHON` is missing. Frontend CI
alone does not establish owner acceptance.


## Expanded building picker — 22 October 2026

Result: **passed**. This is an extension of the selected notebook direction.
The existing outline, paper, type and explanatory margin are the layout reference;
seven geometry choices and separate roofs are the requested interaction change.
The new drawings project owner geometry in the existing sage, terracotta and
paper palette. They do not approximate a scientific model from an illustration.

Evidence:

- [Desktop picker](docs/design/notebook-prototype/buildings-picker-desktop.png):
  1440 × 1024 viewport, device scale 1, scrolled to the top before capture.
- [Existing notebook / new picker comparison](docs/design/notebook-prototype/buildings-comparison.png):
  two unscaled 1440 × 1024 captures, comparing layout and typography across chapters,
  not a pixel-identical content claim.
- [Mobile picker](docs/design/notebook-prototype/buildings-picker-mobile.png):
  390 × 844 viewport, full document captured from the top.
- [Live in-app picker](docs/design/notebook-prototype/buildings-live-picker.png):
  all seven illustrated footprint choices, in the existing browser viewport.
- [Owner preview detail](docs/design/notebook-prototype/buildings-picker-owner-preview.png):
  actual owner-generated scene, with no simulation outcomes.

Desktop review confirmed the outline, paper boundaries, margin, type scale,
selection colour and drawing palette remain consistent with the existing
notebook. Mobile review confirmed three-column footprint choices, two-column roof
choices, dimension fields and stacked actions fit without horizontal overflow.
Keyboard Space chooses a footprint and switches preview views; focus stays visible.
Isometric, Plan and native Interactive 3D were exercised in the live browser.
Courtyard openings and unequal-height multipart geometry remain visible.

Repaired during verification: competing card inspections are queued behind active
form authoring; stale inspections cannot overwrite current geometry; unsupported
hip direction is hidden; removing a model clears its pending editor state;
sharing groups show the actual inherited value and can be explicitly cleared.
Incomplete edits recover without changing canonical owner documents. Owner
rejection remains visible and leaves applied geometry unchanged. Students can
explicitly discard pending edits.

Original training geometry, packages, protocol and pilot/full source files remain
unchanged. The original chapter offers Customize a copy rather than broad shape
editing. The custom copy receives its own identity and no inherited preview,
review, delivery plan or fixed expected count qualification.

Final checks: **221 unit/component tests**, **47 browser cases** (12 UI and 35
mandatory owner contract cases), the final sharing-group owner-export regression,
TypeScript and production build passed. Nine Python bridge tests include all 28
shape/roof combinations through composed owner readers/schema, using an explicit
multipart gap for pitched roofs. Two immutable-training checks and six notebook
asset checks passed; the 37-file original notebook manifest and original verified
archive remain unchanged. Pocket CAD and README asset integrity checks passed.
The existing production bundle size warning remains. No numerical engine,
physical preflight, case expansion, prepared plan or real server/Vera job ran.
No unresolved P0/P1/P2 interaction or layout issues remain in the requested scope.

## Geometry, conditions and project entry refinements — 22 October 2026

Result: **passed**. The existing notebook remains the visual reference. Independent
footprint and roof selection, inline editors, distribution drawings and the
Sweden-first weather catalogue extend the same paper, rules, icon and colour system.

- [Project chooser, desktop](docs/design/notebook-prototype/study-project-chooser-desktop.png)
  and [mobile](docs/design/notebook-prototype/study-project-chooser-mobile.png): Home
  requires explicit project context. With no projects, creation preserves the
  selected Assess, Compare or Explore entry. No study starts before recipe selection.
- [Geometry choices](docs/design/notebook-prototype/building-variants-desktop.png)
  and [owner compatibility matrix](docs/design/notebook-prototype/building-variants-matrix-desktop.png):
  checked pairs retain complete coupled owner geometry; exclusions require an
  explicit decision. Grid and within-design LHS/Monte Carlo semantics are explained.
- [Weather catalogue, desktop](docs/design/notebook-prototype/weather-map-desktop.png)
  and [mobile](docs/design/notebook-prototype/weather-map-mobile.png): the local
  Natural Earth basemap defaults to Sweden. Source longitude/latitude is WGS84;
  MapLibre displays Mercator. Source filters, station markers and keyboard-accessible
  lists stay available without external map tiles.
- [Selection summary, desktop](docs/design/notebook-prototype/weather-summary-desktop.png)
  and [mobile](docs/design/notebook-prototype/weather-summary-mobile.png): assigned
  weather, candidate years/TMY periods and pending SSP/RCP selections remain
  distinct. Clear controls and the same detailed Review summary were exercised.
- [Actual in-app weather view](docs/design/notebook-prototype/weather-live-sweden.png)
  and [project choice](docs/design/notebook-prototype/project-choice-live.png)
  confirm the implementation in the user's running prototype.

Repaired gable/hip drawings by excluding internal, back-facing and display-only
surfaces from the exterior projection, correcting depth order and retaining real
roof outlines without tessellation seams. Regression checks compare projected
coverage against owner scene geometry. Native interactive inspection retains the
complete scene. Applied input rows expand their editor in place; live analytic
distribution sketches illustrate the chosen domain without sampling. Full project
names wrap while the accessible native project selector remains usable.

The catalogue loader handles both HTTP-decoded JSON and raw gzip. A real browser
capture exposed and verified this transport distinction. Selection changes update
marker highlights without reloading the global source. Malformed or partial
recovery text stays recoverable and does not become a scientific document.

Final verification: **270 unit/component tests**, **65 browser cases**, TypeScript
and production build passed. Browser cases include actual downloaded owner
round-trips, all seven footprints, separate roofs, coupled variants, unchanged
training, project/account flows and weather summaries. **12 Python owner-building
checks**, two original-training guards, six notebook asset checks and six weather
metadata/provenance checks passed. The 37-file notebook manifest, original verified
archive and Pocket CAD assets remain unchanged. Desktop at 1440/1024px and mobile
at 390px, visible focus and keyboard interactions were checked. The existing
production bundle-size warning remains.

Catalogue acquisition, SMHI coverage/AMY compilation, future morphing and validated
weather insertion still need Studio service operations. Pending choices remain
outside applied owner documents. No engine run, sample expansion, physical
preflight, preparation or server/Vera submission ran. The original training preset
and earlier storage remain intact.

## Commit isolation — 27 October 2026

The notebook commit was checked in a separate snapshot of HEAD plus its staged
changes. Unrelated catalogue editing/import work remains in the working tree and
is not required by this commit. Relative import closure, TypeScript and the
production build passed with the retained Material Database. Nine browser checks
passed for complete project names, project management, all Home starting points,
the no-project journey, account isolation and login.

The isolated snapshot also passed 207 unit/component tests across 24 suites.
Three files were retried after correcting the temporary snapshot's linked
dependency access and cold worker startup; all assertions passed. Audit-only
test configuration changes were removed, with shipped configurations unchanged.

All 62 newly staged owner/source assets match their working bytes. Git attributes
disable line-ending conversion for hashed owner fixtures and weather receipts;
original CRLF source files are retained rather than reformatted. The locked npm
dependencies were restored without changing the lockfile. The local prototype is
served on port 4174 with the existing compatible building-authoring interpreter.
