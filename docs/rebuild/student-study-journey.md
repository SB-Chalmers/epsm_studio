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

Setup guides Buildings → Experiment → Conditions and outputs → Review. Revisit
sections freely. Existing project geometry, catalogue and evidence editors remain
available. Project prototype buildings enter new specifications as unresolved
subject references; Studio does not invent a Core Building from illustrative data.

Parameter domains, distributions, selectors and scopes use pinned Workflows input
descriptions. LHS begins with uniform distributions; Monte Carlo starts unresolved
until an explicit distribution is selected. Shared, per-building and per-group
scopes remain explicit. Advanced JSON editing preserves the complete owner document.
Local checks concern finite JSON, required labels and input syntax; scientific
validation, physical readiness and case expansion remain owner responsibilities.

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

Opening it explicitly replaces the draft's scientific setup with its saved workflow.
The student's cosmetic name/question may remain. Original study, plan, case,
evaluation, attempt and archive identities stay in the results and downloads.
Assessment/engine recipes can filter this same archive without relabelling it as
a newly executed experiment. Effects, uncertainty and multi-weather recipes have
draft authoring but no supplied verified result example.

Complete workflow JSON is fingerprinted with generic canonical serialization.
Changing any scientific field detaches matching results; earlier run references
remain accessible. Cosmetic edits do not detach results. No values are scaled,
resampled or reused for merely similar inputs. A stale asynchronous example load
cannot overwrite a saved revision, and a pending preview cannot mark an edited
draft as matching.

## Inspect and export

The common result screen has output-specific coverage, an evaluation table,
filters for varying axes and an explicitly opened evidence inspector. Redundant
sample labels are hidden when they duplicate scenarios. Heating and total impacts
are initially shown; students can select any recorded scalar outputs. Reset
filters clears a presentation-only selection. Metadata and evidence errors offer
explicit retry controls. It displays
recorded scalar metrics with original units and accounting boundaries. Failures,
missing outputs and incomplete impacts remain visible and unknown values stay
unknown. No Pareto, robust ranking, fitting or statistical interpretation is done
in this flow.

Download study data supplies a prebuilt ZIP containing the unchanged portable
archive and accessible CSV/JSON evidence. Secondary downloads include the complete
hourly heating CSV, specification, coverage, attempts, design/input table,
assessment details and data dictionary. Selected-table CSV exports exactly the
visible row selection, with all scalar columns, identities, coverage, units and
boundaries, regardless of which output columns are displayed. Full downloads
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
is fabricated from them. New study recovery uses account-scoped `journey-editor:`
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
web adaptation and presentation.

### Verification of this increment

Local checks on 22 October 2026 passed:

- Combined checkout: 139 unit/component tests, 22 browser journeys and production
  build. Project-management/recovery checks also passed after their final integration
  adjustments.
- Isolated feature candidate, excluding the pre-existing catalogue work: 72
  unit/component tests, production build and all 17 applicable browser scenarios.
  One recovery assertion was corrected to await the discard completion message;
  the affected scenario then passed without changing application behavior.
- Fixture integrity: 297 archived files, six evaluations and 52,560 hourly records;
  five offline harness tests passed. Regeneration through installed public owner
  APIs was byte-identical.
- Pocket CAD asset integrity and README-copy checks passed; two negative journey
  icon checks passed and existing repository artwork remained unchanged.

The retained example is the evidence source. These frontend checks do not claim
that arbitrary authored drafts were scientifically validated or executed.
