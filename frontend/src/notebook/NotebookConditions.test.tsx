// SPDX-License-Identifier: MIT
import { useState } from 'react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudyDocument } from '../domain/studyJourney';
import { NotebookConditions } from './NotebookConditions';
import { emptyNotebookEditor, notebookFormDiagnostics, type NotebookEditor, type NotebookLibrary, type NotebookStudy } from './model';
import { WEATHER_BUFFER, climateScenarioLabel, loadWeatherCatalogue, normalizeWeatherCatalogue, readWeatherSelection, suppliedWeatherLocations } from './weatherDiscovery';

vi.mock('maplibre-gl', () => ({ setWorkerUrl: vi.fn(), Map: vi.fn(function () { throw new Error('WebGL is unavailable in this unit environment'); }) }));
vi.mock('./weatherDiscovery', async original => ({ ...await original<typeof import('./weatherDiscovery')>(), loadWeatherCatalogue: vi.fn() }));

const library = JSON.parse(readFileSync(resolve('public/study-authoring/notebook-library.json'), 'utf8')) as NotebookLibrary;
const originalLibrary = JSON.stringify(library);
const catalogue = {
  format: 'epsm-studio-weather-catalogue/1', retrievedAt: '2026-10-22T12:00:00Z',
  sources: [
    { id: 'onebuilding', label: 'OneBuilding', sourceUrl: 'https://climate.onebuilding.org/', coverage: 'Test metadata: two listed TMYx stations.', status: 'snapshot' },
    { id: 'smhi', label: 'SMHI', sourceUrl: 'https://opendata.smhi.se/', coverage: 'Test metadata: two temperature observation stations.', status: 'snapshot' },
  ],
  stations: [
    { id: 'one-got', provider: 'onebuilding', name: 'Gothenburg source', country: 'SWE', latitude: 57.7, longitude: 11.9, sourceUrl: 'https://climate.onebuilding.org/sweden', records: [{ id: 'got-2011', label: 'TMYx 2011–2025', kind: 'tmy', url: 'https://climate.onebuilding.org/got-2011.zip', sourcePeriod: [2011, 2025] }, { id: 'got-2009', label: 'TMYx 2009–2023', kind: 'tmy', url: 'https://climate.onebuilding.org/got-2009.zip', sourcePeriod: [2009, 2023] }] },
    { id: 'one-sto', provider: 'onebuilding', name: 'Stockholm source', country: 'SWE', latitude: 59.3, longitude: 18.1, sourceUrl: 'https://climate.onebuilding.org/sweden', records: [{ id: 'sto-2011', label: 'TMYx 2011–2025', kind: 'tmy', url: 'https://climate.onebuilding.org/sto-2011.zip', sourcePeriod: [2011, 2025] }] },
    { id: '71420', provider: 'smhi', name: 'Göteborg A', country: 'SWE', latitude: 57.7, longitude: 11.9, sourceUrl: 'https://opendata-download-metobs.smhi.se/station/71420', candidateYears: [2022, 2023, 2024], candidateYearsQualification: 'Observation metadata only; multi-parameter coverage unchecked.', records: [] },
    { id: '98210', provider: 'smhi', name: 'Stockholm A', country: 'SWE', latitude: 59.3, longitude: 18.1, sourceUrl: 'https://opendata-download-metobs.smhi.se/station/98210', candidateYears: [2023, 2024], records: [] },
  ],
};
function baseStudy(): NotebookStudy {
  const spec = JSON.parse(readFileSync(resolve('public', library.studies.pilot.studyUrl.slice(1)), 'utf8')) as StudyDocument;
  return { id: 'conditions-study', projectId: 'project', accountId: 'student', recipeId: 'effects', presetId: 'training-data', revision: 1, createdAt: '', updatedAt: '', spec, editor: emptyNotebookEditor(), review: null, latestPlan: null, ownerReport: null };
}
const applied = vi.fn(), buffered = vi.fn();
function show(initial = baseStudy()) {
  const state = { study: initial };
  function Harness() {
    const [study, setStudy] = useState(initial); state.study = study;
    return <NotebookConditions study={study} library={library} onApply={(spec, editor) => { applied(spec, editor); setStudy(current => ({ ...current, spec, editor: editor ?? current.editor, revision: current.revision + 1 })); }} onBuffer={(editor: NotebookEditor) => { buffered(editor); setStudy(current => ({ ...current, editor })); }}/>;
  }
  return { ...render(<Harness/>), state };
}
beforeEach(() => { vi.clearAllMocks(); vi.mocked(loadWeatherCatalogue).mockResolvedValue(normalizeWeatherCatalogue(structuredClone(catalogue))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); expect(JSON.stringify(library)).toBe(originalLibrary); });

describe('Conditions weather discovery', () => {
  it('uses real EPW header coordinates and keeps catalogue year meanings separate', () => {
    expect(suppliedWeatherLocations(library).find(station => station.id === 'goteborg-tmy')).toMatchObject({ latitude: 57.7156, longitude: 11.9925 });
    const data = normalizeWeatherCatalogue(catalogue);
    expect(data.providers[1].stations[0]).toMatchObject({ kind: 'amy-source', years: [2022, 2023, 2024], files: [] });
    expect(data.providers[0].stations[0].files?.[0].sourcePeriod).toBe('2011–2025');
    expect(climateScenarioLabel('ssp245')).toBe('SSP2-4.5');
    expect(climateScenarioLabel('rcp85')).toBe('RCP8.5');
  });

  it('applies a supplied weather choice at once while preserving other pending edits', async () => {
    const user = userEvent.setup(), initial = baseStudy();
    initial.editor.buffers.other = { text: 'unfinished', source: 'input', label: 'Other edit', chapter: 'inputs' };
    const { state } = show(initial);
    await screen.findByRole('figure', { name: 'Weather station map' });
    const list = screen.getByRole('group', { name: 'Weather locations' });
    await user.click(within(list).getByRole('checkbox', { name: /Malmö/ }));
    expect(applied).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Apply supplied weather selection' })).toBeNull();
    expect(state.study.spec.workflow.weather).toHaveLength(4);
    expect(notebookFormDiagnostics(state.study).some(issue => issue.chapter === 'conditions' && issue.severity === 'error')).toBe(false);
    expect(state.study.editor.buffers[WEATHER_BUFFER]).toBeUndefined();
    expect(state.study.editor.buffers.other.text).toBe('unfinished');
    expect(state.study.spec.workflow.engine_settings).toEqual(initial.spec.workflow.engine_settings);
    expect(initial.spec.workflow.weather).toHaveLength(5);
  });

  it('retains multi-station/all-candidate-year and future selections outside owner documents', async () => {
    const user = userEvent.setup(), { state, unmount } = show(), original = JSON.stringify(state.study.spec);
    await user.click(screen.getByRole('button', { name: /SMHI Observed weather/ }));
    await screen.findByText(/two temperature observation stations/);
    await user.click(screen.getByRole('button', { name: 'Select all matching locations' }));
    await user.click(screen.getByRole('button', { name: 'All candidate years at selected stations' }));
    await user.click(screen.getByRole('checkbox', { name: 'Include future climate scenarios' }));
    await user.click(screen.getByRole('button', { name: 'SSP2-4.5' }));
    await user.click(screen.getByRole('button', { name: '2080' }));
    const selection = readWeatherSelection(state.study.editor.buffers[WEATHER_BUFFER].text);
    expect(selection.locations).toEqual(['smhi:71420', 'smhi:98210']);
    expect(selection.years).toEqual({ 'smhi:71420': [2022, 2023, 2024], 'smhi:98210': [2023, 2024] });
    expect(selection.future).toMatchObject({ enabled: true, family: 'ssp', scenarios: ['ssp245'], periods: [2050, 2080] });
    expect(JSON.stringify(state.study.spec)).toBe(original);
    expect(applied).not.toHaveBeenCalled();
    expect(notebookFormDiagnostics(state.study).some(issue => issue.chapter === 'conditions' && issue.code === 'unfinished_inputs')).toBe(true);
    const recovered = structuredClone(state.study); unmount(); show(recovered);
    expect(screen.getByRole('checkbox', { name: 'Include future climate scenarios' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'SSP2-4.5' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Weather selection retained/)).toBeVisible();
  });

  it('selects actual listed TMY datasets and leaves them pending when supplied files are applied', async () => {
    const user = userEvent.setup(), { state } = show();
    await user.click(screen.getByRole('button', { name: /OneBuilding Typical meteorological/ }));
    await screen.findByText(/two listed TMYx stations/);
    await user.click(screen.getByRole('button', { name: 'Select all matching locations' }));
    await user.click(screen.getByRole('button', { name: 'All listed datasets at selected locations' }));
    expect(readWeatherSelection(state.study.editor.buffers[WEATHER_BUFFER].text).files['onebuilding:one-got']).toHaveLength(2);
    for (const link of screen.getAllByRole('link', { name: /Inspect source archive/ })) expect(link.getAttribute('href')).toMatch(/^https:\/\/climate.onebuilding.org\//);
    await user.click(screen.getByRole('button', { name: /Supplied EPWs Original teaching/ }));
    await user.click(within(screen.getByRole('group', { name: 'Weather locations' })).getByRole('checkbox', { name: /Malmö/ }));
    expect(readWeatherSelection(state.study.editor.buffers[WEATHER_BUFFER].text).locations).toHaveLength(2);
    expect(state.study.spec.workflow.weather).toHaveLength(4);
    expect(state.study.spec.workflow.baseline).toBe(false);
  });

  it('clears only the weather buffer and keeps explicit engine settings when selecting engines', async () => {
    const user = userEvent.setup(), initial = baseStudy();
    initial.editor.buffers.other = { text: 'unfinished', source: 'input', label: 'Other edit', chapter: 'inputs' };
    const { state } = show(initial);
    await user.click(screen.getByRole('checkbox', { name: 'Include future climate scenarios' }));
    await user.selectOptions(screen.getByLabelText('Climate projection family'), 'rcp');
    expect(screen.queryByRole('button', { name: 'SSP2-4.5' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'RCP4.5' }));
    await user.click(screen.getByRole('button', { name: 'Clear all pending weather choices' }));
    expect(state.study.editor.buffers[WEATHER_BUFFER]).toBeUndefined();
    expect(state.study.editor.buffers.other).toBeDefined();
    await user.click(screen.getByRole('checkbox', { name: 'EnergyPlus' }));
    expect(state.study.spec.workflow.engines).toEqual(['epsm_rc']);
    expect(state.study.spec.workflow.engine_settings).toEqual(initial.spec.workflow.engine_settings);
    expect(state.study.spec.workflow.baseline).toBe(false);
  });

  it('lets the keyboard choose a real source station and search by station ID', async () => {
    const user = userEvent.setup(), { state } = show();
    await user.click(screen.getByRole('button', { name: /SMHI Observed weather/ }));
    await screen.findByText(/two temperature observation stations/);
    await user.type(screen.getByRole('textbox', { name: 'Search weather locations' }), '71420');
    const list = screen.getByRole('group', { name: 'Weather locations' });
    const marker = within(list).getByRole('checkbox', { name: /Göteborg A/ }); marker.focus();
    await user.keyboard(' ');
    expect(marker).toBeChecked();
    expect(readWeatherSelection(state.study.editor.buffers[WEATHER_BUFFER].text).locations).toEqual(['smhi:71420']);
    expect(screen.getByRole('group', { name: 'Candidate AMY years for Göteborg A' })).toBeVisible();
  });

  it('keeps supplied weather usable when catalogue metadata is unavailable', async () => {
    vi.mocked(loadWeatherCatalogue).mockRejectedValue(new Error('The provider catalogue snapshot is unavailable. Supplied weather remains usable.'));
    const user = userEvent.setup(); show();
    expect(screen.getByRole('checkbox', { name: /Supplied TMYx/ })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: /OneBuilding Typical meteorological/ }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('snapshot is unavailable'));
    expect(screen.queryByRole('figure', { name: 'Weather station map' })).toBeNull();
  });

  it('summarizes each selected location and unselects only matching staged choices', async () => {
    const user = userEvent.setup(), { state } = show(), original = JSON.stringify(state.study.spec);
    await user.click(screen.getByRole('button', { name: /SMHI Observed weather/ }));
    await screen.findByText(/two temperature observation stations/);
    await user.click(screen.getByRole('button', { name: 'Select all matching locations' }));
    await user.click(screen.getByRole('button', { name: 'All candidate years at selected stations' }));
    const summary = screen.getByRole('region', { name: 'Your weather selection' });
    expect(within(summary).getByText('Göteborg A')).toBeVisible();
    expect(within(summary).getByText(/AMY candidate years: 2022, 2023, 2024/)).toBeVisible();
    expect(within(summary).getByText('Stockholm A')).toBeVisible();
    await user.type(screen.getByRole('textbox', { name: 'Search weather locations' }), '71420');
    await user.click(screen.getByRole('button', { name: 'Unselect all in this view' }));
    const remaining = readWeatherSelection(state.study.editor.buffers[WEATHER_BUFFER].text);
    expect(remaining.locations).toEqual(['smhi:98210']);
    expect(remaining.years).toEqual({ 'smhi:98210': [2023, 2024] });
    expect(remaining.locationSnapshots?.['smhi:98210'].label).toBe('Stockholm A');
    expect(JSON.stringify(state.study.spec)).toBe(original);
  });

  it('keeps at least one supplied weather file assigned instead of staging an empty selection', async () => {
    const user = userEvent.setup(), { state } = show();
    await user.click(screen.getByRole('button', { name: 'Unselect all in this view' }));
    expect(state.study.spec.workflow.weather).toHaveLength(5);
    expect(state.study.editor.buffers[WEATHER_BUFFER]).toBeUndefined();
    expect(screen.getByRole('alert')).toHaveTextContent('Keep at least one weather file assigned');
    expect(applied).not.toHaveBeenCalled();
  });

  it('lets an earlier unapplied supplied selection be applied so the review is no longer blocked', async () => {
    const user = userEvent.setup(), initial = baseStudy();
    initial.editor.buffers[WEATHER_BUFFER] = { source: 'weather-catalogue-selection', label: 'Weather', chapter: 'conditions', text: JSON.stringify({ format: 'epsm-studio-weather-selection/1', supplied: ['malmo-tmy'], locations: [], files: {}, years: {}, future: { enabled: false, family: 'ssp', scenarios: [], periods: [2050], retainBaseline: true } }) };
    expect(notebookFormDiagnostics(initial).some(issue => issue.code === 'unfinished_inputs')).toBe(true);
    const { state } = show(initial);
    await user.click(screen.getByRole('button', { name: 'Apply supplied weather selection' }));
    expect(state.study.spec.workflow.weather).toHaveLength(1);
    expect(state.study.editor.buffers[WEATHER_BUFFER]).toBeUndefined();
    expect(notebookFormDiagnostics(state.study).some(issue => issue.code === 'unfinished_inputs')).toBe(false);
  });

  it('preserves readable pending station and dataset labels without a catalogue service', async () => {
    vi.mocked(loadWeatherCatalogue).mockRejectedValue(new Error('Unavailable'));
    const initial = baseStudy();
    initial.editor.buffers[WEATHER_BUFFER] = { source: 'weather-catalogue-selection', label: 'Weather', chapter: 'conditions', text: JSON.stringify({ format: 'epsm-studio-weather-selection/1', locations: ['onebuilding:retired'], files: { 'onebuilding:retired': ['https://climate.onebuilding.org/retained.zip'] }, years: {}, locationSnapshots: { 'onebuilding:retired': { label: 'Retained source station', provider: 'onebuilding', country: 'SWE' } }, fileSnapshots: { 'https://climate.onebuilding.org/retained.zip': { label: 'TMYx retained period', sourcePeriod: '2009–2023' } }, future: { enabled: false, family: 'ssp', scenarios: [], periods: [2050], retainBaseline: true } }) };
    show(initial);
    const summary = screen.getByRole('region', { name: 'Your weather selection' });
    expect(within(summary).getByText('Retained source station')).toBeVisible();
    expect(within(summary).getByText(/TMYx retained period \(2009–2023\)/)).toBeVisible();
    expect(screen.getByText(/saved locations are absent/)).toBeVisible();
  });

  it('retains malformed future editor text visibly instead of crashing or silently replacing it', () => {
    const initial = baseStudy();
    const text = JSON.stringify({ format: 'epsm-studio-weather-selection/1', locations: ['smhi:71420'], files: {}, years: {}, future: { enabled: true, family: 'ssp', scenarios: [] } });
    initial.editor.buffers[WEATHER_BUFFER] = { text, source: 'recovery', label: 'Weather', chapter: 'conditions' };
    const { state } = show(initial);
    expect(screen.getByText(/saved weather selection is incomplete or unsupported/)).toBeVisible();
    expect(state.study.editor.buffers[WEATHER_BUFFER].text).toBe(text);
    expect(state.study.spec.workflow.weather).toHaveLength(5);
  });
});
