// SPDX-License-Identifier: MIT
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import data from '../data/epsm-data-catalogue.json';
import { referenceDataset, referenceItems, type DataCatalogueExport } from '../data/epsmData';
import { ReferenceDataset, keyLabel } from '../pages/ReferenceData';

const exported = data as unknown as DataCatalogueExport;
const items = referenceItems(exported);
const dataset = (id: string) => referenceDataset(exported, `reference:${id}`)!;

afterEach(cleanup);

describe("EPSM Data's reference datasets in the Material Database", () => {
  it('lists every dataset the export carries, each with a plain name and category', () => {
    const files = Object.entries(exported.reference ?? {}).flatMap(([folder, entries]) => Object.keys(entries).map(file => `reference:${folder}/${file}`));
    expect(items.map(item => item.id).sort()).toEqual(files.sort());
    expect(items.every(item => item.kind === 'reference' && item.category !== 'Other')).toBe(true);
    for (const id of ['profiles/sveby_residential_v2', 'profiles/ventilation_templates', 'renovation/cost_model', 'lifecycle/service_lives', 'lifecycle/end_of_life', 'profiles/energy_class_bfs_2026_10']) {
      expect(files).toContain(`reference:${id}`);
    }
  });

  it('names keys with the units EPSM Data writes into them', () => {
    expect(keyLabel('dhw_kwh_m2_year')).toBe('Dhw (kWh/m² a year)');
    expect(keyLabel('c3_kgco2e_per_kg')).toBe('C3 (kg CO₂e/kg)');
    expect(keyLabel('heating_setpoint_c')).toBe('Heating setpoint (°C)');
    expect(keyLabel('service_life_years')).toBe('Service life (years)');
  });

  it('shows the cost model with its currency, price year and sources', () => {
    render(<ReferenceDataset dataset={dataset('renovation/cost_model')}/>);
    expect(screen.getByText('Currency').nextSibling?.textContent).toBe('SEK');
    expect(screen.getByText('Price year').nextSibling?.textContent).toBe('2024');
    expect(screen.getByRole('heading', { name: 'Sources' })).toBeTruthy();
  });

  it('lays out service lives as a table with their sources per row', () => {
    render(<ReferenceDataset dataset={dataset('lifecycle/service_lives')}/>);
    const table = screen.getAllByRole('table')[0];
    expect(within(table).getByRole('columnheader', { name: 'Service life (years)' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'Source' })).toBeTruthy();
  });

  it('shows the energy class rules with the date they apply from', () => {
    render(<ReferenceDataset dataset={dataset('profiles/energy_class_bfs_2026_10')}/>);
    expect(screen.getByText('In force from').nextSibling?.textContent).toMatch(/2026/);
  });
});
