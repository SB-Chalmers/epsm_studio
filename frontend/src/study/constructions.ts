// SPDX-License-Identifier: MIT
/**
 * The student's own constructions as versions in a Compare study.
 *
 * Each chosen construction is written whole, as EPSM Data built it
 * (`construction_set_to_dict`), into one categorical epsm_workflows parameter
 * on the `envelope.construction_set` binding. The baseline keeps the
 * building's own constructions. Because the values sit in the study document,
 * they travel unchanged in the downloaded study bundle.
 */
import type { SavedConstruction } from '../data/constructions';
import type { Json, JsonRecord, StudyDocument } from './document';

export const CONSTRUCTION_BINDING = 'envelope.construction_set';

const isRecord = (value: Json | undefined): value is JsonRecord => typeof value === 'object' && value !== null && !Array.isArray(value);

function parameters(document: StudyDocument): JsonRecord[] {
  const value = document.workflow.parameters;
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

/** The construction sets a study compares, in its order. */
export function chosenConstructions(document: StudyDocument): JsonRecord[] {
  const parameter = parameters(document).find(item => item.binding === CONSTRUCTION_BINDING);
  return Array.isArray(parameter?.choices) ? parameter.choices.filter(isRecord) : [];
}

/** The saved construction a chosen set came from (its `version_id`). */
export function constructionId(choice: JsonRecord): string {
  return typeof choice.version_id === 'string' ? choice.version_id : '';
}

/** Choose or drop one saved construction; parameters Studio doesn't show are kept. */
export function setConstruction(document: StudyDocument, construction: SavedConstruction, chosen: boolean): StudyDocument {
  return withChoices(document, construction.id, chosen ? construction.constructionSet as JsonRecord : null);
}

/** Drop a chosen set by its `version_id`, also one that isn't among the saved constructions. */
export function removeConstruction(document: StudyDocument, id: string): StudyDocument {
  return withChoices(document, id, null);
}

function withChoices(document: StudyDocument, id: string, added: JsonRecord | null): StudyDocument {
  const others = chosenConstructions(document).filter(choice => constructionId(choice) !== id);
  const choices = added ? [...others, added] : others;
  const kept = parameters(document).filter(item => item.binding !== CONSTRUCTION_BINDING);
  const next = choices.length ? [...kept, { binding: CONSTRUCTION_BINDING, kind: 'categorical', choices }] : kept;
  const workflow: StudyDocument['workflow'] = { ...document.workflow, parameters: next };
  if (!next.length) delete workflow.parameters;
  return { ...document, workflow };
}

/** The name a chosen set goes by, or a plain note when it isn't among the saved ones. */
export function describeConstruction(choice: JsonRecord, saved: SavedConstruction[]): string {
  const found = saved.find(item => item.id === constructionId(choice));
  if (found) return found.name;
  return 'A construction that is not in your Material Database';
}
