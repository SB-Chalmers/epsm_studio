// SPDX-License-Identifier: MIT
import type { CatalogueItem } from '../domain/types';

/** Source identity is kept separately from editable workspace metadata. */
export interface CatalogueSourceInfo {
  kind: 'epsm_data'; release: string; revision: string; nativeId: string;
  contentHash: string; readOnly: boolean; baseRevision?: string;
  registryId?: string; nativePath?: string; nativeArtifact?: string;
  sourceReferences?: string[]; notes?: string[]; sourceMetadata?: unknown;
  mappingStatus?: string; noteCount?: number; sourceReferenceCount?: number;
  evidencePath?: string; evidenceSummary?: string;
  nominalUValue?: number; nominalUValueBasis?: string;
  classification?: { archetypeId: string; category: string; era: string; state: string | null; variant: boolean; climateZones?: string[] };
}
export const catalogueSource = (item: CatalogueItem): CatalogueSourceInfo | undefined => (item as CatalogueItem & { sourceCatalogue?: CatalogueSourceInfo }).sourceCatalogue;
export const isDataSource = (item: CatalogueItem) => catalogueSource(item)?.kind === 'epsm_data' && item.isBuiltin === true;
export const isReadOnlySource = (item: CatalogueItem) => catalogueSource(item)?.readOnly === true;
export const readOnlySourceReason = 'Read-only EPSM Data source. Duplicate to create an editable private prototype.';
export const sourceLabel = (item: CatalogueItem) => isDataSource(item) ? 'EPSM Data · read-only' : catalogueSource(item) ? 'Private Data-derived prototype' : item.status === 'override' ? 'Your override' : item.status === 'draft' ? 'Your definition' : 'Workspace example';
export const humanClassification = (value: string | null | undefined) => value == null ? 'Single configuration' : value.replace(/_/g, ' ').replace(/^./, initial => initial.toUpperCase());
export const pinnedElementU = (item: CatalogueItem): number | undefined => {
  const value = catalogueSource(item)?.nominalUValue;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
};
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown) => typeof value === 'string' ? value : undefined;
export function sourceEvidence(item: CatalogueItem) {
  const source = catalogueSource(item);
  const metadata = object(source?.sourceMetadata) ? source.sourceMetadata : {};
  const caveats = (Array.isArray(metadata.caveats) ? metadata.caveats : []).filter(object).map(caveat => ({
    id: text(caveat.id), note: text(caveat.note), status: text(caveat.status), severity: text(caveat.severity), topic: text(caveat.topic), resolution: text(caveat.resolution),
  }));
  const open = caveats.filter(caveat => caveat.status === 'open');
  const thermal = Object.entries(object(metadata.thermal_evidence) ? metadata.thermal_evidence : {}).flatMap(([field, evidence]) => object(evidence) ? [{ field, status: text(evidence.status), source: text(evidence.source), note: text(evidence.note), reviewStatus: text(evidence.review_status) }] : []);
  return { mappingStatus: source?.mappingStatus ?? text(metadata.mapping_status), caveats, thermal, open, blocking: open.filter(caveat => caveat.severity === 'blocking').length, warning: open.filter(caveat => caveat.severity === 'warning').length };
}
export function conciseSource(value: string) {
  const text = value.trim();
  if (/^[\[{]/.test(text)) return 'Structured source evidence retained with the pinned catalogue record.';
  return text.length > 600 ? `${text.slice(0, 597)}…` : text;
}
export function evidenceNotes(item: CatalogueItem): string[] {
  const source = catalogueSource(item);
  const notes = [...(source?.notes ?? [])];
  for (const definition of [item.buildingSpecs?.operating_profile, item.buildingSpecs?.hvac_template, item.buildingSpecs?.envelope_performance]) notes.push(...(definition?.notes ?? []));
  return [...new Set(notes.map(note => conciseSource(note)).filter(Boolean))];
}
