// @vitest-environment jsdom
// SPDX-License-Identifier: MIT
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { createStudyStore } from '../study/store';
import { STUDY_OUTPUTS } from '../study/document';
import { RC_SETTINGS } from '../study/engines';
import { recipesFor, studyRecipes } from '../study/recipes';

const { memory, storage } = vi.hoisted(() => {
  const memory = new Map<string, unknown>();
  const storage = {
    get: async <T,>(key: string) => (memory.has(key) ? structuredClone(memory.get(key)) as T : null),
    set: async (key: string, value: unknown) => { memory.set(key, structuredClone(value)); },
    remove: async (key: string) => { memory.delete(key); },
  };
  return { memory, storage };
});
const studio = vi.hoisted(() => ({ projects: [] as { id: string; name: string }[] }));
vi.mock('../state/StudioContext', () => ({ useStudio: () => studio, useAccount: () => null }));
const client = vi.hoisted(() => ({ buildings: [] as unknown[] }));
vi.mock('../data/client', () => ({ studioClient: { getProject: async (id: string) => ({ id, buildings: client.buildings, location: [11.97, 57.7] }) }, studioDrafts: {}, serverMode: false }));
vi.mock('../study/studyStore', async () => {
  const { createStudyStore: create } = await import('../study/store');
  let n = 0;
  return { studyStore: create(storage, () => new Date('2026-11-30T08:00:00Z'), () => `s${++n}`) };
});

import { StartStudyPage } from '../study/StartStudyPage';
import { StudyNotebookPage } from '../study/StudyNotebookPage';
import { studyStore } from '../study/studyStore';

const RC = { epsm_rc: { settings: RC_SETTINGS } };

function Where() { const location = useLocation(); return <output data-testid="where">{location.pathname}{location.search}</output>; }
function renderAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/studies/new" element={<StartStudyPage/>}/>
    <Route path="/projects/:id/studies/:studyId/:step?" element={<StudyNotebookPage/>}/>
    <Route path="*" element={null}/>
  </Routes><Where/></MemoryRouter>);
}

beforeEach(() => { memory.clear(); client.buildings = []; studio.projects = [{ id: 'p1', name: 'Landala' }]; });
afterEach(cleanup);

describe('study store', () => {
  it('creates, lists, saves and removes studies per project', async () => {
    let n = 0;
    const store = createStudyStore(storage, () => new Date(`2026-11-30T08:0${n}:00Z`), () => `id${++n}`);
    const first = await store.create('p1', 'compare');
    expect(first.document.workflow).toEqual({ format: 'epsm-workflow/1', template: 'comparative', baseline: true, sampling: { method: 'grid' }, outputs: STUDY_OUTPUTS, engine_settings: RC });
    const assess = await store.create('p1', 'assess');
    expect(assess.document.workflow).toEqual({ format: 'epsm-workflow/1', template: 'lhs', sampling: { method: 'explicit' }, outputs: STUDY_OUTPUTS, engine_settings: RC });
    expect((await store.list('p1')).map(s => s.id)).toEqual(['id2', 'id1']);
    expect(await store.list('p2')).toEqual([]);
    await store.save({ ...first, document: { ...first.document, metadata: { name: 'Renamed' } } });
    expect((await store.get('p1', 'id1')).document.metadata.name).toBe('Renamed');
    await store.remove('p1', 'id1');
    expect((await store.list('p1')).map(s => s.id)).toEqual(['id2']);
    await expect(store.get('p1', 'id1')).rejects.toThrow('This study could not be found.');
  });

  it('gives every intent at least one recipe', () => {
    expect(recipesFor('assess').length).toBeGreaterThan(0);
    expect(recipesFor('compare').length).toBeGreaterThan(0);
    expect(recipesFor('explore').length).toBeGreaterThan(0);
    expect(new Set(studyRecipes.map(r => r.id)).size).toBe(studyRecipes.length);
  });
});

describe('starting a study', () => {
  it('asks what to find out once, then how to set it up, then opens the first step', async () => {
    const user = userEvent.setup();
    renderAt('/studies/new');
    expect(screen.getByRole('heading', { name: 'What do you want to find out?' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /Compare/ }));
    expect(screen.getByRole('heading', { name: 'Choose how to set up your study' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Assess/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Project')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Compare versions of a building/ }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/projects/p1/studies/s1/question'));
    expect(await screen.findByRole('heading', { name: 'Your question' })).toBeInTheDocument();
  });

  it('asks for the project only when there is more than one', async () => {
    studio.projects = [{ id: 'p1', name: 'Landala' }, { id: 'p2', name: 'Johanneberg' }];
    const user = userEvent.setup();
    renderAt('/studies/new?intent=explore&project=p2');
    expect(screen.getByLabelText('Project')).toHaveValue('p2');
    await user.click(screen.getByRole('button', { name: /Test uncertain inputs/ }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/projects\/p2\/studies\/s\d+\/question$/));
  });

  it('points to project creation when there is no project', () => {
    studio.projects = [];
    renderAt('/studies/new?intent=assess');
    expect(screen.getByRole('link', { name: 'Create a project' })).toHaveAttribute('href', '/projects/new');
  });
});

describe('the study steps', () => {
  it('picks simulation engines and never leaves the study without one', async () => {
    const study = await studyStore.create('p1', 'compare');
    const user = userEvent.setup();
    renderAt(`/projects/p1/studies/${study.id}/engines`);
    const rc = await screen.findByRole('checkbox', { name: /EPSM RC/ });
    const eplus = screen.getByRole('checkbox', { name: /EnergyPlus/ });
    expect(rc).toBeChecked();
    expect(rc).toBeDisabled();
    expect(eplus).not.toBeChecked();
    await user.click(eplus);
    await waitFor(async () => expect((await studyStore.get('p1', study.id)).document.workflow.engines).toEqual(['epsm_rc', 'energyplus']));
    expect(rc).toBeEnabled();
    await user.click(rc);
    await waitFor(async () => expect((await studyStore.get('p1', study.id)).document.workflow.engines).toEqual(['energyplus']));
    expect(eplus).toBeDisabled();
  });

  it('edits the question, moves on with one clear button and downloads the bundle', async () => {
    const study = await studyStore.create('p1', 'vary');
    const user = userEvent.setup();
    renderAt(`/projects/p1/studies/${study.id}`);
    const name = await screen.findByLabelText('Study name');
    await user.clear(name);
    await user.type(name, 'My wall study');
    await user.tab();
    await waitFor(async () => expect((await studyStore.get('p1', study.id)).document.metadata.name).toBe('My wall study'));
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Continue to buildings' }));
    expect(await screen.findByRole('heading', { name: 'Buildings' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue to inputs' }));
    expect(await screen.findByRole('heading', { name: 'Inputs' })).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /Air leakage/ }));
    const highest = await screen.findByLabelText('Air leakage, highest');
    await user.clear(highest);
    await user.type(highest, '2');
    await user.tab();
    await waitFor(async () => expect((await studyStore.get('p1', study.id)).document.workflow).toMatchObject({
      parameters: [{ binding: 'hvac.airflow.envelope_infiltration_l_s_m2', min: 0.1, max: 2 }],
      sampling: { samples: 20 },
    }));
    const lowest = screen.getByLabelText('Air leakage, lowest');
    await user.clear(lowest);
    await user.type(lowest, '-1');
    await user.tab();
    expect(await screen.findByRole('alert')).toHaveTextContent('Air leakage: keep the range between 0 and 2.');
    await user.click(screen.getByRole('button', { name: 'Continue to weather' }));
    expect(await screen.findByRole('heading', { name: 'Weather' })).toBeInTheDocument();
    const year = new Date().getFullYear() - 1;
    await user.selectOptions(screen.getByLabelText('Weather year'), String(year));
    await waitFor(async () => expect((await studyStore.get('p1', study.id)).document.workflow.weather).toEqual([expect.objectContaining({ id: `smhi-${year}` })]));
    await user.click(screen.getByRole('button', { name: 'Continue to simulation engines' }));
    expect(await screen.findByRole('heading', { name: 'Simulation engines' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue to outputs' }));
    expect(await screen.findByRole('heading', { name: 'Outputs' })).toBeInTheDocument();
    const heating = screen.getByRole('group', { name: 'Space heating demand' });
    expect(within(heating).getByRole('checkbox', { name: 'Every hour' })).toBeChecked();
    await user.click(within(screen.getByRole('group', { name: 'Cooling demand' })).getByRole('checkbox', { name: 'For the year' }));
    await waitFor(async () => expect((await studyStore.get('p1', study.id)).document.workflow.outputs).toContainEqual({ name: 'cooling_demand_kwh', resolution: 'annual', unit: 'kWh' }));
    await user.click(screen.getByRole('button', { name: 'Continue to download' }));
    expect(await screen.findByRole('heading', { name: 'Download' })).toBeInTheDocument();
    expect(screen.getByText('my-wall-study.study.json')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue to run and results' })).toBeInTheDocument();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    await user.click(screen.getByRole('button', { name: 'Download study bundle' }));
    expect(click).toHaveBeenCalledOnce();
  });

  it('leaves the inputs step out of an assessment', async () => {
    const study = await studyStore.create('p1', 'assess');
    renderAt(`/projects/p1/studies/${study.id}/buildings`);
    expect(await screen.findByRole('heading', { name: 'Buildings' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Inputs/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue to weather' })).toBeInTheDocument();
  });

  it('says plainly when a study is missing', async () => {
    renderAt('/projects/p1/studies/nope/question');
    expect(await screen.findByRole('heading', { name: 'Study not found' })).toBeInTheDocument();
  });
});
