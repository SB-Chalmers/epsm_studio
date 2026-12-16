// SPDX-License-Identifier: MIT
import { BookOpen } from 'lucide-react';
import type { CatalogueItem } from '../domain/types';
import { catalogueSource, conciseSource, evidenceNotes, humanClassification, sourceEvidence, sourceLabel } from './catalogueSource';

const thermalNames: Record<string, string> = { conductivity: 'Conductivity', density: 'Density', specific_heat: 'Specific heat', thermal_absorptance: 'Thermal absorptance', solar_absorptance: 'Solar absorptance', visible_absorptance: 'Visible absorptance' };
export function CatalogueSourceDetails({ item }: { item: CatalogueItem }) {
  const source = catalogueSource(item), evidence = sourceEvidence(item);
  const notes = source ? [...new Set((source.notes ?? []).map(conciseSource).filter(Boolean))] : evidenceNotes(item);
  const references = [...new Set(source?.sourceReferences ?? [])];
  const noteCount = Math.max(notes.length, source?.noteCount ?? notes.length), referenceCount = Math.max(references.length, source?.sourceReferenceCount ?? references.length);
  const partial = noteCount > notes.length || referenceCount > references.length || !!source?.evidenceSummary;
  return <section className="catalogue-property-card"><h3><BookOpen size={17} />Source</h3>
    {source && <p className="catalogue-source-caption">{source.readOnly ? 'Read-only EPSM Data definition. Duplicate to create an editable private prototype.' : 'Private prototype derived from EPSM Data. Source provenance remains pinned; edits are held in your browser workspace.'}</p>}
    <dl className="property-list">
      <div><dt>Source</dt><dd>{conciseSource(item.source) || 'Not supplied'}</dd></div>
      <div><dt>{source ? 'Data release' : 'Version'}</dt><dd>{source?.release ?? item.version}</dd></div>
      {source ? <><div><dt>Source revision</dt><dd>{source.revision.slice(0, 12)}</dd></div><div><dt>Native identity</dt><dd>{source.nativeId}</dd></div>{source.registryId && <div><dt>Registry identity</dt><dd>{source.registryId}</dd></div>}{source.baseRevision && <div><dt>Prototype base revision</dt><dd>{source.baseRevision.slice(0, 12)}</dd></div>}</> : <div><dt>Revision</dt><dd>{item.revision ?? 1}</dd></div>}
      <div><dt>Workspace</dt><dd>{sourceLabel(item)}</dd></div>
      {source?.classification && <><div><dt>Source building type</dt><dd>{humanClassification(source.classification.category)}</dd></div><div><dt>Source era / state</dt><dd>{source.classification.era} · {humanClassification(source.classification.state)}</dd></div><div><dt>Climate zones</dt><dd>{source.classification.climateZones?.join(', ') || 'Not assigned'}</dd></div><div><dt>Source variant</dt><dd>{source.classification.variant ? 'Yes · explicit source variant' : 'No · canonical catalogue assignment'}</dd></div></>}
    </dl>
    {!!source?.classification?.climateZones?.length && <p className="pc-help">Climate zones describe catalogue classification. Current constructions are shared across zones; weather is selected separately.</p>}
    {(evidence.mappingStatus || evidence.caveats.length > 0 || evidence.thermal.length > 0) && <div className="catalogue-source-evidence" aria-label="Recorded source evidence">
      {evidence.mappingStatus && <p><strong>Recorded mapping status · {humanClassification(evidence.mappingStatus)}</strong></p>}
      {evidence.open.length > 0 && <p>Open source caveats · {evidence.blocking} blocking · {evidence.warning} warning{evidence.open.length > evidence.blocking + evidence.warning ? ` · ${evidence.open.length - evidence.blocking - evidence.warning} other` : ''}</p>}
      {evidence.caveats.length > 0 && <details><summary>Recorded source caveats · {evidence.caveats.length}</summary><ul>{evidence.caveats.map((caveat, index) => <li key={caveat.id ?? index}><strong>{[caveat.status, caveat.severity, caveat.topic].filter(Boolean).map(value => humanClassification(value)).join(' · ')}</strong>{caveat.note && <p>{conciseSource(caveat.note)}</p>}{caveat.resolution && <p>Recorded resolution · {conciseSource(caveat.resolution)}</p>}</li>)}</ul></details>}
      {evidence.thermal.length > 0 && <details><summary>Recorded thermal evidence · {evidence.thermal.length} fields</summary><dl className="catalogue-source-thermal">{evidence.thermal.map(entry => <div key={entry.field}><dt>{thermalNames[entry.field] ?? humanClassification(entry.field)}</dt><dd>{entry.status && <strong>{humanClassification(entry.status)}</strong>}{entry.reviewStatus && <span> · review: {humanClassification(entry.reviewStatus)}</span>}{entry.source && <p>Source · {humanClassification(entry.source)}</p>}{entry.note && <p>{conciseSource(entry.note)}</p>}</dd></div>)}</dl></details>}
      <p className="pc-help">These are recorded source qualifications. A carbon-family mapping does not verify the retained thermal properties.</p>
    </div>}
    {partial && <p className="catalogue-source-caption">Selected qualifications are shown here. The full native entry retains {noteCount} notes and {referenceCount} source references.{source?.evidenceSummary && ` ${conciseSource(source.evidenceSummary)}`}</p>}
    {notes.length > 0 && <details className="catalogue-source-qualifications"><summary>{partial ? 'Selected qualifications' : 'Recorded evidence & qualifications'} · {notes.length}{noteCount > notes.length ? ` of ${noteCount} source notes` : ''}</summary><ul>{notes.map((note, index) => <li key={index}>{note}</li>)}</ul></details>}
    {references.length > 0 && <details className="catalogue-source-qualifications"><summary>{partial ? 'Selected source references' : 'Source references'} · {references.length}{referenceCount > references.length ? ` of ${referenceCount}` : ''}</summary><ul>{references.map((reference, index) => <li key={index}>{/^https?:\/\/\S+$/.test(reference) ? <a href={reference} target="_blank" rel="noreferrer">{conciseSource(reference)} ↗</a> : conciseSource(reference)}</li>)}</ul></details>}
    {source && <details className="catalogue-source-fingerprint"><summary>Pinned record identity</summary><p>Content SHA-256 · {source.contentHash}</p>{source.nativePath && <p>Native path · {source.nativePath}</p>}{source.evidencePath && <p>Full source evidence path · {source.evidencePath}</p>}</details>}
    {source && <p><a className="text-link" href={source.nativeArtifact ?? '/catalogue/epsm-data-native.json'} download>Download native catalogue</a></p>}
  </section>;
}
