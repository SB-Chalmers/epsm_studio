// SPDX-License-Identifier: MIT
import { csvCell } from './exports';
import type { EvaluationSummary, ResultIndex } from './studyJourney';

/** A presentation export of retained owner values; no metric is calculated here. */
export function studySelectionCsv(index: ResultIndex, rows: EvaluationSummary[], context: {
  projectId: string; studioStudyId: string; runId: string;
}): string {
  const ids = new Set(index.evaluations.map(row => row.caseId));
  if (rows.some(row => !ids.has(row.caseId))) throw new Error('Export rows must belong to the displayed result archive.');
  const headings = [
    'data_status', 'project_id', 'studio_study_id', 'run_id', 'example_id', 'archive_id',
    'original_study_id', 'plan_id', 'selected_case_count', 'planned_case_count',
    'case_id', 'evaluation_id', 'attempt_id', 'building', 'scenario', 'sample', 'weather', 'engine',
    'execution_status', 'engine_acceptance', 'lca_status', 'output_coverage_json', 'parameters_json',
    ...index.columns.flatMap(column => [`${column.id}.value`, `${column.id}.unit`, `${column.id}.boundary`]),
  ];
  const records = rows.map(row => [
    'verified_worked_example', context.projectId, context.studioStudyId, context.runId,
    index.exampleId, index.archiveId, index.studyId, index.planId, rows.length, index.coverage.planned,
    row.caseId, row.evaluationId, row.attemptId, row.building, row.scenario, row.sample, row.weather, row.engine,
    row.executionStatus, row.engineAcceptance, row.lcaStatus,
    JSON.stringify(row.outputCoverage), JSON.stringify(row.parameters),
    ...index.columns.flatMap(column => [row.metrics[column.id] ?? null, column.unit, column.boundary]),
  ]);
  return [headings, ...records].map(row => row.map(csvCell).join(',')).join('\r\n');
}

export function downloadStudySelection(index: ResultIndex, rows: EvaluationSummary[], context: {
  projectId: string; studioStudyId: string; runId: string;
}): void {
  const csv = studySelectionCsv(index, rows, context);
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `epsm-${index.archiveId.replace(/[^a-zA-Z0-9_-]/g, '-')}-selected-results.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
