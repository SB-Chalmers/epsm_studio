// SPDX-License-Identifier: MIT
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createStudioClient } from '../data/client';
import type { StudioClient } from '../domain/types';
import { installLegacyHistory } from './legacyHistoryFixture';

let client: StudioClient;
let databaseName: string;
const now = Date.UTC(2026, 9, 21, 11);
beforeEach(async () => { databaseName = `lifecycle-${crypto.randomUUID()}`; client = createStudioClient({ databaseName, now: () => now }); await client.signInDemo(); const [project] = await client.listProjects(); await installLegacyHistory(databaseName, project.id); });

describe('project and study lifecycle', () => {
  it('duplicates only committed site and building inputs into a detached clean project', async () => {
    const [source] = await client.listProjects(); const copied = await client.duplicateProject(source.id);
    expect(copied.id).not.toBe(source.id); expect(copied).toMatchObject({ ownerId: source.ownerId, revision: 1, baselines: [], studies: [] });
    expect(copied.buildings).toEqual(source.buildings); expect(copied.contextBuildings).toEqual(source.contextBuildings); expect(copied.targetBoundary).toEqual(source.targetBoundary);
    const changed = structuredClone(copied.buildings); changed[0].fields.area.value = 5000;
    await client.updateProject(copied.id, { buildings: changed }, copied.revision);
    expect((await client.getProject(source.id)).buildings[0].fields.area.value).not.toBe(5000);
    expect(source.studies.length).toBeGreaterThan(0);
  });
  it('renames project metadata without invalidating a completed model revision', async () => {
    const [source] = await client.listProjects();
    const renamed = await client.updateProject(source.id, { name: 'Renamed portfolio', description: 'New description' }, source.revision);
    expect(renamed.revision).toBe(source.revision); expect(renamed.baselines).toEqual(source.baselines);
    const changed = await client.updateProject(source.id, { contextPreset: 'rural' }, renamed.revision);
    expect(changed.revision).toBe(source.revision + 1);
  });
  it('keeps historical study configuration, results and attempts detached from returned read models', async () => {
    const [project] = await client.listProjects(); const original = structuredClone(project.studies[0]);
    project.studies[0].name = 'A changed local copy'; project.studies[0].results[0].annualEnergy = 999999;
    project.studies[0].attempts[0].message = 'A changed local copy';
    expect((await client.getProject(project.id)).studies[0]).toEqual(original);
    expect(client).not.toHaveProperty('updateStudyMetadata'); expect(client).not.toHaveProperty('updateStudy');
  });
  it('deletes historical pending projects without simulating cancellation or changing another account', async () => {
    const [project] = await client.listProjects(); const retainedKey = `study-editor:${project.id}:${project.studies[0].id}`;
    await client.drafts.set(retainedKey, { private: 'Alex draft' });
    await client.signInDemo('demo-sam'); await client.drafts.set(retainedKey, { private: 'Sam draft' });
    await client.signInDemo(); await client.deleteProject(project.id);
    expect(await client.drafts.get(retainedKey)).toBeNull();
    await client.signInDemo('demo-sam'); expect(await client.drafts.get(retainedKey)).toEqual({ private: 'Sam draft' });
  });
  it('cleans project-specific drafts atomically while retaining other projects and accounts', async () => {
    const [project] = await client.listProjects(); const other = await client.duplicateProject(project.id);
    const keys = [`buildings:${project.id}`, `add-buildings:${project.id}`, `baseline:${project.id}`, `study-new:${project.id}`, `study-editor:${project.id}:${project.studies[0].id}`];
    for (const key of keys) await client.drafts.set(key, { key });
    await client.drafts.set(`buildings:${other.id}`, { keep: true });
    await client.deleteProject(project.id);
    for (const key of keys) expect(await client.drafts.get(key)).toBeNull();
    expect(await client.drafts.get(`buildings:${other.id}`)).toEqual({ keep: true });
    await expect(client.getProject(project.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await client.getProject(other.id)).id).toBe(other.id);
    await client.signInDemo('demo-sam'); expect((await client.listProjects()).length).toBeGreaterThan(0);
  });
  it('enforces ownership for copying and direct historical reads', async () => {
    const [project] = await client.listProjects(); await client.signInDemo('demo-sam');
    await expect(client.duplicateProject(project.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(client.getProject(project.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(client.deleteProject(project.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
