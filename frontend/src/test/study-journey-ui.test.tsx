// SPDX-License-Identifier: MIT
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { StudyJourneyPage } from '../pages/StudyJourneyPage';
import type { Project } from '../domain/types';
import type { JourneyCapabilities, JourneyStudy, RecipeDescriptor, StudyDocument } from '../domain/studyJourney';

const api = vi.hoisted(() => ({ capabilities: vi.fn(), examples: vi.fn(), list: vi.fn(), get: vi.fn(), create: vi.fn(), save: vi.fn(), preview: vi.fn(), openExample: vi.fn(), duplicate: vi.fn(), remove: vi.fn() }));
const drafts = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../data/client', () => ({ studioClient: { journey: api }, studioDrafts: { get: async (key: string) => drafts.get(key) ?? null, set: async (key: string, value: unknown) => { drafts.set(key, structuredClone(value)); }, remove: async (key: string) => { drafts.delete(key); } } }));
vi.mock('../components/StudyResultsView', () => ({ StudyResultsView: ({ runId }: { runId: string }) => <p>Retained result {runId}</p> }));

const recipes: RecipeDescriptor[] = [
  { id: 'performance', intent: 'assess', title: 'Building performance', question: 'How much heating is required?', template: 'lhs', method: 'Fixed assessment', minimumInputs: ['Complete Building'], assumptions: ['Declared weather'], resultsPreset: 'performance', exampleAvailable: true },
  { id: 'alternatives', intent: 'compare', title: 'Renovation alternatives', question: 'What changes after renovation?', template: 'comparative', method: 'Named alternatives', minimumInputs: ['Reference Building'], assumptions: ['Material histories retained'], resultsPreset: 'alternatives', exampleAvailable: true },
  { id: 'effects', intent: 'explore', title: 'Explore input effects', question: 'How do input ranges change heating?', template: 'lhs', method: 'LHS', minimumInputs: ['Input ranges'], assumptions: ['Independent inputs'], resultsPreset: 'effects', exampleAvailable: false },
  { id: 'uncertainty', intent: 'explore', title: 'Input uncertainty', question: 'How uncertain are the results?', template: 'monte_carlo', method: 'Monte Carlo', minimumInputs: ['Explicit distributions'], assumptions: ['Independent inputs'], resultsPreset: 'uncertainty', exampleAvailable: false },
  { id: 'weather', intent: 'compare', title: 'Weather conditions', question: 'How does weather change heating?', template: 'lhs', method: 'Fixed states across weather', minimumInputs: ['Multiple weather artifacts'], assumptions: ['Declared source years'], resultsPreset: 'weather', exampleAvailable: false },
  { id: 'engines', intent: 'compare', title: 'Engine agreement', question: 'How do engines differ?', template: 'lhs', method: 'Paired engines', minimumInputs: ['Shared model'], assumptions: ['Engine differences do not establish accuracy'], resultsPreset: 'engine', exampleAvailable: true },
];
const capabilities: JourneyCapabilities = { format: 'studio-capabilities/1', provenance: {}, recipes, bindings: { 'facade.wwr': { status: 'supported', unit: '1', schema: { type: 'number' } }, 'geometry.storeys': { status: 'supported', unit: '1', schema: { type: 'integer' } }, 'operation.window_opening.behavior': { status: 'unsupported', schema: {} } }, templates: {}, studySchemaUrl: '/study-schema.json', workflowSchemaUrl: '/workflow-schema.json' };
const document: StudyDocument = { format: 'epsm-study-spec/1', metadata: { name: 'Envelope question' }, protocol: { question: 'How do windows affect heating?' }, reporting: {}, workflow: { format: 'epsm-workflow/1', template: 'lhs', template_version: 1, sampling: { method: 'lhs', samples: 10, seed: 7, correlation: null }, subjects: [], model_inputs: {}, parameters: [], scenarios: [], weather: [], engines: ['epsm_rc'], engine_settings: {}, outputs: [{ name: 'space_heating_demand_kwh', resolution: 'hourly', required: true, level: 'building', unit: 'kWh' }], execution: { executor: 'local', workers: 1 }, baseline: false } };
const original: JourneyStudy = { id: 'study-1', projectId: 'project-1', recipeId: 'effects', revision: 1, updatedAt: '2026-10-22T10:00:00Z', spec: document, editor: { section: 'buildings', guidedComplete: false }, runs: [], matchedRunId: null };
const project = { id: 'project-1', name: 'Learning project', buildings: [{ id: 'building-1', name: 'Project drawing', included: true, fields: { area: { value: 1000 } } }], studies: [], baselines: [] } as unknown as Project;
const open = (route = '/projects/project-1/studies/study-1/setup', input = project) => render(<MemoryRouter initialEntries={[route]}><StudyJourneyPage project={input} onRefresh={async () => undefined} /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks(); drafts.clear();
  api.capabilities.mockResolvedValue(capabilities); api.examples.mockResolvedValue([{ id: 'example-1', title: 'Verified envelope study', description: 'Original model and weather.', archiveId: 'archive-1', specUrl: '/spec.json', indexUrl: '/index.json', previewUrl: '/preview.json' }]); api.list.mockResolvedValue([structuredClone(original)]); api.get.mockResolvedValue(structuredClone(original)); api.create.mockResolvedValue(structuredClone(original)); api.preview.mockResolvedValue(null);
  api.save.mockImplementation(async (_project: string, _study: string, spec: StudyDocument, editor: JourneyStudy['editor']) => ({ ...structuredClone(original), spec: structuredClone(spec), editor, revision: 2, matchedRunId: null }));
});
afterEach(cleanup);

describe('student study journey', () => {
  it('presents three question-led starts and keeps recipes inside the selected intent', async () => {
    const user = userEvent.setup(); open('/projects/project-1/studies/new');
    await screen.findByRole('heading', { name: 'What would you like to investigate?' });
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('heading', { name: 'Building performance' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Input uncertainty' })).toBeNull();
    await user.click(screen.getByRole('radio', { name: /Explore/ }));
    expect(screen.getByRole('heading', { name: 'Input uncertainty' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Building performance' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Start Explore input effects' }));
    await waitFor(() => expect(api.create).toHaveBeenCalledWith('project-1', 'effects'));
    expect(api.openExample).not.toHaveBeenCalled(); expect(api.preview).not.toHaveBeenCalled();
  });

  it('discloses all six recipe methods, inputs, assumptions, result views and example availability', async () => {
    const user = userEvent.setup(); open('/projects/project-1/studies/new');
    await user.click(await screen.findByText('Compare study recipes', { selector: 'summary' }));
    const table = screen.getByRole('table', { name: 'Compare study recipes' });
    expect(within(table).getAllByRole('row')).toHaveLength(7);
    expect(within(table).getAllByRole('columnheader').map(header => header.textContent)).toEqual(['Recipe', 'Minimum inputs', 'Method', 'Assumptions and limits', 'Result view', 'Worked example']);
    for (const recipe of recipes) {
      const row = within(table).getByRole('rowheader', { name: recipe.title }).closest('tr')!;
      expect(row).toHaveTextContent(recipe.method);
      expect(row).toHaveTextContent(recipe.minimumInputs[0]);
      expect(row).toHaveTextContent(recipe.assumptions[0]);
      expect(row).toHaveTextContent(recipe.resultsPreset);
      expect(row).toHaveTextContent(recipe.exampleAvailable ? 'Available' : 'Draft only');
    }
  });

  it('duplicates a study through the client while leaving its original record available', async () => {
    api.duplicate.mockResolvedValue({ ...structuredClone(original), id: 'study-copy' });
    const user = userEvent.setup(); open('/projects/project-1/studies');
    await user.click(await screen.findByRole('button', { name: 'Duplicate Envelope question' }));
    await waitFor(() => expect(api.duplicate).toHaveBeenCalledWith('project-1', 'study-1'));
    expect(api.remove).not.toHaveBeenCalled();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('project-1', 'study-copy'));
  });

  it('requires the exact study name before deleting and clears only its local editor draft', async () => {
    drafts.set('journey-editor:project-1:study-1', { untouched: false });
    drafts.set('journey-editor:project-1:other', { untouched: true });
    api.remove.mockResolvedValue(undefined);
    api.list.mockResolvedValueOnce([structuredClone(original)]).mockResolvedValue([]);
    const user = userEvent.setup(); open('/projects/project-1/studies');
    await user.click(await screen.findByRole('button', { name: 'Delete Envelope question' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Envelope question?' });
    expect(within(dialog).getByRole('button', { name: 'Delete study' })).toBeDisabled();
    expect(api.remove).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText('Type the study name to delete'), 'Envelope question');
    await user.click(within(dialog).getByRole('button', { name: 'Delete study' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('project-1', 'study-1'));
    expect(drafts.has('journey-editor:project-1:study-1')).toBe(false);
    expect(drafts.get('journey-editor:project-1:other')).toEqual({ untouched: true });
    expect(await screen.findByRole('heading', { name: 'Your question starts here' })).toBeVisible();
  });

  it('uses friendly example labels for headings, editable names and delete confirmation', async () => {
    const friendly = { ...structuredClone(original), presentation: { title: 'Windows and insulation', description: 'Compare the heating and carbon outcomes.', originalName: String(original.spec.metadata.name), originalQuestion: String(original.spec.protocol.question) } };
    api.get.mockResolvedValue(friendly); api.list.mockResolvedValue([friendly]);
    const user = userEvent.setup(); const first = open();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Windows and insulation');
    expect(screen.getByLabelText('Study name')).toHaveValue('Windows and insulation');
    expect(screen.getByLabelText('Research question')).toHaveValue('Compare the heating and carbon outcomes.');
    await user.clear(screen.getByLabelText('Study name')); await user.type(screen.getByLabelText('Study name'), 'My report');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My report');
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect((api.save.mock.calls[0][2] as StudyDocument).metadata.name).toBe('My report');
    expect((api.save.mock.calls[0][2] as StudyDocument).protocol).toEqual(original.spec.protocol);
    first.unmount(); open('/projects/project-1/studies');
    await user.click(await screen.findByRole('button', { name: 'Delete Windows and insulation' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Windows and insulation?' });
    await user.type(within(dialog).getByLabelText('Type the study name to delete'), 'Windows and insulation');
    expect(within(dialog).getByRole('button', { name: 'Delete study' })).toBeEnabled();
  });

  it('adds unresolved owner subjects without inventing physical inputs or requiring a project baseline', async () => {
    const user = userEvent.setup(); open();
    await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: 'Add selected project buildings as unresolved inputs' }));
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    const saved = api.save.mock.calls[0][2] as StudyDocument;
    expect(saved.workflow.subjects).toEqual([{ id: 'building-1', group: null, building: null, source: null }]);
    expect(saved.workflow.outputs).toEqual(document.workflow.outputs);
    expect(api.save.mock.calls[0][4]).toBe(1);
    expect(api.preview).not.toHaveBeenCalled();
  });

  it('authors a uniform LHS marginal with native units and scoped sampling, preserving owner data', async () => {
    const user = userEvent.setup(); open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '02 Experiment' }));
    expect(screen.queryByRole('option', { name: /window_opening/ })).toBeNull();
    await user.selectOptions(screen.getByLabelText('Vary a physical input'), 'facade.wwr');
    await user.click(screen.getByRole('button', { name: 'Add parameter' }));
    const parameter = screen.getByRole('region', { name: 'Parameter facade.wwr' });
    expect(within(parameter).getByLabelText('Distribution')).toHaveValue('uniform');
    await user.type(within(parameter).getByLabelText('Minimum'), '0.1');
    await user.type(within(parameter).getByLabelText('Maximum'), '0.4');
    await user.selectOptions(within(parameter).getByLabelText('Sampling scope'), 'per_group');
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect((api.save.mock.calls[0][2] as StudyDocument).workflow.parameters).toEqual([expect.objectContaining({ binding: 'facade.wwr', unit: '1', min: 0.1, max: 0.4, distribution: { kind: 'uniform' }, scope: 'per_group' })]);
  });

  it('retains an incomplete Monte Carlo draft and asks for an explicit distribution', async () => {
    const user = userEvent.setup(); open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '02 Experiment' }));
    await user.selectOptions(screen.getByLabelText('Design method'), 'monte_carlo');
    await user.selectOptions(screen.getByLabelText('Vary a physical input'), 'facade.wwr');
    await user.click(screen.getByRole('button', { name: 'Add parameter' }));
    expect(screen.getByText('Choose an explicit distribution before platform validation.')).toBeVisible();
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    const saved = api.save.mock.calls[0][2] as StudyDocument;
    expect(saved.workflow.parameters).toEqual([expect.objectContaining({ distribution: null })]);
    expect(api.preview).not.toHaveBeenCalled();
  });

  it('recovers local setup edits and allows every setup section to be revisited', async () => {
    drafts.set('journey-editor:project-1:study-1', { spec: { ...document, metadata: { name: 'Recovered question' } }, editor: { section: 'conditions', guidedComplete: false }, baseRevision: 1 });
    const user = userEvent.setup(); open();
    await screen.findByText('Recovered your local setup draft.');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Recovered question');
    expect(screen.getByRole('heading', { name: 'Conditions & outputs' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: '01 Buildings' }));
    expect(screen.getByLabelText('Study name')).toHaveValue('Recovered question');
    await user.click(screen.getByRole('button', { name: '04 Review' }));
    expect(screen.getByText(/does not expand scientific cases/)).toBeVisible();
  });

  it('keeps the complete verified input and older evidence while a changed workflow becomes a draft', async () => {
    const verified = structuredClone(original);
    verified.recipeId = 'alternatives'; verified.matchedRunId = 'run-1'; verified.runs = [{ id: 'run-1', exampleId: 'example-1', archiveId: 'archive-1', scientificSpecFingerprint: 'workflow-1', openedAt: original.updatedAt }];
    verified.spec.workflow = { ...verified.spec.workflow, template: 'comparative', baseline: true, subjects: [{ id: 'original', building: { immutableMaterialHistory: ['retained'] }, group: null, source: null }] };
    api.get.mockResolvedValue(verified); api.save.mockImplementation(async (_project: string, _study: string, spec: StudyDocument, editor: JourneyStudy['editor']) => ({ ...verified, spec, editor, revision: 2, matchedRunId: null }));
    const user = userEvent.setup(); open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '03 Conditions & outputs' }));
    await user.click(screen.getByRole('checkbox', { name: 'EnergyPlus' }));
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    const saved = api.save.mock.calls[0][2] as StudyDocument;
    expect(saved.workflow.subjects).toEqual(verified.spec.workflow.subjects);
    expect(saved.workflow.engines).toEqual(['epsm_rc', 'energyplus']);
    await user.click(screen.getByRole('link', { name: 'Run' }));
    expect(await screen.findByRole('heading', { name: 'Your execution options' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open retained results' })).toHaveAttribute('href', '/projects/project-1/studies/study-1/results?run=run-1');
    expect(api.preview).not.toHaveBeenCalled();
  });

  it('opens only explicitly requested original examples and displays retained receipts without execution', async () => {
    const assess = { ...structuredClone(original), recipeId: 'performance' as const };
    api.get.mockResolvedValue(assess);
    const separate = { ...assess, id: 'example-study', matchedRunId: 'run-1', runs: [{ id: 'run-1', exampleId: 'example-1', archiveId: 'archive-1', scientificSpecFingerprint: 'workflow-1', openedAt: original.updatedAt }] };
    api.openExample.mockResolvedValue(separate);
    api.get.mockImplementation(async (_project: string, id: string) => id === 'example-study' ? separate : assess);
    api.preview.mockResolvedValue({ status: 'passed', case_count: 6, source: 'retained receipt' });
    const user = userEvent.setup(); open('/projects/project-1/studies/study-1/run');
    await screen.findByRole('button', { name: 'Open worked example' });
    expect(api.preview).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Open worked example' }));
    await waitFor(() => expect(api.openExample).toHaveBeenCalledWith('project-1', 'study-1', 'example-1'));
    expect(api.save).not.toHaveBeenCalled();
    await user.click(await screen.findByText('Inspect retained verification receipt'));
    expect(await screen.findByText(/retained receipt/, { selector: 'pre' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open verified results' })).toHaveAttribute('href', '/projects/project-1/studies/example-study/results?run=run-1');
  });

  it('edits numeric distribution settings and finite grid choices through labelled controls', async () => {
    const user = userEvent.setup(); open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '02 Experiment' }));
    await user.selectOptions(screen.getByLabelText('Design method'), 'monte_carlo');
    await user.selectOptions(screen.getByLabelText('Vary a physical input'), 'facade.wwr');
    await user.click(screen.getByRole('button', { name: 'Add parameter' }));
    await user.selectOptions(screen.getByLabelText('Distribution · required for Monte Carlo'), 'normal');
    await user.type(screen.getByLabelText('Mean'), '0.3');
    await user.type(screen.getByLabelText('Standard deviation'), '0.05');
    await user.selectOptions(screen.getByLabelText('Design method'), 'grid');
    await user.type(screen.getByLabelText('Choices for facade.wwr'), '0.1\n0.3\n0.5');
    await user.click(screen.getByRole('button', { name: 'Apply choices for facade.wwr' }));
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    const saved = api.save.mock.calls[0][2] as StudyDocument;
    expect(saved.workflow.sampling).toEqual(expect.objectContaining({ method: 'grid' }));
    expect(saved.workflow.parameters).toEqual([expect.objectContaining({ choices: [0.1, 0.3, 0.5], distribution: { kind: 'normal', mean: 0.3, std: 0.05 } })]);
  });

  it('keeps a matching example available when only the study title changes', async () => {
    api.get.mockResolvedValue({ ...structuredClone(original), recipeId: 'performance', matchedRunId: 'run-1', runs: [{ id: 'run-1', exampleId: 'example-1', archiveId: 'archive-1', scientificSpecFingerprint: 'workflow-1', openedAt: original.updatedAt }] });
    api.preview.mockResolvedValue({ case_count: 6, qualification: 'Previously executed evidence.' });
    const user = userEvent.setup(); open();
    const name = await screen.findByLabelText('Study name');
    await user.clear(name); await user.type(name, 'My report title');
    await user.click(screen.getByRole('link', { name: 'Run' }));
    expect(await screen.findByText('6 evaluations in the retained plan.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open verified results' })).toBeVisible();
    expect(api.save).not.toHaveBeenCalled();
  });

  it('authors weather requests and output requirements without fetching or resolving weather', async () => {
    const user = userEvent.setup(); open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '03 Conditions & outputs' }));
    await user.click(screen.getByRole('button', { name: 'Add weather assignment' }));
    await user.selectOptions(screen.getByLabelText('Weather source'), 'amy_batch');
    await user.type(screen.getByLabelText('Actual weather years'), '2022, 2023');
    await user.click(screen.getByRole('button', { name: 'Apply Actual weather years' }));
    await user.click(screen.getByRole('button', { name: 'Add AMY location' }));
    await user.type(screen.getByLabelText('Location 1 name'), 'gothenburg');
    await user.type(screen.getByLabelText('SMHI station ID · optional'), '71420');
    await user.click(screen.getByRole('checkbox', { name: /Declared life-cycle impacts/ }));
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    const saved = api.save.mock.calls[0][2] as StudyDocument;
    expect(saved.workflow.weather).toEqual([expect.objectContaining({ request: expect.objectContaining({ kind: 'amy_batch', years: [2022, 2023], locations: [{ name: 'gothenburg', station_id: 71420, latitude: null, longitude: null }] }) })]);
    expect(saved.workflow.outputs).toContainEqual(expect.objectContaining({ name: 'lca', resolution: 'assessment', required: true }));
    expect(api.preview).not.toHaveBeenCalled(); expect(api.openExample).not.toHaveBeenCalled();
  });

  it('selects an explicit zero baseline and restores inherited references without JSON authoring', async () => {
    const comparative = structuredClone(original);
    comparative.spec.workflow = { ...comparative.spec.workflow, template: 'comparative', baseline: true, parameters: [{ binding: 'facade.wwr', kind: 'continuous', unit: '1', min: 0, max: 1, distribution: { kind: 'uniform' }, baseline: 'inherit', scope: 'shared' }] };
    api.get.mockResolvedValue(comparative);
    const user = userEvent.setup(); open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '02 Experiment' }));
    const reference = screen.getByLabelText('Reference value for facade.wwr');
    expect(reference).toHaveValue('inherit');
    await user.selectOptions(reference, 'selected');
    await user.type(screen.getByLabelText('Selected baseline for facade.wwr'), '0');
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    expect((api.save.mock.calls[0][2] as StudyDocument).workflow.parameters).toEqual([expect.objectContaining({ baseline: 0 })]);
    expect(screen.getByLabelText('Selected baseline for facade.wwr')).toHaveValue(0);
    await user.selectOptions(screen.getByLabelText('Reference value for facade.wwr'), 'inherit');
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    expect((api.save.mock.calls[1][2] as StudyDocument).workflow.parameters).toEqual([expect.objectContaining({ baseline: 'inherit' })]);
  });

  it('presents nonnumeric owner bindings as categorical with explicit empty choices', async () => {
    api.capabilities.mockResolvedValue({ ...capabilities, bindings: { ...capabilities.bindings, 'flags.enabled': { status: 'supported', schema: { type: 'boolean' } }, 'systems.mode': { status: 'supported', schema: { type: 'string', enum: ['F', 'FTX'] } }, 'envelope.definition': { status: 'supported', schema: { anyOf: [{ type: 'object' }, { type: 'null' }] } }, 'geometry.count': { status: 'supported', schema: { anyOf: [{ type: 'integer' }, { type: 'null' }] } }, 'geometry.length': { status: 'supported', schema: { anyOf: [{ type: 'number' }, { type: 'null' }] } } } });
    const user = userEvent.setup(); open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '02 Experiment' }));
    for (const [binding, kind] of [['flags.enabled', 'categorical'], ['systems.mode', 'categorical'], ['envelope.definition', 'categorical'], ['geometry.count', 'integer'], ['geometry.length', 'continuous']]) {
      await user.selectOptions(screen.getByLabelText('Vary a physical input'), binding);
      await user.click(screen.getByRole('button', { name: 'Add parameter' }));
      expect(within(screen.getByRole('region', { name: `Parameter ${binding}` })).getByLabelText('Input domain')).toHaveValue(kind);
    }
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect((api.save.mock.calls[0][2] as StudyDocument).workflow.parameters).toEqual([
      expect.objectContaining({ binding: 'flags.enabled', kind: 'categorical', choices: [] }),
      expect.objectContaining({ binding: 'systems.mode', kind: 'categorical', choices: [] }),
      expect.objectContaining({ binding: 'envelope.definition', kind: 'categorical', choices: [] }),
      expect.objectContaining({ binding: 'geometry.count', kind: 'integer', choices: null }),
      expect.objectContaining({ binding: 'geometry.length', kind: 'continuous', choices: null }),
    ]);
  });

  it('shows only method-relevant controls and preserves earlier inputs when moving to a fixed assessment', async () => {
    const fixed = structuredClone(original); fixed.spec.workflow.sampling = { method: 'explicit', samples: 1, seed: 0 };
    api.get.mockResolvedValue(fixed);
    const user = userEvent.setup(); open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '02 Experiment' }));
    expect(screen.getByLabelText('Design method')).toHaveValue('fixed');
    expect(screen.queryByLabelText('Requested samples')).toBeNull();
    expect(screen.queryByLabelText('Random seed')).toBeNull();
    expect(screen.queryByLabelText('Vary a physical input')).toBeNull();
    expect(screen.queryByLabelText('Include each building’s reference state')).toBeNull();
    expect(screen.queryByText('Named material-backed alternatives')).toBeNull();
    await user.selectOptions(screen.getByLabelText('Design method'), 'grid');
    await user.selectOptions(screen.getByLabelText('Vary a physical input'), 'facade.wwr');
    await user.click(screen.getByRole('button', { name: 'Add parameter' }));
    await user.type(screen.getByLabelText('Choices for facade.wwr'), '0.1\n0.3');
    await user.click(screen.getByRole('button', { name: 'Apply choices for facade.wwr' }));
    expect(screen.queryByLabelText('Distribution')).toBeNull();
    await user.selectOptions(screen.getByLabelText('Design method'), 'fixed');
    expect(screen.getByText(/Earlier experiment inputs are retained/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Review inputs in a finite grid' }));
    expect(screen.getByLabelText('Choices for facade.wwr')).toHaveValue('0.1\n0.3');
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect((api.save.mock.calls[0][2] as StudyDocument).workflow.parameters).toEqual([expect.objectContaining({ choices: [0.1, 0.3] })]);
  });

  it('recovers malformed unapplied JSON across sections and remounts without putting it in the portable specification', async () => {
    const user = userEvent.setup(); const first = open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByText('Author complete subjects JSON'));
    const json = screen.getByLabelText('Subjects JSON');
    await user.clear(json); await user.paste('[{');
    await user.click(screen.getByRole('button', { name: '04 Review' }));
    await waitFor(() => expect((drafts.get('journey-editor:project-1:study-1') as { buffers: Record<string, { text: string }> }).buffers['Subjects JSON'].text).toBe('[{'));
    first.unmount(); open();
    await screen.findByText('Recovered your local setup draft.');
    await user.click(screen.getByRole('button', { name: 'Review Subjects JSON' }));
    const restored = screen.getByLabelText('Subjects JSON');
    expect(restored).toHaveValue('[{');
    await waitFor(() => expect(restored).toHaveFocus());
    await user.click(screen.getByRole('button', { name: 'Apply Subjects JSON' }));
    expect(restored).toHaveAttribute('aria-invalid', 'true');
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect((api.save.mock.calls[0][2] as StudyDocument).workflow.subjects).toEqual([]);
    expect((drafts.get('journey-editor:project-1:study-1') as { buffers: Record<string, { text: string }> }).buffers['Subjects JSON'].text).toBe('[{');
  });

  it('recovers unapplied finite choices until the student explicitly applies them', async () => {
    const user = userEvent.setup(); const first = open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '02 Experiment' }));
    await user.selectOptions(screen.getByLabelText('Design method'), 'grid');
    await user.selectOptions(screen.getByLabelText('Vary a physical input'), 'facade.wwr');
    await user.click(screen.getByRole('button', { name: 'Add parameter' }));
    await user.type(screen.getByLabelText('Choices for facade.wwr'), '0.2\n0.4');
    await user.click(screen.getByRole('button', { name: '03 Conditions & outputs' }));
    await waitFor(() => expect((drafts.get('journey-editor:project-1:study-1') as { buffers: Record<string, { text: string }> }).buffers['parameter:facade.wwr/choices'].text).toBe('0.2\n0.4'));
    first.unmount(); open(); await screen.findByText('Recovered your local setup draft.');
    await user.click(screen.getByRole('button', { name: 'Review Choices for facade.wwr' }));
    expect(screen.getByLabelText('Choices for facade.wwr')).toHaveValue('0.2\n0.4');
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    expect((api.save.mock.calls[0][2] as StudyDocument).workflow.parameters).toEqual([expect.objectContaining({ choices: [] })]);
    await user.click(screen.getByRole('button', { name: 'Apply choices for facade.wwr' }));
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    expect((api.save.mock.calls[1][2] as StudyDocument).workflow.parameters).toEqual([expect.objectContaining({ choices: [0.2, 0.4] })]);
  });

  it('preserves typed boolean and structured choices instead of converting them to text labels', async () => {
    const typed = structuredClone(original);
    typed.spec.workflow.parameters = [{ binding: 'flags.enabled', kind: 'categorical', choices: [true, false], distribution: { kind: 'uniform' } }, { binding: 'envelope.definition', kind: 'categorical', choices: [{ id: 'construction-A', layers: ['retained'] }], distribution: { kind: 'uniform' } }];
    api.get.mockResolvedValue(typed);
    api.capabilities.mockResolvedValue({ ...capabilities, bindings: { 'flags.enabled': { status: 'supported', schema: { type: 'boolean' } }, 'envelope.definition': { status: 'supported', schema: { type: 'object' } } } });
    const user = userEvent.setup(); open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '02 Experiment' }));
    expect(screen.getByRole('checkbox', { name: 'False' })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'True' }));
    expect(screen.queryByLabelText('Choices for envelope.definition')).toBeNull();
    expect(screen.getByLabelText('Structured choices for envelope.definition')).toHaveValue(JSON.stringify([{ id: 'construction-A', layers: ['retained'] }], null, 2));
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect((api.save.mock.calls[0][2] as StudyDocument).workflow.parameters).toEqual([expect.objectContaining({ choices: [false] }), expect.objectContaining({ choices: [{ id: 'construction-A', layers: ['retained'] }] })]);
  });

  it('provides a retry when capability metadata fails and keeps missing examples independent of authoring', async () => {
    api.capabilities.mockRejectedValueOnce(new Error('Offline catalogue'));
    api.examples.mockRejectedValue(new Error('Offline examples'));
    const user = userEvent.setup(); open();
    await user.click(await screen.findByRole('button', { name: 'Retry authoring catalogue' }));
    await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '02 Experiment' }));
    expect(screen.getByLabelText('Vary a physical input')).toBeVisible();
    expect(api.capabilities).toHaveBeenCalledTimes(2);
  });

  it('shows deletion failures inside the confirmation dialog', async () => {
    api.remove.mockRejectedValue(new Error('Storage operation failed.'));
    const user = userEvent.setup(); open('/projects/project-1/studies');
    await user.click(await screen.findByRole('button', { name: 'Delete Envelope question' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Envelope question?' });
    await user.type(within(dialog).getByLabelText('Type the study name to delete'), 'Envelope question');
    await user.click(within(dialog).getByRole('button', { name: 'Delete study' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Storage operation failed.');
  });

  it('keeps independent raw weather buffers and migrates the remaining assignment when a row is removed', async () => {
    const weatherStudy = structuredClone(original);
    weatherStudy.spec.workflow.weather = ['first-weather', 'second-weather'].map(id => ({ id, weather: null, request: { kind: 'amy_batch', provider: 'smhi', years: [], locations: [] } }));
    api.get.mockResolvedValue(weatherStudy);
    const user = userEvent.setup(); open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '03 Conditions & outputs' }));
    const years = screen.getAllByLabelText('Actual weather years');
    await user.type(years[0], 'unresolved-first');
    await user.type(years[1], 'unresolved-second');
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const before = drafts.get('journey-editor:project-1:study-1') as { buffers: Record<string, { text: string }> };
    expect(before.buffers['weather:0/years'].text).toBe('unresolved-first');
    expect(before.buffers['weather:1/years'].text).toBe('unresolved-second');
    await user.click(screen.getByRole('button', { name: 'Remove weather assignment 1' }));
    expect(screen.getByLabelText('Actual weather years')).toHaveValue('unresolved-second');
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    const after = drafts.get('journey-editor:project-1:study-1') as { buffers: Record<string, { text: string }> };
    expect(after.buffers['weather:0/years'].text).toBe('unresolved-second');
    expect(after.buffers['weather:1/years']).toBeUndefined();
    expect((api.save.mock.calls[1][2] as StudyDocument).workflow.weather).toEqual([expect.objectContaining({ id: 'second-weather', request: expect.objectContaining({ years: [] }) })]);
  });

  it('keeps numeric-list text unapplied on blur and applies choice probabilities only on request', async () => {
    const user = userEvent.setup(); open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '02 Experiment' }));
    await user.selectOptions(screen.getByLabelText('Vary a physical input'), 'geometry.storeys');
    await user.click(screen.getByRole('button', { name: 'Add parameter' }));
    await user.selectOptions(screen.getByLabelText('Distribution'), 'discrete');
    await user.type(screen.getByLabelText('Choice probabilities for geometry.storeys'), '0.25, 0.75');
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    expect((api.save.mock.calls[0][2] as StudyDocument).workflow.parameters).toEqual([expect.objectContaining({ distribution: { kind: 'discrete', probabilities: null } })]);
    await user.click(screen.getByRole('button', { name: 'Apply Choice probabilities for geometry.storeys' }));
    await user.click(screen.getAllByRole('button', { name: 'Save draft' })[0]);
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    expect((api.save.mock.calls[1][2] as StudyDocument).workflow.parameters).toEqual([expect.objectContaining({ distribution: { kind: 'discrete', probabilities: [0.25, 0.75] } })]);
  });

  it('retains an invalid composed envelope in the raw editor instead of discarding it after Apply', async () => {
    const user = userEvent.setup(); open(); await screen.findByLabelText('Research question');
    await user.click(screen.getByRole('button', { name: '04 Review' }));
    await user.click(screen.getByText('Complete portable study document'));
    const json = screen.getByLabelText('Study document JSON');
    const invalid = { ...document, workflow: [] };
    await user.clear(json); await user.paste(JSON.stringify(invalid));
    await user.click(screen.getByRole('button', { name: 'Apply Study document JSON' }));
    expect(json).toHaveAttribute('aria-invalid', 'true');
    expect(json).toHaveValue(JSON.stringify(invalid));
    expect(screen.getByRole('alert')).toHaveTextContent('object-valued');
    await user.click(screen.getByRole('button', { name: '01 Buildings' }));
    await user.click(screen.getByRole('button', { name: 'Review Study document JSON' }));
    expect(screen.getByLabelText('Study document JSON')).toHaveValue(JSON.stringify(invalid));
  });

  it('keeps retained results available when only the authoring catalogue is unavailable', async () => {
    api.capabilities.mockRejectedValue(new Error('Offline catalogue'));
    api.get.mockResolvedValue({ ...structuredClone(original), matchedRunId: 'run-1', runs: [{ id: 'run-1', exampleId: 'example-1', archiveId: 'archive-1', scientificSpecFingerprint: 'workflow-1', openedAt: original.updatedAt }] });
    open('/projects/project-1/studies/study-1/results?run=run-1');
    expect(await screen.findByText('Retained result run-1')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retry authoring catalogue' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
  });
});
