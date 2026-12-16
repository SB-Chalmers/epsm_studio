// SPDX-License-Identifier: MIT
// Explicit demo fixtures. Scientific libraries and live services are not called here.
import type { Account, ArchetypeBuildingSpecs, Building, CatalogueItem, EvidenceValue, Point, Project, Settings, Weather } from '../domain/types';
import boverket from './boverket-snapshot.json';
import { catalogueCarbonPreview } from './catalogueCarbon';

export const accounts: Account[] = [
  { id: 'demo-alex', name: 'Alex Lind', initials: 'AL', email: 'alex.lind@chalmers.se' },
  { id: 'demo-sam', name: 'Sam Berg', initials: 'SB', email: 'sam.berg@chalmers.se' },
];
export const defaultSettings: Settings = { density: 'comfortable', reducedMotion: false };
export const weather: Weather[] = [
  { id: 'tmy-gothenburg', name: 'Gothenburg · typical year', kind: 'tmy', year: 2023, station: 'Gothenburg–Landvetter', distanceKm: 21.5, source: 'Illustrative OneBuilding TMYx file', description: 'Demo station selection. Nearest-station discovery is a planned provider.', multiplier: 1 },
  { id: 'amy-2023', name: 'Gothenburg · AMY 2023', kind: 'amy', year: 2023, station: 'Göteborg A', distanceKm: 2.7, source: 'smhi2epw AMY · simulated response', description: 'Completed actual year; demo recovery and station receipt.', multiplier: 1.08 },
  { id: 'amy-2022', name: 'Gothenburg · AMY 2022', kind: 'amy', year: 2022, station: 'Göteborg A', distanceKm: 2.7, source: 'smhi2epw AMY · simulated response', description: 'Second completed year for climate sensitivity.', multiplier: .94 },
  { id: 'future-2050', name: 'Gothenburg · future 2050', kind: 'future', year: 2050, station: 'Gothenburg reference', distanceKm: 21.5, source: 'Planned future-weather provider · synthetic fixture', description: 'Illustrative future climate. pyfwg integration is not available in smhi2epw.', multiplier: .78 },
];
// Illustrative records follow Data's material → layer → component → element → construction-set → archetype composition.
// Glazing library definitions and whole-window performance remain separate.
const definition = (id: string, name: string, kind: CatalogueItem['kind'], category: string, properties: CatalogueItem['properties'], detail: Partial<CatalogueItem> = {}): CatalogueItem => ({ id, name, kind, category, properties, description: '', source: 'Studio demo · epsm_data hierarchy', version: 'demo-1', ...detail });
const layer = (id: string, name: string, thickness: number, category: string, materialSlots: NonNullable<CatalogueItem['materialSlots']>) => definition(id, name, 'layer', category, { 'Thickness (mm)': thickness * 1000, Composition: materialSlots.length > 1 ? 'Composite' : 'Homogeneous' }, { materialSlots });
const component = (id: string, name: string, application: string, shearingLayer: string, ids: string[]) => definition(id, name, 'component', application, { Application: application === 'Roof' ? 'TOP_FLOOR' : application === 'External wall' ? 'EXT_WALL' : application === 'Ground floor' ? 'GROUND_FLOOR' : application, 'Shearing layer': shearingLayer }, { references: ids.map((id, position) => ({ id, position })) });
const windowDataRevision = 'bc8449402b9e0dbe0ea85ff76c954cf36d209f86';
const windowDataVersion = `epsm_data 0.6.0 @ ${windowDataRevision}`;
const windowDataSource = (materialId: string, honeybeeId: string) => `Pinned epsm_data: src/epsm_data/datasets/layered/materials.json#materials/${materialId}; honeybee.json#materials/${honeybeeId}`;
// Explicit Studio demonstration assumptions, not a Data standard or installed-building evidence.
const illustrativeArchetypeSpecs: ArchetypeBuildingSpecs = {
  operating_profile: {
    profile_id: 'studio.illustrative.residential.v1',
    values: { building_assumptions: { use: {
      occupancy_category: 'residential', heating_setpoint: { values: Array(24).fill(21), source: 'Studio illustrative constant thermostat' },
      cooling_setpoint: { values: Array(24).fill(30), source: 'Studio illustrative inactive-cooling setpoint' }, cooling_enabled: false,
      occupancy_fraction: { values: Array.from({ length: 24 }, (_, hour) => hour >= 17 || hour < 7 ? 1 : 0) },
      equipment_fraction: { values: Array(24).fill(1) }, lighting_fraction: { values: Array(24).fill(1) }, dhw_fraction: { values: Array(24).fill(1) },
      occupant_density_per_m2: .017, occupant_activity_w: 80, equipment_gain_w_m2: 1.68, equipment_heat_fraction: 1, lighting_gain_w_m2: 0, dhw_kwh_m2_year: 21,
    } } },
    source_references: ['studio:illustrative-building-specs:v1'],
    notes: ['Custom illustrative operating inputs, not an automatically selected Sveby profile. This definition is not applied to project buildings or simulation by the frontend.'],
  },
  hvac_template: {
    template_id: 'studio.illustrative.ftx-district-heat.v1',
    values: {
      airflow: { topology: 'FTX', mechanical_vent_l_s_m2: .35, sensible_recovery_effectiveness: .7, latent_recovery_effectiveness: 0 },
      delivery: { heating: { carrier: 'district_heat', efficiency: 1, specific_fan_power_w_per_l_s: 1.5, source: 'Studio illustrative district-heat delivery assumption' } },
      renewables: { pv_systems: [] },
      equipment: [{ identifier: 'ventilation', product_id: 'studio.illustrative.ftx', count: 1, description: 'Illustrative FTX equipment; environmental factors unresolved', factor_refs: {} }],
    },
    source_references: ['epsm_data:reference_hvac_template:illustrative-reference', 'studio:illustrative-building-specs:v1'],
    notes: ['Illustrative installed-system scenario only. Supply actual system evidence, reference areas and environmental factors before a real assessment. Envelope leakage is declared only in envelope_performance; no duplicate HVAC leakage rate is inferred.'],
  },
  envelope_performance: {
    infiltration_ach: .2, infiltration_l_s_m2: null, infiltration_reference_basis: 'conditioned_volume', thermal_bridge_uplift_fraction: 0,
    source_references: ['studio:illustrative-building-specs:v1'],
    notes: ['Explicit assumed model-volume ACH and zero uplift for the demonstration. No TABULA-volume conversion or measured airtightness is inferred.'],
  },
};
const physicalDefinitions: CatalogueItem[] = [
  layer('layer-render-20', 'Render · 20 mm', .02, 'Finish', [{ materialId: 'mat-render', areaFraction: 1, thickness: .02 }]),
  layer('layer-wool-80', 'Mineral wool · 80 mm', .08, 'Insulation', [{ materialId: 'mat-mineral-wool', areaFraction: 1, thickness: .08 }]),
  layer('layer-wool-140', 'Mineral wool · 140 mm', .14, 'Insulation', [{ materialId: 'mat-mineral-wool', areaFraction: 1, thickness: .14 }]),
  layer('layer-wool-70', 'Mineral wool · 70 mm', .07, 'Insulation', [{ materialId: 'mat-mineral-wool', areaFraction: 1, thickness: .07 }]),
  layer('layer-concrete-180', 'Concrete · 180 mm', .18, 'Structure', [{ materialId: 'mat-concrete', areaFraction: 1, thickness: .18 }]),
  layer('layer-framed-wool-140', 'Timber + mineral wool · 140 mm', .14, 'Composite', [{ materialId: 'mat-timber', areaFraction: .15, thickness: .14 }, { materialId: 'mat-mineral-wool', areaFraction: .85, thickness: .14 }]),
  component('component-wall-skin', 'External wall · skin', 'External wall', 'Skin', ['layer-render-20', 'layer-wool-80']),
  component('component-wall-structure', 'External wall · structure', 'External wall', 'Structure', ['layer-concrete-180']),
  component('component-roof-skin', 'Roof · skin', 'Roof', 'Skin', ['layer-wool-140']),
  component('component-roof-structure', 'Roof · structure', 'Roof', 'Structure', ['layer-concrete-180']),
  component('component-floor-structure', 'Ground floor · structure', 'Ground floor', 'Structure', ['layer-concrete-180']),
  component('component-floor-skin', 'Ground floor · skin', 'Ground floor', 'Skin', ['layer-wool-70']),
  definition('glazing-clear-reference', 'Clear glazing · reference library material', 'glazing', 'Glazing', { conductivity: 1, solarTransmittance: .78, solarReflectanceFront: .08, solarReflectanceBack: .08, emissivity: .84, dirtCorrection: 1, solarDiffusing: 'No' }, { description: 'Illustrative WindowMaterial optical definition. No pane thickness, mass, SHGC or whole-window performance is inferred. Standalone authoring only; no pane assembly evaluator.', source: 'Studio illustrative values · epsm_data WindowMaterial contract' }),
  definition('window-mf-se02-existing', 'MF SE.02 · whole window', 'window', 'Window', { uValue: 2.2, shgc: .70, vt: .75, 'Data material ID': 'window_lod2_mf_se02_existing_v1_4', 'Honeybee ID': 'EPSM_window_lod2_mf_se02_existing_v1_4', 'Uw evidence': 'User-adopted provisional diagnostic assumption', 'Optics evidence': 'Accepted clear-double-like proxy assumptions, independent of Uw', 'Boverket family proxy': '6000000104' }, { description: 'Pinned Data MF SE.02 v1.4 provisional whole-window Uw, not a measured historic product or independently verified stock parameter. SHGC/VT are clear-double-like optical assumptions. Data’s modern wood-window carbon family is a proxy; Studio imports no pane stack, mass or area carbon factor. Offline catalogue preview; native backend handoff is not implemented.', source: windowDataSource('window_lod2_mf_se02_existing_v1_4', 'EPSM_window_lod2_mf_se02_existing_v1_4'), version: windowDataVersion }),
  definition('window-mf-se02-standard', 'MF SE.02 · Standard whole window', 'window', 'Window', { uValue: 1.22, shgc: .50, vt: .65, 'Data material ID': 'window_lod2_mf_se02_standard', 'Honeybee ID': 'EPSM_window_lod2_mf_se02_standard', 'Uw evidence': 'Declared reference performance recorded in Data; not independently verified in Studio', 'Optics evidence': 'Accepted low-e template assumptions, independent of Uw', 'Boverket family proxy': '6000000104' }, { description: 'Current loaded Data Standard whole-window reference. Uw is the selected reference performance recorded in Data; SHGC/VT are representative low-e optical assumptions, not measured or inferred from Uw. The generic Boverket family does not establish product identity. Studio imports no pane assembly or area carbon factor; this pinned offline preview does not call a native backend.', source: windowDataSource('window_lod2_mf_se02_standard', 'EPSM_window_lod2_mf_se02_standard'), version: windowDataVersion }),
  definition('window-mf-se02-advanced', 'MF SE.02 · Advanced whole window', 'window', 'Window', { uValue: .85, shgc: .45, vt: .60, 'Data material ID': 'window_lod2_mf_se02_advanced', 'Honeybee ID': 'EPSM_window_lod2_mf_se02_advanced', 'Uw evidence': 'Declared reference performance recorded in Data; not independently verified in Studio', 'Optics evidence': 'Accepted low-e template assumptions, independent of Uw', 'Boverket family proxy': '6000000106' }, { description: 'Current loaded Data Advanced whole-window reference. Uw is the selected reference performance recorded in Data; SHGC/VT are representative low-e optical assumptions. The wood/aluminium carbon family is a proxy, not proof of an exact pane product or window mass. No area carbon factor or pane assembly is imported. Pinned offline preview; native backend handoff is not implemented.', source: windowDataSource('window_lod2_mf_se02_advanced', 'EPSM_window_lod2_mf_se02_advanced'), version: windowDataVersion }),
  definition('construction-set-mf-se02-existing', 'MF SE.02 · reference construction set', 'construction-set', 'Construction set', { Coverage: 'Three opaque envelope roles and window · incomplete illustrative set' }, { description: 'Role assignments follow epsm_data ConstructionSet. Building geometry determines which roles occur; no combined per-area carbon total is inferred.', references: [{ id: 'wall-mf-1970', position: 0, role: 'EXT_WALL' }, { id: 'roof-mf-1970', position: 1, role: 'TOP_FLOOR' }, { id: 'floor-mf-1970', position: 2, role: 'GROUND_FLOOR' }, { id: 'window-mf-se02-existing', position: 3, role: 'WINDOW' }] }),
  definition('archetype-mf-se02-existing', 'MF SE.02 · existing', 'archetype', 'Multi-family', { Category: 'multi_family', Era: 'SE.02', State: 'Existing', 'Construction year (illustrative)': 1965, Coverage: 'Three envelope roles · illustrative subset', 'Window definition': 'Pinned Data provisional MF SE.02 whole-window reference', 'Window U-value (W/m²K)': 2.2, 'Window SHGC': .70, 'Window VT': .75 }, { buildingSpecs: illustrativeArchetypeSpecs, description: 'Construction-set reference is authoritative. Direct element references are legacy inspection links. Optional building specifications are explicit Studio demonstration assumptions, not automatically applied to project buildings or simulations.', references: [{ id: 'construction-set-mf-se02-existing', position: 0, role: 'Construction set' }, { id: 'wall-mf-1970', position: 1, role: 'External wall' }, { id: 'roof-mf-1970', position: 2, role: 'Roof' }, { id: 'floor-mf-1970', position: 3, role: 'Ground floor' }] }),
];
const catalogueDefinitions: CatalogueItem[] = [
  ...physicalDefinitions,
  { id: 'mat-render', name: 'Render', kind: 'material', category: 'Finish', description: '', source: 'Studio demo', version: 'demo-1', properties: { conductivity: .8, density: 1800, specificHeat: 840 } },
  { id: 'mat-mineral-wool', name: 'Mineral wool', kind: 'material', category: 'Insulation', description: 'Illustrative insulation definition; confirm product carbon evidence before assessment.', source: 'epsm_data authoring model · demo values', version: 'demo-1', properties: { conductivity: .037, density: 35, specificHeat: 840 } },
  { id: 'mat-concrete', name: 'Concrete', kind: 'material', category: 'Structure', description: 'Heavy structural material example.', source: 'epsm_data authoring model · demo values', version: 'demo-1', properties: { conductivity: 1.7, density: 2300, specificHeat: 880 } },
  { id: 'mat-timber', name: 'Timber', kind: 'material', category: 'Structure', description: 'Generic timber; product and biogenic boundaries require review.', source: 'epsm_data authoring model · demo values', version: 'demo-1', properties: { conductivity: .13, density: 500, specificHeat: 1600 } },
  { id: 'wall-mf-1970', name: 'MF SE.02 · external wall', kind: 'element', category: 'External wall', description: 'Representative original-era assembly; selection is an assumption about the actual building.', source: 'epsm_data MF SE.02 · illustrative preview', version: 'demo-1', properties: { Application: 'EXT_WALL', uValue: .45 }, references: [{ id: 'component-wall-skin', position: 0 }, { id: 'component-wall-structure', position: 1 }], layers: [{ name: 'Render', thickness: .020 }, { name: 'Mineral wool', thickness: .080 }, { name: 'Concrete', thickness: .180 }] },
  { id: 'roof-mf-1970', name: 'MF SE.02 · top floor', kind: 'element', category: 'Roof', description: 'Representative top-floor construction.', source: 'epsm_data · illustrative preview', version: 'demo-1', properties: { Application: 'TOP_FLOOR', uValue: .3 }, references: [{ id: 'component-roof-skin', position: 0 }, { id: 'component-roof-structure', position: 1 }], layers: [{ name: 'Mineral wool', thickness: .140 }, { name: 'Concrete', thickness: .180 }] },
  { id: 'floor-mf-1970', name: 'MF SE.02 · ground floor', kind: 'element', category: 'Ground floor', description: 'Ground performance and soil boundaries remain distinct.', source: 'epsm_data · illustrative preview', version: 'demo-1', properties: { Application: 'GROUND_FLOOR', uValue: .4 }, references: [{ id: 'component-floor-structure', position: 0 }, { id: 'component-floor-skin', position: 1 }], layers: [{ name: 'Concrete', thickness: .180 }, { name: 'Insulation', thickness: .070 }] },
  { id: 'measure-envelope', name: 'Insulate envelope', kind: 'renovation', category: 'Envelope', description: 'Illustrative executable package definition, not a curated production catalogue.', source: 'Studio demo catalogue · epsm_data measure contract', version: 'demo-1', properties: { insulationMm: 150, conductivity: .037 }, multiplier: .68, embodiedPerM2: 52 },
  { id: 'measure-windows', name: 'Replace windows', kind: 'renovation', category: 'Windows', description: 'Whole-window replacement; airtightness is an independent assumption.', source: 'Studio demo catalogue · epsm_data measure contract', version: 'demo-1', properties: { uValue: 1.1, shgc: .55 }, multiplier: .84, embodiedPerM2: 24 },
  { id: 'measure-ftx', name: 'Install FTX', kind: 'renovation', category: 'Systems', description: 'Illustrative heat-recovery system; installed system performance needs evidence.', source: 'Studio demo catalogue · explicit HVAC assumption', version: 'demo-1', properties: { recovery: .75 }, multiplier: .79, embodiedPerM2: 16 },
  { id: 'measure-unknown', name: 'Experimental façade', kind: 'renovation', category: 'Envelope', description: 'Energy response can be previewed; embodied carbon is unknown.', source: 'Unsourced demo measure · incomplete environmental factors', version: 'demo-1', properties: { insulationMm: 200 }, multiplier: .6, incompleteCarbon: true, incompatibleWith: ['measure-envelope'] },
];
const linkedCatalogue = catalogueDefinitions.map(raw => {
  const item: CatalogueItem = { ...raw, isBuiltin: true, revision: 1, status: 'builtin', properties: raw.kind === 'material' ? { roughness: 'MediumRough', thermalAbsorptance: .9, solarAbsorptance: .7, visibleAbsorptance: .7, ...raw.properties } : raw.properties };
  const resource = boverket.resources[item.id as keyof typeof boverket.resources];
  return resource ? { ...item, carbonReference: { ...resource, sourceUrl: boverket.sourceUrl, dataRevision: boverket.dataRevision } } : item;
});
export const catalogue: CatalogueItem[] = linkedCatalogue.map(item => ({ ...item, carbonPreview: catalogueCarbonPreview(item, linkedCatalogue) }));

const evidence = (value: string | number | null, origin: EvidenceValue['origin'] = 'catalogue', source = 'Illustrative catalogue assumption'): EvidenceValue => ({ value, origin, source });
const rectangle = (x: number, y: number, w = .00048, h = .00027): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
export function demoBuilding(index: number): Building {
  const footprint = rectangle(11.96495 + (index % 3) * .001, 57.69735 + Math.floor(index / 3) * .00055);
  const year = [1968, 1972, 1954, 1981, 1990, 2002, 2010, 2023, 1964, 1975, 1988, 1959][index];
  const category = index === 4 ? 'office' : index === 5 ? 'school' : index === 10 ? 'generic' : 'multi_family';
  const era = year <= 1960 ? '01' : year <= 1975 ? '02' : year <= 1985 ? '03' : year <= 1995 ? '04' : year <= 2005 ? '05' : year <= 2021 ? '06' : '07';
  const building: Building = { id: `gbg-${index + 1}`, name: ['Landala 01', 'Landala 02', 'Vasastaden 03', 'Chalmers 04', 'Campus office', 'Campus school', 'Landala 07', 'New courtyard', 'Split-height block', 'Landala 10', 'Mixed-use hall', 'Landala 12'][index], footprint, coordinateSpace: 'geographic', included: true,
    fields: { year: evidence(year, 'source', 'epsm_db register fixture'), function: evidence(category, 'source', 'epsm_db purpose fixture'), height: evidence(index === 4 ? 15 : 12, 'source', 'epsm_db component-height fixture'), storeys: evidence(index === 4 ? 5 : 4, 'source', 'Reported or explicit demo geometry'), area: evidence(680 + index * 105, 'source', 'Illustrative heated-area evidence'), archetype: evidence(`${category === 'multi_family' ? 'mf' : category}_se${era}`), fabric: evidence(year >= 2022 ? 'single configuration' : 'existing'), wall: evidence('MF SE.02 external wall'), roof: evidence('MF SE.02 top floor'), floor: evidence('MF SE.02 ground floor'), windows: evidence('Original double glazing'), heating: evidence('District heating', 'override', 'Explicit demo system choice'), ventilation: evidence('F', 'override', 'Explicit demo system choice'), operation: evidence(category === 'school' ? 'Sveby school · explicit calendar' : category === 'office' ? 'Sveby office · explicit calendar' : 'Sveby residential') }, components: [], epc: { status: 'missing', label: 'No linked certificate', observedEnergy: null } };
  building.components = [{ id: `${building.id}-a`, name: 'Main volume', footprint, height: Number(building.fields.height.value) }];
  if (index === 0 || index === 4) building.epc = { status: 'qualified', label: 'Unique dated single-building certificate · demo', observedEnergy: 96 + index * 3 };
  if (index === 1) building.epc = { status: 'shared', label: 'Shared certificate: quantities are not allocated', observedEnergy: null };
  if (index === 2) { building.fields.year = evidence(null, 'missing', 'Register year unavailable'); building.fields.archetype = evidence(null, 'missing', 'Construction year required'); }
  if (index === 3) { building.fields.height = evidence(null, 'missing', 'Height could not be determined'); building.components[0].height = null; }
  if (index === 6) building.epc = { status: 'conflict', label: 'Conflicting latest dates: no automatic selection', observedEnergy: null };
  if (index === 8) { building.components = [{ id: `${building.id}-a`, name: 'Lower part', footprint: rectangle(footprint[0][0], footprint[0][1], .00023), height: 9 }, { id: `${building.id}-b`, name: 'Upper part', footprint: rectangle(footprint[0][0] + .00025, footprint[0][1], .00023), height: 15 }]; building.fields.height = evidence(15, 'source', 'Component-specific heights; review both volumes'); }
  if (index === 10) building.fields.operation = evidence(null, 'missing', 'Unsupported use requires explicit operation profile');
  return building;
}
export const sample = { buildings: Array.from({ length: 12 }, (_, i) => demoBuilding(i)), context: [12, 13, 14, 15].map((i) => { const b = demoBuilding(i % 12); b.id = `context-${i}`; b.name = `Context ${i - 11}`; b.footprint = rectangle(i % 2 ? 11.9636 : 11.969, 57.6971 + Math.floor((i - 12) / 2) * .0026); b.components = [{ id: `${b.id}-a`, name: 'Shading volume', footprint: b.footprint, height: 15 }]; return b; }), targetBoundary: rectangle(11.9647, 57.6971, .0037, .0027), contextBoundary: rectangle(11.9632, 57.6961, .0072, .0049), location: [11.9665, 57.6983] as Point };
export function seedProjects(ownerId: string, now: number): Project[] {
  const createdAt = new Date(now - 86400000 * 3).toISOString();
  return [{ id: `${ownerId}-landala`, ownerId, name: ownerId === 'demo-alex' ? 'Landala renovation portfolio' : 'Sam’s campus pilot', description: 'A small teaching portfolio. Source observations and model inputs are illustrative; studies start as unexecuted drafts.', createdAt, updatedAt: createdAt, revision: 1, route: 'map', siteType: 'actual', location: sample.location, contextPreset: 'none', targetBoundary: sample.targetBoundary, contextBoundary: sample.contextBoundary, buildings: [demoBuilding(0), demoBuilding(1), demoBuilding(4)], contextBuildings: sample.context, baselines: [], studies: [] }];
}
