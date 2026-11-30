// SPDX-License-Identifier: MIT
/** The simulation engines epsm_workflows accepts in `workflow.engines`. */
import type { StudyDocument } from './document';

export type EngineId = 'energyplus' | 'epsm_rc';

export interface EngineChoice {
  id: EngineId;
  title: string;
  description: string;
}

export const engineChoices: EngineChoice[] = [
  { id: 'epsm_rc', title: 'EPSM RC', description: 'A simplified 5R1C model of the building. Fast, good for many cases.' },
  { id: 'energyplus', title: 'EnergyPlus', description: 'A detailed whole-building simulation. Slower, more detail per case.' },
];

/** What `WorkflowDefinition.engines` is when a study does not set it. */
export const DEFAULT_ENGINES: EngineId[] = ['epsm_rc'];

/** The engines a study uses, in the order Studio lists them. */
export function studyEngines(document: StudyDocument): EngineId[] {
  const value = document.workflow.engines;
  const chosen = Array.isArray(value) ? value.filter((item): item is EngineId => engineChoices.some(choice => choice.id === item)) : DEFAULT_ENGINES;
  return engineChoices.map(choice => choice.id).filter(id => chosen.includes(id));
}

/**
 * Turn one engine on or off. A study needs at least one engine, so turning off
 * the last one is refused and the document is returned unchanged.
 */
export function setEngine(document: StudyDocument, engine: EngineId, on: boolean): StudyDocument {
  const current = studyEngines(document);
  const next = on ? [...new Set([...current, engine])] : current.filter(id => id !== engine);
  if (!next.length) return document;
  const ordered = engineChoices.map(choice => choice.id).filter(id => next.includes(id));
  return { ...document, workflow: { ...document.workflow, engines: ordered } };
}
