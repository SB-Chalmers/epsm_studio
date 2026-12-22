// SPDX-License-Identifier: MIT
/**
 * The buildings a study covers, written as epsm_workflows `subjects`. Studio
 * writes each one as a drawn source: its footprint (and any courtyards) in
 * metres, storeys, storey height and roof shape, plus a `model` (building type, construction year, heating and
 * any known ventilation and fabric state). `WorkflowSpec.resolve_inputs()`
 * assembles it with epsm's `ubem_v1` policy, the same route as Database
 * records, so Studio builds no model itself.
 */
import type { Building, Point } from '../domain/types';
import { centre, toLocal } from '../components/spatial';
import { roofError, workflowRoof } from '../domain/buildingShapes';
import type { JsonRecord, StudyDocument } from './document';

export interface BuildingChoice {
  id: string;
  name: string;
  /** Why the building can't be studied yet, in plain words, or null when it can. */
  problem: string | null;
}

const round = (value: number) => Math.round(value * 1000) / 1000;

/** The building types epsm can assemble, as the Buildings page writes them. */
export const MODEL_TYPES = ['single_family', 'multi_family', 'office', 'school'] as const;

/** Heating systems in the words Studio shows, and the carrier family epsm takes. */
export const heatingChoices: { label: string; carrier: string }[] = [
  { label: 'District heating', carrier: 'district_heat' },
  { label: 'Heat pump', carrier: 'heat_pump' },
  { label: 'Electric heating', carrier: 'electric_direct' },
  { label: 'Oil, gas or wood boiler', carrier: 'fuel' },
];

function heatingCarrier(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim().toLowerCase();
  return heatingChoices.find(choice => choice.label.toLowerCase() === text || choice.carrier === text)?.carrier ?? null;
}

/** What epsm needs to know about a building to assemble it, or the fields still missing. */
function modelFor(building: Building): { model: JsonRecord } | { missing: string[] } {
  const type = building.fields.function.value;
  const year = building.fields.year.value;
  const heating = heatingCarrier(building.fields.heating.value);
  const missing = [
    ...(typeof type === 'string' && (MODEL_TYPES as readonly string[]).includes(type) ? [] : ['function (single-family, multi-family, office or school)']),
    ...(typeof year === 'number' && Number.isInteger(year) && year >= 1800 && year <= 2100 ? [] : ['construction year']),
    ...(heating ? [] : ['heating']),
  ];
  if (missing.length) return { missing };
  const model: JsonRecord = { type: type as string, construction_year: year as number, heating: heating as string };
  const ventilation = building.fields.ventilation.value;
  if (typeof ventilation === 'string' && ['S', 'F', 'FT', 'FTX'].includes(ventilation.trim().toUpperCase())) model.ventilation = ventilation.trim().toUpperCase();
  const fabric = building.fields.fabric.value;
  if (fabric === 'standard' || fabric === 'advanced') model.renovation_state = fabric;
  return { model };
}

function listWords(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** The building's storeys and height, when both are filled in. */
export function storeysAndHeight(building: Building): { storeys: number; height: number } | null {
  const storeys = building.fields.storeys.value;
  const height = building.fields.height.value;
  if (typeof storeys !== 'number' || !Number.isInteger(storeys) || storeys < 1) return null;
  if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0) return null;
  return { storeys, height };
}

/** Whether each building can be added to a study, and why not. */
export function buildingChoice(building: Building): BuildingChoice {
  const heights = new Set(building.components.map(component => component.height));
  const described = modelFor(building);
  const problem = !storeysAndHeight(building) ? 'Add its height and number of storeys on the Buildings page first.'
    : heights.size > 1 ? 'Its parts have different heights. Studies can only take buildings of one height for now.'
    : 'missing' in described ? `Add its ${listWords(described.missing)} on the Buildings page first.`
    : roofError(building.roof) ? `Fix its roof on the Buildings page first: ${roofError(building.roof)}`
    : null;
  return { id: building.id, name: building.name, problem };
}

function inMetres(building: Building, ring: Point[]): Point[] {
  const local = building.coordinateSpace === 'geographic'
    ? ring.map(point => toLocal(point, centre(building.footprint)))
    : ring;
  return local.map(([x, y]) => [round(x), round(y)]);
}

/** The footprint ring in metres, north up. Map buildings are measured from their own centre. */
export function footprintInMetres(building: Building): Point[] {
  return inMetres(building, building.footprint);
}

/** The building's courtyards in metres, in the same frame as its footprint. */
export function holesInMetres(building: Building): Point[][] {
  return (building.holes ?? []).map(hole => inMetres(building, hole));
}

/** One `epsm-workflow/1` subject for a building, as a drawn source Workflows resolves. */
export function subjectFor(building: Building): JsonRecord {
  const size = storeysAndHeight(building);
  const described = modelFor(building);
  if (!size || !('model' in described) || buildingChoice(building).problem) throw new Error(`${building.name} can't be added to a study yet.`);
  const roof = workflowRoof(building.roof);
  return {
    id: building.id,
    building: null,
    source: {
      kind: 'drawn',
      footprint: { exterior: footprintInMetres(building), holes: holesInMetres(building) },
      geometry: { storeys: size.storeys, storey_height_m: round(size.height / size.storeys), ...(roof ? { roof } : {}) },
      model: described.model,
    },
  };
}

/** The ids of the buildings a study covers. */
export function studySubjectIds(document: StudyDocument): string[] {
  const subjects = document.workflow.subjects;
  if (!Array.isArray(subjects)) return [];
  return subjects.flatMap(subject => subject && typeof subject === 'object' && !Array.isArray(subject) && typeof subject.id === 'string' ? [subject.id] : []);
}

/** Add a building to a study, or take it out. The study's other buildings stay as they are. */
export function setSubject(document: StudyDocument, building: Building, on: boolean): StudyDocument {
  const current = Array.isArray(document.workflow.subjects) ? document.workflow.subjects : [];
  const others = current.filter(subject => !(subject && typeof subject === 'object' && !Array.isArray(subject) && subject.id === building.id));
  const subjects = on ? [...others, subjectFor(building)] : others;
  const workflow = { ...document.workflow, subjects };
  if (!subjects.length) delete (workflow as JsonRecord).subjects;
  return { ...document, workflow };
}

/**
 * Rewrite the study's buildings from the project's current buildings, so a
 * change on the Buildings page reaches the study. Buildings that were deleted
 * or can't be studied any more are taken out.
 */
export function syncSubjects(document: StudyDocument, buildings: Building[]): StudyDocument {
  const chosen = studySubjectIds(document);
  if (!chosen.length) return document;
  const subjects = chosen.flatMap(id => {
    const building = buildings.find(item => item.id === id && item.included);
    return building && !buildingChoice(building).problem ? [subjectFor(building)] : [];
  });
  if (JSON.stringify(subjects) === JSON.stringify(document.workflow.subjects)) return document;
  const workflow = { ...document.workflow, subjects };
  if (!subjects.length) delete (workflow as JsonRecord).subjects;
  return { ...document, workflow };
}
