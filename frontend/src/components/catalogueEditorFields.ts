// SPDX-License-Identifier: MIT
/** Studio form labels and bounds; scientific validation remains with the owning library. */
export interface CatalogueNumericField { key: string; label: string; min?: number; max?: number; exclusiveMin?: boolean; }
export const materialFields: CatalogueNumericField[] = [
  { key: 'conductivity', label: 'Conductivity · W/(m K)', min: .01, max: 400 },
  { key: 'density', label: 'Density · kg/m³', min: 0, exclusiveMin: true },
  { key: 'specificHeat', label: 'Specific heat capacity · J/(kg K)', min: 0, exclusiveMin: true },
  { key: 'thermalAbsorptance', label: 'Thermal absorptance · fraction', min: 0, max: 1 },
  { key: 'solarAbsorptance', label: 'Solar absorptance · fraction', min: 0, max: 1 },
  { key: 'visibleAbsorptance', label: 'Visible absorptance · fraction', min: 0, max: 1 },
];
export const glazingFields: CatalogueNumericField[] = [
  materialFields[0],
  { key: 'solarTransmittance', label: 'Solar transmittance · fraction', min: 0, max: 1 },
  { key: 'solarReflectanceFront', label: 'Front solar reflectance · fraction', min: 0, max: 1 },
  { key: 'solarReflectanceBack', label: 'Back solar reflectance · fraction', min: 0, max: 1 },
  { key: 'emissivity', label: 'Longwave emissivity · fraction', min: 0, max: 1 },
  { key: 'dirtCorrection', label: 'Dirt correction · fraction', min: 0, max: 1 },
  { key: 'Thickness (mm)', label: 'Pane thickness · mm (Studio preview only)', min: 0, exclusiveMin: true },
];
export const windowFields: CatalogueNumericField[] = [
  { key: 'uValue', label: 'Whole-window Uw · W/(m² K)', min: 0, exclusiveMin: true },
  { key: 'shgc', label: 'Solar heat gain coefficient · fraction', min: 0, max: 1, exclusiveMin: true },
  { key: 'vt', label: 'Visible transmittance · fraction', min: 0, max: 1, exclusiveMin: true },
];
export const renovationFields: CatalogueNumericField[] = [
  { key: 'insulationMm', label: 'Added insulation thickness · mm', min: 0, exclusiveMin: true },
  materialFields[0], ...windowFields,
  { key: 'recovery', label: 'Heat recovery efficiency · fraction', min: 0, max: 1 },
];
export const constructionRoles = [
  ['EXT_WALL', 'External wall'], ['EXT_WALL_LOW', 'External wall · low'], ['EXT_WALL_MEDIUM', 'External wall · middle'], ['EXT_WALL_HIGH', 'External wall · high'],
  ['ROOF', 'Roof'], ['TOP_FLOOR', 'Top-floor boundary'], ['GROUND_FLOOR', 'Ground floor'], ['BASEMENT_FLOOR', 'Basement floor'], ['BASEMENT_WALL', 'Basement wall'],
  ['INTERMEDIATE_FLOOR', 'Intermediate floor'], ['INT_WALL_LOADBEARING', 'Load-bearing interior wall'], ['INT_WALL_NONLOADBEARING', 'Non-load-bearing interior wall'], ['WINDOW', 'Window'],
] as const;
export function normalizedConstructionRole(raw: string): string {
  return constructionRoles.find(([key, label]) => key === raw || label.toLowerCase() === raw.toLowerCase())?.[0] ?? (raw === 'Ground floor' ? 'GROUND_FLOOR' : raw);
}
export const roughnessValues = ['Smooth', 'MediumSmooth', 'MediumRough', 'Rough', 'VeryRough'];
