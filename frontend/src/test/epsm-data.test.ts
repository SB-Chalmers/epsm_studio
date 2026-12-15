// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import data from '../data/epsm-data-catalogue.json';
import { BUILDING_PARTS, catalogueItems, dataRelease, typicalConstructions, type DataCatalogueExport } from '../data/epsmData';
import { describeValue } from '../domain/catalogueLabels';

const exported = data as unknown as DataCatalogueExport;
const items = catalogueItems(exported);
const pins = (await import('../../../worker/epsm-packages.json')).default as { packages: Record<string, string> };

describe('the Material Database from EPSM Data', () => {
  it("is EPSM Data's export at the worker's epsm_data pin", () => {
    expect(exported.format).toBe('epsm-data-catalogue-export');
    expect(exported.source_revision).toBe(pins.packages.epsm_data);
    expect(dataRelease(exported)).toBe(`EPSM Data ${exported.epsm_data_version}`);
  });

  it("lists materials, constructions and renovation measures with EPSM Data's own IDs", () => {
    const kinds = (kind: string) => items.filter(item => item.kind === kind);
    expect(kinds('material')).toHaveLength(Object.keys(exported.catalogue.materials).length);
    expect(kinds('renovation')).toHaveLength(Object.keys(exported.renovation.candidates).length);
    expect(kinds('construction').length).toBeGreaterThan(100);
    for (const item of kinds('material')) expect(exported.catalogue.materials).toHaveProperty([item.id]);
    for (const item of kinds('construction')) expect(exported.catalogue.elements).toHaveProperty([item.id]);
    expect(new Set(items.map(item => item.id)).size).toBe(items.length);
  });

  it('names building parts in words, and names role-only constructions by where they are used', () => {
    const categories = new Set(items.filter(item => item.kind === 'construction').map(item => item.category));
    for (const category of categories) expect(Object.values(BUILDING_PARTS)).toContain(category);
    expect(items.some(item => /^(Ext Wall|Top Floor|Int Wall Nonloadbearing)$/.test(item.name))).toBe(false);
    const wall = items.find(item => item.name === 'Representative 2000 timber wall, standard')!;
    expect(wall).toMatchObject({ category: 'External wall', properties: { thicknessMm: 357 } });
    expect(wall.layers?.[0]).toEqual({ name: 'Softwood board, 22 mm', thickness: 0.022 });
  });

  it('shows every value with a plain label and unit', () => {
    for (const item of items) {
      for (const [key, value] of Object.entries(item.properties)) expect(describeValue(key, value).label, `${item.id} ${key}`).not.toBe(key);
    }
  });

  it("fills in a building type's as-built constructions", () => {
    const typical = typicalConstructions(exported, 'mf_se02');
    expect(Object.keys(typical).sort()).toEqual(['floor', 'roof', 'wall', 'windows']);
    expect(typicalConstructions(exported, 'generic_custom')).toEqual({});
  });
});
