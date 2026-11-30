// SPDX-License-Identifier: MIT
import { webcrypto } from 'node:crypto';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioClient } from '../domain/types';
import type { JourneyCapabilities, StudyDocument } from '../domain/studyJourney';
import { studyDisplayDescription, studyDisplayTitle } from '../domain/studyJourney';

const baseWorkflow = { format: 'epsm-workflow/1', template: 'lhs', template_version: 1, subjects: [], model_inputs: {}, parameters: [], scenarios: [], sampling: { method: 'lhs', samples: 100, seed: 0 }, weather: [], engines: ['epsm_rc'], engine_settings: {}, baseline: false, outputs: [], execution: { executor: 'local', workers: 1 } };
const capabilities: JourneyCapabilities = { format: 'test', provenance: {}, bindings: {}, studySchemaUrl: '/study-platform/schema.json', workflowSchemaUrl: '/study-platform/workflow.json', templates: { lhs: baseWorkflow, monte_carlo: { ...baseWorkflow, template: 'monte_carlo' }, comparative: { ...baseWorkflow, template: 'comparative', baseline: true } }, recipes: ['performance', 'alternatives', 'effects', 'uncertainty', 'weather', 'engines'].map(id => ({ id, intent: 'assess', title: id, question: id, template: id === 'alternatives' ? 'comparative' : id === 'uncertainty' ? 'monte_carlo' : 'lhs', method: '', minimumInputs: [], assumptions: [], resultsPreset: '', exampleAvailable: ['performance', 'alternatives', 'engines'].includes(id) })) as JourneyCapabilities['recipes'] };
const spec: StudyDocument = { format: 'epsm-study-spec/1', metadata: { name: 'Original example' }, protocol: { question: 'Recorded question' }, workflow: { ...baseWorkflow, template: 'comparative', subjects: [{ id: 'original-building', building: { frozen: true } }], engines: ['epsm_rc', 'energyplus'], weather: [{ id: 'original-weather', artifact: { hash: 'original' } }], baseline: true }, reporting: {} };
const example = { id: 'renovation-paired', title: 'Worked example', description: '', archiveId: 'archive-original', specUrl: '/study-platform/test-spec.json', indexUrl: '/study-platform/test-index.json', previewUrl: '/study-platform/test-preview.json' };
let client: StudioClient;
let dbName: string;
let createStudioClient: typeof import('../data/client').createStudioClient;
function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
const response = (value: unknown) => ({ ok: true, json: async () => structuredClone(value) }) as Response;
beforeEach(async () => {
  // Asset promises are module-scoped: each test gets its own cache, not a public reset API.
  vi.resetModules();
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('fetch', vi.fn(async (input: string) => ({ ok: true, json: async () => structuredClone(input.endsWith('capabilities.json') ? capabilities : input.endsWith('examples.json') ? [example] : input === example.specUrl ? spec : input === example.previewUrl ? { source: 'retained-prepared-plan', cases: 6 } : { archiveId: 'archive-original', evaluations: [] }) })));
  ({ createStudioClient } = await import('../data/client'));
  dbName = `journey-${crypto.randomUUID()}`;
  client = createStudioClient({ databaseName: dbName }); await client.signInDemo();
});
afterEach(() => vi.unstubAllGlobals());

describe('canonical study drafts and retained run references', () => {
  it('creates every recipe without a project baseline or invented execution', async () => {
    const project = await client.createProject({ name: 'Empty', route: 'custom', siteType: 'hypothetical' });
    for (const recipe of capabilities.recipes) {
      const study = await client.journey.create(project.id, recipe.id);
      expect(study.runs).toEqual([]); expect(study.matchedRunId).toBeNull();
      expect(await client.journey.preview(project.id, study.id)).toBeNull();
    }
    expect((await client.getProject(project.id)).baselines).toEqual([]);
    expect(await client.journey.list(project.id)).toHaveLength(6);
  });
  it('retains original results through scientific edits, permits cosmetic changes and restores exact matches', async () => {
    const [project] = await client.listProjects();
    let study = await client.journey.create(project.id, 'alternatives');
    study = await client.journey.openExample(project.id, study.id, example.id);
    expect(study.spec.metadata.name).toBe('Original example');
    expect(study.spec.protocol.question).toBe('Recorded question');
    const originalRun = study.runs[0];
    for (const field of ['subjects', 'model_inputs', 'parameters', 'sampling', 'weather', 'engines', 'engine_settings', 'outputs', 'baseline', 'execution', 'scenarios']) {
      const changed = structuredClone(study.spec);
      changed.workflow[field] = { changed: field };
      const detached = await client.journey.save(project.id, study.id, changed, study.editor, study.revision);
      expect(detached.matchedRunId, field).toBeNull(); expect(detached.runs).toEqual([originalRun]);
      study = await client.journey.save(project.id, study.id, structuredClone(spec), study.editor, detached.revision);
      expect(study.matchedRunId).toBe(originalRun.id);
    }
    const renamed = structuredClone(study.spec); renamed.metadata.name = 'Student title'; renamed.protocol.question = 'My question';
    study = await client.journey.save(project.id, study.id, renamed, study.editor, study.revision);
    expect(study.matchedRunId).toBe(originalRun.id);
    expect(await client.journey.preview(project.id, study.id)).toMatchObject({ cases: 6 });
    const duplicate = await client.journey.duplicate(project.id, study.id);
    expect(duplicate.runs).toEqual([]);
  });
  it('persists drafts across reloads and checks revisions and account ownership', async () => {
    const [project] = await client.listProjects(); const study = await client.journey.create(project.id, 'uncertainty');
    const reloaded = createStudioClient({ databaseName: dbName });
    expect(await reloaded.journey.get(project.id, study.id)).toEqual(study);
    const changed = structuredClone(study.spec); changed.protocol.question = 'New question';
    await client.journey.save(project.id, study.id, changed, study.editor, study.revision);
    await expect(reloaded.journey.save(project.id, study.id, changed, study.editor, study.revision)).rejects.toThrow('another view');
    await client.signInDemo('demo-sam');
    await expect(client.journey.get(project.id, study.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(client.journey.openExample(project.id, study.id, example.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('opens a separate example without overwriting the source draft or its unapplied recovery', async () => {
    const [project] = await client.listProjects();
    let draft = await client.journey.create(project.id, 'alternatives');
    const custom = structuredClone(draft.spec); custom.metadata.name = 'My own design'; custom.protocol.question = 'My own question'; custom.workflow.model_inputs = { geometry: { value: { custom: true } } };
    draft = await client.journey.save(project.id, draft.id, custom, draft.editor, draft.revision);
    const recovery = { spec: custom, editor: draft.editor, baseRevision: draft.revision, buffers: { 'Subjects JSON': { text: '[{', source: '[]', section: 'buildings' } } };
    await client.drafts.set(`journey-editor:${project.id}:${draft.id}`, recovery);
    const exampleStudy = await client.journey.openExample(project.id, draft.id, example.id);
    expect(exampleStudy.id).not.toBe(draft.id);
    expect(exampleStudy.spec).toEqual(spec);
    expect(JSON.stringify(exampleStudy.spec)).toBe(JSON.stringify(spec));
    expect(studyDisplayTitle(exampleStudy)).toBe(example.title);
    expect(studyDisplayDescription(exampleStudy)).toBe(example.description);
    expect(exampleStudy.revision).toBe(1);
    expect(exampleStudy.runs).toHaveLength(1);
    expect(await client.journey.get(project.id, draft.id)).toEqual(draft);
    expect(await client.drafts.get(`journey-editor:${project.id}:${draft.id}`)).toEqual(recovery);
    expect(await client.journey.list(project.id)).toHaveLength(2);
  });
  it('keeps friendly labels through scientific edits and respects cosmetic renames', async () => {
    const [project] = await client.listProjects();
    const draft = await client.journey.create(project.id, 'alternatives');
    let study = await client.journey.openExample(project.id, draft.id, example.id);
    const original = JSON.stringify(study.spec);
    const scientificEdit = structuredClone(study.spec); scientificEdit.workflow.engines = ['energyplus'];
    study = await client.journey.save(project.id, study.id, scientificEdit, study.editor, study.revision);
    expect(study.matchedRunId).toBeNull();
    expect(studyDisplayTitle(study)).toBe(example.title);
    const renamed = structuredClone(study.spec); renamed.metadata.name = 'My coursework'; renamed.protocol.question = 'My research question';
    study = await client.journey.save(project.id, study.id, renamed, study.editor, study.revision);
    expect(studyDisplayTitle(study)).toBe('My coursework');
    expect(studyDisplayDescription(study)).toBe('My research question');
    expect(JSON.stringify(spec)).toBe(original);
  });
  it('duplicates a friendly example as a draft while preserving its original protocol', async () => {
    const [project] = await client.listProjects();
    const draft = await client.journey.create(project.id, 'performance');
    const study = await client.journey.openExample(project.id, draft.id, example.id);
    const duplicate = await client.journey.duplicate(project.id, study.id);
    expect(studyDisplayTitle(duplicate)).toBe(`${example.title} · copy`);
    expect(duplicate.spec.metadata.name).toBe(`${example.title} · copy`);
    expect(duplicate.spec.protocol.question).toBe(spec.protocol.question);
    expect(duplicate.runs).toEqual([]); expect(duplicate.matchedRunId).toBeNull();
    expect((await client.journey.get(project.id, study.id)).spec).toEqual(spec);
  });
  it('migrates v1 additively without deleting old studies, snapshots or recovery drafts', async () => {
    const [project] = await client.listProjects();
    await client.drafts.set(`study-editor:${project.id}:unfinished`, { name: 'Unfinished legacy draft' });
    const db = await openDB(dbName, 1); const state = await db.get('workspace', 'state');
    state.version = 1; delete state.projects[0].journeyStudies;
    await db.put('workspace', state, 'state'); db.close();
    expect((await client.getProject(project.id)).studies).toEqual(project.studies);
    expect(await client.drafts.get(`study-editor:${project.id}:unfinished`)).toEqual({ name: 'Unfinished legacy draft' });
    const migrated = await openDB(dbName, 1);
    expect((await migrated.get('workspace', 'state')).version).toBe(2); migrated.close();
  });
  it('rejects opening an example when an intervening save changes the draft', async () => {
    const [project] = await client.listProjects();
    const study = await client.journey.create(project.id, 'alternatives');
    const requested = deferred<void>(); const blocked = deferred<Response>(); const fallback = fetch;
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === example.specUrl) { requested.resolve(undefined); return blocked.promise; }
      return fallback(input, init);
    }));
    const opening = client.journey.openExample(project.id, study.id, example.id);
    const rejected = expect(opening).rejects.toThrow('changed while the example was loading');
    await requested.promise;
    const changed = structuredClone(study.spec); changed.workflow.engines = ['energyplus'];
    const saved = await client.journey.save(project.id, study.id, changed, study.editor, study.revision);
    blocked.resolve(response(spec));
    await rejected;
    const current = await client.journey.get(project.id, study.id);
    expect(current.spec).toEqual(saved.spec);
    expect(current.revision).toBe(saved.revision);
    expect(current.runs).toEqual([]);
    expect(current.matchedRunId).toBeNull();
  });
  it('discards a pending preview after a scientific edit detaches the retained run', async () => {
    const [project] = await client.listProjects();
    const draft = await client.journey.create(project.id, 'alternatives');
    const study = await client.journey.openExample(project.id, draft.id, example.id);
    const requested = deferred<void>(); const blocked = deferred<Response>(); const fallback = fetch;
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === example.previewUrl) { requested.resolve(undefined); return blocked.promise; }
      return fallback(input, init);
    }));
    const preview = client.journey.preview(project.id, study.id);
    await requested.promise;
    const changed = structuredClone(study.spec); changed.workflow.engine_settings = { epsm_rc: { modified: true } };
    await client.journey.save(project.id, study.id, changed, study.editor, study.revision);
    blocked.resolve(response({ source: 'retained-prepared-plan', cases: 6 }));
    expect(await preview).toBeNull();
    const current = await client.journey.get(project.id, study.id);
    expect(current.matchedRunId).toBeNull();
    expect(current.runs).toEqual(study.runs);
  });
  it('removes only the deleted journey study recovery key', async () => {
    const [project] = await client.listProjects();
    const study = await client.journey.create(project.id, 'performance');
    const key = `journey-editor:${project.id}:${study.id}`;
    const sibling = `journey-editor:${project.id}:another-study`;
    const legacy = `study-editor:${project.id}:unfinished`;
    await client.drafts.set(key, { name: 'Unsaved deleted study' });
    await client.drafts.set(sibling, { name: 'Keep sibling recovery' });
    await client.drafts.set(legacy, { name: 'Keep legacy recovery' });
    await client.journey.remove(project.id, study.id);
    await expect(client.journey.get(project.id, study.id)).rejects.toThrow('Study not found');
    expect(await client.drafts.get(key)).toBeNull();
    expect(await client.drafts.get(sibling)).toEqual({ name: 'Keep sibling recovery' });
    expect(await client.drafts.get(legacy)).toEqual({ name: 'Keep legacy recovery' });
  });
  it.each([
    ['case', { caseId: 'wrong-case', evaluationId: 'expected-evaluation' }],
    ['evaluation', { caseId: 'expected-case', evaluationId: 'wrong-evaluation' }],
  ])('rejects retained case evidence with a mismatched %s identity', async (_name, details) => {
    const [project] = await client.listProjects();
    const draft = await client.journey.create(project.id, 'engines');
    const study = await client.journey.openExample(project.id, draft.id, example.id);
    const detailUrl = '/study-platform/test-identity-case.json'; const fallback = fetch;
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === example.indexUrl) return Promise.resolve(response({ archiveId: example.archiveId, evaluations: [{ caseId: 'expected-case', evaluationId: 'expected-evaluation', detailUrl }] }));
      if (String(input) === detailUrl) return Promise.resolve(response(details));
      return fallback(input, init);
    }));
    await expect(client.journey.caseDetails(project.id, study.id, study.runs[0].id, 'expected-case')).rejects.toThrow('evidence identity differs');
  });
});
