// SPDX-License-Identifier: MIT
/** The simulation engines epsm_workflows accepts in `workflow.engines`. */
import type { JsonRecord, StudyDocument } from './document';

export type EngineId = 'energyplus' | 'epsm_rc';

export interface EngineChoice {
  id: EngineId;
  title: string;
  description: string;
  /** What the engine leaves out, in plain words, when that is worth knowing. */
  leavesOut?: string;
}

export const engineChoices: EngineChoice[] = [
  {
    id: 'epsm_rc', title: 'EPSM RC', description: 'A simplified 5R1C model of the building. Fast, good for many cases.',
    leavesOut: 'It does not limit how much air the ventilation can supply, treats heat lost to the ground with a simple factor, and ignores shade the building casts on itself.',
  },
  { id: 'energyplus', title: 'EnergyPlus', description: 'A detailed whole-building simulation. Slower, more detail per case.' },
];

/** What `WorkflowDefinition.engines` is when a study does not set it. */
export const DEFAULT_ENGINES: EngineId[] = ['epsm_rc'];

/**
 * The settings Studio gives EPSM RC, which refuses to run without explicit
 * ones. They are the epsm_workflows campaign's: RC's v1 reduction policy, and
 * acknowledging the three things the model leaves out (see `leavesOut`).
 */
export const RC_SETTINGS: JsonRecord = {
  policy_version: 'epsm_rc_5r1c_v1',
  airflow_policy: 'sensible_only_unlimited_supply',
  ground_policy: 'conductance_multiplier',
  self_shadowing_policy: 'ignore',
};

/**
 * Write `workflow.engine_settings` for the study's engines: RC's settings when
 * the study uses EPSM RC, and nothing for an engine it doesn't use. Returns the
 * same document when nothing changes.
 */
export function syncEngineSettings(document: StudyDocument): StudyDocument {
  const current = document.workflow.engine_settings;
  const settings: JsonRecord = typeof current === 'object' && current !== null && !Array.isArray(current) ? { ...current } : {};
  const engines = studyEngines(document);
  for (const engine of engineChoices.map(choice => choice.id)) if (!engines.includes(engine)) delete settings[engine];
  if (engines.includes('epsm_rc')) settings.epsm_rc = { settings: structuredClone(RC_SETTINGS) };
  if (JSON.stringify(settings) === JSON.stringify(current ?? {})) return document;
  const { engine_settings: _previous, ...rest } = document.workflow;
  const workflow = Object.keys(settings).length ? { ...rest, engine_settings: settings } : rest;
  return { ...document, workflow: workflow as StudyDocument['workflow'] };
}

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
  return syncEngineSettings({ ...document, workflow: { ...document.workflow, engines: ordered } });
}
