// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import data from '../data/epsm-data-catalogue.json';
import uValues from '../data/epsm-data-u-values.json';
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

  it('names building parts in words, and gives every construction its own name', () => {
    const categories = new Set(items.filter(item => item.kind === 'construction').map(item => item.category));
    for (const category of categories) expect(Object.values(BUILDING_PARTS)).toContain(category);
    const names = items.filter(item => item.kind === 'construction').map(item => item.name);
    expect(new Set(names).size).toBe(names.length);
    const wall = items.find(item => item.name === 'Timber frame wall, 195 + 70 mm mineral wool, 45 mm facade insulation behind timber panelling')!;
    expect(wall).toMatchObject({ category: 'External wall', properties: { thicknessMm: 357 } });
    expect(wall.layers?.[0]).toMatchObject({ name: 'Softwood boards, 22 mm', thickness: 0.022, materials: [{ fraction: 1 }] });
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

  it('lists the renovation packages with their steps and measures', () => {
    const packs = items.filter(item => item.kind === 'package');
    expect(packs.map(item => item.id).sort()).toEqual(Object.keys(exported.renovation.packages ?? {}).sort());
    const deep = packs.find(item => item.id === 'deep')!;
    expect(deep.steps?.map(step => step.label)).toContain('Wall insulation');
    const measures = new Set(items.filter(item => item.kind === 'renovation').map(item => item.id));
    for (const step of packs.flatMap(item => item.steps ?? [])) for (const measure of step.measures) expect(measures).toContain(measure.id);
    expect(deep.basis).toMatch(/TABULA/);
  });

  it('lists every building type and state with its constructions and U-values', () => {
    const types = items.filter(item => item.kind === 'building-type');
    const states = Object.values(exported.catalogue.archetypes).reduce((sum, archetype) => sum + Object.keys(archetype.states).length, 0);
    expect(types).toHaveLength(states);
    expect(uValues.source_revision).toBe(exported.source_revision);
    const built = types.find(item => item.id === 'mf_se01:existing')!;
    expect(built).toMatchObject({ name: 'Multi-family building, Swedish era 1, as built', category: 'Multi-family building', properties: { constructionYear: '1943' } });
    expect(built.parts?.some(part => /^(Ext Wall|Top Floor|Int Wall Nonloadbearing)$/.test(part.construction))).toBe(false);
    const wall = built.parts?.find(part => part.role === 'EXT_WALL');
    expect(wall?.uValue).toBe(uValues.archetypes.mf_se01.existing.EXT_WALL);
    expect(built.parts?.find(part => part.role === 'WINDOW')).toMatchObject({ recordKind: 'material', uValue: uValues.archetypes.mf_se01.existing.WINDOW });
    const ids = new Set(items.map(item => item.id));
    for (const part of types.flatMap(item => item.parts ?? [])) {
      expect(ids, `${part.role} ${part.recordId}`).toContain(part.recordId);
      expect(part.uValue, `${part.role} ${part.recordId}`).toBeGreaterThan(0);
    }
  });

  it('shows each material\'s climate record from Boverket, or why it has none', () => {
    const materials = items.filter(item => item.kind === 'material');
    const linked = materials.filter(item => item.climate && !('missing' in item.climate));
    expect(linked.length).toBeGreaterThan(40);
    for (const item of materials) expect(item.climate, item.id).toBeDefined();
    const wool = linked.find(item => item.climate && 'id' in item.climate && item.climate.id === '6000000006')!;
    expect(wool.climate).toMatchObject({ name: 'Glasswool, sound batts', category: 'Insulation' });
    expect(wool.climate && 'values' in wool.climate && wool.climate.values[0]).toMatchObject({ unit: 'kg CO₂e/kg' });
  });
});
