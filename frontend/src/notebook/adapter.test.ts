// SPDX-License-Identifier: MIT
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNotebookAdapter } from './adapter';
import { asList, asRecord, editFixed, exportedWorkflowSource, isOwnerReportCurrent, isPlanCurrent, isReviewCurrent, notebookFormDiagnostics, sha256Text, workflowSource } from './model';
import type { NotebookRecipeId } from './model';
import { notebookPresets } from './registry';

async function loadAsset(url: string): Promise<unknown> {
  return JSON.parse(await readFile(resolve(dirname(fileURLToPath(import.meta.url)), '../../public', url.slice(1)), 'utf8'));
}
let databaseName: string;
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); databaseName = `notebook-test-${crypto.randomUUID()}`; });
afterEach(() => vi.unstubAllGlobals());
const client = (account = 'student-a') => createNotebookAdapter(account, { databaseName, now: () => 0, loadAsset, seed: false });

describe('account-scoped notebook adapter', () => {
  it('loads real owner document fixtures for the training pilot and complete woodfibre alternative', async () => {
    const adapter = client();
    const study = await adapter.create('project', 'effects', 'training-data');
    expect(asRecord(study.spec.workflow.sampling)).toMatchObject({ method: 'lhs', samples: 2, seed: 42 });
    expect(study.spec.workflow.subjects).toHaveLength(3);
    expect(study.spec.workflow.baseline).toBe(false);
    expect(study.spec.id).toBeUndefined();
    expect(study.latestPlan).toBeNull(); expect(study.ownerReport).toBeNull();
    const full = await adapter.setTrainingSize('project', study.id, 'full', study.revision);
    expect(asRecord(full.spec.workflow.sampling).samples).toBe(2000);
    expect(full.spec.protocol.expected_evaluations).toBe(60000);
    const bio = await adapter.create('project', 'scenarios', 'biobased');
    expect(bio.spec.workflow.baseline).toBe(true);
    expect(bio.spec.workflow.scenarios).toHaveLength(1);
    expect(bio.spec.workflow.parameters).toEqual([]);
    const source = await adapter.library();
    expect(source.fabric).toHaveLength(4); expect(source.airflow).toHaveLength(12);
    expect(source.context).toHaveLength(3);
  });
  it('constructs all four canonical recipes and fixed weather/engine comparison axes', async () => {
    const adapter = client();
    for (const id of ['performance', 'scenarios', 'effects', 'uncertainty'] as NotebookRecipeId[]) {
      const study = await adapter.create('p', id);
      expect(study.spec.format).toBe('epsm-study-spec/1');
      expect(study.latestPlan).toBeNull();
    }
    for (const preset of ['weather', 'engines']) {
      const study = await adapter.create('p', 'scenarios', preset);
      expect(study.spec.workflow).toMatchObject({ template: 'lhs', baseline: false, parameters: [], scenarios: [], sampling: { method: 'explicit', samples: 1 } });
      expect(preset === 'weather' ? study.spec.workflow.weather : study.spec.workflow.engines).toHaveLength(preset === 'weather' ? 5 : 2);
    }
  });
  it('creates every registered preset as a composed owner-shaped document and leaves unresolved material definitions unresolved', async () => {
    const adapter = client();
    for (const preset of notebookPresets) {
      const study = await adapter.create('p', preset.recipeId, preset.id);
      expect(study.spec.format, preset.title).toBe('epsm-study-spec/1');
      expect(study.spec.workflow.format, preset.title).toBe('epsm-workflow/1');
      expect(study.spec.id, preset.title).toBeUndefined();
      expect(study.review, preset.title).toBeNull();
      expect(study.latestPlan, preset.title).toBeNull();
      if (preset.id === 'material') {
        expect(study.spec.workflow.parameters).toEqual([]);
        expect(study.editor.unresolved).toHaveLength(1);
        expect(notebookFormDiagnostics(study)).toContainEqual(expect.objectContaining({ code: 'unresolved_selection' }));
      }
    }
    const occupancy = await adapter.create('p', 'uncertainty', 'occupancy');
    expect(asList(occupancy.spec.workflow.parameters)[0]).toMatchObject({ binding: 'operation.occupant_density_per_m2', unit: '1/m2', distribution: { kind: 'uniform' } });
    const infiltration = await adapter.create('p', 'uncertainty', 'infiltration');
    expect(asList(infiltration.spec.workflow.parameters)[0]).toMatchObject({ binding: 'hvac.airflow.envelope_infiltration_ach', unit: '1/h', distribution: { kind: 'uniform' } });
  });
  it('persists detached revisions and recovery, isolates accounts/projects and protects concurrent edits', async () => {
    const adapter = client();
    const study = await adapter.create('p', 'effects', 'training-data');
    const edited = editFixed(study.spec, 'thermal_bridge_uplift_fraction', 0.2);
    const saved = await adapter.save('p', study.id, edited, study.editor, study.revision);
    expect(saved.revision).toBe(2);
    await expect(client().save('p', study.id, study.spec, study.editor, 1)).rejects.toThrow('another view');
    expect((await client().get('p', study.id)).spec).toEqual(saved.spec);
    saved.spec.metadata.name = 'A detached local mutation';
    expect((await adapter.get('p', study.id)).spec.metadata.name).not.toBe(saved.spec.metadata.name);
    await expect(client('student-b').get('p', study.id)).rejects.toThrow('account and project');
    await expect(adapter.get('other-project', study.id)).rejects.toThrow('account and project');
    const editor = { ...study.editor, buffers: { minimum: { text: '-', source: '250', label: 'Footprint minimum', chapter: 'inputs' as const } } };
    const recovery = { baseRevision: 2, spec: edited, editor, updatedAt: '1970-01-01T00:00:00.000Z' };
    await adapter.recovery.set('p', study.id, recovery);
    expect(await client().recovery.get('p', study.id)).toEqual(recovery);
    await adapter.remove('p', study.id);
    await expect(adapter.recovery.get('p', study.id)).rejects.toThrow('not found');
  });
  it('requires Review before illustrated delivery and makes previous choices stale after a scientific edit', async () => {
    const adapter = client();
    const study = await adapter.create('p', 'effects', 'training-data');
    await expect(adapter.selectDelivery('p', study.id, 'vera')).rejects.toThrow('Review');
    const reviewed = await adapter.review('p', study.id, 1);
    expect(isReviewCurrent(reviewed)).toBe(true);
    const selected = await adapter.selectDelivery('p', study.id, 'vera');
    expect(isPlanCurrent(selected)).toBe(true);
    expect(selected.latestPlan).toMatchObject({ status: 'illustrative', target: 'vera' });
    expect(selected.latestPlan).not.toHaveProperty('results');
    const originalPlan = structuredClone(selected.latestPlan);
    const changed = await adapter.save('p', study.id, editFixed(selected.spec, 'thermal_bridge_uplift_fraction', 0.1), selected.editor, selected.revision);
    expect(isReviewCurrent(changed)).toBe(false); expect(isPlanCurrent(changed)).toBe(false);
    expect(changed.latestPlan).toEqual(originalPlan);
    await expect(adapter.selectDelivery('p', study.id, 'server')).rejects.toThrow('Review');
    const duplicate = await adapter.duplicate('p', study.id);
    expect(duplicate.review).toBeNull(); expect(duplicate.latestPlan).toBeNull(); expect(duplicate.ownerReport).toBeNull();
  });
  it('matches imported reports to exact workflow bytes without attaching any executed results', async () => {
    const adapter = client(); const study = await adapter.create('p', 'effects', 'training-data');
    const source = workflowSource(study.spec);
    const report = { format: 'epsm-design-preview/1', source_sha256: await sha256Text(source), readiness_checked: false, case_count: 60 };
    const imported = await adapter.importOwnerReport('p', study.id, report);
    expect(isOwnerReportCurrent(imported)).toBe(true); expect(imported.latestPlan).toBeNull();
    await expect(adapter.importOwnerReport('p', study.id, { ...report, source_sha256: 'changed' })).rejects.toThrow('exact workflow bytes');
    const changed = await adapter.save('p', study.id, editFixed(study.spec, 'facade.wwr', 0.2), study.editor, study.revision);
    expect(isOwnerReportCurrent(changed)).toBe(false);
  });
  it('preserves exact imported workflow bytes through metadata edits and invalidates them on workflow edits', async () => {
    const adapter = client(); let study = await adapter.create('p', 'effects', 'training-data');
    const raw = `  ${JSON.stringify(study.spec.workflow, null, 1).replace('"workers": 1', '"workers": 1.0')}\n\n`;
    study = await adapter.importWorkflow('p', study.id, raw, study.revision);
    expect(exportedWorkflowSource(study)).toBe(raw);
    const report = { format: 'epsm-design-preview/1', source_sha256: await sha256Text(raw), readiness_checked: false };
    study = await adapter.importOwnerReport('p', study.id, report);
    expect(isOwnerReportCurrent(study)).toBe(true);
    const renamed = structuredClone(study.spec); renamed.metadata.name = 'My own title';
    study = await adapter.save('p', study.id, renamed, study.editor, study.revision);
    expect(exportedWorkflowSource(study)).toBe(raw);
    expect(isOwnerReportCurrent(study)).toBe(true);
    study = await adapter.save('p', study.id, editFixed(study.spec, 'facade.wwr', 0.2), study.editor, study.revision);
    expect(study.editor.originalWorkflowSource).toBeUndefined();
    expect(exportedWorkflowSource(study)).not.toBe(raw);
    expect(isOwnerReportCurrent(study)).toBe(false);
  });
  it('requires explicit reference choices only when baseline changes are requested', async () => {
    const adapter = client();
    let study = await adapter.create('p', 'scenarios', 'fabric');
    expect(study.spec.workflow.baseline).toBe(false);
    expect(notebookFormDiagnostics(study).filter(item => item.severity === 'error')).toEqual([]);
    const requested = structuredClone(study.spec); requested.workflow.baseline = true;
    study = await adapter.save('p', study.id, requested, study.editor, study.revision);
    expect(notebookFormDiagnostics(study)).toContainEqual(expect.objectContaining({ code: 'missing_reference_selection' }));
    await expect(adapter.review('p', study.id)).rejects.toThrow('Select a reference value');
    study = await adapter.save('p', study.id, study.spec, { ...study.editor, referenceBindings: ['envelope.construction_set'] }, study.revision);
    expect(isReviewCurrent(await adapter.review('p', study.id))).toBe(true);
    const named = await adapter.create('p', 'scenarios', 'biobased');
    expect(notebookFormDiagnostics(named).some(item => item.code === 'missing_reference_selection')).toBe(false);
    const empty = await adapter.create('p', 'scenarios');
    await expect(adapter.review('p', empty.id)).rejects.toThrow('alternatives');
  });
  it('seeds once and leaves the original workspace and other accounts untouched on reset', async () => {
    const original = await openDB(`${databaseName}-old`, 1, { upgrade(db) { db.createObjectStore('workspace'); } });
    await original.put('workspace', { marker: 'catalogue and old records' }, 'state');
    const seeded = createNotebookAdapter('student-a', { databaseName, loadAsset, now: () => 0 });
    expect(await seeded.list('p')).toHaveLength(1); expect(await seeded.list('p')).toHaveLength(1);
    await client('student-b').create('p', 'performance');
    await seeded.reset('p');
    expect(await client().list('p')).toHaveLength(0);
    expect(await client('student-b').list('p')).toHaveLength(1);
    expect(await original.get('workspace', 'state')).toEqual({ marker: 'catalogue and old records' });
    original.close();
  });
  it('uses independent domain discovery labels and preserves complete choice objects', async () => {
    const discovery = await client().discover();
    expect(discovery.recipes.map(item => item.id)).toEqual(['performance', 'scenarios', 'effects', 'uncertainty']);
    expect(discovery.inputs.find(input => input.binding === 'envelope.element_u_value')?.modes).toEqual([]);
    const study = await client().create('p', 'scenarios', 'fabric');
    const choices = asList(asRecord(asList(study.spec.workflow.parameters)[0]).choices);
    expect(choices).toEqual(discovery.library.fabric.map(item => item.value));
  });
});
