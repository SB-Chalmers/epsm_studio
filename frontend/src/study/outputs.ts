// SPDX-License-Identifier: MIT
/**
 * What a study records: the Outputs step and the results that show them.
 *
 * Core owns the output list. `output-catalogue.json` is written by
 * `scripts/export_output_catalogue.py` from the EPSM packages the worker pins:
 * Core's outputs with Core's labels, units and resolutions, and for each engine
 * whether it gives the output and, if not, what it needs. Studio writes the
 * student's choice to `workflow.outputs` as epsm_workflows `OutputRequirement`
 * entries (`name`, `resolution`, `unit`).
 */
import catalogue from './output-catalogue.json';
import type { JsonRecord, StudyDocument } from './document';
import { engineChoices, studyEngines, type EngineId } from './engines';

export type Resolution = 'hourly' | 'annual';

interface EngineAvailability {
  available: boolean;
  reason?: string;
}

export interface CatalogueOutput {
  name: string;
  resolution: Resolution;
  label: string;
  description: string;
  unit: string;
  derived?: boolean;
  engines: Partial<Record<EngineId, EngineAvailability>>;
}

export const outputCatalogue = catalogue.outputs as CatalogueOutput[];

/** One output as the Outputs step lists it: Core's words, both resolutions. */
export interface OutputGroup {
  name: string;
  label: string;
  description: string;
  unit: string;
  resolutions: Resolution[];
}

/** Core's outputs, one entry per name, in Core's order. */
export const outputGroups: OutputGroup[] = outputCatalogue.reduce<OutputGroup[]>((groups, output) => {
  const found = groups.find(group => group.name === output.name);
  if (found) found.resolutions.push(output.resolution);
  else groups.push({ name: output.name, label: output.label, description: output.description, unit: output.unit, resolutions: [output.resolution] });
  return groups;
}, []);

/**
 * Requirements every Studio study meets: the Buildings step makes each
 * building name its heating system, which epsm assembles as explicit heating
 * delivery.
 */
const MET_BY_STUDIO = new Set(['Requires explicit heating delivery']);

/** Core's reasons, said for a student, with what Studio is missing. */
const PLAIN_REASONS: Record<string, string> = {
  'Requires explicit specific fan power': "Needs the power of the ventilation fans, which Studio's buildings don't describe yet.",
  'Requires explicit FVP delivery': "Needs an exhaust-air heat pump, which Studio's buildings can't have yet.",
  'Requires a declared PV system': "Needs solar panels, which Studio can't add to a building yet.",
  'Requires explicit heating or FVP delivery': "Needs the power of the ventilation fans as well as the heating system, which Studio's buildings don't describe yet.",
};

/** What the student sees for an output Core's catalogue says isn't available. */
export function plainReason(reason: string | undefined): string {
  if (!reason) return 'Not available.';
  return PLAIN_REASONS[reason] ?? `Not available: ${reason}.`;
}

/**
 * Why a study can't record one output, or null when it can. An output must be
 * given by every engine the study uses.
 */
export function unavailableBecause(name: string, resolution: Resolution, engines: EngineId[]): string | null {
  const output = outputCatalogue.find(item => item.name === name && item.resolution === resolution);
  if (!output) return "Core doesn't list this output.";
  for (const engine of engines) {
    const availability = output.engines[engine];
    const title = engineChoices.find(choice => choice.id === engine)?.title ?? engine;
    if (!availability) return `${title} doesn't calculate this.`;
    if (!availability.available && !MET_BY_STUDIO.has(availability.reason ?? '')) return plainReason(availability.reason);
  }
  return null;
}

/** An `OutputRequirement` as Studio writes it. */
export function outputRequirement(name: string, resolution: Resolution): JsonRecord {
  const output = outputCatalogue.find(item => item.name === name && item.resolution === resolution);
  return { name, resolution, unit: output?.unit ?? 'kWh' };
}

/** What a new study records: hourly heating demand, and the energy bought for heating over the year. */
export const STUDY_OUTPUTS: JsonRecord[] = [
  outputRequirement('space_heating_demand_kwh', 'hourly'),
  outputRequirement('space_heating_carrier_input_kwh', 'annual'),
];

/** What `WorkflowDefinition.outputs` is when a study does not set it. */
const PACKAGE_DEFAULT_OUTPUTS: JsonRecord[] = [
  { name: 'space_heating_demand_kwh', resolution: 'hourly' },
  { name: 'delivered_energy', resolution: 'annual' },
];

export interface ChosenOutput {
  name: string;
  resolution: Resolution;
}

/** The outputs a study records, in the order it lists them. */
export function studyOutputs(document: StudyDocument): ChosenOutput[] {
  const value = document.workflow.outputs;
  const list = Array.isArray(value) ? value : PACKAGE_DEFAULT_OUTPUTS;
  return list.flatMap(item => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return [];
    const { name, resolution } = item;
    return typeof name === 'string' && (resolution === 'hourly' || resolution === 'annual') ? [{ name, resolution }] : [];
  });
}

const sameOutput = (a: ChosenOutput, b: ChosenOutput) => a.name === b.name && a.resolution === b.resolution;

/**
 * Record one output or stop recording it. Studio refuses to add an output the
 * study can't record, and to remove the last one, and then returns the
 * document unchanged. Outputs keep Core's order.
 */
export function setOutput(document: StudyDocument, name: string, resolution: Resolution, on: boolean): StudyDocument {
  const current = studyOutputs(document);
  const target = { name, resolution };
  const chosen = current.some(item => sameOutput(item, target));
  if (on === chosen) return document;
  if (on && unavailableBecause(name, resolution, studyEngines(document))) return document;
  const next = on ? [...current, target] : current.filter(item => !sameOutput(item, target));
  if (!next.length) return document;
  const ordered = outputCatalogue.filter(output => next.some(item => sameOutput(item, output)));
  return { ...document, workflow: { ...document.workflow, outputs: ordered.map(output => outputRequirement(output.name, output.resolution)) } };
}

/** The study's outputs that its engines can't give, with why, for the student to remove. */
export function outputProblems(document: StudyDocument): { output: ChosenOutput; label: string; reason: string }[] {
  const engines = studyEngines(document);
  return studyOutputs(document).flatMap(output => {
    const reason = unavailableBecause(output.name, output.resolution, engines);
    if (!reason) return [];
    const label = outputCatalogue.find(item => item.name === output.name)?.label ?? output.name;
    return [{ output, label, reason }];
  });
}

/** The names of the outputs a study records, once each. */
export function studyOutputNames(document: StudyDocument): string[] {
  return [...new Set(studyOutputs(document).map(output => output.name))];
}

/** The results table's columns: each recorded output once, with its yearly unit. */
export function resultColumns(names: string[]): { name: string; title: string }[] {
  return names.map(name => {
    const output = outputCatalogue.find(item => item.name === name);
    if (!output) return { name, title: name };
    return { name, title: `${output.label} (${yearlyUnit(output.unit)})` };
  });
}

/** An energy unit becomes a yearly total; other units are already a value for the year. */
function yearlyUnit(unit: string): string {
  if (unit === 'kWh') return 'kWh/year';
  if (unit === 'kWh/m2') return 'kWh/m² per year';
  if (unit === 'C') return '°C';
  return unit;
}
