// SPDX-License-Identifier: MIT
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import { createStudioClient } from '../data/client';
import { catalogue as builtinCatalogue } from '../data/fixtures';
import { catalogueCarbonPreview, catalogueValidationErrors } from '../data/catalogueCarbon';
import { installLegacyHistory } from './legacyHistoryFixture';
import type { CatalogueItem, StudioClient } from '../domain/types';

let client: StudioClient;
let databaseName: string;
const now = Date.UTC(2026, 9, 21, 10);
beforeEach(async () => { databaseName = `catalogue-${crypto.randomUUID()}`; client = createStudioClient({ databaseName, now: () => now }); await client.signInDemo(); });
const item = async (id: string) => (await client.getCatalogue()).find(record => record.id === id)!;

describe('private catalogue authoring lifecycle', () => {
  it('edits builtins through private persisted overrides and recalculates parent carbon', async () => {
    const wool = await item('mat-mineral-wool');
    const saved = await client.saveCatalogueItem({ ...wool, properties: { ...wool.properties, density: 70 } }, wool.id);
    expect(saved).toMatchObject({ id: wool.id, ownerId: 'demo-alex', isBuiltin: false, status: 'override', revision: 2 });
    expect((await item('layer-wool-80')).carbonPreview?.values.conservative.A1A3).toBeCloseTo(8.96);
    expect(builtinCatalogue.find(record => record.id === wool.id)?.properties.density).toBe(35);
    const reloaded = createStudioClient({ databaseName });
    expect((await reloaded.getCatalogue()).find(record => record.id === wool.id)?.properties.density).toBe(70);
    await client.signInDemo('demo-sam');
    expect((await item(wool.id)).properties.density).toBe(35);
    expect((await item('layer-wool-80')).carbonPreview?.values.conservative.A1A3).toBeCloseTo(4.48);
  });
  it('makes detached private copies and rejects stale catalogue edits', async () => {
    const source = await item('mat-timber');
    const duplicate = await client.duplicateCatalogueItem(source.id);
    expect(duplicate.id).not.toBe(source.id); expect(duplicate).toMatchObject({ ownerId: 'demo-alex', status: 'draft', revision: 1 });
    const changed = await client.saveCatalogueItem({ ...duplicate, name: 'Custom timber', properties: { ...duplicate.properties, density: 600 } }, duplicate.id);
    await expect(client.saveCatalogueItem({ ...duplicate, name: 'Stale edit' }, duplicate.id)).rejects.toMatchObject({ code: 'REVISION_CONFLICT' });
    expect((await item(source.id)).properties.density).toBe(source.properties.density);
    changed.properties.density = 999;
    expect((await item(changed.id)).properties.density).toBe(600);
    await client.signInDemo('demo-sam');
    expect((await client.getCatalogue()).some(record => record.id === duplicate.id)).toBe(false);
    await expect(client.duplicateCatalogueItem(duplicate.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(client.saveCatalogueItem(changed, duplicate.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(client.deleteCatalogueItem(duplicate.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('uses account-local tombstones without deleting shared definitions', async () => {
    const glazing = await item('glazing-clear-reference');
    await client.deleteCatalogueItem(glazing.id);
    expect((await client.getCatalogue()).some(record => record.id === glazing.id)).toBe(false);
    await client.signInDemo('demo-sam'); expect((await client.getCatalogue()).some(record => record.id === glazing.id)).toBe(true);
    await client.signInDemo();
    await client.saveCatalogueItem({ ...glazing, name: 'Restored local glazing' }, glazing.id);
    expect((await item(glazing.id)).status).toBe('override');
  });
  it('blocks reference deletion and never silently cascades through composition', async () => {
    await expect(client.deleteCatalogueItem('mat-mineral-wool')).rejects.toMatchObject({ code: 'BUSY' });
    await expect(client.deleteCatalogueItem('window-mf-se02-existing')).rejects.toMatchObject({ code: 'BUSY' });
    const material = await client.duplicateCatalogueItem('mat-concrete');
    const baseLayer = await item('layer-concrete-180');
    const layer = await client.saveCatalogueItem({ ...baseLayer, name: 'Private concrete layer', materialSlots: [{ materialId: material.id, areaFraction: 1, thickness: .2 }] });
    await expect(client.deleteCatalogueItem(material.id)).rejects.toMatchObject({ code: 'BUSY' });
    expect((await item(layer.id)).materialSlots?.[0].materialId).toBe(material.id);
    await client.deleteCatalogueItem(layer.id); await client.deleteCatalogueItem(material.id);
    expect((await client.getCatalogue()).some(record => record.id === layer.id || record.id === material.id)).toBe(false);
    expect((await item('layer-concrete-180')).materialSlots?.[0].materialId).toBe('mat-concrete');
  });
  it('validates physical values, optical ranges, compositions, ordering and reference types', async () => {
    const material = await item('mat-timber'), window = await item('window-mf-se02-existing'), glazing = await item('glazing-clear-reference'), layer = await item('layer-wool-80'), wall = await item('wall-mf-1970');
    const invalid: CatalogueItem[] = [
      { ...material, properties: { ...material.properties, density: 0 } },
      { ...material, properties: { ...material.properties, specificHeat: Infinity } },
      { ...material, properties: { ...material.properties, conductivity: -.1 } },
      { ...material, properties: { ...material.properties, thermalAbsorptance: 1.2 } },
      { ...glazing, properties: { ...glazing.properties, solarTransmittance: -.1 } },
      { ...glazing, properties: { ...glazing.properties, solarDiffusing: 'Maybe' } },
      { ...window, properties: { ...window.properties, shgc: 0 } },
      { ...window, properties: { ...window.properties, vt: NaN } },
      { ...window, properties: { ...window.properties, uValue: -1 } },
      { ...layer, materialSlots: [{ materialId: 'mat-timber', areaFraction: .4, thickness: .08 }] },
      { ...layer, materialSlots: [{ materialId: glazing.id, areaFraction: 1, thickness: .008 }] },
      { ...layer, materialSlots: [{ materialId: 'mat-timber', areaFraction: 1, thickness: -1 }] },
      { ...wall, references: [{ id: 'component-wall-skin', position: 0 }, { id: 'component-wall-structure', position: 0 }] },
      { ...wall, references: [{ id: material.id, position: 0 }] },
    ];
    for (const input of invalid) await expect(client.saveCatalogueItem(input)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    const set = await item('construction-set-mf-se02-existing');
    await expect(client.saveCatalogueItem({ ...set, references: [{ id: window.id, position: 0, role: 'EXT_WALL' }] })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    const component = await client.duplicateCatalogueItem('component-wall-skin');
    await expect(client.saveCatalogueItem({ ...component, references: [{ id: component.id, position: 0 }] }, component.id)).rejects.toThrow(/cycles/);
  });
  it('supports the Data construction set hierarchy while keeping unknown window carbon unknown', async () => {
    const records = await client.getCatalogue();
    const archetype = records.find(record => record.kind === 'archetype')!;
    expect(archetype.references?.some(reference => records.find(record => record.id === reference.id)?.kind === 'construction-set')).toBe(true);
    expect(catalogueValidationErrors(archetype, records)).toEqual([]);
    const window = await item('window-mf-se02-existing');
    expect(window.carbonPreview?.values.typical.A1A3).toBeNull();
    expect(catalogueCarbonPreview({ ...window, embodiedPerM2: 0 }, records)?.values.typical.A1A3).toBeNull();
    const massReference = (await item('mat-timber')).carbonReference!;
    expect(catalogueCarbonPreview({ ...window, carbonReference: massReference }, records)?.values.typical.A1A3).toBeNull();
    const areaReference = { ...structuredClone(massReference), referenceDensity: null, unit: 'kg CO₂e/m²', mapping: 'Explicit test whole-window area factor', factors: { typical: { A1A3: 15, A4: 0, 'A5.1': null }, conservative: { A1A3: 20, A4: 0, 'A5.1': null } } };
    const saved = await client.saveCatalogueItem({ ...window, carbonReference: areaReference }, window.id);
    expect(saved.carbonPreview?.values.typical).toEqual({ A1A3: 15, A4: 0, 'A5.1': null });
    expect(saved.carbonPreview?.contributions).toEqual([]);
    expect((await item('construction-set-mf-se02-existing')).carbonPreview).toBeUndefined();
  });
  it('rebuilds derived layer summaries and ignores stale read models supplied by an editor', async () => {
    const source = await item('component-wall-skin');
    const changed = await client.saveCatalogueItem({ ...source, references: [{ id: 'layer-wool-140', position: 0 }], layers: [{ name: 'Stale layer', thickness: 999 }], carbonPreview: source.carbonPreview });
    expect(changed.layers).toEqual([{ name: 'Mineral wool · 140 mm', thickness: .14 }]);
    expect(changed.carbonPreview?.values.conservative.A1A3).toBeCloseTo(7.84);
    const reloaded = createStudioClient({ databaseName });
    expect((await reloaded.getCatalogue()).find(record => record.id === changed.id)?.layers).toEqual(changed.layers);
  });
  it('preserves frozen submitted results and package definitions during catalogue authoring', async () => {
    const [source] = await client.listProjects(); const project = await installLegacyHistory(databaseName, source.id); const original = structuredClone(project.studies[0]);
    const wool = await item('mat-mineral-wool');
    await client.saveCatalogueItem({ ...wool, properties: { ...wool.properties, density: 80 } }, wool.id);
    await client.duplicateCatalogueItem('window-mf-se02-existing');
    expect((await client.getProject(project.id)).studies[0]).toEqual(original);
    await expect(client.deleteCatalogueItem('measure-windows')).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
  it('adds catalogue persistence fields to old version-1 workspaces without resetting saved work', async () => {
    const [project] = await client.listProjects(); await client.updateSettings({ density: 'compact' });
    const db = await openDB(databaseName, 1); const state = await db.get('workspace', 'state');
    delete state.catalogueItems; delete state.catalogueTombstones; await db.put('workspace', state, 'state'); db.close();
    const reloaded = createStudioClient({ databaseName });
    expect((await reloaded.getProject(project.id)).name).toBe(project.name); expect((await reloaded.getSettings()).density).toBe('compact');
    expect((await reloaded.getCatalogue()).some(record => record.kind === 'glazing')).toBe(true);
    await reloaded.duplicateCatalogueItem('mat-timber');
    expect((await client.getCatalogue()).some(record => record.status === 'draft')).toBe(true);
  });
});
