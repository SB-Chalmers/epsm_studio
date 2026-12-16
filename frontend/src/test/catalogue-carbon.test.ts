// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { catalogue } from '../data/fixtures';
import { catalogueCarbonPreview } from '../data/catalogueCarbon';
import snapshot from '../data/boverket-snapshot.json';

const record = (id: string) => catalogue.find(item => item.id === id)!;
const preview = (id: string, records = catalogue) => catalogueCarbonPreview(records.find(item => item.id === id)!, records)!;

describe('Boverket catalogue read models', () => {
  it('retains pinned resource identities, source units and both production columns', () => {
    const reference = record('mat-mineral-wool').carbonReference!;
    expect(reference).toMatchObject({ resourceId: '6000000123', datasetVersion: '02.07.000', unit: 'kg CO₂e/kg', indicator: 'GWP-GHG AR4', factors: { typical: { A1A3: 1.28 }, conservative: { A1A3: 1.6 } } });
    expect(snapshot.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(reference.dataRevision).toMatch(/^[a-f0-9]{40}$/);
  });
  it('uses assembly area, thickness and demo density, keeping stages separate', () => {
    const result = preview('layer-wool-80');
    expect(result.contributions[0].massPerM2).toBeCloseTo(2.8);
    expect(result.values.conservative.A1A3).toBeCloseTo(4.48);
    expect(result.values.typical.A1A3).toBeCloseTo(3.584);
    expect(result.values.conservative.A4).toBeCloseTo(.126);
    expect(result.values.conservative['A5.1']).toBeCloseTo(.322);
    expect(preview('component-wall-skin').values.conservative.A1A3).toBeCloseTo(12.004);
    expect(preview('wall-mf-1970').values.conservative.A1A3).toBeCloseTo(65.41);
  });
  it('weights parallel materials and avoids inventing an archetype area total', () => {
    const result = preview('layer-framed-wool-140');
    expect(result.contributions.map(item => item.massPerM2)).toEqual([10.5, 4.165]);
    expect(result.values.conservative.A1A3).toBeCloseTo(7.504);
    expect(catalogueCarbonPreview(record('archetype-mf-se02-existing'), catalogue)).toBeUndefined();
  });
  it('never presents a partial sum as a complete factor when a material is unlinked', () => {
    const records = structuredClone(catalogue);
    delete records.find(item => item.id === 'mat-concrete')!.carbonReference;
    const result = preview('wall-mf-1970', records);
    expect(result.values.conservative).toEqual({ A1A3: null, A4: null, 'A5.1': null });
    expect(result.missing).toContain('Concrete: missing supported Boverket factor');
  });
  it('preserves measured zero factors, and isolates missing lifecycle modules', () => {
    const records = structuredClone(catalogue);
    const reference = records.find(item => item.id === 'mat-mineral-wool')!.carbonReference!;
    reference.factors.conservative.A1A3 = 0;
    reference.factors.conservative.A4 = null;
    const result = preview('layer-wool-80', records);
    expect(result.values.conservative.A1A3).toBe(0);
    expect(result.values.conservative.A4).toBeNull();
    expect(result.values.conservative['A5.1']).toBeCloseTo(.322);
    expect(result.values.typical.A1A3).toBeCloseTo(3.584);
  });
  it('withholds carbon for unresolved density, invalid shares or missing composition', () => {
    for (const change of ['density', 'shares', 'composition']) {
      const records = structuredClone(catalogue);
      if (change === 'density') delete records.find(item => item.id === 'mat-timber')!.properties.density;
      if (change === 'shares') records.find(item => item.id === 'layer-framed-wool-140')!.materialSlots![0].areaFraction = .5;
      if (change === 'composition') records.find(item => item.id === 'layer-framed-wool-140')!.materialSlots = [];
      expect(preview('layer-framed-wool-140', records).values.conservative.A1A3).toBeNull();
    }
  });
});
