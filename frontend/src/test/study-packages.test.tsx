// SPDX-License-Identifier: MIT
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import data from '../data/epsm-data-catalogue.json';
import type { DataCatalogueExport } from '../data/epsmData';
import type { PackageRow, RunCase } from '../data/runs';
import type { StudyDocument } from '../study/document';
import { inputMode } from '../study/inputs';
import { PackageResults, PackagesStep, paybackValue, renovationOptions, rowNotes, rowValue } from '../study/PackagesStep';
import { addOwnPackage, isPackageStudy, removePackage, renovationProblems, setStandardPackage, studyRenovation } from '../study/renovation';
import { recipeDocument } from '../study/store';
import { stepsFor } from '../study/StudyNotebookPage';

const exported = data as unknown as DataCatalogueExport;
afterEach(cleanup);

describe('a renovation package study', () => {
  it('picks packages instead of inputs and outputs, with EPSM defaults for period and discount rate', () => {
    const document = recipeDocument('packages');
    expect(isPackageStudy(document)).toBe(true);
    expect(inputMode(document)).toBeNull();
    expect(stepsFor(document).map(step => step.id)).toEqual(['question', 'buildings', 'packages', 'weather', 'engines', 'download', 'results']);
    expect(studyRenovation(document)).toEqual({ packages: [], period_years: 50, discount_rate: 0.03 });
    expect(renovationProblems(document)).toEqual(['Choose at least one renovation package.']);
    expect(isPackageStudy(recipeDocument('compare'))).toBe(false);
  });

  it("writes EPSM Data's package IDs and the student's own measures and stages", () => {
    let document = setStandardPackage(recipeDocument('packages'), 'deep', true);
    document = addOwnPackage(document, { kind: 'measures', name: 'Walls', measures: ['insulate_wall.stone_wool_200'] });
    document = addOwnPackage(document, { kind: 'staged', name: 'Later', stages: [{ year: 2027, package: { kind: 'standard', package_id: 'envelope' } }, { year: 2035, package: { kind: 'standard', package_id: 'heat_pump' } }] });
    expect(document.workflow.renovation).toMatchObject({ packages: [{ kind: 'standard', package_id: 'deep' }, { kind: 'measures', name: 'Walls' }, { kind: 'staged', name: 'Later' }] });
    expect(renovationProblems(document)).toEqual([]);
    expect(studyRenovation(setStandardPackage(document, 'deep', false)).packages).toHaveLength(2);
    expect(studyRenovation(removePackage(document, 1)).packages.map(item => item.kind)).toEqual(['standard', 'staged']);
    const backwards = addOwnPackage(document, { kind: 'staged', name: 'Later', stages: [{ year: 2035, package: { kind: 'standard', package_id: 'deep' } }, { year: 2030, package: { kind: 'standard', package_id: 'deep' } }] });
    expect(renovationProblems(backwards)).toEqual(['The stages of "Later" must be in later and later years.']);
  });

  it("offers every package and measure EPSM Data has", () => {
    const options = renovationOptions(exported);
    expect(options.packages.map(item => item.id).sort()).toEqual(Object.keys(exported.renovation.packages ?? {}).sort());
    expect(options.measures).toHaveLength(Object.keys(exported.renovation.candidates).length);
    expect(options.names.deep).toBe('Deep renovation');
  });

  it('lets a student choose a package and build one of their own', async () => {
    let saved: StudyDocument = recipeDocument('packages');
    function Harness() {
      const [document, setDocument] = useState(saved);
      return <PackagesStep document={document} onChange={async change => { saved = change(saved); setDocument(saved); }}/>;
    }
    render(<MemoryRouter><Harness/></MemoryRouter>);
    await userEvent.click(await screen.findByRole('checkbox', { name: /Deep renovation/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Pick your own measures' }));
    await userEvent.type(screen.getByLabelText('Package name'), 'Just walls');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Lime-cement render, 20 mm + Facade stone wool board, 200 mm' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add package' }));
    expect(studyRenovation(saved).packages).toEqual([{ kind: 'standard', package_id: 'deep' }, { kind: 'measures', name: 'Just walls', measures: ['insulate_wall.stone_wool_200'] }]);
    expect(screen.getByRole('status')).toHaveTextContent('with 2 packages');
  });
});

const row = (extra: Partial<PackageRow>): PackageRow => ({
  building: 'b1', package: 'Baseline', package_id: null, stage: 0, stage_name: '', year: null, status: 'complete', measures: [],
  delivered_kwh: 20000, delivered_kwh_m2: 120.4, energy_saving_kwh: null, reference_area_m2: 166,
  carbon_a1_a5_kgco2e: 0, carbon_b4_kgco2e: 0, carbon_b6_kgco2e: 30000, carbon_c_kgco2e: 0, carbon_total_kgco2e: 30000, carbon_saving_kgco2e: null, carbon_payback_years: null,
  investment: 0, energy_cost_per_year: 24000, global_cost: 500000, cost_payback_years: null, currency: 'SEK',
  coverage: { energy: 'covered', carbon_a1_a5: 'covered', carbon_b4: 'covered', carbon_b6: 'covered', carbon_c: 'covered', investment: 'covered', energy_cost: 'covered', replacement_cost: 'covered' },
  missing: [], not_applicable: [], limits: [], ...extra,
});

describe('package results', () => {
  it('shows an unknown number as not known, never 0', () => {
    expect(rowValue(null)).toBe('Not known');
    expect(rowValue(0)).toBe('0');
    expect(rowValue(1234.5)).toBe('1,235');
    expect(paybackValue(null, 2873650, 18000)).toBe('Never pays back');
    expect(paybackValue(null, null, 18000)).toBe('Not known');
    expect(paybackValue(22.7, 1, 1)).toBe('22.7');
  });

  it('says what a row leaves out', () => {
    const partial = row({ coverage: { ...row({}).coverage, replacement_cost: 'excluded', carbon_b4: 'incomplete' }, limits: ['One year of weather.'] });
    expect(rowNotes(partial)).toEqual(['Partly counted: climate impact of replacements (B4).', 'Not counted: replacement cost.', 'One year of weather.']);
  });

  it('lists the building as it is, then each package and stage, by topic', async () => {
    const item: RunCase = {
      index: 0, buildingId: 'b1', scenarioId: '', engine: 'epsm_rc', weatherId: 'w', status: 'succeeded', error: '', values: {}, annualDeliveredEnergyKwh: null, missing: [], deliveredByCarrierKwh: {}, complete: null, boundary: '', hasFiles: false,
      rows: [row({}), row({ package: 'Envelope', package_id: 'envelope', stage: 1 }), row({ package: 'Deep renovation', package_id: 'deep', stage: 1, year: 2027, delivered_kwh_m2: 70, energy_saving_kwh: 8000, investment: null, coverage: { ...row({}).coverage, investment: 'excluded' } }), row({ package: 'Deep renovation', stage: 2, year: 2035 })],
    };
    render(<MemoryRouter><PackageResults cases={[item]} buildingName={() => 'Landala 01'} engineTitle={() => 'EPSM RC'}/></MemoryRouter>);
    const lines = screen.getAllByRole('row').slice(1);
    expect(lines).toHaveLength(4);
    expect(within(lines[0]).getByText('Baseline')).toBeInTheDocument();
    expect(within(lines[1]).getByRole('cell', { name: /^Envelope/ })).toHaveTextContent(/^Envelope · measures$/);
    expect(lines[2]).toHaveTextContent('Deep renovation, stage 1 (2027)');
    expect(within(lines[2]).getAllByText('Not known').length).toBeGreaterThan(0);
    expect(within(lines[2]).getByRole('link', { name: 'measures' })).toHaveAttribute('href', '/materials?tab=package&selected=deep');
    expect(screen.getAllByRole('columnheader')).toHaveLength(12);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Cost' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Climate impact' }));
    expect(screen.getAllByRole('columnheader').map(cell => cell.textContent)).toEqual(['Building', 'Engine', 'Package', 'Delivered energy, kWh/m² a year', 'Energy saving, kWh a year', 'Notes']);
    expect(screen.getByRole('checkbox', { name: 'Energy' })).toBeDisabled();
  });
});
