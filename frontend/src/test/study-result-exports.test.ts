// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { studySelectionCsv } from '../domain/studyResultExports';
import type { EvaluationSummary, ResultIndex } from '../domain/studyJourney';

const row: EvaluationSummary = {
  caseId: 'case-original', evaluationId: 'evaluation-original', attemptId: 'attempt-original',
  building: '=HYPERLINK("https://example.invalid")', scenario: 'windows', sample: '0', weather: 'recorded-2023', engine: 'epsm_rc',
  executionStatus: 'succeeded', engineAcceptance: 'accepted', lcaStatus: 'incomplete',
  outputCoverage: { heating: { available: true, required: true }, lca: { available: false, required: true } },
  metrics: { heating: 100.123456789, impacts: null }, parameters: { window_u_value: 1.2 }, detailUrl: '/study-platform/case.json',
};
const index: ResultIndex = {
  format: 'epsm-studio.result-preview/1', exampleId: 'example-1', archiveId: 'archive-original', studyId: 'study-original', planId: 'plan-original', title: 'Verified data',
  provenance: {}, assumptions: [], coverage: { planned: 6, completed: 5, failed: 1, notRun: 0, outputs: [] },
  columns: [{ id: 'heating', label: 'Heating', unit: 'kWh', boundary: 'Space heating in 2023' }, { id: 'impacts', label: 'Impacts', unit: 'kg CO2e', boundary: 'Declared 30-year assessment' }],
  evaluations: [row], downloads: [],
};

describe('retained study table CSV', () => {
  it('keeps original identities, full precision, selection counts, units, coverage and explicit missing values', () => {
    const csv = studySelectionCsv(index, [row], { projectId: 'project-1', studioStudyId: 'renamed-app-study', runId: 'run-1' });
    expect(csv).toContain('"original_study_id"');
    expect(csv).toContain('"study-original","plan-original","1","6"');
    expect(csv).toContain('"case-original","evaluation-original","attempt-original"');
    expect(csv).toContain('"100.123456789","kWh","Space heating in 2023","","kg CO2e","Declared 30-year assessment"');
    expect(csv).toContain('"lca_status"');
    expect(csv).toContain('""available"":false');
    expect(csv).toContain('""window_u_value"":1.2');
    expect(csv).toContain('"\'=HYPERLINK(');
  });

  it('exports headers for an empty selection and rejects cases from another archive', () => {
    const context = { projectId: 'project-1', studioStudyId: 'study-1', runId: 'run-1' };
    expect(studySelectionCsv(index, [], context).split('\r\n')).toHaveLength(1);
    expect(() => studySelectionCsv(index, [{ ...row, caseId: 'different-archive-case' }], context)).toThrow('displayed result archive');
  });
});
