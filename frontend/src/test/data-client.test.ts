// SPDX-License-Identifier: MIT
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createStudioClient, createStudioDrafts } from '../data/client';
import type { StudioClient } from '../domain/types';
import { installLegacyHistory } from './legacyHistoryFixture';
import { openDB } from 'idb';

let client: StudioClient;
let clock: number;
let databaseName: string;
beforeEach(async () => { clock = Date.UTC(2026, 9, 20, 12); databaseName = `test-${crypto.randomUUID()}`; client = createStudioClient({ databaseName, now: () => clock }); await client.signInDemo(); });

describe('private persisted demo workspace', () => {
  it('enforces ownership on direct and nested reads and mutations', async () => {
    const [project] = await client.listProjects();
    await client.updateSettings({ density: 'compact' });
    await client.signInDemo('demo-sam');
    expect((await client.listProjects()).every(p => p.ownerId === 'demo-sam')).toBe(true);
    expect((await client.getSettings()).density).toBe('comfortable');
    await expect(client.getProject(project.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(client.updateProject(project.id, { name: 'stolen' }, project.revision)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(client.deleteProject(project.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await client.signInDemo(); expect((await client.getSettings()).density).toBe('compact');
    await client.signOut(); await expect(client.getProject(project.id)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
  });
  it('restores session and private saved work across adapter instances', async () => {
    const created = await client.createProject({ name: 'Saved project', route: 'custom', siteType: 'hypothetical' });
    const reloaded = createStudioClient({ databaseName, now: () => clock });
    expect((await reloaded.getSession())?.id).toBe('demo-alex');
    expect((await reloaded.getProject(created.id)).name).toBe('Saved project');
    await reloaded.signOut(); expect(await client.getSession()).toBeNull();
  });
  it('uses revision checks across independent clients and detaches returned objects', async () => {
    const [project] = await client.listProjects(); const second = createStudioClient({ databaseName, now: () => clock });
    project.buildings[0].fields.area.value = 999999;
    expect((await client.getProject(project.id)).buildings[0].fields.area.value).not.toBe(999999);
    await second.updateProject(project.id, { location: [12, 58] }, project.revision);
    await expect(client.updateProject(project.id, { location: [13, 59] }, project.revision)).rejects.toMatchObject({ code: 'REVISION_CONFLICT' });
  });
  it('serializes competing revisions across independent adapters', async () => {
    const [project] = await client.listProjects(); const second = createStudioClient({ databaseName, now: () => clock });
    const responses = await Promise.allSettled([client.updateProject(project.id, { location: [12, 58] }, project.revision), second.updateProject(project.id, { location: [13, 59] }, project.revision)]);
    expect(responses.filter(item => item.status === 'fulfilled')).toHaveLength(1);
    expect(responses.find(item => item.status === 'rejected')).toMatchObject({ reason: { code: 'REVISION_CONFLICT' } });
  });
  it('persists recoverable form drafts without committing revisions and scopes them by account', async () => {
    const drafts = createStudioDrafts({ databaseName }); const [project] = await client.listProjects();
    await drafts.set('new-project', { name: 'Uncommitted form', baseRevision: project.revision });
    expect((await client.getProject(project.id)).revision).toBe(project.revision);
    await client.signInDemo('demo-sam'); expect(await drafts.get('new-project')).toBeNull();
    await client.signInDemo(); expect(await createStudioDrafts({ databaseName }).get('new-project')).toEqual({ name: 'Uncommitted form', baseRevision: project.revision });
    await drafts.remove('new-project'); expect(await drafts.get('new-project')).toBeNull();
    await client.signOut(); await expect(drafts.get('new-project')).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
  });
});


describe('retired prototype execution', () => {
  it('starts fresh workspaces with no fabricated scientific records or execution methods', async () => {
    for (const project of await client.listProjects()) {
      expect(project.baselines).toEqual([]); expect(project.studies).toEqual([]);
    }
    for (const method of ['runBaseline', 'cancelBaseline', 'createStudy', 'updateStudy', 'submitStudy', 'cancelStudy', 'retryStudy', 'getPackages', 'savePackage', 'getSystemStatus']) expect(client).not.toHaveProperty(method);
  });
  it('creates an empty project with unresolved location and no physical defaults', async () => {
    const project = await client.createProject({ name: 'My research', route: 'custom', siteType: 'hypothetical' });
    expect(project).toMatchObject({ location: null, buildings: [], contextBuildings: [], targetBoundary: null, contextBoundary: null, baselines: [], studies: [] });
  });
  it('populates a draft project with explicit route and site inputs and advances its input revision once', async () => {
    const project = await client.createProject({ name: 'Buildings later', route: 'custom', siteType: 'hypothetical' });
    const { buildings } = await client.getSampleBuildings();
    const updated = await client.updateProject(project.id, { route: 'map', siteType: 'actual', buildings, location: [11.9, 57.7] }, project.revision);
    expect(updated).toMatchObject({ route: 'map', siteType: 'actual', revision: project.revision + 1 });
    expect(updated.buildings.length).toBeGreaterThan(0);
    const unchanged = await client.updateProject(project.id, { route: 'map', siteType: 'actual' }, updated.revision);
    expect(unchanged.revision).toBe(updated.revision);
  });
  it('rejects unsupported route and site literals without changing stored inputs', async () => {
    await expect(client.createProject({ name: 'Invalid', route: 'remote' as never, siteType: 'actual' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(client.createProject({ name: 'Invalid', route: 'map', siteType: 'imagined' as never })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    const [project] = await client.listProjects();
    await expect(client.updateProject(project.id, { route: 'remote' as never }, project.revision)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(client.updateProject(project.id, { siteType: 'imagined' as never }, project.revision)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(await client.getProject(project.id)).toEqual(project);
  });
  it('preserves historical pending states, attempts and partial results exactly through reads and elapsed time', async () => {
    const [source] = await client.listProjects(); const original = await installLegacyHistory(databaseName, source.id);
    clock += 365 * 86400000;
    await client.getSession(); await client.listProjects(); await client.getSettings();
    const retained = await client.getProject(source.id);
    expect(retained.baselines).toEqual(original.baselines); expect(retained.studies).toEqual(original.studies);
    expect(retained.studies[0].status).toBe('queued'); expect(retained.studies[0].results[0].embodiedCarbon).toBeNull();
  });
  it('retains original history and unknown workspace fields during additive migration', async () => {
    const [source] = await client.listProjects(); const original = await installLegacyHistory(databaseName, source.id);
    const db = await openDB(databaseName, 1); const state = await db.get('workspace', 'state');
    state.version = 1; delete state.projects[0].journeyStudies;
    state.legacyEvidence = { saved: true }; state.settings['demo-alex'].assessmentPeriod = 42;
    await db.put('workspace', state, 'state'); db.close();
    await client.updateSettings({ density: 'compact' });
    expect((await client.getProject(source.id)).studies).toEqual(original.studies);
    const migrated = await openDB(databaseName, 1); const next = await migrated.get('workspace', 'state'); migrated.close();
    expect(next.version).toBe(2); expect(next.legacyEvidence).toEqual({ saved: true });
    expect(next.settings['demo-alex'].assessmentPeriod).toBe(42);
  });
  it('allows confirmed project deletion when only historical pending records exist', async () => {
    const [source] = await client.listProjects(); await installLegacyHistory(databaseName, source.id);
    await expect(client.deleteProject(source.id)).resolves.toBeUndefined();
    await expect(client.getProject(source.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('validates display preferences and ignores obsolete scientific overrides', async () => {
    await expect(client.updateSettings({ density: 'unknown' as never })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(client.updateSettings({ reducedMotion: 'false' as never })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await client.updateSettings({ density: 'compact', defaultEngine: 'energyplus' } as never);
    expect(await client.getSettings()).toEqual({ density: 'compact', reducedMotion: false });
  });
});
