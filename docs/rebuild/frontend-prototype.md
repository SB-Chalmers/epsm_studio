# Frontend prototype

This records the **20 October 2026 prototype milestone**, including later spatial
and catalogue additions. The current application follows the
[student study journey](student-study-journey.md): question-based drafts and
separately opened verified examples. The old timed simulator, mandatory baseline
chain, global evaluation defaults and synthetic resource telemetry are retired.
Their descriptions below are historical, not current execution capabilities.

## What works

The Pocket CAD light theme, bundled canonical fonts/icons and responsive shell
cover login, home, projects, materials, display settings and about. About uses the
header information icon and displays the canonical repository icons. The current
shell does not present simulated system resources or queued scientific jobs.
The catalogue uses selectable cards and grouped property panels,
following Data's Materials → Layers → Components → Elements → Construction Sets →
Archetypes hierarchy, with material shares, ordered composition and linked
references. Windows and glazing have separate catalogue tabs.
Materials is the default catalogue tab. The default Data library is a pinned,
offline EPSM Data release with 109 materials, 152 whole-window definitions and
97 archetype configurations, including their composition hierarchy and source
variants. Workspace contains private prototypes and the earlier demonstration
examples; All records combines the two libraries. Search, classification/state
filters, an explicit variant toggle and pagination keep the source library
browsable. Release, Git revision, native identity and source content hash remain
inspectable. Source panels use compact evidence qualifications; the separate native artifact
retains complete source records without repeating them throughout the display
graph. A 6 MB normalized-artifact test budget guards that boundary. Layer material slots
link back to their material definitions. Muted category colours are
consistent across cards, material shares and component sections; labelled
previews show area fractions and outside-to-inside layer thicknesses.
These checked-in source definitions require no Python process or sibling
checkout at runtime. CID login enters a demonstration account without an
identity-provider request. Project/model examples remain illustrative and
browser-local. Verified study results are separately identified retained owner
outputs; they are not generated from the browser's project fields.

The catalogue now supports new, duplicate, edit, preview and delete actions for
all eight entity types. A quick sidebar supports browsing; full previews and
structured authoring use wide floating dialogs, with full-screen dialogs on
mobile. Pocket CAD, category colours and the isometric composition previews are
retained. Editors support material shares, outside-to-inside ordering, explicit
construction roles and one authoritative construction set per archetype.
Pinned Data source records are read-only; duplicating one creates an editable
private prototype with the source provenance retained. Workspace demonstration
edits become account-local overrides; duplicates have independent IDs.
Browser-local records survive reloads. Reference checks prevent deletion of
definitions still used by another record, and validation errors retain the form.
Opaque U-values are declared references and are not recalculated by editing a
stack. The Data import retains complete format-4 definitions in a separate native
artifact; editing a private Studio prototype is not a native Data/Core exchange
or application bridge. See [catalogue import](catalogue-import.md) for pinned
inputs, refresh commands and offline verification.

Archetype previews and editors expose operating profiles, HVAC templates and
envelope performance as three independent, optional building-specification
sections. Their identities, supplied values, source references and modelling
notes stay attached to account-local edits and independent duplicates. Empty
numeric fields remain unspecified; an explicit zero remains a supplied value.
Partial definitions can be saved without silently completing the missing
sections. Validation rejects supplied contradictions and retains the form for
correction.

These specifications describe reusable assumptions rather than a building's
geometry or installed condition. Infiltration retains its rate unit and explicit
volume or area basis; a TABULA reference-volume rate is not model-volume ACH.
Operating-profile selection does not choose a ventilation topology, heating
carrier or recovery system. Published normal-use intensities need a compatible
load-reference area; office/school operation additionally needs an explicit
project calendar. Core remains responsible for schedule expansion, physical
validation and readiness. The prototype displays and persists these inputs; it
does not apply them to a building, compile a scientific model or change retained
study results.

The workspace whole-window examples use Data 0.6.0's pinned MF SE.02 reference definitions:
Existing Uw/SHGC/VT 2.2/0.70/0.75, Standard 1.22/0.50/0.65 and Advanced
0.85/0.45/0.60. Source paths, revision and provisional/proxy qualifications remain
attached. Glazing uses the separate WindowMaterial optical contract with
illustrative values. The source Data release exposes whole windows and no raw
glazing-material index; the Glazing tab explains that distinction and provides
an explicit workspace-authoring action. Studio does not infer gas layers, frame construction, pane mass,
SHGC or a complete window U-value. Carbon remains unavailable without a supported
factor and explicit quantity basis.

Projects and studies expose appropriate preview, duplicate, edit and delete actions
in their lists and workspaces. Project copies retain site inputs but start with
no runs or studies. New study copies are drafts without retained run references.
Editing a study never rewrites its original archived evidence. Named delete
confirmations explain the affected work. Historical queued/running labels do not
represent active jobs in this frontend.

Workspace catalogue carbon cards and inspectors use a bundled numeric subset of Boverket
Klimatdatabas 02.07.000 from the pinned Data revision recorded in
`frontend/src/data/boverket-snapshot.json`. Resource identities, original
kg CO₂e/kg units, GWP-GHG AR4 and typical/conservative production columns remain
visible with source links. The local adapter supplies per-m² assembly previews
using the demo thicknesses, densities and area shares; these are generic-family
assignments and illustrative quantities, not verified products or LCA results.
A1–A3, A4 and A5.1 remain separate. A5.1 is installation waste only. Missing
factors or quantities withhold the relevant result; archetypes have no invented
area total. Historical result fixtures and verified archives remain separate from
these previews.

To refresh the offline subset, review the source Data catalogue, then run
`node scripts/export-boverket-snapshot.mjs /path/to/epsm_data` from `frontend`.
The build consumes only the committed snapshot and distributes its provenance at
`licenses/BOVERKET-PROVENANCE.json`; no sibling checkout or Boverket API access
is required at runtime or in CI.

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

## Historical simulated study flow — retired

At the 20 October milestone, baseline and study jobs deterministically played
queued/running/completed/failed/cancelled states. RC required acknowledgement of
omitted context and self shading. EnergyPlus was a demonstration selection.
TMY, AMY and labelled illustrative future weather used account defaults, including
an initial 50-year carbon period. None of this playback is active in the current
application; its stored records remain read-only recovery evidence.

The earlier weather, renovation, robust and custom templates exposed a finite
scenario grid and named demonstration packages. They displayed baseline reuse,
playback executions and retries separately. Their ranking and frontier charts
were illustrative interactions. These analysis displays are superseded by the
current common inspection/export view; Studio does not rank or fit student results.

Historical results contain annual/monthly values and a **168-hour illustrative
sample**, with retained labels, assumptions and revision identities. Recovery
exports keep those labels and actual sample counts. They are not the verified
worked example's complete annual hourly results and cannot be relabelled as them.

## Storage and evaluation identities

All browser behavior crosses the asynchronous `StudioClient` boundary;
UI components do not import fixture records. Versioned IndexedDB records include
the active demo session and account-owned projects, preferences, package drafts
and recoverable authoring state. Switching accounts/logout clears transient
selection and checks ownership before returning records. Reset affects only the
current account's workspace. Browser storage can be cleared by the browser and
does not establish a security boundary or a server save.

Authoring recovery is separate from committing an input revision. Saving changed
inputs increments the project revision. Baselines retain building snapshots;
studies retain their baseline revision, complete scenario membership, package
choices and attempts in their historical records. Those stored arrays and
attempts remain unchanged when records are opened. New draft and raw-editor
recovery semantics are described in the current [student journey](student-study-journey.md).

Studio consumes the built `epsm_viewer` artifact pinned under
[`frontend/vendor/`](../../frontend/vendor/README.md), including source revision,
digests and licences. The adapter emits `epsm.scene/1` massing for visual preview.
Core remains the future authority for physical geometry and model readiness.
Builds also carry the canonical font/icon licences and Viewer provenance under
`dist/licenses/`. The pinned renderer retains its own light display controls; a package-owned theme
API remains future Viewer work.

## Verification and integration boundary

The historical milestone checked playback submission/retry/cancellation and its
illustrative comparison displays. Current acceptance follows the
[student study journey](student-study-journey.md): authoring/recovery, preserved
historical records, retained evidence, exports and responsive/keyboard behavior.
Catalogue, geometry, EPC/bulk-edit, ownership and design-asset checks remain
separate from scientific execution evidence.

The archetype-specification journey exercises workspace example editing,
specification/provenance previews, reload persistence, independent duplication
and rejected contradictory inputs with retained form values. These checks cover
the browser authoring contract; they do not validate a native Data/Core handoff.
Imported Data checks additionally verify source counts, unique identities,
composition links, immutable sources, private copies and account isolation.
CI verifies the committed artifact digests, reference graph and native format-4
bundle offline. The source-library journey covers classification/variant
filtering, composition navigation, read-only controls and private duplication.

There are no live Python calculations, building-data requests, SAML handoffs,
weather generation, production queue or server-resource inspection. Building
evidence and demonstration catalogue examples are illustrative. Historical job
outcomes stay labelled illustrative; the retired resource readings are not shown
as live telemetry. Pinned Data catalogue values retain their own source
qualifications and do not establish a real building's installed condition. The
OpenFreeMap basemap is the only public data service used by the prototype;
attribution remains visible.

Next milestones in the [production plan](plan.md) replace the client adapter
incrementally: backend persistence and enforced ownership, real SSO, native Data
authoring/application and Database evidence, Core model construction/readiness, smhi2epw
weather and bounded durable scientific jobs. Production deployment and legacy
retirement remain separate milestones.
