// SPDX-License-Identifier: MIT
import { openDB } from 'idb';
import records from './fixtures/legacy-history.json';
import type { Project } from '../domain/types';

/** Install an explicitly saved historical snapshot; never calculate fixture outcomes. */
export async function installLegacyHistory(databaseName: string, projectId: string): Promise<Project> {
  const db = await openDB(databaseName, 1);
  try {
    const tx = db.transaction('workspace', 'readwrite');
    const state = await tx.store.get('state');
    const project = state.projects.find((item: Project) => item.id === projectId) as Project;
    if (!project) throw new Error('Test project missing.');
    Object.assign(project, structuredClone(records));
    await tx.store.put(state, 'state'); await tx.done;
    return structuredClone(project);
  } finally { db.close(); }
}
