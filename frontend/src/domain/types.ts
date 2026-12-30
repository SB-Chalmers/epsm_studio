// SPDX-License-Identifier: MIT
import type { Box, LakeBuilding } from '../data/lake';

export type Point = [number, number];
export type Origin = 'source' | 'catalogue' | 'override' | 'missing';
export type PropertyKey = 'year' | 'function' | 'height' | 'storeys' | 'area' | 'archetype' | 'fabric' | 'wall' | 'roof' | 'floor' | 'windows' | 'heating' | 'ventilation' | 'operation';
export interface EvidenceValue { value: string | number | null; origin: Origin; source: string; original?: { value: string | number | null; origin: Origin; source: string }; }
export interface BuildingComponent { id: string; name: string; footprint: Point[]; height: number | null; originalHeight?: number | null; }
/** EPSM Core's roof shapes. Pitched roofs sit on an unheated cold attic above the heated storeys. */
export type RoofShape = 'flat' | 'mono_pitch' | 'gable' | 'hip';
/** A building's roof: pitch in degrees; direction is the ridge (gable) or upslope (mono-pitch) azimuth, clockwise from north. */
export interface RoofChoice { shape: RoofShape; pitchDeg?: number | null; directionDeg?: number | null; }
export interface Building { id: string; name: string; footprint: Point[]; /** Courtyards: rings inside the footprint, in the same coordinates. */ holes?: Point[][]; /** No roof means a flat roof. */ roof?: RoofChoice; coordinateSpace: 'geographic' | 'local'; included: boolean; fields: Record<PropertyKey, EvidenceValue>; components: BuildingComponent[]; epc: { reviewed?: boolean; status: 'qualified' | 'shared' | 'conflict' | 'missing'; label: string; observedEnergy: number | null; }; }
export interface Account { id: string; name: string; initials: string; email: string; /** The most cases one run of this account may have (Studio server only). */ caseLimit?: number; }
export interface Settings { density: 'comfortable' | 'compact'; reducedMotion: boolean; }
export interface CatalogueItem { id: string; name: string; kind: CatalogueKind; category: string; description: string; source: string; version: string; properties: Record<string, string | number>; layers?: SectionLayer[]; /** EPSM Data's layer order for the construction (`side_convention`), when it states one. */ sideConvention?: string; incompleteCarbon?: boolean; role?: string; usedIn?: { archetype: string; state: string; label: string }[];
  /** A renovation package's steps, each with the measures it can use and what they change. */
  steps?: { label: string; measureType?: string; measures: { id: string; name: string; changes?: MeasureChange[] }[] }[];
  /** A renovation measure's EPSM Data measure type, such as insulate_wall. */
  measureType?: string;
  /** What a renovation measure does to the building, in the order EPSM Core applies it. */
  changes?: MeasureChange[];
  /** Measures applied together with this one (EPSM Data `companions`), such as air sealing. */
  companions?: { id: string; name: string; changes: MeasureChange[] }[];
  /** How EPSM Data arrived at the record, where it says so. */
  basis?: string;
  /** A building type's parts: the construction EPSM Data gives each and its nominal U-value. */
  parts?: CatalogueBuildingPart[];
  /** A material's climate record from Boverket's climate database, or why it has none. */
  climate?: CatalogueClimateRecord | { missing: string };
}
export type CatalogueKind = 'material' | 'construction' | 'renovation' | 'package' | 'building-type' | 'reference';
export interface CatalogueBuildingPart { role: string; label: string; construction: string; recordId: string; recordKind: 'construction' | 'material'; uValue?: number; layers?: SectionLayer[]; sideConvention?: string }
/** One thing a renovation measure does: what is kept, added, removed, replaced or changed. */
export interface MeasureChange { action: 'keep' | 'add' | 'remove' | 'replace' | 'change'; title: string; detail?: string; /** New layers, outside or upper side first. */ layers?: SectionLayer[]; side?: 'exterior' | 'interior'; /** What gets installed for each system a building can have. */ byExisting?: { from: string; text: string }[] }
/** One layer of a construction, in EPSM Data's order; a composite layer has more than one material, each with its share of the area. */
export interface SectionLayer { name: string; thickness: number; materials: { id: string; name: string; fraction: number }[] }
export interface CatalogueClimateRecord { id: string; name: string; category?: string; values: { label: string; value: number; unit: string }[]; serviceLife?: string; version?: string }
export interface Project { id: string; ownerId: string; name: string; description: string; createdAt: string; updatedAt: string; revision: number; route: 'custom' | 'map'; siteType: 'hypothetical' | 'actual'; location: Point; /** Four-digit municipality code of the site, for Boverket's energy class. Empty when not chosen. */ municipalityCode?: string; /** 'location' when Studio picked the municipality from the site's location, 'user' once the user chose it. */ municipalitySource?: '' | 'location' | 'user'; contextPreset: 'none' | 'rural' | 'urban_lowrise_dense' | 'urban_highrise_dense'; targetBoundary: Point[] | null; contextBoundary: Point[] | null; buildings: Building[]; contextBuildings: Building[]; }
export type ProjectInput = Pick<Project, 'name' | 'route' | 'siteType'> & Partial<Pick<Project, 'description' | 'location' | 'municipalityCode' | 'contextPreset' | 'targetBoundary' | 'contextBoundary' | 'buildings' | 'contextBuildings'>>;
export type DraftPatch = Partial<Pick<Project, 'name' | 'description' | 'location' | 'municipalityCode' | 'contextPreset' | 'targetBoundary' | 'contextBoundary' | 'buildings' | 'contextBuildings'>>;
export interface StudioClient {
 kind: 'demo' | 'server';
 drafts: { get<T>(key: string): Promise<T | null>; set<T>(key: string, value: T): Promise<void>; remove(key: string): Promise<void> };
 /** Where to send the browser to sign in, or null to sign in here with signInDemo. */
 signInUrl(next?: string): Promise<string | null>;
 getSession(): Promise<Account | null>; getAccounts(): Promise<Account[]>; signInDemo(accountId?: string): Promise<Account>; signOut(): Promise<void>;
 getSettings(): Promise<Settings>; updateSettings(patch: Partial<Settings>): Promise<Settings>; resetWorkspace(): Promise<void>;
 listProjects(): Promise<Project[]>; getProject(id: string): Promise<Project>; createProject(input: ProjectInput): Promise<Project>; updateProject(id: string, patch: DraftPatch, expectedRevision: number): Promise<Project>; deleteProject(id: string): Promise<void>;
 /** Real buildings that touch a box, or null when this Studio has no building data. */
 findBuildings: ((box: Box) => Promise<LakeBuilding[]>) | null;
 /** Whether findBuildings has a data lake behind it. */
 hasBuildingData(): Promise<boolean>;
 getCatalogue(): Promise<CatalogueItem[]>; getSampleBuildings(): Promise<{ buildings: Building[]; context: Building[]; targetBoundary: Point[]; contextBoundary: Point[]; location: Point }>;
}
export interface ProjectPageProps { project: Project; onRefresh: () => Promise<void>; }
export const propertyLabels: Record<PropertyKey, string> = { year: 'Construction year', function: 'Building function', height: 'Height (m)', storeys: 'Above-ground storeys', area: 'Heated floor area (m²)', archetype: 'Archetype', fabric: 'Current fabric state', wall: 'Wall construction', roof: 'Roof construction', floor: 'Ground floor', windows: 'Windows', heating: 'Heating', ventilation: 'Ventilation', operation: 'Operation profile' };
export const fieldValue = (building: Building, key: PropertyKey): string | number | null => building.fields[key].value;
export const selectedBuildings = (project: Project): Building[] => project.buildings.filter(b => b.included);
