// SPDX-License-Identifier: MIT
// Explicit demo fixtures. Scientific libraries and live services are not called here.
import type { Account, Building, EvidenceValue, Point, Project, Settings } from '../domain/types';

export const accounts: Account[] = [
  { id: 'demo-alex', name: 'Alex Lind', initials: 'AL', email: 'alex.lind@chalmers.se' },
  { id: 'demo-sam', name: 'Sam Berg', initials: 'SB', email: 'sam.berg@chalmers.se' },
];
export const defaultSettings: Settings = { density: 'comfortable', reducedMotion: false };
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
  return [{ id: `${ownerId}-landala`, ownerId, name: ownerId === 'demo-alex' ? 'Landala renovation portfolio' : 'Sam’s campus pilot', description: 'A small private demo portfolio. All results and source records are illustrative.', createdAt, updatedAt: createdAt, revision: 1, route: 'map', siteType: 'actual', location: sample.location, contextPreset: 'none', targetBoundary: sample.targetBoundary, contextBoundary: sample.contextBoundary, buildings: [demoBuilding(0), demoBuilding(1), demoBuilding(4)], contextBuildings: sample.context }];
}
