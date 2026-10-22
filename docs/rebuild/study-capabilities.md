# Student recipes and retained scientific results

Studio presents research questions over the platform's existing methods. A recipe
configures a workflow; it is not another scientific implementation. The first
frontend journey supports guided setup followed by freely editable study sections.
Arbitrary edits remain unexecuted drafts. Only an exact match to the retained
example's complete workflow can open its verified run.

## Capability-backed recipe matrix

Every executable study needs resolved buildings, assigned weather, explicit
engine settings and declared output requirements. A single building or portfolio
uses the same lifecycle. Independent input scope may be shared, per building or
per group; group scope requires identified groups.

| Recipe | Minimum inputs | Existing owner method | Assumptions | Result-table preset |
| --- | --- | --- | --- | --- |
| Assess performance | Building, weather, engine/settings, outputs | Fixed workflow with no parameters | Physical inputs fixed; engine limitations remain explicit | Building and engine rows |
| Compare alternatives | Reference state, alternatives or parameter design, baseline values, weather/engine | Comparative template; finite grid, LHS or Monte Carlo candidates | Pair the same building/weather/engine; material-backed renovations retain their own histories | Baseline and alternative rows |
| Explore input effects | Registered ranges/choices, count/seed for LHS, fixed model/weather/engine | Existing grid or Latin hypercube through Workflows | Independent inputs; categories are not continuous; variation is not a formal sensitivity index | Realized input values and absolute outputs |
| Explore input uncertainty | Explicit distributions/domains, count, seed, bounds policy | Independent Monte Carlo template | No correlation; assumptions do not establish convergence or confidence intervals | Samples and absolute outputs |
| Compare weather | At least two weather cases, source/calendar/scenario evidence, subject assignments, fixed physical model | Existing weather-case expansion and explicit provider resolution | Source calendar differs from future climate period; supplied TMY supported, TMY generation unavailable | Weather and engine rows |
| Compare engines | Shared physical state/weather/calendar, both explicit engine settings, common outputs | Paired RC/EnergyPlus expansion and strict owner comparison | Difference does not establish accuracy; units/calendar/coverage must agree | Paired engine rows |

Formal Jansen sensitivity and bounded renovation search already exist as separate
Workflows operations. Their integration into composed study authoring remains
separate. Studio does not infer sensitivity from LHS, rank alternatives, select
an optimum, fit models or create scientific comparison calculations.

## Pinned discovery

`frontend/public/study-platform/` contains generated templates, composed study and
workflow schemas, 312 binding descriptors, owner output descriptors, six recipe
descriptions and source provenance. Owner descriptors retain their original
schemas, units, selectors, supported status and unavailable reasons. The output
catalogue describes the exact retained baseline and settings; it does not promise
those outputs for an arbitrary edited building.

The source cohort uses EPSM 0.4.0 at tested final development merge
`3bcfc487b1fafd0c45d5bf9e30268ef89658d232`, with released peers:

| Package | Version | Immutable revision |
| --- | --- | --- |
| Core | 0.8.2 | `1ea867d849b808bc9f879f2fb740c54a51754295` |
| RC | 0.9.0 | `8837d3e8afd2d5be70172fd88d74598f1eba74ff` |
| Workflows | 0.4.0 | `433a8b6d461ad2016e6f8c046aeaeb16b2861787` |
| Studies | 0.4.0 | `d38ffc053cc4e9f88cb86e15018bf6ce309a65a9` |
| Data | 0.6.0 | `bc8449402b9e0dbe0ea85ff76c954cf36d209f86` |
| LCA | 0.2.0 | `00141d0500e717b4f18a9d69e158f0af2aae1934` |
| DB | 0.3.0 | `9e29a575f5495b76d5a8553bbe6e20dd4f0e1ff0` |
| smhi2epw | 1.3.0 | `6792b2a4d1bc6a7bdcd1bd77b35dd0ff704f2b29` |

The manifest records original wheel hashes. EPSM's development-wheel provenance
is retained rather than relabelled as a subsequently published artifact.
`NOTICE.txt` retains available owner distribution license notices and records
that the historical Data/DB wheels omit a notice file, without inferring one.
Optional acquisition availability in the snapshot describes the source environment,
not a service installed inside this frontend. Filled fields establish draft
completeness only; readiness, physical validation and case expansion belong to
Workflows/EPSM. Correlation, heated attic, arbitrary detailed zoning, measured
opening polygons, facade/wall offsets, behavioral window opening, TMY generation
and generic U-value-to-construction recipes remain explicitly unavailable.

## Verified example and matching

One worked example retains the original synthetic building, Goteborg 2023 EPW,
baseline, replacement windows and windows plus wall insulation, evaluated with
RC and real EnergyPlus 24.2. It contains six complete evaluations and 8,760 hourly
heating values per evaluation. The source was verified on 21 October 2026.
The 30-year declared impacts retain material modules and explicitly assumed
teaching carrier/removal factors. This is software handoff evidence, not measured
building validation.

The original StudySpec identity is
`cb9b49445af6f6d94e0dafdf04bcc14b89a2d2d25e58aef75cfbb86847f7ca2e`.
The original archive identity is
`f040579cdc04749c63e4c25a61ba641e85059aee7eed966858f40a54d70937e6`.
Performance, alternatives and engine recipes may view this same original run;
the underlying comparative template and spec are never rewritten to claim that
three new experiments executed. Effects, uncertainty and multiple-weather recipes
have no supplied verified result and remain draft authoring routes.

Matching compares the full owner workflow as generic canonical JSON. Changing
physical inputs, subjects, alternatives, parameter definitions, weather, settings,
required outputs, baseline or execution settings detaches the current draft from
the example. A title, research question, note, UI section or result filter does
not change the executed workflow. Earlier runs stay attached to their original
frozen specifications; filters select existing rows without creating evaluations.

## Common result view and exports

The compact index has one row per original building/case/weather/engine, plus
separate execution status, engine acceptance, requested-output coverage and LCA
status. Scalar metrics retain owner names and units. Opening the table loads no
hourly arrays. Per-case JSON is loaded explicitly for frozen metadata, calendar,
assessments, signals and attempt history.

Downloads include summary, frozen-design, coverage and attempt CSVs, full hourly
heating CSV, assessment JSON, a data dictionary, units/provenance JSON, frozen
StudySpec and complete portable archive ZIP. Hourly exports retain the actual
local-standard-time ISO calendar, not sample hour numbers. CSV text that might
be interpreted as a spreadsheet formula is apostrophe-prefixed; ordinary numeric
values retain their sign. Missing data is blank/null, never zero. No UI metric
scaling or generated replacement results are used.

The ZIP contains all 297 original referenced files plus the original completion
manifest, without changing their bytes. Other retained native signals, full
weather, model inputs, factor evidence, outputs and logs remain there. Extract
and use `StudyResults.open("archive")` to continue independently. Delivered energy
covers space heating and fans; cooling, DHW and plug loads are separate. The
table does not silently claim a whole-building delivery boundary.

## Refresh and offline verification

From `frontend`, the dependency-free checks are:

```sh
python3 scripts/build-study-fixtures.py --check
python3 -m unittest discover -s scripts -p 'test_study_fixtures.py' -v
```

The checker verifies artifact SHA-256/size, the shared result transport contract,
recipe availability, six original evaluations, 52,560 hourly rows, stable source
identities and every referenced original file inside the ZIP. It needs no private
package installation, credentials, network or scientific engine.

To regenerate, use the original pinned installed source cohort and its verified
study-platform scenario/receipt. The importer calls public discovery, archive and
plan inspection APIs; it never executes engines or acquires weather:

```sh
/path/to/pinned/environment/bin/python -I -B scripts/build-study-fixtures.py \
  --source /path/to/final-epsm-dev-01-py311/scenarios/study-platform \
  --cohort-receipt /path/to/final-epsm-dev-01-py311/receipt.json
```

Add `--check` to regenerate into a temporary directory and compare all output
bytes against the committed manifest. ZIP entry ordering, timestamps and original
contents are deterministic. Review source revisions, assumptions, schema changes,
coverage and exported values together before accepting a new snapshot.
