// SPDX-License-Identifier: MIT
/**
 * The study inputs a student can change in a Compare or Explore study.
 *
 * Studio writes each change as an epsm_workflows `ParameterSpec` in
 * `workflow.parameters`, on a binding the package registers
 * (`WorkflowSpec.capabilities()`). Compare studies list alternative values
 * (`categorical` choices, run as a grid next to the building as it is).
 * Explore studies give a range (`min`/`max`, Latin hypercube sampling) or a
 * likely spread (`normal` distribution kept inside the range, Monte Carlo).
 * The packages validate and apply the values; Studio only offers a short,
 * plain-language list and keeps the numbers inside each binding's domain.
 */
import type { Json, JsonRecord, StudyDocument } from './document';
import { chosenConstructions } from './constructions';
import { chosenProgrammes } from './programmes';

export type InputMode = 'versions' | 'ranges' | 'spread';

export interface StudyInput {
  /** Registered epsm_workflows binding. */
  binding: string;
  title: string;
  /** Unit as shown to the student. */
  unit: string;
  description: string;
  /** Smallest and largest value Studio accepts, inside the binding's domain. */
  min: number;
  max: number;
  step: number;
  /** A sensible starting value when the student adds the input. */
  start: number;
}

/**
 * Only inputs that change a building assembled with epsm's ubem_v1 policy are
 * offered. epsm_workflows refuses a parameter that changes no building
 * (`ineffective_parameter`), so each one here was checked to change heating
 * demand in EnergyPlus and EPSM RC.
 */
export const studyInputChoices: StudyInput[] = [
  {
    binding: 'facade.glazing.u_value_w_m2k', title: 'Window U-value', unit: 'W/(m²·K)',
    description: 'Heat loss through the windows. Lower is better insulated.', min: 0.5, max: 6, step: 0.1, start: 0.9,
  },
  {
    binding: 'facade.default_wwr', title: 'Window-to-wall ratio', unit: 'fraction of wall',
    description: 'How much of each wall is window, from 0 (none) to 0.9.', min: 0, max: 0.9, step: 0.05, start: 0.3,
  },
  {
    binding: 'hvac.airflow.envelope_infiltration_l_s_m2', title: 'Air leakage', unit: 'L/(s·m²) of envelope',
    description: 'Outdoor air leaking in through the building envelope, per square metre of envelope.', min: 0, max: 2, step: 0.05, start: 0.3,
  },
  {
    binding: 'geometry.orientation_deg', title: 'Orientation', unit: 'degrees',
    description: 'Rotation of the building clockwise from its drawn position.', min: 0, max: 360, step: 15, start: 90,
  },
]

/** What Studio writes when an Explore study does not set a sample count. */
export const DEFAULT_SAMPLES: Record<'ranges' | 'spread', number> = { ranges: 20, spread: 50 };
export const MAX_SAMPLES = 500;

/** The values a student has set for one input. */
export type InputValues =
  | { mode: 'versions'; values: number[] }
  | { mode: 'ranges'; min: number; max: number }
  | { mode: 'spread'; min: number; max: number; mean: number; std: number };

/** How a study changes its inputs, or null when it keeps every input fixed. */
export function inputMode(document: StudyDocument): InputMode | null {
  const workflow = document.workflow;
  const method = (workflow.sampling as JsonRecord | undefined)?.method;
  // A package study changes the building with renovation packages, not inputs.
  if (typeof workflow.renovation === 'object' && workflow.renovation !== null && !Array.isArray(workflow.renovation)) return null;
  if (workflow.template === 'comparative') return 'versions';
  if (method === 'explicit' || method === 'grid') return null;
  return workflow.template === 'monte_carlo' || method === 'monte_carlo' ? 'spread' : 'ranges';
}

export function findInput(binding: string): StudyInput | undefined {
  return studyInputChoices.find(choice => choice.binding === binding);
}

function parameters(document: StudyDocument): JsonRecord[] {
  const value = document.workflow.parameters;
  return Array.isArray(value) ? value.filter((item): item is JsonRecord => typeof item === 'object' && item !== null && !Array.isArray(item)) : [];
}

const isNumber = (value: Json | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

/** Read the values of one parameter back from the document, if Studio can show it. */
function readParameter(parameter: JsonRecord, mode: InputMode): InputValues | null {
  if (mode === 'versions') {
    const choices = parameter.choices;
    return Array.isArray(choices) && choices.every(isNumber) ? { mode, values: choices } : null;
  }
  if (!isNumber(parameter.min) || !isNumber(parameter.max)) return null;
  if (mode === 'ranges') return { mode, min: parameter.min, max: parameter.max };
  const distribution = parameter.distribution as JsonRecord | undefined;
  if (distribution?.kind !== 'normal' || !isNumber(distribution.mean) || !isNumber(distribution.std)) return null;
  return { mode, min: parameter.min, max: parameter.max, mean: distribution.mean, std: distribution.std };
}

/** The inputs a study changes, keyed by binding, in Studio's list order. */
export function studyInputs(document: StudyDocument): Map<string, InputValues> {
  const mode = inputMode(document);
  const found = new Map<string, InputValues>();
  if (!mode) return found;
  for (const parameter of parameters(document)) {
    const binding = parameter.binding;
    if (typeof binding !== 'string' || !findInput(binding)) continue;
    const values = readParameter(parameter, mode);
    if (values) found.set(binding, values);
  }
  return new Map(studyInputChoices.filter(choice => found.has(choice.binding)).map(choice => [choice.binding, found.get(choice.binding)!]));
}

/** The values Studio fills in when a student adds an input. */
export function startingValues(input: StudyInput, mode: InputMode): InputValues {
  const span = input.max - input.min;
  const low = round(Math.max(input.min, input.start - span / 10), input.step);
  const high = round(Math.min(input.max, input.start + span / 10), input.step);
  if (mode === 'versions') return { mode, values: [input.start] };
  if (mode === 'ranges') return { mode, min: low, max: high };
  return { mode, min: low, max: high, mean: input.start, std: round((high - low) / 4, input.step / 10) || input.step };
}

function round(value: number, step: number): number {
  const digits = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  return Number(value.toFixed(digits));
}

function toParameter(binding: string, values: InputValues): JsonRecord {
  if (values.mode === 'versions') return { binding, kind: 'categorical', choices: values.values };
  if (values.mode === 'ranges') return { binding, min: values.min, max: values.max };
  return { binding, min: values.min, max: values.max, distribution: { kind: 'normal', mean: values.mean, std: values.std } };
}

/**
 * Add, change or remove (values null) one input. Parameters Studio does not
 * show are kept as they are. Explore studies also get a sample count the
 * first time an input is added, so the package default (100) is not used
 * without the student seeing it.
 */
export function setInput(document: StudyDocument, binding: string, values: InputValues | null): StudyDocument {
  const kept = parameters(document).filter(parameter => parameter.binding !== binding);
  const known = studyInputChoices.map(choice => choice.binding);
  const next = values ? [...kept, toParameter(binding, values)] : kept;
  next.sort((a, b) => order(known, a) - order(known, b));
  const workflow: StudyDocument['workflow'] = { ...document.workflow, parameters: next };
  if (!next.length) delete workflow.parameters;
  const mode = inputMode(document);
  if (values && (mode === 'ranges' || mode === 'spread') && !isNumber((workflow.sampling as JsonRecord | undefined)?.samples)) {
    workflow.sampling = { ...((workflow.sampling as JsonRecord | undefined) ?? {}), samples: DEFAULT_SAMPLES[mode] };
  }
  return { ...document, workflow };
}

function order(known: string[], parameter: JsonRecord): number {
  const index = known.indexOf(String(parameter.binding));
  return index < 0 ? known.length : index;
}

/** The sample count of an Explore study, or null for a Compare or fixed study. */
export function studySamples(document: StudyDocument): number | null {
  const mode = inputMode(document);
  if (mode !== 'ranges' && mode !== 'spread') return null;
  const samples = (document.workflow.sampling as JsonRecord | undefined)?.samples;
  return isNumber(samples) ? samples : DEFAULT_SAMPLES[mode];
}

export function setSamples(document: StudyDocument, samples: number): StudyDocument {
  const value = Math.min(MAX_SAMPLES, Math.max(1, Math.round(samples)));
  return { ...document, workflow: { ...document.workflow, sampling: { ...((document.workflow.sampling as JsonRecord | undefined) ?? {}), samples: value } } };
}

/**
 * How many variants of each building the study runs: the building as it is
 * plus every combination of alternative values for Compare, the sample count
 * for Explore, and one for a fixed study. Multiply by buildings, weather
 * years and engines for the number of cases.
 */
export function variantCount(document: StudyDocument): number {
  const mode = inputMode(document);
  if (mode === 'versions') {
    const inputs = [...studyInputs(document).values()];
    const constructions = chosenConstructions(document).length;
    const programmes = chosenProgrammes(document).length;
    const combinations = inputs.reduce((total, item) => total * (item.mode === 'versions' ? item.values.length : 1), Math.max(1, constructions) * Math.max(1, programmes));
    return (inputs.length || constructions || programmes ? combinations : 0) + (document.workflow.baseline === false ? 0 : 1);
  }
  if (mode) return studySamples(document) ?? 1;
  return 1;
}

/** What still keeps the inputs from being complete, in plain words. */
export function inputProblems(document: StudyDocument): string[] {
  const mode = inputMode(document);
  if (!mode) return [];
  const inputs = studyInputs(document);
  if (!inputs.size && !(mode === 'versions' && (chosenConstructions(document).length || chosenProgrammes(document).length))) {
    return [mode === 'versions' ? 'Add at least one change to compare with the building as it is.' : 'Add at least one input to vary.'];
  }
  const problems: string[] = [];
  for (const [binding, values] of inputs) {
    const input = findInput(binding)!;
    const outside = (value: number) => value < input.min || value > input.max;
    if (values.mode === 'versions') {
      if (!values.values.length) problems.push(`${input.title}: give at least one value.`);
      if (new Set(values.values).size !== values.values.length) problems.push(`${input.title}: each value can appear only once.`);
      if (values.values.some(outside)) problems.push(`${input.title}: keep values between ${input.min} and ${input.max}.`);
      continue;
    }
    if (outside(values.min) || outside(values.max)) problems.push(`${input.title}: keep the range between ${input.min} and ${input.max}.`);
    if (values.min >= values.max) problems.push(`${input.title}: the lowest value must be below the highest.`);
    if (values.mode === 'spread') {
      if (values.std <= 0) problems.push(`${input.title}: the spread must be above 0.`);
      if (values.mean < values.min || values.mean > values.max) problems.push(`${input.title}: the most likely value must lie inside the range.`);
    }
  }
  return problems;
}
