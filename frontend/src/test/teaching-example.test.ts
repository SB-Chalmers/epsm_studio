// SPDX-License-Identifier: MIT
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createStudioClient } from '../data/client';
import type { StudioClient } from '../domain/types';
import { studyNeeds } from '../study/readiness';
import { studyRenovation } from '../study/renovation';
import { createStudyStore, type DraftStorage, type StudyStore } from '../study/store';
import { studyEngines } from '../study/engines';
import { studyWeather } from '../study/weather';
import { EXAMPLE_PROJECT_NAME, EXAMPLE_STAGED_NAME, openTeachingExample } from '../study/teachingExample';

let client: StudioClient;
let studies: StudyStore;
const today = new Date(Date.UTC(2026, 11, 15));
beforeEach(async () => {
  client = createStudioClient({ databaseName: `test-${crypto.randomUUID()}` });
  await client.signInDemo();
  const memory = new Map<string, unknown>();
  const storage: DraftStorage = {
    get: async <T,>(key: string) => (memory.has(key) ? structuredClone(memory.get(key)) as T : null),
    set: async (key, value) => { memory.set(key, structuredClone(value)); },
    remove: async key => { memory.delete(key); },
  };
  studies = createStudyStore(storage);
});

describe('teaching example', () => {
  it('makes a project and a package study that is ready to run', async () => {
    const { projectId, studyId } = await openTeachingExample(client, studies, today);
    const project = await client.getProject(projectId);
    expect(project.name).toBe(EXAMPLE_PROJECT_NAME);
    expect(project.municipalityCode).toBe('1480');
    expect(project.buildings).toHaveLength(1);
    const study = await studies.get(projectId, studyId);
    expect(study.recipeId).toBe('packages');
    const renovation = studyRenovation(study.document);
    expect(renovation.packages.map(item => item.kind === 'standard' ? item.package_id : item.name)).toEqual(['envelope', 'heat_pump', 'deep', EXAMPLE_STAGED_NAME]);
    expect(renovation.packages[3]).toMatchObject({ stages: [{ year: 2027 }, { year: 2037 }] });
    expect(studyWeather(study.document)?.year).toBe(2025);
    expect(studyEngines(study.document)).toEqual(['epsm_rc']);
    expect(studyNeeds(study.document, { hasLocation: true, packageNames: { envelope: 'Envelope', heat_pump: 'Heat pump', deep: 'Deep renovation' } })).toEqual([]);
  });

  it('opens the same example again instead of making a copy', async () => {
    const first = await openTeachingExample(client, studies, today);
    const again = await openTeachingExample(client, studies, today);
    expect(again).toEqual(first);
    expect((await client.listProjects()).filter(project => project.name === EXAMPLE_PROJECT_NAME)).toHaveLength(1);
  });

  it('adds the study back if the student deleted it', async () => {
    const first = await openTeachingExample(client, studies, today);
    await studies.remove(first.projectId, first.studyId);
    const again = await openTeachingExample(client, studies, today);
    expect(again.projectId).toBe(first.projectId);
    expect(again.studyId).not.toBe(first.studyId);
  });
});
