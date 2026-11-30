// @vitest-environment jsdom
// SPDX-License-Identifier: MIT
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StudyResultsView } from '../components/StudyResultsView';
import type { EvaluationSummary, JourneyStudy, ResultIndex } from '../domain/studyJourney';
import generatedIndex from '../../public/study-platform/examples/renovation-paired/index.json';

const api = vi.hoisted(() => ({ results: vi.fn(), caseDetails: vi.fn() }));
const selectionExport = vi.hoisted(() => vi.fn());
vi.mock('../data/client', () => ({ studioClient: { journey: api } }));
vi.mock('../domain/studyResultExports', () => ({ downloadStudySelection: selectionExport }));

const study: JourneyStudy = {
  id: 'app-study', projectId: 'project-1', recipeId: 'alternatives', revision: 1, updatedAt: '2026-10-22T09:00:00Z',
  spec: { format: 'epsm-study-spec/1', metadata: { name: 'My study' }, protocol: {}, workflow: {}, reporting: {} },
  editor: { section: 'review', guidedComplete: true }, runs: [], matchedRunId: 'run-1',
};
const evaluation = (patch: Partial<EvaluationSummary>): EvaluationSummary => ({
  caseId: 'baseline-rc', evaluationId: 'evaluation-original', attemptId: 'attempt-original', building: 'Building one', scenario: 'baseline', sample: 'baseline', weather: 'recorded-2023', engine: 'epsm_rc',
  executionStatus: 'succeeded', engineAcceptance: 'accepted', lcaStatus: 'complete', outputCoverage: { heating: { available: true, required: true }, lca: { available: true, required: true } },
  metrics: { heating: 100, impacts: 0 }, parameters: {}, detailUrl: '/study-platform/baseline-rc.json', ...patch,
});
const index: ResultIndex = {
  format: 'epsm-studio.result-preview/1', exampleId: 'example-1', archiveId: 'archive-original', studyId: 'original-study', planId: 'original-plan', title: 'Renovation worked example', provenance: { syntheticInputs: true },
  assumptions: ['30-year assessment; teaching carrier factors.'], coverage: { planned: 6, completed: 5, failed: 1, notRun: 0, outputs: [{ name: 'heating', available: 5, required: 6 }, { name: 'lca', available: 4, required: 6 }] },
  columns: [{ id: 'heating', label: 'Space heating demand', unit: 'kWh', boundary: 'Space heating in the recorded 2023 calendar.' }, { id: 'impacts', label: 'Material impacts', unit: 'kg CO2e', boundary: 'Declared 30-year material assessment.' }],
  evaluations: [
    evaluation({}), evaluation({ caseId: 'baseline-eplus', engine: 'energyplus', metrics: { heating: 110, impacts: 0 } }),
    evaluation({ caseId: 'windows-rc', scenario: 'windows', sample: '0', lcaStatus: 'incomplete', metrics: { heating: 80, impacts: null }, outputCoverage: { heating: { available: true, required: true }, lca: { available: false, required: true } } }),
    evaluation({ caseId: 'windows-eplus', scenario: 'windows', sample: '0', engine: 'energyplus' }),
    evaluation({ caseId: 'insulation-rc', scenario: 'windows-and-insulation', sample: '0' }),
    evaluation({ caseId: 'insulation-eplus', scenario: 'windows-and-insulation', sample: '0', engine: 'energyplus', executionStatus: 'failed', engineAcceptance: 'not accepted', lcaStatus: 'not_run', metrics: { heating: null, impacts: null } }),
  ],
  downloads: [
    { id: 'archive', label: 'Download study data', url: '/study-platform/examples/renovation-paired/study-data.zip', filename: 'study-data.zip', bytes: 38_000_000 },
    { id: 'hourly', label: 'Complete hourly CSV', url: '/study-platform/examples/renovation-paired/hourly.csv', filename: 'hourly.csv' },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  api.results.mockResolvedValue(structuredClone(index));
  api.caseDetails.mockResolvedValue({ metadata: { weather: { calendar_year: 2023 }, lca: { status: 'incomplete' } }, attempts: [{ id: 'attempt-original' }], signals: [{ name: 'space_heating_demand_kwh', unit: 'kWh', points: 8760, downloadUrl: '/study-platform/examples/renovation-paired/windows-rc.csv' }] });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('common retained results view', () => {
  it('labels a keyboard-focusable horizontal table region with scroll instructions', async () => {
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    const region = await screen.findByRole('region', { name: 'Scrollable evaluation table' });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(region).toHaveAccessibleDescription('Scroll horizontally to see all columns. Focus the table to use the arrow keys.');
    expect(within(region).getByRole('table', { name: /One row per building/ })).toBeVisible();
  });

  it('keeps all recorded scalar outputs readable in the inspector when table columns are hidden', async () => {
    const user = userEvent.setup();
    api.results.mockResolvedValue(generatedIndex as ResultIndex);
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    await user.click(await screen.findByRole('button', { name: 'Inspect one, baseline, RC' }));
    const scalars = screen.getByRole('region', { name: 'Recorded scalar outputs' });
    expect(within(scalars).getAllByRole('term')).toHaveLength(6);
    for (const column of generatedIndex.columns) expect(within(scalars).getByText(column.label, { exact: true })).toBeVisible();
    expect(within(scalars).getByText('89,496.32 · kWh', { exact: true })).toBeVisible();
    expect(screen.queryByRole('columnheader', { name: 'Material impacts kg CO2e' })).not.toBeInTheDocument();
    expect(api.results).toHaveBeenCalledTimes(1);
    expect(api.caseDetails).toHaveBeenCalledTimes(1);
  });

  it('preserves zero outputs and distinguishes unavailable values and unrecorded units in the inspector', async () => {
    const user = userEvent.setup();
    const partial = structuredClone(index);
    partial.columns.push({ id: 'unknown', label: 'Additional owner output', unit: '', boundary: 'Boundary not recorded.' });
    partial.evaluations[0].metrics = { heating: 0, impacts: null };
    api.results.mockResolvedValue(partial);
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    await user.click(await screen.findByRole('button', { name: 'Inspect Building one, baseline, RC' }));
    const scalars = screen.getByRole('region', { name: 'Recorded scalar outputs' });
    expect(within(scalars).getByText('0 · kWh', { exact: true })).toBeVisible();
    expect(within(scalars).getByText('Not available · kg CO2e', { exact: true })).toBeVisible();
    expect(within(scalars).getByText('Not available · Unit not recorded', { exact: true })).toBeVisible();
  });

  it('shows realized inputs beside recorded outputs without estimating input effects', async () => {
    const sampled = structuredClone(index);
    sampled.evaluations[0].parameters = { orientation_deg: 0, envelope: { source: 'frozen construction' } };
    api.results.mockResolvedValue(sampled);
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    await screen.findByRole('columnheader', { name: 'Input: orientation deg' });
    expect(screen.getByRole('columnheader', { name: 'Input: envelope' })).toBeVisible();
    expect(screen.getByText('Inspect case')).toBeVisible();
  });
  it('uses an index-only read, shows independent output coverage and native prebuilt downloads', async () => {
    const user = userEvent.setup();
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    await screen.findByText('Viewing 6 of 6 planned evaluations. Values are retained outputs; unavailable values stay unknown.');
    expect(api.results).toHaveBeenCalledWith('project-1', 'app-study', 'run-1');
    expect(api.caseDetails).not.toHaveBeenCalled();
    expect(screen.getByText('5/6 available')).toBeVisible();
    expect(screen.getByText('4/6 available')).toBeVisible();
    expect(screen.getByRole('link', { name: /Download study data/ })).toHaveAttribute('href', '/study-platform/examples/renovation-paired/study-data.zip');
    await user.click(screen.getByText('Other export formats'));
    expect(screen.getByRole('link', { name: 'Complete hourly CSV' })).toHaveAttribute('download', 'hourly.csv');
    expect(screen.getAllByText('Not available')).toHaveLength(3);
    expect(screen.queryByText(/Pareto|ranking|frontier/)).not.toBeInTheDocument();
    expect(screen.getByText('original-study')).toBeInTheDocument();
  });

  it('filters canonical rows and exports exactly that selection without dropping incomplete impacts', async () => {
    const user = userEvent.setup();
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    await screen.findByRole('table', { name: /One row per building/ });
    await user.selectOptions(screen.getByLabelText('Scenario'), 'windows');
    await user.selectOptions(screen.getByLabelText('Engine'), 'epsm_rc');
    expect(screen.getByText('Viewing 1 of 6 planned evaluations. Values are retained outputs; unavailable values stay unknown.')).toBeVisible();
    const table = screen.getByRole('table', { name: /One row per building/ });
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getByText('incomplete')).toBeVisible();
    expect(within(table).getByText('Not available')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Export selected table CSV' }));
    expect(selectionExport).toHaveBeenCalledWith(expect.objectContaining({ archiveId: 'archive-original' }), [expect.objectContaining({ caseId: 'windows-rc' })], { projectId: 'project-1', studioStudyId: 'app-study', runId: 'run-1' });
  });

  it('loads case evidence only on inspection and keeps incomplete output status beside its original identities', async () => {
    const user = userEvent.setup();
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    await user.click(await screen.findByRole('button', { name: 'Inspect Building one, windows, RC' }));
    await waitFor(() => expect(api.caseDetails).toHaveBeenCalledWith('project-1', 'app-study', 'run-1', 'windows-rc'));
    await user.click(await screen.findByText('Recorded signals and downloads'));
    expect(await screen.findByRole('link', { name: 'Download signal CSV' })).toHaveAttribute('href', '/study-platform/examples/renovation-paired/windows-rc.csv');
    expect(screen.getByText('Missing · required')).toBeVisible();
    expect(screen.getByText('windows-rc')).toBeVisible();
    expect(screen.getByText(/8760 points/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Close evidence' }));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('defaults performance assessment to the baseline pair and distinguishes an older retained run', async () => {
    render(<StudyResultsView projectId="project-1" study={{ ...study, recipeId: 'performance', matchedRunId: null }} runId="run-1" />);
    await screen.findByText('Viewing 2 of 6 planned evaluations. Values are retained outputs; unavailable values stay unknown.');
    expect(screen.getByLabelText('Scenario')).toHaveValue('baseline');
    expect(screen.getByText('This retained run belongs to an earlier configuration. The current draft has not been executed.')).toBeVisible();
  });

  it('preserves failed evaluations in the table and shows a clear empty-filter state', async () => {
    const user = userEvent.setup();
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    await screen.findByRole('table', { name: /One row per building/ });
    await user.selectOptions(screen.getByLabelText('Execution status'), 'failed');
    expect(screen.getByRole('button', { name: 'Inspect Building one, windows-and-insulation, EnergyPlus' })).toBeVisible();
    await user.selectOptions(screen.getByLabelText('Scenario'), 'baseline');
    expect(screen.getByText('No evaluations match these filters. Select another value to inspect retained cases.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Export selected table CSV' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('Viewing 6 of 6 planned evaluations. Values are retained outputs; unavailable values stay unknown.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Reset filters' })).not.toBeInTheDocument();
  });

  it('ignores an earlier run response after changing the retained run selection', async () => {
    let resolveOld!: (value: ResultIndex) => void;
    api.results.mockReturnValueOnce(new Promise<ResultIndex>(resolve => { resolveOld = resolve; }))
      .mockResolvedValueOnce({ ...index, title: 'Second retained run', archiveId: 'second-archive' });
    const view = render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    view.rerender(<StudyResultsView projectId="project-1" study={study} runId="run-2" />);
    await screen.findByRole('heading', { name: 'Second retained run' });
    await act(async () => { resolveOld(index); });
    expect(screen.getByRole('heading', { name: 'Second retained run' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Renovation worked example' })).not.toBeInTheDocument();
  });

  it('renders the generated six-evaluation owner projection and distinguishes native arrays from CSV', async () => {
    const user = userEvent.setup();
    api.results.mockResolvedValue(generatedIndex as ResultIndex);
    api.caseDetails.mockResolvedValue({ metadata: {}, signals: [
      { name: 'space_heating_demand_kwh', unit: 'kWh', points: 8760, transport: 'csv', downloadUrl: '/study-platform/examples/renovation-paired/downloads/heating.csv' },
      { name: 'indoor_temperature_c', unit: 'C', points: 8760, transport: 'native array in full archive', downloadUrl: '/study-platform/examples/renovation-paired/downloads/archive.zip' },
    ] });
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    await screen.findByText('Viewing 6 of 6 planned evaluations. Values are retained outputs; unavailable values stay unknown.');
    expect(screen.getAllByText('6/6 available')).toHaveLength(3);
    expect(screen.getByRole('link', { name: /Download study data · ZIP/ })).toHaveAttribute('href', '/study-platform/examples/renovation-paired/downloads/archive.zip');
    expect(screen.getByRole('columnheader', { name: 'Annual space heating demand kWh' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Inspect one, baseline, RC' }));
    await user.click(await screen.findByText('Recorded signals and downloads'));
    expect(screen.getByRole('link', { name: 'Download signal CSV' })).toHaveAttribute('href', '/study-platform/examples/renovation-paired/downloads/heating.csv');
    expect(screen.getByRole('link', { name: 'Download archive · native array' })).toHaveAttribute('href', '/study-platform/examples/renovation-paired/downloads/archive.zip');
  });

  it('shows only varying filters and omits a sample axis that repeats the scenario', async () => {
    const user = userEvent.setup();
    api.results.mockResolvedValue(generatedIndex as ResultIndex);
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    await screen.findByRole('table', { name: /One row per building/ });
    expect(screen.getByLabelText('Scenario')).toBeVisible();
    expect(screen.getByLabelText('Engine')).toBeVisible();
    for (const label of ['Building', 'Weather', 'Execution status', 'Sample']) expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Sample' })).not.toBeInTheDocument();
    for (const name of ['Building / case', 'Weather', 'Engine', 'Execution', 'Energy acceptance', 'Impacts']) expect(screen.getByRole('columnheader', { name })).toBeVisible();
    await user.selectOptions(screen.getByLabelText('Scenario'), 'windows');
    expect(screen.getByText('Viewing 2 of 6 planned evaluations. Values are retained outputs; unavailable values stay unknown.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getByLabelText('Scenario')).toHaveValue('');
    expect(screen.getByText('Viewing 6 of 6 planned evaluations. Values are retained outputs; unavailable values stay unknown.')).toBeVisible();
    expect(api.caseDetails).not.toHaveBeenCalled();
  });

  it('retains sample filtering where samples and scenarios identify different axes', async () => {
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    expect(await screen.findByRole('columnheader', { name: 'Sample' })).toBeVisible();
    expect(screen.getByLabelText('Sample')).toBeVisible();
  });

  it('defaults to heating and total declared impacts while exports retain all output columns', async () => {
    const user = userEvent.setup();
    api.results.mockResolvedValue(generatedIndex as ResultIndex);
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    await screen.findByRole('columnheader', { name: 'Annual space heating demand kWh' });
    expect(screen.getByRole('columnheader', { name: 'Total declared impacts kg CO2e' })).toBeVisible();
    expect(screen.queryByRole('columnheader', { name: 'Material impacts kg CO2e' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Export selected table CSV' }));
    expect(selectionExport).toHaveBeenCalledWith(expect.objectContaining({ columns: generatedIndex.columns }), generatedIndex.evaluations, expect.any(Object));
    await user.click(screen.getByText('Choose table outputs · 2 of 6', { exact: true }));
    expect(screen.getByText('The selected-table CSV includes all recorded output columns, including those hidden here.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Show all outputs' }));
    expect(screen.getByRole('columnheader', { name: 'Material impacts kg CO2e' })).toBeVisible();
    expect(screen.getByRole('columnheader', { name: 'Ventilation fan electricity kWh' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Default outputs' }));
    expect(screen.queryByRole('columnheader', { name: 'Material impacts kg CO2e' })).not.toBeInTheDocument();
    expect(api.caseDetails).not.toHaveBeenCalled();
  });

  it('retries a failed index read without requesting case evidence', async () => {
    const user = userEvent.setup();
    api.results.mockRejectedValueOnce(new Error('Result metadata could not be read.')).mockResolvedValueOnce(structuredClone(index));
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Result metadata could not be read.');
    await user.click(screen.getByRole('button', { name: 'Retry loading results' }));
    await screen.findByRole('table', { name: /One row per building/ });
    expect(api.results).toHaveBeenCalledTimes(2);
    expect(api.results).toHaveBeenLastCalledWith('project-1', 'app-study', 'run-1');
    expect(api.caseDetails).not.toHaveBeenCalled();
  });

  it('retries failed case evidence without reloading the result index', async () => {
    const user = userEvent.setup();
    api.caseDetails.mockRejectedValueOnce(new Error('The selected evidence is temporarily unavailable.'))
      .mockResolvedValueOnce({ metadata: { id: 'original-owner-evaluation' }, signals: [] });
    render(<StudyResultsView projectId="project-1" study={study} runId="run-1" />);
    await user.click(await screen.findByRole('button', { name: 'Inspect Building one, windows, RC' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The selected evidence is temporarily unavailable.');
    await user.click(screen.getByRole('button', { name: 'Retry loading evidence' }));
    await screen.findByText('Model, weather and assessment evidence', { exact: true });
    expect(api.caseDetails).toHaveBeenCalledTimes(2);
    expect(api.caseDetails).toHaveBeenLastCalledWith('project-1', 'app-study', 'run-1', 'windows-rc');
    expect(api.results).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
