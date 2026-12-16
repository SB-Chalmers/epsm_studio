// @vitest-environment jsdom
// SPDX-License-Identifier: MIT
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalogueEditor } from '../components/CatalogueEditor';
import type { CatalogueItem } from '../domain/types';

const constructionSet: CatalogueItem = { id: 'set:authored', kind: 'construction-set', name: 'Authored envelope', category: 'Envelope', description: '', source: 'Research recipe', version: 'test-1', properties: {} };
const archetype = (buildingSpecs?: CatalogueItem['buildingSpecs']): CatalogueItem => ({
  id: 'archetype:authored', kind: 'archetype', name: 'Partial research archetype', category: 'Research', description: 'Explicit assumptions only.', source: 'Project author', version: 'test-1', properties: {}, references: [{ id: constructionSet.id, position: 0 }], ...(buildingSpecs ? { buildingSpecs } : {}),
});
function editor(item: CatalogueItem, onSave = vi.fn().mockResolvedValue(undefined)) {
  render(<CatalogueEditor item={item} records={[constructionSet, item]} onSave={onSave} onCancel={() => undefined} />);
  return onSave;
}
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
afterEach(cleanup);

describe('archetype building specification authoring', () => {
  it('keeps an empty loaded envelope portable when choosing a rate unit without supplying a rate', async () => {
    const onSave = editor(archetype({ envelope_performance: {} }));
    change('Infiltration unit', 'ach');
    click('Save definition');
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    const envelope = (onSave.mock.calls[0][0] as CatalogueItem).buildingSpecs!.envelope_performance!;
    expect(envelope.infiltration_ach).toBeNull();
    expect(envelope.infiltration_l_s_m2).toBeNull();
    expect(Object.values(envelope)).not.toContain(undefined);
  });
  it('saves omitted sections and adds partial definitions without supplying numeric defaults', async () => {
    const onSave = editor(archetype());
    click('Save definition');
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0]).not.toHaveProperty('buildingSpecs');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save definition' })).toBeEnabled());

    click('Add operating profile'); click('Add HVAC template'); click('Add envelope performance');
    expect(screen.getByLabelText('Occupant density · people/m²')).toHaveValue(null);
    expect(screen.getByLabelText('Heating efficiency · fraction')).toHaveValue(null);
    expect(screen.getByLabelText('Thermal bridge uplift · fraction')).toHaveValue(null);
    expect(screen.getByLabelText('Heating setpoint mode')).toHaveValue('missing');
    change('Operating profile ID', 'project:operating'); change('HVAC template ID', 'project:hvac');
    change('Occupant density · people/m²', '0'); change('Cooling enabled', 'false');
    change('Infiltration unit', 'ach'); change('Infiltration · ACH', '0'); change('Infiltration reference basis', 'conditioned_volume');
    click('Save definition');
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    const output = onSave.mock.calls[1][0] as CatalogueItem;
    expect(output.buildingSpecs?.operating_profile?.values).toEqual({ building_assumptions: { use: { occupant_density_per_m2: 0, cooling_enabled: false } } });
    expect(output.buildingSpecs?.hvac_template?.values).toEqual({});
    expect(output.buildingSpecs?.envelope_performance).toMatchObject({ infiltration_ach: 0, infiltration_l_s_m2: null, infiltration_reference_basis: 'conditioned_volume', thermal_bridge_uplift_fraction: null });
    expect(output.buildingSpecs?.operating_profile?.values).not.toHaveProperty('building_assumptions.use.equipment_gain_w_m2');
  });

  it('retains sources, nested unknown values and loaded calendars when editing another supplied field', async () => {
    const daily = Array(24).fill(21);
    const loaded = archetype({
      operating_profile: {
        profile_id: 'project:calendar', source_references: ['source:original'], notes: ['Source qualification remains attached.'],
        custom_metadata: { source_locator: 'p. 7', evidence: ['declared', 'not measured'] },
        values: { building_assumptions: { use: { occupant_density_per_m2: .04, equipment_gain_w_m2: 1.68, heating_setpoint: { values: daily, weekday_values: Array.from({ length: 7 }, () => [...daily]), source: 'source:weekly' } }, facade: { source_geometry_rule: 'retained only' } }, completion_inputs: { review: 'calendar supplied by project author' } },
      },
      hvac_template: { template_id: 'project:systems', values: { airflow: { mechanical_vent_l_s_m2: .35 }, renewables: { future_source_record: { identifier: 'source:pv' } } }, source_references: ['source:hvac'], notes: ['Topology remains unresolved.'] },
      envelope_performance: { infiltration_ach: .2, infiltration_reference_basis: 'tabula_reference_volume', thermal_bridge_uplift_fraction: 0, source_references: ['source:tabula'], notes: ['Requires source reference volume at application.'] },
    });
    const before = structuredClone(loaded);
    const onSave = editor(loaded);
    expect(screen.getByText(/loaded calendar or schedule schema is retained unchanged/)).toBeVisible();
    expect(screen.queryByLabelText('Heating setpoint mode')).toBeNull();
    change('Occupant density · people/m²', '0'); change('Equipment gains · W/m²', '');
    click('Save definition');
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    const output = onSave.mock.calls[0][0] as CatalogueItem;
    const operating = output.buildingSpecs!.operating_profile!;
    expect(operating.source_references).toEqual(['source:original']); expect(operating.notes).toEqual(['Source qualification remains attached.']);
    expect(operating.custom_metadata).toEqual(before.buildingSpecs!.operating_profile!.custom_metadata);
    expect(operating.values).toEqual({ ...before.buildingSpecs!.operating_profile!.values, building_assumptions: { ...(before.buildingSpecs!.operating_profile!.values.building_assumptions as object), use: { occupant_density_per_m2: 0, heating_setpoint: { values: daily, weekday_values: Array.from({ length: 7 }, () => [...daily]), source: 'source:weekly' } } } });
    expect(output.buildingSpecs!.hvac_template).toEqual(before.buildingSpecs!.hvac_template);
    expect(output.buildingSpecs!.envelope_performance).toEqual(before.buildingSpecs!.envelope_performance);
    expect(loaded).toEqual(before);
  });

  it('turns an explicit repeated daily profile into a constant schedule without losing provenance', async () => {
    const loaded = archetype({ operating_profile: { profile_id: 'project:daily', values: { building_assumptions: { use: { heating_setpoint: { values: Array.from({ length: 24 }, (_, hour) => hour < 6 ? 18 : 21), source: 'source:daily', source_qualification: 'Research assumption' } } } }, source_references: ['source:profile'], notes: ['Daily local standard time.'] } });
    const onSave = editor(loaded);
    expect(screen.getByLabelText('Heating setpoint mode')).toHaveValue('daily');
    change('Heating setpoint mode', 'constant');
    expect(screen.getByLabelText('Heating setpoint constant · °C')).toHaveValue(18);
    click('Save definition');
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0].buildingSpecs.operating_profile.values.building_assumptions.use.heating_setpoint).toEqual({ values: Array(24).fill(18), source: 'source:daily', source_qualification: 'Research assumption' });
    expect(onSave.mock.calls[0][0].buildingSpecs.operating_profile.source_references).toEqual(['source:profile']);
    expect(loaded.buildingSpecs!.operating_profile!.values).toEqual({ building_assumptions: { use: { heating_setpoint: { values: Array.from({ length: 24 }, (_, hour) => hour < 6 ? 18 : 21), source: 'source:daily', source_qualification: 'Research assumption' } } } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save definition' })).toBeEnabled());
    change('Heating setpoint constant · °C', '');
    click('Save definition');
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1][0].buildingSpecs.operating_profile.values.building_assumptions.use).not.toHaveProperty('heating_setpoint');
    expect(onSave.mock.calls[1][0].buildingSpecs.operating_profile.source_references).toEqual(['source:profile']);
  });

  it('keeps contradictory authored values for correction, then removes only the chosen optional section', async () => {
    const loaded = archetype({ operating_profile: { profile_id: 'project:operating', values: {}, source_references: ['source:operating'] }, hvac_template: { template_id: 'project:hvac', values: {}, notes: ['Partial definition.'] }, envelope_performance: { infiltration_ach: .2, infiltration_reference_basis: 'conditioned_volume', notes: ['Retain this note.'] } });
    const onSave = editor(loaded);
    change('Infiltration · ACH', '-0.5');
    click('Save definition');
    await screen.findByRole('alert');
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Infiltration · ACH')).toHaveValue(-.5);
    expect(screen.getByLabelText('Envelope notes')).toHaveValue('Retain this note.');
    change('Infiltration · ACH', '0'); click('Remove HVAC template');
    click('Save definition');
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    const output = onSave.mock.calls[0][0] as CatalogueItem;
    expect(output.buildingSpecs).not.toHaveProperty('hvac_template');
    expect(output.buildingSpecs!.operating_profile).toEqual(loaded.buildingSpecs!.operating_profile);
    expect(output.buildingSpecs!.envelope_performance).toMatchObject({ infiltration_ach: 0, notes: ['Retain this note.'] });
    expect(loaded.buildingSpecs).toHaveProperty('hvac_template');
  });
});
