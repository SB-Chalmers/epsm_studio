// SPDX-License-Identifier: MIT
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Run, RunCase } from '../data/runs';

const server = vi.hoisted(() => ({ runs: [] as Run[], cases: [] as RunCase[], started: 0, cancelled: 0, failNext: false, gate: null as Promise<void> | null }));
const study = vi.hoisted(() => ({
  id: 's1', projectId: 'p1', recipeId: 'assess', updatedAt: '',
  document: { format: 'epsm-study-spec/1', metadata: { name: 'Heating' }, protocol: { question: '' }, workflow: { format: 'epsm-workflow/1', template: 'lhs' }, reporting: {} },
}));

function run(status: Run['status'], extra: Partial<Run> = {}): Run {
  return { id: 'r1', studyId: 's1', projectId: 'p1', status, reason: '', cancelRequested: false, attempts: 1, cases: { total: 2, succeeded: 1, failed: 1 }, versions: { epsm_rc: '0.12.0' }, outputs: ['space_heating_demand_kwh', 'delivered_energy'], createdAt: '', startedAt: null, finishedAt: null, ...extra };
}

vi.mock('../data/client', () => ({ studioClient: { getProject: async (id: string) => ({ id, buildings: [{ id: 'b1', name: 'Landala 01' }], location: [11.97, 57.7] }) }, studioDrafts: {}, serverMode: true }));
const readiness = vi.hoisted(() => ({ needs: [] as { step: string; text: string }[] }));
vi.mock('../study/readiness', () => ({ studyNeeds: () => readiness.needs, caseLimitProblem: () => '', VERA_GUIDE_URL: 'https://example.org/vera' }));
vi.mock('../study/studyStore', () => ({ studyStore: { get: async () => study, save: async (value: unknown) => value } }));
vi.mock('../data/runs', async importOriginal => {
  const original = await importOriginal<typeof import('../data/runs')>();
  return {
    ...original,
    runClient: {
      list: async () => {
        if (server.gate) await server.gate;
        if (server.failNext) { server.failNext = false; throw new Error('Studio could not be reached.'); }
        return server.runs;
      },
      start: async () => { server.started += 1; server.runs = [run('queued', { cases: { total: 0, succeeded: 0, failed: 0 } })]; return server.runs[0]; },
      get: async () => server.runs[0],
      cases: async () => server.cases,
      cancel: async () => { server.cancelled += 1; server.runs = [run('cancelled', { reason: 'Cancelled before it started.' })]; return server.runs[0]; },
      retry: async () => server.runs[0],
      csvUrl: (id: string) => `/api/runs/${id}/results.csv`,
      filesUrl: (id: string) => `/api/runs/${id}/files.zip`,
    },
  };
});

const { StudyNotebookPage } = await import('../study/StudyNotebookPage');

const renderResults = () => render(<MemoryRouter initialEntries={['/projects/p1/studies/s1/results']}><Routes><Route path="/projects/:id/studies/:studyId/:step" element={<StudyNotebookPage/>}/></Routes></MemoryRouter>);

describe('the run and results step', () => {
  afterEach(cleanup);
  beforeEach(() => { readiness.needs = []; server.runs = []; server.cases = []; server.started = 0; server.cancelled = 0; server.failNext = false; server.gate = null; });

  it('says it is loading runs until the first answer, and offers to try again when loading fails', async () => {
    const user = userEvent.setup();
    let open = () => {};
    server.gate = new Promise(resolve => { open = resolve; });
    server.failNext = true;
    renderResults();
    expect(await screen.findByText('Loading runs…')).toBeInTheDocument();
    expect(screen.queryByText('This study has not run yet.')).not.toBeInTheDocument();
    server.gate = null;
    open();
    expect(await screen.findByText('Studio could not be reached.')).toBeInTheDocument();
    expect(screen.queryByText('This study has not run yet.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('This study has not run yet.')).toBeInTheDocument();
    expect(screen.queryByText('Studio could not be reached.')).not.toBeInTheDocument();
  });

  it('starts a run and lets the student cancel it while it waits', async () => {
    const user = userEvent.setup();
    renderResults();
    expect(await screen.findByText('This study has not run yet.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Run study' }));
    expect(await screen.findByText('Waiting for a free worker.')).toBeInTheDocument();
    expect(server.started).toBe(1);
    await user.click(screen.getByRole('button', { name: 'Cancel run' }));
    expect(await screen.findByText('Cancelled before it started.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry unfinished cases' })).toBeInTheDocument();
  });

  it('shows one row per case with its energy or why it failed, and the downloads', async () => {
    server.runs = [run('failed', { reason: '1 of 2 cases failed.' })];
    server.cases = [
      { index: 0, buildingId: 'b1', scenarioId: 'baseline', engine: 'epsm_rc', weatherId: 'smhi-2024', status: 'succeeded', error: '', values: { space_heating_demand_kwh: 15000, delivered_energy: 12345.6 }, annualDeliveredEnergyKwh: 12345.6, missing: [], deliveredByCarrierKwh: {}, complete: true, boundary: 'space_heating_and_fans', hasFiles: true },
      { index: 1, buildingId: 'b1', scenarioId: 'baseline', engine: 'energyplus', weatherId: 'smhi-2024', status: 'failed', error: 'EnergyPlus is not installed', values: {}, annualDeliveredEnergyKwh: null, missing: [], deliveredByCarrierKwh: {}, complete: null, boundary: '', hasFiles: false },
      { index: 2, buildingId: 'b1', scenarioId: 'sample-000000', parameters: { 'hvac.airflow.envelope_infiltration_l_s_m2': 0.8 }, engine: 'energyplus', weatherId: 'smhi-2024', status: 'succeeded', error: '', values: { space_heating_demand_kwh: 82100, cooling_demand_kwh: 0 }, annualDeliveredEnergyKwh: null, missing: ['Ventilation fan electricity is missing or invalid'], deliveredByCarrierKwh: {}, complete: false, boundary: 'space_heating', hasFiles: true },
    ];
    renderResults();
    expect(await screen.findByText('1 of 2 cases failed.')).toBeInTheDocument();
    const rows = await screen.findAllByRole('row');
    expect(rows[1]).toHaveTextContent('Landala 01As it isEPSM RC15,00012,346');
    expect(rows[2]).toHaveTextContent('Failed: EnergyPlus is not installed');
    expect(rows[3]).toHaveTextContent('Air leakage 0.8 L/(s·m²) of envelope');
    expect(rows[3]).toHaveTextContent('82,100Not available: Ventilation fan electricity is missing or invalid');
    expect(rows[0]).toHaveTextContent('Space heating demand (kWh/year)Delivered energy by carrier (kWh/year)');
    expect(screen.getByRole('link', { name: 'Download results (CSV)' })).toHaveAttribute('href', '/api/runs/r1/results.csv');
    expect(screen.getByRole('link', { name: 'Download result files' })).toHaveAttribute('href', '/api/runs/r1/files.zip');
    expect(screen.getByText('Calculated with epsm_rc 0.12.0.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Run again' })).toBeEnabled());
  });

  it('shows Boverket\'s energy class from EPSM next to the results, or why there is none', async () => {
    server.runs = [run('completed', { reason: '' })];
    const base = { buildingId: 'b1', engine: 'epsm_rc', weatherId: 'smhi-2024', status: 'succeeded' as const, error: '', values: { delivered_energy: 12000 }, annualDeliveredEnergyKwh: 12000, missing: [], deliveredByCarrierKwh: {}, complete: true, boundary: 'space_heating_and_fans', hasFiles: false };
    server.cases = [
      { ...base, index: 0, scenarioId: 'baseline', energyClass: { etal_kwh_m2: 85.8, letter: 'C', category: 'multi_family', fgeo: 0.9, uses: ['space_heating', 'hot_water', 'fans'], not_counted: ['comfort_cooling', 'common_area_lighting'] } },
      { ...base, index: 1, scenarioId: 'baseline', engine: 'energyplus', energyClass: { unavailable: "Choose the site's municipality on the project page to see the energy class." } },
    ];
    renderResults();
    const rows = await screen.findAllByRole('row');
    expect(rows[0]).toHaveTextContent('Energy class');
    expect(rows[1]).toHaveTextContent('C · 86 kWh/m²');
    expect(rows[2]).toHaveTextContent("Not available: Choose the site's municipality on the project page");
    expect(screen.getByText(/not an energy declaration/)).toBeInTheDocument();
    expect(screen.getByText(/hot water is heated by the same system and energy carrier as the space heating/)).toBeInTheDocument();
  });

  it('leaves out the energy class column when no case has a class, and says why once', async () => {
    server.runs = [run('completed', { reason: '' })];
    const reason = "Choose the site's municipality on the project page to see the energy class.";
    const base = { buildingId: 'b1', engine: 'epsm_rc', weatherId: 'smhi-2024', status: 'succeeded' as const, error: '', values: { delivered_energy: 12000 }, annualDeliveredEnergyKwh: 12000, missing: [], deliveredByCarrierKwh: {}, complete: true, boundary: 'space_heating_and_fans', hasFiles: false, energyClass: { unavailable: reason } };
    server.cases = [{ ...base, index: 0, scenarioId: 'baseline' }, { ...base, index: 1, scenarioId: 'baseline', engine: 'energyplus' }];
    renderResults();
    const rows = await screen.findAllByRole('row');
    expect(rows[0]).not.toHaveTextContent('Energy class');
    expect(screen.getAllByText(new RegExp(reason.replace(/[.']/g, '.'))).length).toBe(1);
  });
  it("won't start a run while the study still needs something, and links to the steps", async () => {
    readiness.needs = [{ step: 'weather', text: 'Choose a weather year.' }, { step: 'buildings', text: 'Pick at least one building.' }];
    renderResults();
    expect(await screen.findByText('This study needs a few things before it can run:')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Weather' }).closest('li')?.textContent).toBe('Weather: Choose a weather year.');
    expect(screen.getByRole('button', { name: 'Run study' })).toBeDisabled();
    expect(server.started).toBe(0);
  });
});
