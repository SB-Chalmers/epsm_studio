// SPDX-License-Identifier: MIT
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createStudioClient } from '../data/client';
import { catalogue } from '../data/fixtures';
import { validateArchetypeSpecs, type ArchetypeBuildingSpecs, type JsonObject } from '../domain/archetypeSpecs';

const constant = (value: number) => ({ values: Array(24).fill(value) });
const profile = (use: JsonObject): ArchetypeBuildingSpecs => ({ operating_profile: { profile_id: 'custom.partial', values: { building_assumptions: { use } } } });
const hvac = (values: JsonObject): ArchetypeBuildingSpecs => ({ hvac_template: { template_id: 'custom.hvac', values } });
const paths = (value: unknown) => validateArchetypeSpecs(value).map(issue => issue.field);
const archetypeId = 'archetype-mf-se02-existing';

// This is authoring validation of supplied known fields, not complete Core resolution.
describe('portable archetype building specifications', () => {
  it('leaves optional sections, explicit null, known zero and unknown metadata unchanged', () => {
    const values: ArchetypeBuildingSpecs[] = [{}, { envelope_performance: {} }, { envelope_performance: { infiltration_ach: null, thermal_bridge_uplift_fraction: 0, notes: [] } }, { operating_profile: { profile_id: 'source-only', values: {}, imported_metadata: { resolution: null, flags: [true, false], value: 0 } } }];
    for (const value of values) { const original = structuredClone(value); expect(validateArchetypeSpecs(value)).toEqual([]); expect(value).toEqual(original); }
    expect(validateArchetypeSpecs(undefined)).toEqual([]);
    expect('source_references' in values[3].operating_profile!).toBe(false);
  });
  it('implements Data envelope rate exclusivity and exact basis semantics, with no uplift ceiling', () => {
    const valid = [{ infiltration_ach: 0, infiltration_reference_basis: 'conditioned_volume' }, { infiltration_ach: .2, infiltration_reference_basis: 'tabula_reference_volume' }, { infiltration_l_s_m2: 0, infiltration_reference_basis: 'Atemp' }, { infiltration_l_s_m2: .15, infiltration_reference_basis: 'conditioned_floor_area' }, { thermal_bridge_uplift_fraction: 1.5 }, { infiltration_reference_basis: 'Atemp' }];
    valid.forEach(envelope_performance => expect(validateArchetypeSpecs({ envelope_performance })).toEqual([]));
    const invalid = [
      [{ infiltration_ach: 0, infiltration_l_s_m2: 0, infiltration_reference_basis: 'conditioned_volume' }, 'infiltration_l_s_m2'],
      [{ infiltration_ach: .2 }, 'infiltration_reference_basis'],
      [{ infiltration_l_s_m2: .1, infiltration_reference_basis: 'conditioned_volume' }, 'infiltration_reference_basis'],
      [{ infiltration_ach: true, infiltration_reference_basis: 'conditioned_volume' }, 'infiltration_ach'],
      [{ thermal_bridge_uplift_fraction: -.1 }, 'thermal_bridge_uplift_fraction'],
    ] as const;
    invalid.forEach(([envelope_performance, field]) => expect(paths({ envelope_performance })).toContain(`buildingSpecs.envelope_performance.${field}`));
  });
  it('rejects nonportable values, cycles and accessors without invoking them', () => {
    const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
    let calls = 0; const accessor: object = {}; Object.defineProperty(accessor, 'value', { get() { calls++; return 1; }, enumerable: true });
    const array: number[] = Array(1); Object.defineProperty(array, '0', { get() { calls++; return 1; }, enumerable: true });
    for (const invalid of [NaN, Infinity, undefined, () => 1, BigInt(1), new Date(), cyclic, accessor, array]) expect(validateArchetypeSpecs({ unknown: invalid }).length).toBeGreaterThan(0);
    expect(calls).toBe(0);
    expect(paths({ envelope_performance: { thermal_bridge_uplift_fraction: Infinity } })).toContain('buildingSpecs.envelope_performance.thermal_bridge_uplift_fraction');
  });
  it('requires definition identities and object values, while keeping metadata optional', () => {
    expect(paths({ operating_profile: { profile_id: ' ', values: {} } })).toContain('buildingSpecs.operating_profile.profile_id');
    expect(paths({ hvac_template: { template_id: 'x', values: [], source_references: [''] } })).toEqual(expect.arrayContaining(['buildingSpecs.hvac_template.values', 'buildingSpecs.hvac_template.source_references']));
    expect(paths({ operating_profile: null })).toContain('buildingSpecs.operating_profile');
    expect(validateArchetypeSpecs({ hvac_template: { template_id: 'external', values: { custom_rules: { untouched: true } } } })).toEqual([]);
  });
  it('allows partial custom common-use and HVAC input without manufacturing required Core fields', () => {
    const input = { ...profile({ occupant_density_per_m2: 0, cooling_enabled: false, equipment_heat_fraction: 0 }), ...hvac({ airflow: { topology: 'FTX', sensible_recovery_effectiveness: 0 }, delivery: { heating: { carrier: 'heat_pump' } }, equipment: [{ description: 'Factors unresolved' }] }) };
    const original = structuredClone(input); expect(validateArchetypeSpecs(input)).toEqual([]); expect(input).toEqual(original);
    expect((input.hvac_template!.values.delivery as JsonObject).heating).toEqual({ carrier: 'heat_pump' });
    expect(paths(profile({ occupant_density_per_m2: -.1, equipment_heat_fraction: 1.01, cooling_enabled: 'false' }))).toEqual(expect.arrayContaining(['buildingSpecs.operating_profile.values.building_assumptions.use.occupant_density_per_m2', 'buildingSpecs.operating_profile.values.building_assumptions.use.equipment_heat_fraction', 'buildingSpecs.operating_profile.values.building_assumptions.use.cooling_enabled']));
  });
  it('validates daily, weekly, dated and annual schedule input without flattening the authored rules', () => {
    const weekly = { ...constant(.5), weekday_values: Array.from({ length: 7 }, () => Array(24).fill(.2)), periods: [{ start_date: '2024-06-01', end_date: '2024-06-30', values: Array(24).fill(0), source: 'holiday' }], extension: 'retain' };
    const original = structuredClone(weekly); expect(validateArchetypeSpecs(profile({ occupancy_fraction: weekly }))).toEqual([]); expect(weekly).toEqual(original);
    expect(validateArchetypeSpecs(profile({ occupancy_fraction: { ...constant(.5), annual_values: Array(8784).fill(.5), calendar_year: 2024 } }))).toEqual([]);
    for (const schedule of [{ values: [1] }, { values: Array(24).fill(1.1) }, { ...weekly, weekday_values: [Array(24).fill(.2)] }, { ...weekly, periods: [...weekly.periods, ...weekly.periods] }, { ...constant(.5), annual_values: Array(8760).fill(.5), calendar_year: 2024 }]) expect(validateArchetypeSpecs(profile({ occupancy_fraction: schedule })).length).toBeGreaterThan(0);
  });
  it('checks thermostat deadband on aligned weekday/dated/annual calendars and active DHW', () => {
    const heating = { ...constant(20), annual_values: Array(8784).fill(20), calendar_year: 2024 };
    const cooling = { ...constant(24), periods: [{ start_date: '2024-02-29', end_date: '2024-02-29', values: Array(24).fill(19), source: 'explicit dated setback' }] };
    expect(paths(profile({ heating_setpoint: heating, cooling_setpoint: cooling }))).toContain('buildingSpecs.operating_profile.values.building_assumptions.use.cooling_setpoint');
    expect(validateArchetypeSpecs(profile({ heating_setpoint: constant(20), cooling_setpoint: constant(24), dhw_kwh_m2_year: 0, dhw_fraction: constant(0) }))).toEqual([]);
    expect(paths(profile({ dhw_kwh_m2_year: 10, dhw_fraction: constant(0) }))).toContain('buildingSpecs.operating_profile.values.building_assumptions.use.dhw_fraction');
  });
  it('checks supplied HVAC physics and relationships including FVP COP greater than one', () => {
    const invalid: JsonObject[] = [
      { airflow: { topology: 'S', mechanical_vent_l_s_m2: .1 } },
      { airflow: { topology: 'F', sensible_recovery_effectiveness: .1 } },
      { delivery: { heating: { carrier: 'district_heat', heat_pump_cop: constant(3) } } },
      { delivery: { fvp: { cop: 1, capacity_kw: 5 } } },
      { delivery: { fvp: { cop: 3 }, heating: { carrier: 'electric_direct' } } },
      { delivery: { heating: { efficiency: 0 } } },
      { equipment: [{ identifier: 'a' }, { identifier: 'a' }] },
      { renewables: { pv_systems: [{ tilt_deg: 91, system_losses_pct: 100 }] } },
    ];
    invalid.forEach(value => expect(validateArchetypeSpecs(hvac(value)).length).toBeGreaterThan(0));
    expect(validateArchetypeSpecs(hvac({ airflow: { topology: 'F' }, delivery: { fvp: { cop: 1.01, capacity_kw: 5 } } }))).toEqual([]);
  });
  it('keeps illustrative fixtures valid and declares leakage in one section only', () => {
    for (const item of catalogue) if (item.buildingSpecs) expect(validateArchetypeSpecs(item.buildingSpecs)).toEqual([]);
    const specs = catalogue.find(item => item.id === archetypeId)!.buildingSpecs!;
    expect(specs.envelope_performance?.infiltration_ach).toBe(.2);
    expect(specs.hvac_template?.values.airflow).not.toHaveProperty('envelope_infiltration_ach');
    expect(specs.operating_profile?.notes?.join(' ')).toContain('not applied');
  });
});

describe('private archetype specification persistence', () => {
  it('roundtrips unknown metadata, missing versus zero, detached copies and account isolation', async () => {
    const databaseName = `specs-${crypto.randomUUID()}`, client = createStudioClient({ databaseName }); await client.signInDemo();
    const source = (await client.getCatalogue()).find(item => item.id === archetypeId)!;
    const specs: ArchetypeBuildingSpecs = { envelope_performance: { infiltration_ach: null, thermal_bridge_uplift_fraction: 0, source_references: [], extra: { original: true } }, operating_profile: { profile_id: 'custom', values: { untouched_extension: [0, null, false] }, reference_metadata: { authored_by: 'test' } } };
    const saved = await client.saveCatalogueItem({ ...source, buildingSpecs: specs }, source.id);
    expect(saved.buildingSpecs).toEqual(specs); expect(saved.buildingSpecs?.envelope_performance).not.toHaveProperty('infiltration_l_s_m2');
    const reloaded = createStudioClient({ databaseName }); expect((await reloaded.getCatalogue()).find(item => item.id === source.id)?.buildingSpecs).toEqual(specs);
    const duplicate = await reloaded.duplicateCatalogueItem(source.id); expect(duplicate.buildingSpecs).toEqual(specs);
    await reloaded.saveCatalogueItem({ ...duplicate, buildingSpecs: { envelope_performance: {} } }, duplicate.id);
    expect((await client.getCatalogue()).find(item => item.id === source.id)?.buildingSpecs).toEqual(specs);
    saved.buildingSpecs!.envelope_performance!.thermal_bridge_uplift_fraction = 999;
    expect((await client.getCatalogue()).find(item => item.id === source.id)?.buildingSpecs).toEqual(specs);
    await client.signInDemo('demo-sam'); expect((await client.getCatalogue()).find(item => item.id === source.id)?.buildingSpecs).toEqual(source.buildingSpecs);
    expect((await client.getCatalogue()).find(item => item.id === duplicate.id)).toBeUndefined();
  });
  it('rejects invalid or misplaced specifications atomically and does not apply saved library inputs to a project', async () => {
    const client = createStudioClient({ databaseName: `specs-${crypto.randomUUID()}` }); await client.signInDemo();
    const originalProjects = await client.listProjects(), source = (await client.getCatalogue()).find(item => item.id === archetypeId)!;
    await expect(client.saveCatalogueItem({ ...source, buildingSpecs: { envelope_performance: { infiltration_ach: -1 } } }, source.id)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    const material = (await client.getCatalogue()).find(item => item.kind === 'material')!;
    await expect(client.saveCatalogueItem({ ...material, buildingSpecs: {} }, material.id)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect((await client.getCatalogue()).find(item => item.id === source.id)).toEqual(source);
    const changed = await client.saveCatalogueItem({ ...source, buildingSpecs: { envelope_performance: { infiltration_ach: 0, infiltration_reference_basis: 'conditioned_volume' } } }, source.id);
    expect(await client.listProjects()).toEqual(originalProjects);
    const removed = await client.saveCatalogueItem({ ...changed, buildingSpecs: undefined }, changed.id);
    expect(removed).not.toHaveProperty('buildingSpecs');
    expect((await client.getCatalogue()).find(item => item.id === source.id)).not.toHaveProperty('buildingSpecs');
  });
});
