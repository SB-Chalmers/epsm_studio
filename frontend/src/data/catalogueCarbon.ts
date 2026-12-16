// SPDX-License-Identifier: MIT
import type { CarbonModule, CarbonProduction, CatalogueCarbonPreview, CatalogueItem } from '../domain/types';

const modules: CarbonModule[] = ['A1A3', 'A4', 'A5.1'];
const productions: CarbonProduction[] = ['typical', 'conservative'];
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

/** Local adapter preview only: source factors × illustrative material quantities.
 * A production client should supply these catalogue read models from Data/LCA.
 * This does not evaluate a building, replacements, operation or a full lifecycle.
 */
export function catalogueCarbonPreview(item: CatalogueItem, records: CatalogueItem[]): CatalogueCarbonPreview | undefined {
  if (item.kind === 'window') {
    const values: CatalogueCarbonPreview['values'] = { typical: { A1A3: null, A4: null, 'A5.1': null }, conservative: { A1A3: null, A4: null, 'A5.1': null } };
    const missing: string[] = [];
    const reference = item.carbonReference;
    const supportedAreaUnit = reference && ['kg CO₂e/m²', 'kg CO2e/m2', 'kg CO₂e/m2', 'kg CO2e/m²'].includes(reference.unit);
    if (!supportedAreaUnit) missing.push(`${item.name}: missing explicit whole-window area carbon factor`);
    else for (const production of productions) for (const module of modules) {
      const factor = reference.factors?.[production]?.[module];
      if (typeof factor === 'number' && Number.isFinite(factor)) values[production][module] = factor;
      else missing.push(`${item.name}: ${production} ${module} unavailable`);
    }
    return { values, missing, contributions: [] };
  }
  if (!['layer', 'component', 'element'].includes(item.kind)) return undefined;
  const missing = new Set<string>();
  const contributions: CatalogueCarbonPreview['contributions'] = [];
  function visit(record: CatalogueItem, path: Set<string>) {
    if (path.has(record.id)) { missing.add('Cyclic catalogue composition'); return; }
    const next = new Set(path).add(record.id);
    if (record.kind === 'layer') {
      const slots = record.materialSlots ?? [];
      if (!slots.length || slots.some(slot => !Number.isFinite(slot.areaFraction) || slot.areaFraction < 0 || slot.areaFraction > 1 || !positive(slot.thickness)) || Math.abs(slots.reduce((sum, slot) => sum + slot.areaFraction, 0) - 1) > 1e-6) {
        missing.add(`${record.name}: unresolved material shares or thickness`);
        return;
      }
      for (const slot of slots.filter(slot => slot.areaFraction > 0)) {
        const material = records.find(candidate => candidate.id === slot.materialId && candidate.kind === 'material');
        const density = material?.properties.density;
        const validDensity = positive(density) ? density : null;
        if (validDensity === null) missing.add(`${material?.name ?? slot.materialId}: missing density`);
        if (!material?.carbonReference || material.carbonReference.unit !== 'kg CO₂e/kg') missing.add(`${material?.name ?? slot.materialId}: missing supported Boverket factor`);
        contributions.push({ materialId: slot.materialId, materialName: material?.name ?? slot.materialId, thickness: slot.thickness, areaFraction: slot.areaFraction, density: validDensity, massPerM2: validDensity === null ? null : validDensity * slot.thickness * slot.areaFraction, reference: material?.carbonReference });
      }
      return;
    }
    const expectedKind = record.kind === 'component' ? 'layer' : 'component';
    if (!record.references?.length) missing.add(`${record.name}: missing composition`);
    for (const reference of record.references ?? []) {
      const child = records.find(candidate => candidate.id === reference.id && candidate.kind === expectedKind);
      if (!child) missing.add(`${record.name}: missing ${reference.id}`);
      else visit(child, next);
    }
  }
  visit(item, new Set());
  const unresolvedComposition = missing.size > 0 || !contributions.length;
  const values = { typical: { A1A3: null, A4: null, 'A5.1': null }, conservative: { A1A3: null, A4: null, 'A5.1': null } } as CatalogueCarbonPreview['values'];
  for (const production of productions) for (const module of modules) {
    let total = 0;
    let complete = !unresolvedComposition;
    for (const contribution of contributions) {
      const factor = contribution.reference?.factors[production][module];
      if (typeof factor !== 'number' || !Number.isFinite(factor) || contribution.massPerM2 === null) {
        complete = false;
        missing.add(`${contribution.materialName}: ${production} ${module} unavailable`);
      } else total += factor * contribution.massPerM2;
    }
    values[production][module] = complete && Number.isFinite(total) ? total : null;
  }
  return { values, missing: [...missing], contributions };
}

const catalogueKinds: CatalogueItem['kind'][] = ['material', 'glazing', 'window', 'layer', 'component', 'element', 'construction-set', 'archetype', 'renovation'];
const fractionKeys = ['thermalAbsorptance', 'solarAbsorptance', 'visibleAbsorptance', 'solarTransmittance', 'solarReflectanceFront', 'solarReflectanceBack', 'emissivity', 'dirtCorrection'];
const dataRoles = ['ROOF', 'TOP_FLOOR', 'INTERMEDIATE_FLOOR', 'GROUND_FLOOR', 'BASEMENT_FLOOR', 'EXT_WALL', 'EXT_WALL_LOW', 'EXT_WALL_MEDIUM', 'EXT_WALL_HIGH', 'BASEMENT_WALL', 'INT_WALL_LOADBEARING', 'INT_WALL_NONLOADBEARING', 'WINDOW'];
const roleAliases: Record<string, string> = { 'External wall': 'EXT_WALL', Roof: 'ROOF', 'Top floor': 'TOP_FLOOR', 'Ground floor': 'GROUND_FLOOR', 'Intermediate floor': 'INTERMEDIATE_FLOOR', 'Basement floor': 'BASEMENT_FLOOR', 'Basement wall': 'BASEMENT_WALL', Window: 'WINDOW', Windows: 'WINDOW', 'Internal wall': 'INT_WALL_NONLOADBEARING' };
export function catalogueRoleCode(role: string | undefined): string | undefined { return role === undefined ? undefined : roleAliases[role] ?? role; }

/** Validate a local authoring record and the integrity of its visible reference graph.
 * Partial optical/library metadata remains explicit; no missing physical value is invented.
 */
export function catalogueValidationErrors(item: CatalogueItem, records: CatalogueItem[]): string[] {
  const errors: string[] = [];
  const report = (message: string) => errors.push(`${item.name || 'Catalogue record'}: ${message}`);
  if (!item.name?.trim()) report('a name is required.');
  if (!catalogueKinds.includes(item.kind)) report('choose a supported catalogue kind.');
  if (!item.properties || typeof item.properties !== 'object' || Array.isArray(item.properties)) return [...errors, 'Catalogue properties must be a property mapping.'];
  for (const [key, value] of Object.entries(item.properties)) {
    if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) report(`${key} must be text or a finite number.`);
  }
  const requirePositive = (key: string) => { if (!positive(item.properties[key])) report(`${key} must be finite and positive.`); };
  if (item.kind === 'material') ['conductivity', 'density', 'specificHeat'].forEach(requirePositive);
  if (item.kind === 'glazing') requirePositive('conductivity');
  if ((item.kind === 'material' || item.kind === 'glazing') && positive(item.properties.conductivity) && (item.properties.conductivity < .01 || item.properties.conductivity > 400)) report('conductivity must be between 0.01 and 400 W/(m K), following Data.');
  for (const key of ['density', 'specificHeat', 'uValue', 'thickness', 'Thickness (mm)']) if (item.properties[key] !== undefined) requirePositive(key);
  for (const key of fractionKeys) {
    const value = item.properties[key];
    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1)) report(`${key} must be a finite fraction between 0 and 1.`);
  }
  if (item.kind === 'material' && item.properties.roughness !== undefined && !['Smooth', 'MediumSmooth', 'MediumRough', 'Rough', 'VeryRough'].includes(String(item.properties.roughness))) report('roughness must use a supported Data surface category.');
  if (item.kind === 'glazing' && item.properties.solarDiffusing !== undefined && !['No', 'Yes'].includes(String(item.properties.solarDiffusing))) report('solarDiffusing must be Yes or No.');
  if (item.kind === 'window') {
    requirePositive('uValue');
    for (const key of ['shgc', 'vt']) { const value = item.properties[key]; if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 1) report(`${key} must be a finite fraction greater than 0 and at most 1.`); }
  }
  if (item.kind === 'layer') {
    requirePositive('Thickness (mm)');
    if (!item.materialSlots?.length) report('add at least one opaque material slot.');
    if ((item.materialSlots ?? []).some(slot => !positive(slot.thickness) || typeof slot.areaFraction !== 'number' || !Number.isFinite(slot.areaFraction) || slot.areaFraction < 0 || slot.areaFraction > 1)) report('material slots require positive thickness and finite shares between 0 and 1.');
    if (Math.abs((item.materialSlots ?? []).reduce((sum, slot) => sum + slot.areaFraction, 0) - 1) > 1e-6) report('material area shares must sum to 1.');
  } else if (item.materialSlots?.length) report('only opaque layers can contain material slots.');
  if (['component', 'element', 'construction-set'].includes(item.kind) && !item.references?.length) report('add at least one valid child definition.');
  if (item.kind === 'archetype' && (item.references ?? []).filter(ref => records.find(record => record.id === ref.id)?.kind === 'construction-set').length !== 1) report('select exactly one construction set.');
  const constructionYear = item.properties['Construction year (illustrative)'];
  if (item.kind === 'archetype' && constructionYear !== undefined && (!Number.isInteger(constructionYear) || Number(constructionYear) < 1)) report('reference construction year must be a positive whole year.');
  if (item.layers?.some(layer => !positive(layer.thickness))) report('layer preview thickness must be finite and positive.');
  if (item.carbonReference) {
    const reference = item.carbonReference;
    if (!reference.unit?.trim() || !reference.indicator?.trim() || !reference.resourceId?.trim() || !reference.sourceUrl?.trim()) report('carbon factors require an explicit resource, source, indicator and quantity unit.');
    if (reference.referenceDensity !== null && !positive(reference.referenceDensity)) report('carbon reference density must be positive or unknown.');
    for (const production of productions) for (const module of modules) {
      const value = reference.factors?.[production]?.[module];
      if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) report(`${production} ${module} carbon factor must be finite or unknown.`);
    }
  }
  // Check every visible parent so an edit cannot invalidate an existing child link.
  for (const record of records) {
    const references = record.references ?? [];
    const positions = references.map(reference => reference.position);
    if (positions.some(position => !Number.isInteger(position) || position < 0) || new Set(positions).size !== positions.length) errors.push(`${record.name}: reference positions must be unique nonnegative whole numbers.`);
    const expected: Partial<Record<CatalogueItem['kind'], CatalogueItem['kind'][]>> = { material: [], glazing: [], window: [], layer: [], component: ['layer'], element: ['component'], 'construction-set': ['element', 'window'], archetype: ['construction-set', 'element', 'window'], renovation: [] };
    for (const reference of references) {
      const child = records.find(candidate => candidate.id === reference.id);
      if (!child || !expected[record.kind]?.includes(child.kind)) { errors.push(`${record.name}: ${reference.id} has the wrong reference type or is unavailable.`); continue; }
      if (record.kind === 'construction-set') {
        const role = catalogueRoleCode(reference.role);
        const childRole = child.kind === 'window' ? 'WINDOW' : catalogueRoleCode(String(child.properties.Application ?? child.category));
        if (!role || !dataRoles.includes(role) || (childRole && dataRoles.includes(childRole) && role !== childRole) || (child.kind === 'window' && role !== 'WINDOW') || (child.kind === 'element' && role === 'WINDOW')) errors.push(`${record.name}: each role must match its element or whole-window definition.`);
      }
      if (record.kind === 'element') {
        const parentRole = catalogueRoleCode(String(record.properties.Application ?? record.category));
        const childRole = catalogueRoleCode(String(child.properties.Application ?? child.category));
        if (parentRole && childRole && dataRoles.includes(parentRole) && dataRoles.includes(childRole) && parentRole !== childRole) errors.push(`${record.name}: component applications must match the element role.`);
      }
    }
    if (record.kind === 'construction-set') {
      const roles = references.map(reference => catalogueRoleCode(reference.role));
      if (new Set(roles).size !== roles.length) errors.push(`${record.name}: assign each construction role only once.`);
    }
    if (record.kind === 'element' && new Set(references.map(reference => reference.id)).size !== references.length) errors.push(`${record.name}: an element cannot repeat the same component.`);
    for (const slot of record.materialSlots ?? []) if (!records.some(candidate => candidate.id === slot.materialId && candidate.kind === 'material')) errors.push(`${record.name}: ${slot.materialId} must reference an opaque material, not glazing.`);
  }
  function visit(id: string, path: Set<string>): void {
    if (path.has(id)) { errors.push('Catalogue reference cycles are not allowed.'); return; }
    const record = records.find(candidate => candidate.id === id); if (!record) return;
    const next = new Set(path).add(id);
    for (const reference of record.references ?? []) visit(reference.id, next);
    for (const slot of record.materialSlots ?? []) visit(slot.materialId, next);
  }
  visit(item.id, new Set());
  return [...new Set(errors)];
}

/** Rebuild legacy layer summaries from current ordered references, never saved read models. */
export function catalogueLayerPreview(item: CatalogueItem, records: CatalogueItem[]): CatalogueItem['layers'] {
  if (item.kind !== 'component' && item.kind !== 'element') return undefined;
  function visit(record: CatalogueItem, path: Set<string>): CatalogueItem['layers'] {
    if (path.has(record.id)) return undefined;
    if (record.kind === 'layer') {
      const millimetres = record.properties['Thickness (mm)'];
      return positive(millimetres) ? [{ name: record.name, thickness: millimetres / 1000 }] : undefined;
    }
    if (!['component', 'element'].includes(record.kind) || !record.references?.length) return undefined;
    const next = new Set(path).add(record.id);
    const parts = [...record.references].sort((a, b) => a.position - b.position).map(reference => {
      const child = records.find(candidate => candidate.id === reference.id);
      return child ? visit(child, next) : undefined;
    });
    return parts.every((part): part is NonNullable<CatalogueItem['layers']> => part !== undefined) ? parts.flat() : undefined;
  }
  return visit(item, new Set());
}
