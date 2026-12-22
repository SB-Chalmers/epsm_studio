// SPDX-License-Identifier: MIT
/**
 * The Material Database: EPSM Data's catalogue export at the worker's
 * epsm_data pin (`epsm-data-catalogue.json`, written by
 * `scripts/update_data_catalogue.py` with `epsm-catalogue --export`), turned
 * into the records the Database tab lists. Studio keeps EPSM Data's own IDs
 * and values and adds only plain names for its codes.
 */
import type { CatalogueBuildingPart, CatalogueClimateRecord, CatalogueItem, SectionLayer } from '../domain/types';
import { describeBuildingType } from '../domain/catalogueLabels';
import uValueTable from './epsm-data-u-values.json';
import { measureChanges, type ExportPayload } from './renovationSteps';

type Json = Record<string, unknown>;

interface ExportMaterial { kind: 'opaque' | 'window'; name: string; material_family?: string; notes?: string[]; properties: Record<string, number | string>; boverket_id?: string | null; non_product?: boolean; carbon_reference_id?: string | null; carbon_assessment?: { reason?: string } }
interface ExportLayer { name: string; thickness: number; layer_function?: string; is_composite?: boolean; materials: { material_id: string; thickness: number; area_fraction?: number }[] }
interface ExportComponent { name: string; application: string; layers: ({ layer_id: string; position: number } | string)[] }
interface ExportElement { name: string; role: string; components?: string[]; window_material_id?: string; side_convention?: string }
interface ExportArchetypeState { construction_set_id: string; construction_year?: number; roof_topology?: string; envelope_performance?: { infiltration_l_s_m2?: number | null; infiltration_reference_basis?: string } }
interface ExportArchetype { name: string; category?: string; era?: string; states: Record<string, ExportArchetypeState> }
interface ExportPackage { package_id: string; name: string; description?: string; steps: { measure_type: string; candidates: string[] }[] }
interface BoverketRecord {
  Name: string; Version?: string; RefServiceLifeNormal?: string;
  Categories?: { ClassificationType: string; Text: string }[];
  DataItems?: { PropertyCode: string; PropertyUnitCode: string; DataValueItems: { DataModuleCode: string; Value: number }[] }[];
}
interface ExportCandidate { candidate_id: string; name: string; measure_type: string; description?: string; notes?: string[]; service_life_years?: number; performance?: Record<string, number>; payload?: ExportPayload; products?: { description?: string }[]; companions?: string[] }

export interface DataCatalogueExport {
  format: string;
  epsm_data_version: string;
  source_revision: string | null;
  catalogue: {
    materials: Record<string, ExportMaterial>;
    layers: Record<string, ExportLayer>;
    components: Record<string, ExportComponent>;
    elements: Record<string, ExportElement>;
    construction_sets: Record<string, { elements: Record<string, string> }>;
    archetypes: Record<string, ExportArchetype>;
    boverket?: Record<string, BoverketRecord>;
    carbon_references?: Record<string, { name: string; identifier: string; values_withheld?: string }>;
  };
  renovation: {
    candidates: Record<string, ExportCandidate>;
    packages?: Record<string, ExportPackage>;
    packages_basis?: string;
    layers: Record<string, ExportLayer>;
    components: Record<string, ExportComponent>;
    materials: Record<string, Json>;
  };
  /** EPSM Data's reference datasets, by folder and file name, as it ships them. */
  reference?: Record<string, Record<string, ReferenceJson>>;
}

/** Building parts, as EPSM Data names them (`role`, `application`), in words. */
export const BUILDING_PARTS: Record<string, string> = {
  EXT_WALL: 'External wall',
  ROOF: 'Roof',
  TOP_FLOOR: 'Top floor under the attic',
  GROUND_FLOOR: 'Ground floor',
  INTERMEDIATE_FLOOR: 'Floor between storeys',
  INT_WALL_NONLOADBEARING: 'Internal wall',
  BASEMENT_WALL: 'Basement wall',
  BASEMENT_FLOOR: 'Basement floor',
  WINDOW: 'Window',
};

export const MEASURE_TYPES: Record<string, string> = {
  insulate_wall: 'Wall insulation',
  insulate_roof: 'Roof or attic insulation',
  insulate_basement: 'Basement or ground-floor insulation',
  replace_window: 'New windows',
  upgrade_window: 'Window upgrade',
  upgrade_ventilation: 'Ventilation upgrade',
  install_heat_pump: 'Heat pump',
  install_pv: 'Solar panels',
  reduce_dhw: 'Less hot water use',
  seal_envelope: 'Air sealing',
};

export const STATES: Record<string, string> = { existing: 'as built', standard: 'standard renovation', advanced: 'advanced renovation', default: 'as built' };

const CATEGORIES: Record<string, string> = { multi_family: 'Multi-family building', single_family: 'Single-family house', office: 'Office building', school: 'School' };

const ROOFS: Record<string, string> = { cold_attic: 'cold attic', compact: 'compact roof' };

/** Boverket's life-cycle modules, in words. */
const MODULES: Record<string, string> = {
  'A1-A3 Typical': 'Production (A1–A3), typical',
  'A1-A3 Conservative': 'Production (A1–A3), conservative',
  A4: 'Transport to the site (A4)',
  'A5.1': 'Waste on the site (A5.1)',
};

/** Nominal U-values EPSM Data computes, by building type, state and part (scripts/update_data_catalogue.py). */
const U_VALUES = (uValueTable as { archetypes: Record<string, Record<string, Record<string, number>>> }).archetypes;

const sentence = (text: string) => text ? text.charAt(0).toUpperCase() + text.slice(1).replace(/_/g, ' ') : text;

/** The release a record comes from, as the Database tab shows it. */
export function dataRelease(data: DataCatalogueExport): string {
  return `EPSM Data ${data.epsm_data_version}`;
}

function materials(data: DataCatalogueExport): CatalogueItem[] {
  const functions = new Map<string, string>();
  for (const layer of Object.values(data.catalogue.layers)) {
    if (!layer.layer_function) continue;
    for (const part of layer.materials) if (!functions.has(part.material_id)) functions.set(part.material_id, layer.layer_function);
  }
  return Object.entries(data.catalogue.materials).map(([id, material]) => {
    const category = material.kind === 'window' ? 'Window' : sentence(functions.get(id) ?? material.material_family ?? 'other');
    const properties = Object.fromEntries(Object.entries(material.properties).filter(([key]) => !['roughness'].includes(key)));
    return { id, name: material.name, kind: 'material', category, description: material.notes?.[0] ?? '', source: dataRelease(data), version: data.epsm_data_version, properties, climate: climateOf(material, data) };
  });
}

/** A material's Boverket climate record, or why EPSM Data has none. */
function climateOf(material: ExportMaterial, data: DataCatalogueExport): CatalogueClimateRecord | { missing: string } {
  const record = material.boverket_id ? data.catalogue.boverket?.[material.boverket_id] : undefined;
  if (record && material.boverket_id) {
    const values = (record.DataItems ?? []).filter(item => item.PropertyCode.startsWith('GWP')).flatMap(item =>
      item.DataValueItems.map(value => ({ label: MODULES[value.DataModuleCode] ?? value.DataModuleCode, value: value.Value, unit: item.PropertyUnitCode.replace('kg CO2 eq.', 'kg CO₂e') })));
    return {
      id: material.boverket_id, name: record.Name, values, version: record.Version, serviceLife: record.RefServiceLifeNormal || undefined,
      category: record.Categories?.find(category => category.ClassificationType === 'Boverket')?.Text,
    };
  }
  const reference = material.carbon_reference_id ? data.catalogue.carbon_references?.[material.carbon_reference_id] : undefined;
  if (reference) return { missing: `Its climate data comes from the EPD ${reference.identifier} (${reference.name}). ${reference.values_withheld ?? ''}`.trim() };
  if (material.non_product) return { missing: 'This is not a product (for example an air gap), so it has no climate record.' };
  return { missing: material.carbon_assessment?.reason ?? 'EPSM Data has no climate record for this material yet.' };
}

function layersOf(components: string[], data: DataCatalogueExport): SectionLayer[] {
  const allComponents = { ...data.catalogue.components, ...data.renovation.components };
  const allLayers = { ...data.catalogue.layers, ...data.renovation.layers };
  const allMaterials: Record<string, { name?: unknown }> = { ...data.renovation.materials, ...data.catalogue.materials };
  const layerOf = (layer: ExportLayer): SectionLayer => ({
    name: layer.name, thickness: layer.thickness,
    materials: layer.materials.map(part => ({
      id: part.material_id, name: String(allMaterials[part.material_id]?.name ?? layer.name),
      fraction: part.area_fraction ?? 1 / layer.materials.length,
    })),
  });
  return components.flatMap(id => {
    const component = allComponents[id];
    if (!component) return [];
    const ids = [...component.layers]
      .sort((a, b) => (typeof a === 'string' || typeof b === 'string' ? 0 : a.position - b.position))
      .map(layer => (typeof layer === 'string' ? layer : layer.layer_id));
    return ids.flatMap(layerId => allLayers[layerId] ? [layerOf(allLayers[layerId])] : []);
  });
}

function constructions(data: DataCatalogueExport): CatalogueItem[] {
  const usedIn = new Map<string, { archetype: string; state: string; label: string }[]>();
  for (const [code, archetype] of Object.entries(data.catalogue.archetypes)) {
    for (const [state, info] of Object.entries(archetype.states)) {
      const set = data.catalogue.construction_sets[info.construction_set_id];
      for (const element of Object.values(set?.elements ?? {})) {
        const label = `${describeBuildingType(code) ?? archetype.name}, ${STATES[state] ?? state}`;
        usedIn.set(element, [...(usedIn.get(element) ?? []), { archetype: code, state, label }]);
      }
    }
  }
  return Object.entries(data.catalogue.elements).flatMap(([id, element]) => {
    if (element.role === 'WINDOW') return [];
    const bases = usedIn.get(id) ?? [];
    const where = bases.map(base => base.label);
    const description = where.length ? `Used in: ${where.slice(0, 3).join('; ')}${where.length > 3 ? ` and ${where.length - 3} more` : ''}.` : '';
    const layers = layersOf(element.components ?? [], data);
    const part = BUILDING_PARTS[element.role] ?? sentence(element.role.toLowerCase());
    // Some elements only carry their role as a name ("Ext Wall"); name those by where they are used.
    const generic = element.name.trim().toLowerCase().replace(/\s+/g, '_') === element.role.toLowerCase();
    const name = !generic ? element.name : where.length ? `${part}, ${where[0].charAt(0).toLowerCase()}${where[0].slice(1)}${where.length > 1 ? ` and ${where.length - 1} more` : ''}` : `${part} ${id.slice(-6)}`;
    return [{ id, name, kind: 'construction' as const, category: part, description, source: dataRelease(data), version: data.epsm_data_version, properties: { thicknessMm: Math.round(layers.reduce((sum, layer) => sum + layer.thickness, 0) * 1000) }, layers, sideConvention: element.side_convention, role: element.role, usedIn: bases }];
  });
}

function changesOf(candidate: ExportCandidate | undefined, data: DataCatalogueExport) {
  return candidate ? measureChanges(candidate, ids => layersOf(ids, data)) : [];
}

function renovations(data: DataCatalogueExport): CatalogueItem[] {
  const all = data.renovation.candidates;
  return Object.values(all).map(candidate => {
    const properties: Record<string, number> = {};
    const performance = candidate.performance ?? {};
    if (typeof performance.nominal_added_insulation_m === 'number') properties.insulationMm = Math.round(performance.nominal_added_insulation_m * 1000);
    for (const [key, value] of Object.entries(performance)) if (key !== 'nominal_added_insulation_m') properties[key] = value;
    if (typeof candidate.service_life_years === 'number') properties.serviceLifeYears = candidate.service_life_years;
    return {
      id: candidate.candidate_id, name: candidate.name, kind: 'renovation' as const, category: MEASURE_TYPES[candidate.measure_type] ?? sentence(candidate.measure_type),
      description: candidate.description || candidate.notes?.[0] || '', source: dataRelease(data), version: data.epsm_data_version, properties,
      measureType: candidate.measure_type,
      changes: changesOf(candidate, data),
      companions: (candidate.companions ?? []).flatMap(id => all[id] ? [{ id, name: all[id].name, changes: changesOf(all[id], data) }] : []),
    };
  });
}

function packages(data: DataCatalogueExport): CatalogueItem[] {
  const candidates = data.renovation.candidates;
  return Object.values(data.renovation.packages ?? {}).map(pack => ({
    id: pack.package_id, name: pack.name, kind: 'package' as const,
    category: pack.steps.length === 1 ? 'Single measure' : `${pack.steps.length} measures`,
    description: pack.description ?? '', source: dataRelease(data), version: data.epsm_data_version, properties: {},
    steps: pack.steps.map(step => ({
      label: MEASURE_TYPES[step.measure_type] ?? sentence(step.measure_type),
      measureType: step.measure_type,
      measures: step.candidates.map(id => ({ id, name: candidates[id]?.name ?? id, changes: changesOf(candidates[id], data) })),
    })),
    basis: data.renovation.packages_basis,
    companions: [...new Set(pack.steps.flatMap(step => step.candidates.flatMap(id => candidates[id]?.companions ?? [])))]
      .flatMap(id => candidates[id] ? [{ id, name: candidates[id].name, changes: changesOf(candidates[id], data) }] : []),
  }));
}

/** Building types by state; `names` are the constructions' names as the Constructions tab shows them. */
function buildingTypes(data: DataCatalogueExport, names: Map<string, string>): CatalogueItem[] {
  const elements = data.catalogue.elements;
  return Object.entries(data.catalogue.archetypes).flatMap(([code, archetype]) => Object.entries(archetype.states).map(([state, info]) => {
    const set = data.catalogue.construction_sets[info.construction_set_id];
    const uValues = U_VALUES[code]?.[state] ?? {};
    const parts: CatalogueBuildingPart[] = Object.entries(set?.elements ?? {})
      .sort(([a], [b]) => Object.keys(BUILDING_PARTS).indexOf(a) - Object.keys(BUILDING_PARTS).indexOf(b))
      .map(([role, elementId]) => {
        const element = elements[elementId];
        const window = element?.window_material_id ? data.catalogue.materials[element.window_material_id] : undefined;
        return {
          role, label: BUILDING_PARTS[role] ?? sentence(role.toLowerCase()),
          construction: window?.name ?? names.get(elementId) ?? element?.name ?? elementId,
          recordId: element?.window_material_id ?? elementId, recordKind: window ? 'material' as const : 'construction' as const,
          uValue: uValues[role],
          ...(window || !element ? {} : { layers: layersOf(element.components ?? [], data), sideConvention: element.side_convention }),
        };
      });
    const type = describeBuildingType(code) ?? archetype.name;
    const properties: Record<string, number | string> = {};
    if (info.construction_year) properties.constructionYear = String(info.construction_year);
    if (typeof info.envelope_performance?.infiltration_l_s_m2 === 'number') properties.infiltration_l_s_m2 = info.envelope_performance.infiltration_l_s_m2;
    const roof = info.roof_topology ? ROOFS[info.roof_topology] ?? sentence(info.roof_topology) : '';
    return {
      id: `${code}:${state}`, name: `${type}, ${STATES[state] ?? state}`, kind: 'building-type' as const,
      category: CATEGORIES[archetype.category ?? ''] ?? sentence(archetype.category ?? 'other'),
      description: [info.construction_year ? `Built around ${info.construction_year}` : '', roof ? `${roof}` : ''].filter(Boolean).join(' · '),
      source: dataRelease(data), version: data.epsm_data_version, properties, parts,
    };
  }));
}

export type ReferenceJson = null | boolean | number | string | ReferenceJson[] | { [key: string]: ReferenceJson };
/** One reference dataset as EPSM Data ships it. */
export type ReferenceDatasetJson = { [key: string]: ReferenceJson };

/** Each dataset's place and plain name; anything the export adds later is listed under its file name. */
const DATASETS: Record<string, { name: string; category: string }> = {
  'profiles/sveby_residential_v2': { name: 'Sveby operating profile, homes (version 2)', category: 'Operating profiles' },
  'profiles/sveby_office_v1': { name: 'Sveby operating profile, offices', category: 'Operating profiles' },
  'profiles/sveby_school_v1': { name: 'Sveby operating profile, schools', category: 'Operating profiles' },
  'profiles/generic_other': { name: 'Operating profile for other buildings', category: 'Operating profiles' },
  'profiles/dhw_epc_normal_use_v1': { name: 'Hot water for normal use (energy declarations)', category: 'Operating profiles' },
  'profiles/measured_use_v1': { name: 'Operation as measured in the building stock', category: 'Operating profiles' },
  'profiles/epc_comparison_v1': { name: 'Comparing with energy declarations', category: 'Operating profiles' },
  'profiles/ventilation_templates': { name: 'Ventilation systems by era', category: 'Ventilation and heating' },
  'profiles/heating_delivery_v1': { name: 'Heating systems and their seasonal performance', category: 'Ventilation and heating' },
  'renovation/existing_equipment': { name: 'Heat generators already in buildings', category: 'Ventilation and heating' },
  'profiles/facade_assumptions': { name: 'Window share of each facade', category: 'Building assumptions' },
  'renovation/cost_model': { name: 'Renovation cost model', category: 'Costs' },
  'lifecycle/cost_indices': { name: 'Building cost index (SCB)', category: 'Costs' },
  'lifecycle/service_lives': { name: 'Service lives of building parts', category: 'Service lives and end of life' },
  'lifecycle/end_of_life': { name: 'End-of-life climate factors (C1–C4)', category: 'Service lives and end of life' },
  'lifecycle/carrier_scenarios': { name: 'Energy carriers: climate factors and prices by year', category: 'Energy carriers' },
  'profiles/energy_class_bfs_2026_10': { name: 'Energy classes A to G (BFS 2026:10)', category: 'Energy class rules' },
  'profiles/fgeo_bfs_2026_9': { name: 'Geographical factor Fgeo by municipality (BFS 2026:9)', category: 'Energy class rules' },
};

const isRecord = (value: ReferenceJson | undefined): value is ReferenceDatasetJson => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The reference datasets as Material Database records, one per dataset. */
export function referenceItems(data: DataCatalogueExport): CatalogueItem[] {
  const reference = data.reference ?? {};
  const order = Object.keys(DATASETS);
  const rank = (item: CatalogueItem) => { const at = order.indexOf(item.id.replace(/^reference:/, '')); return at < 0 ? order.length : at; };
  return Object.entries(reference).flatMap(([folder, files]) => Object.entries(files).map(([file, value]) => {
    const key = `${folder}/${file}`;
    const dataset = isRecord(value) ? value : {};
    const known = DATASETS[key];
    const text = [dataset.basis, dataset.purpose, dataset.standard_name].find(item => typeof item === 'string' && item.length > 20) as string | undefined;
    return {
      id: `reference:${key}`, name: known?.name ?? file.charAt(0).toUpperCase() + file.slice(1).replace(/_/g, ' '), kind: 'reference' as const,
      category: known?.category ?? 'Other', description: text && text.length > 180 ? `${text.slice(0, 177).trimEnd()}…` : text ?? '', source: dataRelease(data), version: data.epsm_data_version, properties: {},
    };
  })).sort((a, b) => rank(a) - rank(b));
}

/** The dataset behind a reference record. */
export function referenceDataset(data: DataCatalogueExport, id: string): ReferenceDatasetJson | null {
  const [folder, file] = id.replace(/^reference:/, '').split('/');
  const reference = data.reference ?? {};
  const value = reference[folder]?.[file];
  return isRecord(value) ? value : null;
}

/** Every record of the export, as the Database tab lists them. */
export function catalogueItems(data: DataCatalogueExport): CatalogueItem[] {
  const built = constructions(data);
  const names = new Map(built.map(item => [item.id, item.name]));
  return [...materials(data), ...built, ...renovations(data), ...packages(data), ...buildingTypes(data, names), ...referenceItems(data)];
}

let loaded: Promise<{ data: DataCatalogueExport; items: CatalogueItem[] }> | null = null;

/** Load the export once, in its own chunk, and turn it into records. */
export function loadDataCatalogue(): Promise<{ data: DataCatalogueExport; items: CatalogueItem[] }> {
  loaded ??= import('./epsm-data-catalogue.json').then(module => {
    const data = (module.default ?? module) as unknown as DataCatalogueExport;
    return { data, items: catalogueItems(data) };
  });
  return loaded;
}

/**
 * The as-built constructions EPSM Data gives a building type, by building
 * part, for filling in a building's typical values. Empty for a type EPSM Data
 * doesn't have.
 */
export function typicalConstructions(data: DataCatalogueExport, archetype: string): Partial<Record<'wall' | 'roof' | 'floor' | 'windows', string>> {
  const state = data.catalogue.archetypes[archetype]?.states.existing;
  const set = state ? data.catalogue.construction_sets[state.construction_set_id] : undefined;
  if (!set) return {};
  const name = (...roles: string[]) => roles.map(role => data.catalogue.elements[set.elements[role]]?.name).find(Boolean);
  const found = { wall: name('EXT_WALL'), roof: name('ROOF', 'TOP_FLOOR'), floor: name('GROUND_FLOOR', 'BASEMENT_FLOOR'), windows: name('WINDOW') };
  return Object.fromEntries(Object.entries(found).filter(([, value]) => value)) as Partial<Record<'wall' | 'roof' | 'floor' | 'windows', string>>;
}
