// SPDX-License-Identifier: MIT
/** Studies are saved privately in this browser, per signed-in account and project. */
import { newStudyDocument, type StudyDocument } from './document';
import type { RecipeId } from './recipes';
import { findRecipe } from './recipes';

export interface SavedStudy {
  id: string;
  projectId: string;
  recipeId: RecipeId;
  updatedAt: string;
  document: StudyDocument;
}

export interface DraftStorage {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface StudyStore {
  list(projectId: string): Promise<SavedStudy[]>;
  get(projectId: string, studyId: string): Promise<SavedStudy>;
  create(projectId: string, recipeId: RecipeId): Promise<SavedStudy>;
  save(study: SavedStudy): Promise<SavedStudy>;
  remove(projectId: string, studyId: string): Promise<void>;
}

const indexKey = (projectId: string) => `studies:${projectId}`;
const studyKey = (projectId: string, studyId: string) => `study:${projectId}:${studyId}`;

/** The starting document for a recipe: its name, question and workflow template. */
export function recipeDocument(recipeId: RecipeId): StudyDocument {
  const recipe = findRecipe(recipeId);
  if (!recipe) throw new Error('Choose one of the listed kinds of study.');
  const document = newStudyDocument({ name: recipe.name, question: recipe.question, template: recipe.template });
  document.workflow = { ...document.workflow, ...structuredClone(recipe.workflow ?? {}) };
  return document;
}

export function createStudyStore(storage: DraftStorage, now: () => Date = () => new Date(), newId: () => string = () => crypto.randomUUID()): StudyStore {
  async function ids(projectId: string) {
    return (await storage.get<string[]>(indexKey(projectId))) ?? [];
  }
  async function get(projectId: string, studyId: string) {
    const study = await storage.get<SavedStudy>(studyKey(projectId, studyId));
    if (!study) throw new Error('This study could not be found. It may have been deleted.');
    return study;
  }
  async function save(study: SavedStudy) {
    const saved = { ...study, updatedAt: now().toISOString() };
    await storage.set(studyKey(study.projectId, study.id), saved);
    const known = await ids(study.projectId);
    if (!known.includes(study.id)) await storage.set(indexKey(study.projectId), [...known, study.id]);
    return saved;
  }
  return {
    async list(projectId) {
      const studies = await Promise.all((await ids(projectId)).map(id => storage.get<SavedStudy>(studyKey(projectId, id))));
      return studies.filter((study): study is SavedStudy => study !== null).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    get,
    async create(projectId, recipeId) {
      return save({ id: newId(), projectId, recipeId, updatedAt: '', document: recipeDocument(recipeId) });
    },
    save,
    async remove(projectId, studyId) {
      await storage.remove(studyKey(projectId, studyId));
      await storage.set(indexKey(projectId), (await ids(projectId)).filter(id => id !== studyId));
    },
  };
}
