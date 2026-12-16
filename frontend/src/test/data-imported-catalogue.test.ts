// @vitest-environment node
// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createStudioClient } from '../data/client';
import type { CatalogueItem, StudioClient } from '../domain/types';

interface Snapshot { schemaVersion: number; packageVersion: string; dataRevision: string; datasetId: string; counts: Record<string, number>; records: CatalogueItem[]; }
interface NativeBundle { schemaVersion: number; packageVersion: string; dataRevision: string; datasetId: string; entries: { registryId: string; state: string | null; variant: boolean; native: { format_version: number } }[]; }
const snapshot = JSON.parse(readFileSync(new URL('../data/catalogue-data.json', import.meta.url), 'utf8')) as Snapshot;
const nativeBundle = JSON.parse(readFileSync(new URL('../../public/catalogue/epsm-data-native.json', import.meta.url), 'utf8')) as NativeBundle;
const provenance = JSON.parse(readFileSync(new URL('../../vendor/epsm_data-catalogue/PROVENANCE.json', import.meta.url), 'utf8')) as { outputs: { path: string; sha256: string; bytes: number }[] };
const climateZones = ['SE.Zone1', 'SE.Zone2', 'SE.Zone3'];
const imported = (records: CatalogueItem[]) => records.filter(record => record.sourceCatalogue?.kind === 'epsm_data' && !record.ownerId);
let client: StudioClient;
let databaseName: string;
beforeEach(async () => { databaseName = `imported-catalogue-${crypto.randomUUID()}`; client = createStudioClient({ databaseName }); await client.signInDemo(); });

describe('pinned Data catalogue integration', () => {
  it('distributes exactly the bytes recorded for normalized and native source artifacts', () => {
    expect(provenance.outputs.map(output => output.path)).toEqual(expect.arrayContaining(['src/data/catalogue-data.json', 'public/catalogue/epsm-data-native.json']));
    const normalized = provenance.outputs.find(output => output.path === 'src/data/catalogue-data.json')!;
    expect(normalized.bytes, 'Keep the display catalogue below 6 MB; full repeated evidence belongs in the native artifact.').toBeLessThan(6_000_000);
    for (const output of provenance.outputs) {
      expect(output.path.startsWith('/')).toBe(false); expect(output.path.split('/')).not.toContain('..');
      const bytes = readFileSync(new URL(`../../${output.path}`, import.meta.url));
      expect(bytes.byteLength, output.path).toBe(output.bytes);
      expect(createHash('sha256').update(bytes).digest('hex'), output.path).toBe(output.sha256);
    }
  });

  it('includes the complete published selection and resolves every normalized composition edge without cycles', async () => {
    const records = imported(await client.getCatalogue());
    expect(records.filter(record => record.kind === 'material')).toHaveLength(109);
    expect(records.filter(record => record.kind === 'window')).toHaveLength(152);
    expect(records.filter(record => record.kind === 'archetype')).toHaveLength(97);
    expect(records.filter(record => record.kind === 'construction-set')).toHaveLength(97);
    expect(records.filter(record => record.kind === 'glazing')).toHaveLength(0);
    expect(new Set(records.map(record => record.id)).size).toBe(records.length);
    const byId = new Map(records.map(record => [record.id, record]));
    const edges = (record: CatalogueItem) => [...(record.references ?? []).map(reference => reference.id), ...(record.materialSlots ?? []).map(slot => slot.materialId)];
    for (const record of records) {
      expect(record.sourceCatalogue).toMatchObject({ kind: 'epsm_data', release: snapshot.packageVersion, revision: snapshot.dataRevision, readOnly: true });
      expect(record.sourceCatalogue?.contentHash).toMatch(/^[a-f\d]{64}$/);
      expect(record.sourceCatalogue?.nativeId).toBeTruthy();
      for (const id of edges(record)) expect(byId.has(id), `${record.id} references missing ${id}`).toBe(true);
      for (const slot of record.materialSlots ?? []) expect(byId.get(slot.materialId)?.kind).toBe('material');
      const positions = (record.references ?? []).map(reference => reference.position);
      expect(new Set(positions).size, `${record.id} composition positions`).toBe(positions.length);
    }
    const visited = new Set<string>();
    function visit(id: string, ancestors = new Set<string>()) {
      expect(ancestors.has(id), `Composition cycle reaches ${id}`).toBe(false);
      if (visited.has(id)) return;
      const next = new Set(ancestors).add(id);
      for (const child of edges(byId.get(id)!)) visit(child, next);
      visited.add(id);
    }
    records.forEach(record => visit(record.id));
  });

  it('retains all native format-4 configurations and their exact classification identities offline', () => {
    expect(snapshot.schemaVersion).toBe(1); expect(nativeBundle.schemaVersion).toBe(1);
    expect(nativeBundle).toMatchObject({ packageVersion: snapshot.packageVersion, dataRevision: snapshot.dataRevision, datasetId: snapshot.datasetId });
    expect(snapshot.dataRevision).toMatch(/^[a-f\d]{40}$/);
    const archetypes = snapshot.records.filter(record => record.kind === 'archetype');
    expect(archetypes).toHaveLength(97); expect(nativeBundle.entries).toHaveLength(97);
    const identity = (registryId: string, state: string | null, variant: boolean) => JSON.stringify([registryId, state, variant]);
    const nativeIds = nativeBundle.entries.map(entry => identity(entry.registryId, entry.state, entry.variant));
    expect(new Set(nativeIds).size).toBe(97);
    for (const entry of nativeBundle.entries) expect(entry.native.format_version).toBe(4);
    for (const record of archetypes) {
      const classification = record.sourceCatalogue?.classification;
      expect(classification).toBeDefined();
      expect(nativeIds).toContain(identity(classification!.archetypeId, classification!.state, classification!.variant));
    }
    expect(archetypes.some(record => record.sourceCatalogue?.classification?.state === null)).toBe(true);
    expect(archetypes.some(record => record.sourceCatalogue?.classification?.variant)).toBe(true);
  });

  it('retains canonical slot climate zones without assigning unsupported variants to a zone', async () => {
    const classified = imported(await client.getCatalogue()).filter(record => record.sourceCatalogue?.classification);
    expect(classified.length).toBeGreaterThanOrEqual(194);
    for (const record of classified) {
      const classification = record.sourceCatalogue!.classification!;
      expect(Array.isArray(classification.climateZones), record.id).toBe(true);
      const assignedZones = classification.climateZones ?? [];
      expect(assignedZones, record.id).toEqual(classification.variant ? [] : climateZones);
      expect(new Set(assignedZones).size, record.id).toBe(assignedZones.length);
      for (const zone of assignedZones) expect(climateZones).toContain(zone);
    }
    for (const kind of ['archetype', 'construction-set']) {
      const records = classified.filter(record => record.kind === kind);
      const canonicalIds = records.filter(record => !record.sourceCatalogue!.classification!.variant).map(record => record.id);
      expect(canonicalIds).toHaveLength(95);
      for (const zone of climateZones) expect(records.filter(record => (record.sourceCatalogue!.classification!.climateZones ?? []).includes(zone)).map(record => record.id)).toEqual(canonicalIds);
    }
  });

  it('rejects edits and deletion of imported sources and returns detached source records', async () => {
    const source = imported(await client.getCatalogue()).find(record => record.kind === 'material')!;
    const original = structuredClone(source);
    await expect(client.saveCatalogueItem({ ...source, name: 'Attempted source overwrite' }, source.id)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(client.saveCatalogueItem({ ...source, ownerId: 'demo-alex', isBuiltin: false, sourceCatalogue: { ...source.sourceCatalogue!, readOnly: false } }, source.id)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(client.deleteCatalogueItem(source.id)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    source.name = 'Mutated detached response'; source.properties.density = 999999;
    const reloaded = createStudioClient({ databaseName });
    expect((await reloaded.getCatalogue()).find(record => record.id === original.id)).toEqual(original);
    await client.signInDemo('demo-sam');
    expect((await client.getCatalogue()).find(record => record.id === original.id)).toEqual(original);
  });

  it('rejects forged Data provenance on newly saved records that did not come through Duplicate', async () => {
    const source = imported(await client.getCatalogue()).find(record => record.kind === 'material')!;
    await expect(client.saveCatalogueItem({ ...source, id: 'forged-private-source', name: 'Forged Data-derived material', ownerId: 'demo-alex', isBuiltin: false,
      sourceCatalogue: { ...source.sourceCatalogue!, readOnly: false, baseRevision: source.sourceCatalogue!.revision, baseContentHash: source.sourceCatalogue!.contentHash },
    })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    const records = await client.getCatalogue();
    expect(records.some(record => record.name === 'Forged Data-derived material')).toBe(false);
    expect(records.find(record => record.id === source.id)).toEqual(source);
  });

  it('rejects fractional reference construction years on private Data archetypes without losing their saved inputs', async () => {
    const source = imported(await client.getCatalogue()).find(record => record.kind === 'archetype')!;
    const copy = await client.duplicateCatalogueItem(source.id);
    await expect(client.saveCatalogueItem({ ...copy, properties: { ...copy.properties, 'Construction year (illustrative)': 1965.5 } }, copy.id)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect((await client.getCatalogue()).find(record => record.id === copy.id)?.properties).toEqual(copy.properties);
    const saved = await client.saveCatalogueItem({ ...copy, properties: { ...copy.properties, 'Construction year (illustrative)': 1965 } }, copy.id);
    expect(saved.properties['Construction year (illustrative)']).toBe(1965);
    expect(saved.sourceCatalogue).toEqual(copy.sourceCatalogue);
    expect((await client.getCatalogue()).find(record => record.id === source.id)).toEqual(source);
  });

  it('persists private independently editable copies with source provenance and enforces account ownership', async () => {
    const source = imported(await client.getCatalogue()).find(record => record.kind === 'material')!;
    const copy = await client.duplicateCatalogueItem(source.id);
    expect(copy.id).not.toBe(source.id); expect(copy.ownerId).toBe('demo-alex');
    expect(copy.sourceCatalogue).toMatchObject({ ...source.sourceCatalogue, readOnly: false, baseRevision: source.sourceCatalogue?.revision, baseContentHash: source.sourceCatalogue?.contentHash });
    const changed = await client.saveCatalogueItem({ ...copy, name: 'My Data material copy' }, copy.id);
    expect(changed.sourceCatalogue).toEqual(copy.sourceCatalogue);
    expect((await client.getCatalogue()).find(record => record.id === source.id)).toEqual(source);
    const reloaded = createStudioClient({ databaseName });
    expect((await reloaded.getCatalogue()).find(record => record.id === copy.id)?.name).toBe('My Data material copy');
    await client.signInDemo('demo-sam');
    expect((await client.getCatalogue()).some(record => record.id === copy.id)).toBe(false);
    await expect(client.duplicateCatalogueItem(copy.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(client.saveCatalogueItem(changed, copy.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(client.deleteCatalogueItem(copy.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await client.signInDemo(); await client.deleteCatalogueItem(copy.id);
    expect((await client.getCatalogue()).some(record => record.id === copy.id)).toBe(false);
    expect((await client.getCatalogue()).find(record => record.id === source.id)).toEqual(source);
  });

  it('pins a private copy’s source provenance when edits attempt to replace or remove it', async () => {
    const source = imported(await client.getCatalogue()).find(record => record.kind === 'material')!;
    const copy = await client.duplicateCatalogueItem(source.id);
    const pinned = structuredClone(copy.sourceCatalogue!);
    const changed = await client.saveCatalogueItem({ ...copy, name: 'A renamed private material', sourceCatalogue: {
      ...pinned, release: 'forged release', revision: '0'.repeat(40), nativeId: 'forged native identity', contentHash: 'f'.repeat(64),
      baseRevision: 'f'.repeat(40), baseContentHash: '0'.repeat(64), notes: ['Attempted replacement of pinned qualifications.'],
    } }, copy.id);
    expect(changed.name).toBe('A renamed private material');
    expect(changed.sourceCatalogue).toEqual(pinned);

    const withoutMetadata = { ...changed, name: 'Private material after another edit', source: 'My editable authoring note.' };
    delete withoutMetadata.sourceCatalogue;
    const saved = await client.saveCatalogueItem(withoutMetadata, changed.id);
    expect(saved.source).toBe('My editable authoring note.');
    expect(saved.sourceCatalogue).toEqual(pinned);
    const reloaded = createStudioClient({ databaseName });
    expect((await reloaded.getCatalogue()).find(record => record.id === copy.id)?.sourceCatalogue).toEqual(pinned);
    expect((await client.getCatalogue()).find(record => record.id === source.id)).toEqual(source);
  });

  it('keeps whole-window carbon unknown without a supported factor and preserves the separate workspace examples', async () => {
    const records = await client.getCatalogue();
    const windows = imported(records).filter(record => record.kind === 'window');
    expect(windows.length).toBeGreaterThan(0);
    for (const window of windows) {
      expect(window.carbonPreview?.values.typical.A1A3 ?? null).toBeNull();
      expect(window.carbonPreview?.values.conservative.A1A3 ?? null).toBeNull();
    }
    expect(records.find(record => record.id === 'mat-mineral-wool')).toBeDefined();
    expect(records.find(record => record.id === 'glazing-clear-reference')?.sourceCatalogue).toBeUndefined();
    const ids = new Set(imported(records).map(record => record.id));
    expect(ids.has('mat-mineral-wool')).toBe(false);
  });
});
