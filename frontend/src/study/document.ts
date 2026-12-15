// SPDX-License-Identifier: MIT
/**
 * A study is an epsm_studies `epsm-study-spec/1` document that wraps an
 * epsm_workflows `epsm-workflow/1` document. Studio writes only the fields a
 * student has chosen; the packages fill their own defaults and validate.
 */
import { syncEngineSettings } from './engines';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonRecord = { [key: string]: Json };

/** The three workflow templates epsm_workflows accepts. */
export type WorkflowTemplate = 'comparative' | 'lhs' | 'monte_carlo';

export type WorkflowDocument = JsonRecord & {
  format: 'epsm-workflow/1';
  template: WorkflowTemplate;
};

export interface StudyDocument {
  format: 'epsm-study-spec/1';
  metadata: JsonRecord & { name: string };
  protocol: JsonRecord & { question: string };
  workflow: WorkflowDocument;
  reporting: JsonRecord;
}

export interface NewStudy {
  name: string;
  question?: string;
  template: WorkflowTemplate;
}

/**
 * The fields `WorkflowSpec.template(method)` sets on top of the package
 * defaults. Everything else is left for the package to fill in.
 */
const TEMPLATE_START: Record<WorkflowTemplate, JsonRecord> = {
  comparative: { baseline: true, sampling: { method: 'grid' } },
  lhs: {},
  monte_carlo: { sampling: { method: 'monte_carlo' } },
};

/**
 * What every study records: hourly heating demand, and delivered energy when
 * the model can give it. Delivered energy is not required, because record
 * models have no fan power yet (epsm#142) and would otherwise be refused.
 */
export const STUDY_OUTPUTS: JsonRecord[] = [
  { name: 'space_heating_demand_kwh', resolution: 'hourly', unit: 'kWh' },
  { name: 'delivered_energy', resolution: 'annual', required: false },
];

/** Start a study with only the student's choices; everything else stays package defaults. */
export function newStudyDocument({ name, question = '', template }: NewStudy): StudyDocument {
  return syncEngineSettings({
    format: 'epsm-study-spec/1',
    metadata: { name },
    protocol: { question },
    workflow: { format: 'epsm-workflow/1', template, ...structuredClone(TEMPLATE_START[template]), outputs: structuredClone(STUDY_OUTPUTS) },
    reporting: {},
  });
}

/** Throw if a value can't be written as plain JSON (for example NaN, Infinity or undefined). */
export function assertFiniteJson(value: unknown, path = 'study'): asserts value is Json {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (Number.isFinite(value)) return;
    throw new Error(`${path} must be a finite number.`);
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertFiniteJson(item, `${path}[${index}]`));
    return;
  }
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    for (const [key, item] of Object.entries(value)) assertFiniteJson(item, `${path}.${key}`);
    return;
  }
  throw new Error(`${path} must be plain JSON.`);
}
