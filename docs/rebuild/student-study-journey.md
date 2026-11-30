# Student study journey

This frontend increment replaces the mandatory project baseline/scenario/results
chain with a study workspace. It does not add a service, authentication provider,
queue, weather acquisition or scientific execution.

## Start from a question

Project navigation is Overview / Buildings / Studies. Choose Assess, Compare or
Explore, then a recipe from the [capability-backed matrix](study-capabilities.md).
Recipes are presentation presets over owner templates, not new scientific types.
The chooser's expandable comparison lists inputs, method, assumptions, intended
results view and worked-example availability separately.

A project can start with a name and no buildings or location. Add buildings later,
select an illustrative map sample or draw a custom building when the question needs
them. Adding buildings to an empty project keeps that project's identity and can
return to the study that requested them. Project creation does not assign a
physical model or require a separate baseline evaluation.

Setup guides Buildings → Experiment → Conditions and outputs → Review. Revisit
sections freely. Existing project geometry, catalogue and evidence editors remain
available. Project prototype buildings enter new specifications as unresolved
subject references; Studio does not invent a Core Building from illustrative data.

Parameter domains, distributions, selectors and scopes use pinned Workflows input
descriptions. LHS begins with uniform distributions; Monte Carlo starts unresolved
until an explicit distribution is selected. Shared, per-building and per-group
scopes remain explicit. Advanced JSON editing preserves the complete owner document.
Fixed assessments and comparisons do not show irrelevant sampling controls;
method, sample count, seed and distribution controls appear where the chosen
design needs them. Named material alternatives retain complete owner inputs.
Local checks concern finite JSON, required labels and input syntax; scientific
validation, physical readiness and case expansion remain owner responsibilities.

Unapplied JSON and numeric text is recovered in editor buffers outside `StudySpec`.
Invalid or unfinished text can survive section changes and reloads without becoming
a scientific input. Apply a field to include it in the document, or discard it
explicitly. Saving or downloading a study does not silently apply those buffers.
Presence reminders identify fields to revisit; they do not declare a draft ready
for execution.

The Run section explains that authored drafts require platform validation and
execution, and exports their portable specification. There is no timed fake queue.
The existing independent Jansen and renovation-search APIs are not represented as
integrated runnable recipes.

## Verified examples and immutable evidence

The worked example is a retained comparative study: baseline, replacement windows,
and windows plus wall insulation, each evaluated with RC and EnergyPlus. It uses
one synthetic teaching building and a recorded 2023 calendar with 8,760 hours per
evaluation. Its declared impacts use a 30-year period and documented teaching
assumptions; this is execution evidence, not measured-building validation.

Opening it creates a separate study using its original question and frozen workflow.
The student's existing draft, applied inputs and unapplied editor text stay intact.
Original study, plan, case, evaluation, attempt and archive identities stay in the
results and downloads.
Assessment/engine recipes can filter this same archive without relabelling it as
a newly executed experiment. Effects, uncertainty and multi-weather recipes have
draft authoring but no supplied verified result example.

Worked examples use friendly application display labels while keeping the imported
name, research protocol, complete specification and identities unchanged. Editing
a name or question takes precedence over that display label; duplication and
delete confirmation use the same visible name.

Complete workflow JSON is fingerprinted with generic canonical serialization.
Changing any scientific field detaches matching results; earlier run references
remain accessible. Cosmetic edits do not detach results. No values are scaled,
resampled or reused for merely similar inputs. A stale asynchronous example load
cannot overwrite a saved revision, and a pending preview cannot mark an edited
draft as matching.

## Inspect and export

The common result screen has output-specific coverage, an evaluation table,
filters for axes with multiple values and an explicitly opened evidence inspector.
A Sample column is omitted when it repeats Scenario in every row. Building,
weather, engine and independent status information remain available. The table displays
recorded scalar metrics with original units and accounting boundaries. Failures,
missing outputs and incomplete impacts remain visible and unknown values stay
unknown. No Pareto, robust ranking, fitting or statistical interpretation is done
in this flow.

The default output columns show heating and total declared impacts where available;
the output chooser can show every recorded scalar column. Reset filters and the
empty-selection action restore the complete row selection. Metadata and case-evidence
errors have explicit retry controls without loading hourly arrays or archives.
The horizontal table has a labelled keyboard-focusable region and a narrow-screen
scroll cue. The case inspector lists every recorded scalar output and unit,
including hidden table columns, alongside requested-output coverage.

Download study data supplies a prebuilt ZIP containing the unchanged portable
archive. Secondary CSV/JSON downloads include the complete
hourly heating CSV, specification, coverage, attempts, design/input table,
assessment details and data dictionary. Selected-table CSV exports the selected
rows with **all** recorded scalar columns, including columns hidden in the table,
plus identities, coverage, units and boundaries. Full downloads
always retain the complete example regardless of filters. Spreadsheet text is
escaped, and raw numeric precision is retained in exports.

The initial result index contains no hourly arrays. Case details load on explicit
inspection; archive and series downloads use ordinary links. Large assets and
arrays are never stored in IndexedDB or assembled into a ZIP in the browser.

## Interfaces and compatibility

`StudioClient.journey` owns capability/template reads, draft CRUD/revision checks,
example association, retained preview and lazy result/detail reads. The frontend
transport types wrap owner JSON; they do not establish another physical schema.
The fixture importer calls installed public Studies/Workflows/EPSM APIs only. Its
offline checker needs Python's standard library and committed assets, not sibling
checkouts or private package access. See the capability matrix for regeneration.

Workspace format 1 migrates additively to 2. Old studies, baselines, snapshots and
recovery keys are preserved as illustrative history; no scientific specification
is fabricated from them. The simulated queue, read-time result generation and
resource telemetry are retired. Opening records does not advance historical
queued/running states, invent completed values or alter attempts. New workspaces
do not seed simulated evaluations. Existing historical records remain available
through an explicit recovery route and retain illustrative export labels.

Settings contains browser display preferences and workspace information. Engines,
weather, assessment periods and output requirements belong inside each study.
Previously stored scientific preference fields remain preserved as historical
data; they do not silently configure a new experiment.

New study recovery uses account-scoped `journey-editor:`
keys. Deletion clears only relevant recovery keys, duplication clears retained
run references, and project/account ownership is checked at the adapter boundary.
This browser separation remains a prototype, not production access control.

Old query-string study links redirect to the corresponding new workspace or
illustrative history. The old Baseline URL is a history route; the separate
project Results route now leads to studies. Users inspect results within a study.

## Local acceptance

Run the frontend suite/build, affected Playwright journeys, fixture checker/tests
and Pocket CAD asset checks. They cover all recipes, recovery and migration,
workflow matching, async races, retained history, partial outputs, selected exports,
responsive/keyboard behavior and lazy network requests. New icons are separately
versioned and generated from native grids; repository artwork is unchanged.

No engine rerun, backend deployment or additional CI workflow is required. The next
integration replaces the asynchronous adapter with service calls and moves richer
portable export operations into Studies when needed; Studio continues to own only
web adaptation and presentation. Record acceptance results against the final
committed application source; earlier milestone counts do not establish this
revision's checks. The retained example remains the scientific evidence source;
frontend checks do not establish that arbitrary authored drafts were scientifically
validated or executed.

See the [student flow review](student-flow-review.md) for the cleanup findings,
accepted screenshots and local verification evidence.
