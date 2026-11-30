# Notebook study prototype

This is a browser authoring and interaction prototype, dated 22 October 2026.
The notebook keeps a composed `epsm-study-spec/1` document and its embedded
`epsm-workflow/1` document together. Local review and delivery records are
application metadata; they do not establish physical readiness or a scientific
execution plan. Authoring changes retain earlier evidence under its original
identity.

## Authoring and recovery

`src/notebook/registry.ts` is the presentation catalogue. Its four IDs are
`performance`, `scenarios`, `effects` and `uncertainty`; optional preset identity
is application state, never a new owner study type. Buildings/portfolio, engine
selection and requested outputs remain independent. Question, buildings, inputs,
design, conditions, outputs, review and execution are addressable chapters. Fixed
assessment can proceed directly to Review without visiting input variation or
sampling. Unsupported sections do not become completion obligations.

`StudioClient.notebook()` selects the account-scoped prototype adapter. New
projects begin with no notebook drafts. Canonical documents, incomplete form
buffers, pending catalogue selections, review records and illustrative delivery
receipts are separate. The `epsm-studio-notebook-v1` database leaves previous
storage and catalogue state intact. Reset deletes only this prototype’s notebook
records. Scientific changes remove stale derived document IDs and invalidate
review/report correspondence. Exact imported workflow text is exported unchanged
while its scientific content remains unchanged, including after metadata edits.

Physical discovery uses one presentation registry with domain labels, synonyms,
canonical bindings, native units and supported modes. Students use **Fixed /
Compare choices / Vary a range**; scope, bounds and full definitions are disclosed
inside each input. Display units never replace owner unit identifiers. Incomplete
numeric text remains recoverable and cannot silently become zero. Applying one
input clears only that input’s buffers.

The training preset contains three complete owner Building templates, four
construction sets, twelve complete airflow definitions, two schedules, three
context requests and five supplied climates. LHS samples complete choices inside
each design. Pilot/full changes update the sample setting and declared protocol
counts without expanding or executing designs. The custom daily schedule form
authors a complete 24-value ScheduleSpec with no hidden annual/calendar overrides.
Named alternatives retain complete Building definitions. The biobased preset
changes one sourced wall material at fixed 150 mm thickness; it does not establish
renovation history or automatic equal-U equivalence.

## Ownership and missing operations

| Student control | Existing owner capability | Boundary or missing operation |
| --- | --- | --- |
| Recipe, question, assumptions | Studies `StudySpec`, existing parametric type | Recipe/preset IDs remain presentation metadata |
| Complete templates and named alternatives | EPSM `Building.from_dict`, Workflows subjects/scenarios | Map/drawing and generic catalogue-to-Building conversion deferred |
| Fixed values and finite/range domains | Workflows model inputs, ParameterSpec, selectors and sampling | Browser does not sample or decide physical applicability |
| Fabric choices | Data complete ConstructionSets | Generic catalogue conversion, post-geometry semantic layer selection, equal-U matching and renovation-layer history deferred |
| Windows | Whole construction packages | Independent glazing updates across existing and regenerated windows unavailable |
| Ventilation | Core complete AirflowSpec | No fabricated HVAC fan/equipment/delivery definitions |
| Daily occupancy | Core ScheduleSpec | Annual/calendar profiles can be retained through complete imports; no browser resampling |
| Independent uncertainty | Workflows Monte Carlo distributions and bounds | Correlation, sensitivity indices, optimisation and calibration excluded |
| Weather/engine pairing | Existing fixed/explicit workflows with `baseline=false` | Paired conditions do not select a scientifically correct engine |
| Requested outputs | Workflows outputs, owner engine settings | Additional outputs/LCA require complete owner prerequisites; unknown coverage stays unknown |
| Review evidence | Existing owner compact preview format and exact source SHA-256 | Reports are imported; no browser physics, preparation or engine execution |
| Dataset and delivery | Existing verified Studies dataset/archive exports | New server service, production Local/Vera launcher and DuckDB exporter unavailable |

Baseline differences require an explicitly selected reference for each varied
input and an owner-frozen reference with compatible retained evidence. An absolute
comparison does not imply a baseline. Authoring completeness, document validity,
authoring diagnostics, physical preflight, preparation and execution remain
separate review states. A report from an edited workflow has its count/readiness
claims hidden. Matching membership counts do not establish physical readiness.

## Review and delivery

Execution follows Review. The delivery component checks both the saved review
revision and its exact workflow source against the current setup. A direct
execution route with a missing or stale review offers a return to Review.
Scientific edits make earlier delivery choices stale. A retained choice is
identified as illustrative and never contains a result or archive reference.

The server option shows an explicitly labelled queue, active state and completion
playback. Cancel stops that playback. It does not contact a server, prepare a
plan, execute an engine, submit to Vera or create numerical output. Playback
completion leaves the authored study's results empty.

Local and Vera options create actual ZIP downloads containing the current
`study.json`, identical embedded `workflow.json`, prototype metadata, a README
and a deliberately disabled Python example. ZIP creation is ordinary browser
file packaging. The example exits without performing preparation, execution or
submission. The files explain missing weather/source assets and the need for a
compatible platform environment and owner resolution after relocation. The kit
contains neither a scientific result archive nor a DuckDB database. No invented
universal launcher substitutes for owner validation and execution.

## Result sources

The common result table starts on **This study**, which has no executed results.
Two explicit source switches allow the rest of the result interface to be
explored without associating data with the authored setup:

- **Demonstration data** has its own source, study, plan and case identifiers,
  fixed display values and declared teaching inputs. Its label is
  “Demonstration data — not calculated from this setup.” It stores no draft
  fingerprint. Missing, failed and unrun rows remain visible. Its CSV exports
  identify the data as demonstration values; no scientific archive or hourly
  series is offered.
- **Verified example** reads the existing six-evaluation
  `/study-platform/examples/renovation-paired/index.json` only after selection.
  Original study, plan, archive, evaluation and attempt identities remain
  attached. The example is a different frozen setup, with its original
  assumptions and provenance. It is never attached to an authored draft or
  prototype delivery receipt.

Both sources use the same filtering, ten-row pagination, explicit unknown values,
requested-output coverage and case inspector. Execution status, engine acceptance
and output availability remain distinct. A selected-table CSV retains source
identity and all recorded columns. Verified native files remain direct downloads
and start only on user selection. Native arrays and archives are not prefetched.
Case evidence is loaded only when a case is inspected, and its identities are
checked against the selected row. Loading and error states do not substitute a
different result source.

## Scientific handoff boundaries

Studies owns the study protocol, archives and dataset export. Workflows owns
sampling, bindings, expansion, validation, preparation and execution. Core/EPSM
own physical model operations and Data supplies definitions. Browser forms and
the delivery prototype perform none of these calculations. The candidate
training-data specification has 6,000 physical designs and 60,000 evaluations;
context is sampled within a design rather than multiplying this count. Its
60-evaluation pilot passed physical preflight, but no numerical engine ran and
full physical expansion was not established. Local review or playback must not
be presented as stronger evidence.

The implemented owner dataset format is CSV/JSON with optional original hourly
signals, not Parquet or a fabricated DuckDB file. Missing values remain unknown.
Complete building/group/sample/scenario/state/weather/engine/pair identities
must travel with external ML work. A sample label alone is not a design identity.
The dataset references its scientific archive; share that archive when complete
frozen models, weather and native artifacts are needed. Studio does not assign
training/test splits, rank models or claim prediction accuracy.

The five supplied climate files are TMYx teaching EPWs. Their 2023 calendar is a
simulation calendar, not actual 2023 observations. In particular, the retained
filename `udevala.epw` has a Ljungskile station header. Source filenames and actual
station labels must remain distinguishable.

## Checks

`frontend/src/test/notebook-evidence.test.tsx` checks empty authored results,
independent demonstration inputs and exports, explicit lazy source/case reads,
original verified identities and downloads, unavailable evidence, stale-review
gating, cancellation of mock playback and ZIP payload preservation. The ordinary
frontend type check covers the complete notebook. The active browser tests cover
draft recovery, adaptive assessment, explicit references, keyboard/mobile layout,
independent sources, archive identities, actual downloads and stale delivery.
The preserved catalogue tests cover provenance and account isolation through the
compact Preferences control.

`npm run test:owner` is the separate mandatory scientific-document acceptance
gate, requiring `EPSM_STUDIO_OWNER_PYTHON`. It captures actual browser downloads
for all presets, numeric/discrete/normal domains, coupled packages, named
alternatives, training size switching and a custom ScheduleSpec, then invokes
the composed owner schema and public readers. Missing prerequisites fail the
gate; ordinary frontend CI does not imply owner acceptance. The owner gate never
expands designs or runs physical preview, preparation or simulation.


## Expanded building picker (22 October 2026)

The general Buildings chapter now creates Rectangle, L-, U-, T- and H-shaped
footprints, enclosed courtyards and multipart buildings with unequal-height
annexes. Common and shape-specific dimensions are fixed starting-model values.
Flat, mono-pitch, gable and hip roofs are separate controls; pitch and supported
direction fields are progressively disclosed. Pitched roofs use an unconditioned
cold attic. Touching multipart pitched roofs are rejected by the owner; students
can explicitly separate the parts with the annex gap control.

`NotebookAdapter` exposes catalogue, author and inspect operations. The local
Vite bridge calls `scripts/notebook-building-author.py` through the configured
`EPSM_STUDIO_OWNER_PYTHON` interpreter, with JSON over stdin, no shell, a bounded
request queue and cancellation. It uses the public owner Building reader,
geometry setter, Footprint/BuildingPart/GeometrySpec/RoofSpec and inspection
scene operations. This is a prototype local service boundary; a static production
bundle does not implement it. Unsupported owner environments fail visibly.

A complete canonical Building replaces a subject only when the student presses
Add building or Apply building changes. Incomplete fields stay in recoverable
editor buffers. Geometry owner rejection leaves the current scientific document
unchanged. Unrecognised imported geometry remains visible and unchanged, with
form editing unavailable rather than an approximate conversion. Existing fabric,
operation and airflow definitions are preserved when geometry changes. Saved
shape names and form requests remain presentation state, outside owner documents.

Pocket CAD previews project actual owner scene faces into isometric and plan
views. Plans preserve courtyard gaps and multipart footprints. Interactive 3D
uses the pinned EPSM Viewer and exposes the scientific inspector on demand.
Drawing generation is not physical readiness, case expansion or execution.
Existing study input ranges can override fixed starting dimensions during owner
preparation; the picker does not silently rewrite those domains or qualify them
for new geometry.

The original training preset keeps its three supplied subjects, packages,
protocol and pilot/full assets. Customize a copy creates a separately identified
custom study with inherited scientific inputs, removing derived study/workflow
IDs and fixed expected counts. The source remains untouched. Neither the original
training counts nor its former readiness evidence qualify the custom geometry.
Additive assets live under `public/building-authoring/`; original
`public/study-authoring/` integration assets retain their provenance and bytes.

The building owner gate captures browser downloads for all seven shapes and all
roof forms, then uses the existing composed owner round-trip checker. Additional
checks cover true dimension recovery, invalid-owner refusal, copy isolation,
keyboard/mobile layout and immutable original training bytes. The Python bridge
suite checks all 28 shape/roof combinations with explicitly separated multipart
pitched roofs. No sampling, physical preflight, prepared plan or engine run is
part of these checks.


## Geometry, input editing and Conditions refinements

The isometric preview now shows the opaque exterior shell, excluding internal
contact/slab faces and back faces. Its depth matches the projection axis. Roof
plane tessellation edges are hidden while real ridges and eaves remain visible.
The native inspector retains the full scientific scene; owner inputs are unchanged.

Parametric recipes expose independent footprint and roof multi-selection.
The owner authors each selected pairing with explicit per-part roofs. Supported
pairs compile into the existing categorical `geometry.parts` binding, targeted
to one subject. Grid enumerates accepted pairs; LHS and Monte Carlo sample a
pair within each design. Pairs stay coupled, and rejecting combinations changes
marginal probabilities. Exclusions require an explicit authoring choice. A failed
service response remains unavailable rather than incompatible. Existing sample
settings, numeric domains, reference state and other subjects are retained.
Whole-geometry/shared-roof conflicts and multipart/single-part domain limitations
remain explicit. No length/width sampling binding is invented. Training source
assets remain immutable, with changes made in a custom copy.

Applied physical inputs expand directly beneath their own row. Discovery opens
new inputs beside the discovery controls. Range editors display analytic relative
density sketches for uniform, log-uniform and normal assumptions, with declared
bounds and policy. No samples or probability estimates are generated by these
sketches. Blank values remain recoverable editor state.

Conditions now follows locations → datasets/years → optional future climate.
The source catalogue snapshot includes global OneBuilding TMYx metadata and SMHI
observation stations. Its scope excludes other national and future OneBuilding
collections. Published TMY archive variants are distinguished from candidate AMY
years; observation spans do not establish complete weather coverage. No source
weather archive is prefetched. External catalogue and future-morph selections
stay outside canonical owner documents until a supported resolution operation is
connected. Existing supplied EPW requests remain available and valid.

The map defaults to Sweden. Source station coordinates remain WGS84 geographic
longitude/latitude (EPSG:4326); GeoJSON stores longitude first. MapLibre explicitly
uses Mercator (EPSG:3857) for display. The offline Natural Earth land/country
basemap has pinned source hashes and public-domain receipts. GPU point clusters
handle the global catalogue without thousands of React map nodes. The location
list remains accessible when WebGL is unavailable. Map display projection does
not reproject scientific building geometry or alter weather station metadata.

Bulk selection and clearing act on the current source/filter or the pending
selection. The weather summary distinguishes assigned owner requests from
unapplied location/year/dataset and future-climate choices, and is also available
in Review. SSP and RCP selections keep their actual owner identifiers. Future
scenario labels are climate periods, not observed years or executed weather files.

Home’s Assess / Compare / Explore paths ask for a project explicitly. With no
projects, the create-project form retains the chosen entry and continues to its
recipe picker after creation. Starting inside an existing project keeps that
explicit context. Full project names are displayed in the header; the project
selector retains native keyboard behavior.
