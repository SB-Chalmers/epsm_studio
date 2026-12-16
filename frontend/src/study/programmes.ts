// SPDX-License-Identifier: MIT
/**
 * The student's own operating programmes as versions in a Compare study.
 *
 * Each chosen programme is written whole, as EPSM Core built it (an
 * `OperationProfile`), into one categorical epsm_workflows parameter on the
 * `operation` binding. The baseline keeps the building's own operation. The
 * programme's id travels in its schedules' `source` ("Studio programme <id>"),
 * which EPSM Core keeps as provenance, so results can name the version.
 */
import type { SavedProgramme } from '../data/programmes';
import type { Json, JsonRecord, StudyDocument } from './document';

export const OPERATION_BINDING = 'operation';
const SOURCE = 'Studio programme ';

const isRecord = (value: Json | undefined): value is JsonRecord => typeof value === 'object' && value !== null && !Array.isArray(value);

function parameters(document: StudyDocument): JsonRecord[] {
  const value = document.workflow.parameters;
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

/** The operations a study compares, in its order. */
export function chosenProgrammes(document: StudyDocument): JsonRecord[] {
  const parameter = parameters(document).find(item => item.binding === OPERATION_BINDING);
  return Array.isArray(parameter?.choices) ? parameter.choices.filter(isRecord) : [];
}

/** The saved programme an operation came from, from its occupancy schedule's source. */
export function programmeId(operation: Json | undefined): string {
  const occupancy = isRecord(operation) ? operation.occupancy_fraction : undefined;
  const source = isRecord(occupancy) ? occupancy.source : undefined;
  return typeof source === 'string' && source.startsWith(SOURCE) ? source.slice(SOURCE.length) : '';
}

/** Choose or drop one saved programme; parameters Studio doesn't show are kept. */
export function setProgramme(document: StudyDocument, programme: SavedProgramme, chosen: boolean): StudyDocument {
  return withChoices(document, programme.id, chosen ? programme.operation as JsonRecord : null);
}

/** Drop a chosen operation by its programme id, also one that isn't among the saved programmes. */
export function removeProgramme(document: StudyDocument, id: string): StudyDocument {
  return withChoices(document, id, null);
}

function withChoices(document: StudyDocument, id: string, added: JsonRecord | null): StudyDocument {
  const others = chosenProgrammes(document).filter(choice => programmeId(choice) !== id);
  const choices = added ? [...others, added] : others;
  const kept = parameters(document).filter(item => item.binding !== OPERATION_BINDING);
  const next = choices.length ? [...kept, { binding: OPERATION_BINDING, kind: 'categorical', choices }] : kept;
  const workflow: StudyDocument['workflow'] = { ...document.workflow, parameters: next };
  if (!next.length) delete workflow.parameters;
  return { ...document, workflow };
}

/** The name a chosen operation goes by, or a plain note when it isn't among the saved ones. */
export function describeProgramme(choice: JsonRecord, saved: SavedProgramme[]): string {
  return saved.find(item => item.id === programmeId(choice))?.name ?? 'A programme that is not in your Material Database';
}
