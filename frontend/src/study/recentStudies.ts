// SPDX-License-Identifier: MIT
import type { Project } from '../domain/types';
import type { SavedStudy, StudyStore } from './store';

export interface ListedStudy extends SavedStudy {
  projectName: string;
}

/** Every saved study in the given projects, newest first. */
export async function recentStudies(store: StudyStore, projects: Pick<Project, 'id' | 'name'>[]): Promise<ListedStudy[]> {
  const lists = await Promise.all(projects.map(async project => (await store.list(project.id)).map(study => ({ ...study, projectName: project.name }))));
  return lists.flat().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
