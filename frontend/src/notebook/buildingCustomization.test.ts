// SPDX-License-Identifier: MIT
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNotebookAdapter } from './adapter';
import { asRecord, editFixed, sha256Text, workflowSource } from './model';

async function loadAsset(url: string): Promise<unknown> {
  return JSON.parse(await readFile(resolve(dirname(fileURLToPath(import.meta.url)), '../../public', url.slice(1)), 'utf8'));
}
let databaseName: string;
beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  databaseName = `notebook-building-copy-${crypto.randomUUID()}`;
});
afterEach(() => vi.unstubAllGlobals());
const client = (accountId = 'student') => createNotebookAdapter(accountId, { databaseName, now: () => 0, loadAsset, seed: false });

describe('custom geometry copies of the supplied training study', () => {
  it('retains the original study exactly while clearing inherited counts and review evidence from the new copy', async () => {
    const adapter = client();
    let source = await adapter.create('p', 'effects', 'training-data');
    source = await adapter.review('p', source.id, source.revision);
    source = await adapter.selectDelivery('p', source.id, 'vera');
    source = await adapter.importOwnerReport('p', source.id, {
      format: 'epsm-design-preview/1', source_sha256: await sha256Text(workflowSource(source.spec)),
      readiness_checked: false, case_count: 60,
    });
    const retained = structuredClone(source);
    const custom = await adapter.customizeBuildings('p', source.id);
    expect(await adapter.get('p', source.id)).toEqual(retained);
    expect(custom.id).not.toBe(source.id);
    expect(custom.presetId).toBe('standard');
    expect(custom.recipeId).toBe('effects');
    expect(custom.editor.copiedFromStudy).toBe(source.id);
    expect(custom.editor.chapter).toBe('buildings');
    expect(custom.editor.completed).toEqual([]);
    expect(custom.editor.originalWorkflowSource).toBeUndefined();
    expect(custom.review).toBeNull();
    expect(custom.ownerReport).toBeNull();
    expect(custom.latestPlan).toBeNull();
    expect(custom.spec.id).toBeUndefined();
    expect(custom.spec.protocol.expected_building_designs).toBeUndefined();
    expect(custom.spec.protocol.expected_evaluations).toBeUndefined();
    expect(custom.spec.protocol.assumptions).toContain('Custom geometry study copied from the training example. Original training counts and geometry qualifications do not qualify these edits.');
    expect(custom.spec.workflow).toEqual(source.spec.workflow);
    expect(custom.spec.workflow.subjects).toHaveLength(3);
    expect(custom.spec.workflow.baseline).toBe(false);
    expect(asRecord(custom.spec.workflow.sampling)).toMatchObject({ method: 'lhs', samples: 2, seed: 42 });
    expect(custom.spec.metadata.name).toContain('custom geometry');
    await expect(adapter.setTrainingSize('p', custom.id, 'full', custom.revision)).rejects.toThrow('training dataset only');
  });

  it('keeps edits and recovery detached from the source and respects account/project isolation', async () => {
    const adapter = client();
    const source = await adapter.create('p', 'effects', 'training-data');
    await expect(client('another-student').customizeBuildings('p', source.id)).rejects.toThrow('account and project');
    await expect(adapter.customizeBuildings('another-project', source.id)).rejects.toThrow('account and project');
    const custom = await adapter.customizeBuildings('p', source.id);
    const next = editFixed(custom.spec, 'geometry.floor_height_m', 3.4);
    await adapter.save('p', custom.id, next, custom.editor, custom.revision);
    await adapter.recovery.set('p', custom.id, {
      baseRevision: custom.revision + 1, spec: next,
      editor: { ...custom.editor, buffers: { 'building-authoring:pending': { text: '-', source: '', label: 'Length', chapter: 'buildings' } } },
      updatedAt: '1970-01-01T00:00:00.000Z',
    });
    expect(await adapter.get('p', source.id)).toEqual(source);
    expect(await adapter.recovery.get('p', source.id)).toBeNull();
    expect(await adapter.list('p')).toHaveLength(2);
    expect((await client().get('p', custom.id)).spec).toEqual(next);
  });
});
