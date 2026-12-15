// SPDX-License-Identifier: MIT
/**
 * Renovation packages in a package study: `workflow.renovation`.
 *
 * A package study runs each building as it is and with each chosen package
 * through EPSM's `evaluate` (energy, climate impact and cost over a period),
 * by way of `epsm_workflows.portfolio`. A package is one of EPSM Data's
 * ready-made packages (`standard`), a student's own set of EPSM Data measures
 * (`measures`), or either of those done in stages over the years (`staged`).
 * Studio writes only EPSM Data's IDs, so the study names exactly what the
 * worker's epsm_data pin has.
 */
import type { Json, JsonRecord, StudyDocument } from './document';

export type SinglePackage =
  | { kind: 'standard'; package_id: string }
  | { kind: 'measures'; name: string; measures: string[] };

export type StudyPackage = SinglePackage | { kind: 'staged'; name: string; stages: { year: number; package: SinglePackage }[] };

export interface RenovationSettings {
  packages: StudyPackage[];
  period_years: number;
  discount_rate: number;
}

export const MAX_PACKAGES = 8;
export const DEFAULT_PERIOD_YEARS = 50;
/** EPSM's `evaluate()` default: 3 % a year, real. */
export const DEFAULT_DISCOUNT_RATE = 0.03;

const isRecord = (value: Json | undefined): value is JsonRecord => typeof value === 'object' && value !== null && !Array.isArray(value);

/** True when the study compares renovation packages. */
export function isPackageStudy(document: StudyDocument): boolean {
  return isRecord(document.workflow.renovation);
}

/** The study's renovation settings, with EPSM's defaults where it sets none. */
export function studyRenovation(document: StudyDocument): RenovationSettings {
  const block = isRecord(document.workflow.renovation) ? document.workflow.renovation : {};
  const packages = Array.isArray(block.packages) ? block.packages.filter(isRecord) as unknown as StudyPackage[] : [];
  return {
    packages,
    period_years: typeof block.period_years === 'number' ? block.period_years : DEFAULT_PERIOD_YEARS,
    discount_rate: typeof block.discount_rate === 'number' ? block.discount_rate : DEFAULT_DISCOUNT_RATE,
  };
}

function withRenovation(document: StudyDocument, change: (settings: RenovationSettings) => RenovationSettings): StudyDocument {
  const next = change(studyRenovation(document));
  return { ...document, workflow: { ...document.workflow, renovation: next as unknown as JsonRecord } };
}

/** The name a package goes by in the study and its results. */
export function packageName(item: StudyPackage | SinglePackage, names: Record<string, string> = {}): string {
  return item.kind === 'standard' ? names[item.package_id] ?? item.package_id : item.name;
}

/** Choose or drop one of EPSM Data's packages. */
export function setStandardPackage(document: StudyDocument, packageId: string, chosen: boolean): StudyDocument {
  return withRenovation(document, settings => {
    const others = settings.packages.filter(item => !(item.kind === 'standard' && item.package_id === packageId));
    return { ...settings, packages: chosen ? [...others, { kind: 'standard', package_id: packageId }] : others };
  });
}

/** Add a package of the student's own (a set of measures, or stages); replaces one of the same name. */
export function addOwnPackage(document: StudyDocument, item: Exclude<StudyPackage, { kind: 'standard' }>): StudyDocument {
  return withRenovation(document, settings => ({ ...settings, packages: [...settings.packages.filter(other => other.kind === 'standard' || other.name !== item.name), item] }));
}

/** Drop a package by its place in the list. */
export function removePackage(document: StudyDocument, index: number): StudyDocument {
  return withRenovation(document, settings => ({ ...settings, packages: settings.packages.filter((_, position) => position !== index) }));
}

export function setPeriod(document: StudyDocument, years: number): StudyDocument {
  return withRenovation(document, settings => ({ ...settings, period_years: Math.round(years) }));
}

export function setDiscountRate(document: StudyDocument, rate: number): StudyDocument {
  return withRenovation(document, settings => ({ ...settings, discount_rate: rate }));
}

/** What stops the study from running, in plain words; empty when it can run. */
export function renovationProblems(document: StudyDocument, names: Record<string, string> = {}): string[] {
  const { packages } = studyRenovation(document);
  const problems: string[] = [];
  if (!packages.length) problems.push('Choose at least one renovation package.');
  if (packages.length > MAX_PACKAGES) problems.push(`Choose at most ${MAX_PACKAGES} packages.`);
  const seen = new Set<string>();
  for (const item of packages) {
    const name = packageName(item, names);
    if (seen.has(name)) problems.push(`Two packages are called "${name}". Give each its own name.`);
    seen.add(name);
    if (item.kind === 'measures' && !item.measures.length) problems.push(`"${name}" has no measures.`);
    if (item.kind === 'staged') {
      if (item.stages.length < 2) problems.push(`"${name}" needs at least two stages.`);
      if (item.stages.some((stage, i) => i > 0 && stage.year <= item.stages[i - 1].year)) problems.push(`The stages of "${name}" must be in later and later years.`);
    }
  }
  return problems;
}
