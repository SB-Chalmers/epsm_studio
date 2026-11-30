# Student flow review — 22 October 2026

The student journey is now question-led and keeps authored drafts separate from verified teaching evidence. Obsolete simulation, baseline submission, ranking and chart surfaces have been removed. Saved historical records remain readable and exportable; browsing cannot advance them as jobs.

## Scope and evidence

Combined UX and accessibility review of the local React frontend, from demo login through project creation, study authoring, example inspection and export. Current-run screenshots were captured before implementation and after fixes at 1440 × 1000 and 390 × 844. The review also used source dependency inspection, persisted-data regressions and keyboard/browser journeys. Pocket CAD remains the existing design system.

Before evidence contains 37 screenshots. After evidence contains 44 screenshots, including two final mobile viewport proofs. Each capture manifest records its URL, viewport and capture time. Only stable, rendered screens are used as evidence; loading frames and the initial ambiguous full-page fixed-dialog capture are not accepted as modal-layout proof.

## Journey health after fixes

1. **Demo login — clear within prototype scope.** Demo identity and browser-local persistence remain explicit. This review does not establish production authentication or permissions.
2. **Home and project overview — coherent.** Current studies form the primary activity. Synthetic system resources and the old project-baseline chain are removed. A study question is the first overview action.
3. **Create project — simplified.** Name and description appear first. Students can add buildings later and move directly to a study question. Existing unfinished project drafts are recovered without resetting them.
4. **Buildings and evidence — connected.** Empty projects can add buildings to the same project. Reviewing buildings from a study offers Return to study; dirty inputs are saved before that return. Browser field review makes no engine-readiness claim.
5. **Intent and recipe choice — coherent.** Assess, Compare and Explore retain six presets and an optional capability matrix. Method support and example availability remain separate.
6. **Experiment setup — relevant controls.** Fixed assessments hide varying-input and sampling controls; finite designs hide random seeds/sample counts. LHS and Monte Carlo expose them when applicable. Retained incompatible input declarations are surfaced rather than silently discarded.
7. **Input editing — recoverable.** Unapplied JSON, choices and numeric-list text remain outside the scientific document and survive section changes/reload. Explicit Apply actions prevent blur-induced layout races. Boolean and structured choices preserve their types; weather-row edits remain independent through removal.
8. **Review — actionable.** Basic presence reminders link back to their sections. They are explicitly separate from scientific validation and exact case expansion.
9. **Execution handoff — honest.** Authored drafts export a specification and require a later platform connection. Worked examples create separate studies, preserving the original draft and archived specification. Friendly display labels do not replace archived identities or hide student renames.
10. **Results — focused.** The default table shows heating and total declared impacts; students can reveal all scalar columns. Only varying filters appear; redundant sample labels are hidden. Reset filters restores the retained table. Failed, missing and unknown outcomes remain visible.
11. **Case inspection — readable.** Evidence loads on demand. Recorded scalar outputs, units, coverage, identities, attempts and source files remain inspectable. The horizontal table has a keyboard-focusable region and a scroll cue on narrow screens.
12. **Exports — complete and distinct.** Complete downloads retain the unchanged archive. Selected-table CSV exports the selected rows with all scalar outputs, full precision, units and boundaries, regardless of visible output columns. Opening a view does not fetch archive ZIPs or hourly arrays.
13. **Settings and historical recovery — truthful.** Settings contains working display preferences and storage/execution information. Inert engine/weather/assessment defaults, synthetic worker telemetry and the destructive demo-reset control are removed. Earlier records live in a collapsed recovery section, with recorded statuses explicitly historical.
14. **Errors, keyboard and mobile — checked with limits.** Metadata/evidence reads offer Retry. A missing historical identity never selects a different record. Section focus and modal error/close behavior are tested; key mobile screens reflow without page-wide overflow. This is not a complete screen-reader, browser-matrix or WCAG conformance assessment.

## Accepted screenshot evidence

| Surface | Before | After |
|---|---|---|
| Project creation | [Geometry first](audits/2026-10-22/project-before.png) | [Name first, optional buildings](audits/2026-10-22/project-after.png) |
| Settings | [Inactive scientific defaults](audits/2026-10-22/settings-before.png) | [Display and truthful workspace information](audits/2026-10-22/settings-after.png) |
| Results | [Six filters and all scalar columns](audits/2026-10-22/results-before.png) | [Focused filters and output chooser](audits/2026-10-22/results-after.png) |
| Mobile inspector | Original fixed-dialog full-page capture excluded | [Recorded values and units](audits/2026-10-22/mobile-values.png), [requested-output coverage](audits/2026-10-22/mobile-coverage.png) |

The [capture receipt](audits/2026-10-22/capture.json) records exact source filenames,
checksums and times for these accepted files. Full screenshot packs were retained
as local audit artifacts; the repository carries only the evidence above.

## Main findings resolved

| Finding | Evidence | Resolution |
|---|---|---|
| Ordinary reads advanced legacy jobs and synthesized outcomes | Old status screen plus transaction/source and persistence tests | Removed simulator, fake execution APIs, polling and fresh-workspace generated results; preserved stored history |
| Settings promised defaults ignored by new studies | Before Settings | Removed those controls; engine/weather/assessment choices stay in each study |
| Worked examples overwrote the authored workflow | Before Review and Run copy | Open a separate example study; verify unchanged source draft and original archive identities |
| Unapplied text vanished or categories changed type | Source inspection and recovery/type regressions | Recover raw buffers separately; explicit Apply; typed primitive/structured controls |
| Geometry gated project creation and names were buried | Before new-project screen | Name-first project creation with optional later buildings |
| Building review lost study context | Browser return journey | Preserve the originating study and offer save-and-return |
| Irrelevant method controls and dense results increased cognitive load | Before Experiment and Results | Progressive method controls, useful filters, selectable outputs and inspector summaries |
| Error recovery could block existing evidence or show another historical record | Failure and missing-identity regressions | Independent reads, Retry and explicit missing-record states |
| Large archived documents repeated expensive work on UI state updates | Browser save trace and source review | Memoized immutable document serialization and JSON formatting |

## Verification and limits

The combined working checkout passed 149 unit/component tests and production build. All 25 browser journeys passed across the full run and targeted fixes. A separate feature-only candidate, excluding pre-existing catalogue work, passed 79 unit/component tests, all 20 applicable browser journeys and production build before final presentation refinements. The final candidate passed 85 unit/component tests, both affected browser journeys and production build. The audit capture harness passed independently.

Fixture integrity checks verified 297 archive files, six evaluations and 52,560 hourly rows. Seven Pocket CAD checks passed and original repository artwork stayed unchanged. No engines, backend deployment, new CI workflows or remote merges were needed.

Scientific validation, preparation and execution of arbitrary drafts remain outside this frontend increment. Maps/building projections remain illustrative until owner integration. Advanced structured inputs still use JSON where a friendly owner-backed form is not yet provided. Existing Viewer/catalogue bundle-size warnings remain; the large data downloads stay out of ordinary result navigation.

Unrelated catalogue work was preserved. Compatible test and project-preview references were updated to stop expecting synthetic baseline results. Only the isolated feature candidate was staged; unrelated catalogue files and CI changes remain outside these commits.
