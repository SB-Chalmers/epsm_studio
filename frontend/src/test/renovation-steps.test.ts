import { describe, expect, it } from 'vitest';
import { measureChanges } from '../data/renovationSteps';
import { catalogueItems, type DataCatalogueExport } from '../data/epsmData';
import catalogue from '../data/epsm-data-catalogue.json';

const layers = (ids: string[]) => ids.map(id => ({ name: `Layer of ${id}`, thickness: 0.1, materials: [] }));

describe('what a renovation measure does', () => {
  it('adds wall insulation outside the kept wall and removes nothing', () => {
    const changes = measureChanges({ measure_type: 'insulate_wall', name: 'Facade board', payload: { kind: 'layer_addition', role: 'EXT_WALL', component_ids: ['c1'] } }, layers);
    expect(changes.map(c => c.action)).toEqual(['keep', 'add']);
    expect(changes[1]).toMatchObject({ side: 'exterior', title: 'A new layer on the outside of the external walls' });
  });

  it('puts basement insulation inside, as EPSM Data places it, and says where it applies', () => {
    const changes = measureChanges({ measure_type: 'insulate_basement', name: 'Ceiling board', payload: { kind: 'layer_addition', role: 'GROUND_FLOOR', component_ids: ['a', 'b'], target_boundaries: ['Internal'] } }, layers);
    expect(changes[1].side).toBe('interior');
    expect(changes[1].detail).toMatch(/above an unheated basement/);
  });

  it('removes and adds whole windows, but keeps the frames for a glazing upgrade', () => {
    const swap = measureChanges({ measure_type: 'replace_window', name: 'New window', payload: { kind: 'window_swap', window_id: 'w' }, performance: { window_u_w_m2k: 0.76, shgc: 0.42 } }, layers);
    expect(swap.map(c => c.action)).toEqual(['remove', 'add']);
    expect(swap[1].detail).toMatch(/U 0\.76/);
    const upgrade = measureChanges({ measure_type: 'upgrade_window', name: 'Glass', payload: { kind: 'window_swap', window_id: 'w' } }, layers);
    expect(upgrade.map(c => c.action)).toEqual(['keep', 'replace']);
  });

  it('lists the ducts each existing ventilation system needs', () => {
    const changes = measureChanges({ measure_type: 'upgrade_ventilation', name: 'FTX', payload: { kind: 'system_swap', template_id: 'epsm.ventilation.FTX_080', from_ventilation: ['S', 'FTX'], layout: { mechanical_vent_l_s_m2: 0.35, new_duct_systems: { S: 2, FTX: 0 }, new_terminals: { S: ['supply', 'exhaust'], FTX: [] } } }, performance: { sensible_recovery_effectiveness: 0.8 } }, layers);
    expect(changes[0].title).toMatch(/heat recovery \(FTX\)/);
    expect(changes[1].byExisting).toEqual([
      { from: 'S', text: '2 new duct systems, new supply air terminals and exhaust air valves' },
      { from: 'FTX', text: 'its ducts and terminals are kept; only the unit changes' },
    ]);
    expect(changes[2].detail).toMatch(/heat recovery 80 %/);
  });

  it('gives every measure and package step in EPSM Data what it changes', () => {
    const items = catalogueItems(catalogue as unknown as DataCatalogueExport);
    const measures = items.filter(i => i.kind === 'renovation');
    expect(measures.length).toBeGreaterThan(20);
    for (const measure of measures) expect(measure.changes?.length, measure.id).toBeGreaterThan(0);
    const deep = items.find(i => i.kind === 'package' && i.id === 'deep')!;
    expect(deep.steps!.every(step => step.measures.every(m => m.changes?.length))).toBe(true);
    expect(deep.companions?.map(c => c.id)).toEqual(['seal_envelope.renovated_joints']);
    const wall = measures.find(m => m.id === 'insulate_wall.stone_wool_200')!;
    expect(wall.changes![1].layers!.length).toBeGreaterThan(0);
  });
});
