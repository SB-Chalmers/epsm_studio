// SPDX-License-Identifier: MIT
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createStudioClient, createStudioDrafts } from '../data/client';
import type { StudioClient } from '../domain/types';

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
    await second.updateProject(project.id, { name: 'Changed elsewhere' }, project.revision);
    await expect(client.updateProject(project.id, { name: 'Stale' }, project.revision)).rejects.toMatchObject({ code: 'REVISION_CONFLICT' });
  });
  it('serializes competing revisions across independent adapters', async () => {
    const [project] = await client.listProjects(); const second = createStudioClient({ databaseName, now: () => clock });
    const responses = await Promise.allSettled([client.updateProject(project.id, { name: 'First edit' }, project.revision), second.updateProject(project.id, { name: 'Second edit' }, project.revision)]);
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
  it('opens a workspace saved before the simulated runs were removed', async () => {
    const { openDB } = await import('idb');
    const db = await openDB(databaseName, 1);
    const state = await db.get('workspace', 'state');
    state.customPackages = { 'demo-alex': [{ id: 'p' }] }; state.jobPackages = {};
    state.projects[0].baselines = [{ id: 'run' }]; state.projects[0].studies = [{ id: 'old' }];
    state.settings['demo-alex'] = { density: 'compact', reducedMotion: true, defaultEngine: 'rc', defaultWeather: 'tmy', assessmentPeriod: 50 };
    await db.put('workspace', state, 'state'); db.close();
    const [project] = await client.listProjects();
    expect(project).not.toHaveProperty('baselines');
    expect(project).not.toHaveProperty('studies');
    expect(await client.getSettings()).toEqual({ density: 'compact', reducedMotion: true });
  });
});
