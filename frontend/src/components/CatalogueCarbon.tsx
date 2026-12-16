// SPDX-License-Identifier: MIT
import { Leaf } from 'lucide-react';
import type { CarbonModule, CarbonProduction, CatalogueItem, MaterialCarbonReference } from '../domain/types';
import { formatNumber } from './UI';
import { catalogueSource } from './catalogueSource';

const stageNames: Record<CarbonModule, string> = { A1A3: 'A1–A3 · production', A4: 'A4 · transport', 'A5.1': 'A5.1 · installation waste' };
const stages: CarbonModule[] = ['A1A3', 'A4', 'A5.1'];
const valueLabel = (value: number | null | undefined, decimals = 3) => value == null ? 'Unavailable' : formatNumber(value, decimals);

export function CatalogueCarbonMetric({ item, production }: { item: CatalogueItem; production: CarbonProduction }) {
  const direct = ['material', 'glazing', 'window'].includes(item.kind);
  if (!direct && !item.carbonPreview) return null;
  const value = direct ? item.carbonReference?.factors[production].A1A3 : item.carbonPreview!.values[production].A1A3;
  return <div className="catalogue-carbon-metric"><span><Leaf size={13} aria-hidden="true" />A1–A3 · {production}</span><strong>{valueLabel(value, direct ? 6 : 3)}{value != null && <small> {direct ? item.carbonReference!.unit : 'kg CO₂e/m²'}</small>}</strong></div>;
}

function CarbonSource({ reference, production }: { reference?: MaterialCarbonReference; production: CarbonProduction }) {
  if (!reference) return <p className="pc-help">Boverket mapping unavailable.</p>;
  return <>
    <a className="carbon-source-link" href={reference.sourceUrl} target="_blank" rel="noreferrer">Boverket · {reference.resourceId} ↗</a>
    <p className="pc-help">{reference.name}</p>
    <p className="pc-help">{reference.datasetVersion} · {reference.indicator} · {reference.mapping}</p>
    <dl className="property-list carbon-source-factors">{stages.map(module => <div key={module}><dt>{stageNames[module]}</dt><dd>{valueLabel(reference.factors[production][module], 6)} {reference.unit}</dd></div>)}</dl>
    <a className="carbon-source-link" href={`https://github.com/SB-Chalmers/epsm_data/blob/${reference.dataRevision}/src/epsm_data/datasets/layered/boverket.json`} target="_blank" rel="noreferrer">Pinned Data source ↗</a>
  </>;
}

export function CatalogueCarbonPanel({ item, production }: { item: CatalogueItem; production: CarbonProduction }) {
  if (item.kind === 'window' || item.kind === 'glazing') return <section className="catalogue-property-card carbon-panel"><h3><Leaf size={17} />Embodied carbon</h3>{item.carbonReference ? <><p className="carbon-production-label">{production === 'conservative' ? 'Conservative' : 'Typical'} production · {item.carbonReference.unit}</p><CarbonSource reference={item.carbonReference} production={production} /></> : <p className="pc-help">A supported environmental factor and its quantity basis have not been assigned. Carbon is unavailable.</p>}<p className="pc-help">A whole-window factor needs an explicit area or item basis. Glazing material optics do not establish pane mass.</p></section>;
  if (item.kind === 'material') return <section className="catalogue-property-card carbon-panel" aria-label="Embodied carbon">
    <h3><Leaf size={17} />Embodied carbon</h3>
    <p className="carbon-production-label">{production === 'conservative' ? 'Conservative' : 'Typical'} production · {item.carbonReference?.unit ?? 'quantity basis unavailable'}</p>
    <CarbonSource reference={item.carbonReference} production={production} />
    <p className="pc-help carbon-boundary">Generic-family factors. Per-m² impacts depend on layer thickness and material quantities. A5.1 covers installation waste only.</p>
  </section>;
  if (item.kind === 'archetype') return <section className="catalogue-property-card"><h3><Leaf size={17} />Embodied carbon</h3><p className="pc-help">Inspect each element for kg CO₂e/m². Building quantities are required for an archetype total.</p></section>;
  const preview = item.carbonPreview;
  if (!preview) return null;
  const values = preview.values[production];
  return <section className="catalogue-property-card carbon-panel" aria-label="Embodied carbon">
    <h3><Leaf size={17} />Embodied carbon</h3>
    <p className="pc-help">{catalogueSource(item) ? 'Pinned Boverket factors · Data construction quantities' : 'Pinned Boverket factors · illustrative quantities'}</p>
    <p className="carbon-production-label">{production === 'conservative' ? 'Conservative' : 'Typical'} production · kg CO₂e/m²</p>
    <dl className="property-list carbon-stages">{stages.map(module => <div key={module}><dt>{stageNames[module]}</dt><dd>{valueLabel(values[module])}</dd></div>)}</dl>
    {preview.missing.length > 0 && <div className="carbon-missing"><strong>Incomplete evidence</strong><ul>{preview.missing.map(reason => <li key={reason}>{reason}</li>)}</ul></div>}
    {preview.contributions.map((contribution, index) => {
      const reference = contribution.reference;
      return <details className="carbon-reference" key={`${contribution.materialId}-${index}`} open={preview.contributions.length === 1}>
        <summary>{contribution.materialName}<span>{valueLabel(contribution.massPerM2)}{contribution.massPerM2 !== null && ' kg/m²'}</span></summary>
        <dl className="property-list">
          <div><dt>{catalogueSource(item) ? 'Material thickness' : 'Thickness · demo'}</dt><dd>{formatNumber(contribution.thickness * 1000)} mm</dd></div>
          <div><dt>{catalogueSource(item) ? 'Material area share' : 'Area share · demo'}</dt><dd>{formatNumber(contribution.areaFraction * 100)}%</dd></div>
          <div><dt>{catalogueSource(item) ? 'Material density' : 'Density · demo'}</dt><dd>{valueLabel(contribution.density)}{contribution.density !== null && ' kg/m³'}</dd></div>
        </dl>
        <CarbonSource reference={reference} production={production} />
      </details>;
    })}
    <p className="pc-help carbon-boundary">Per m² of assembly: thickness × density × area share × factor. A5.1 covers installation waste only. C stages, replacements, operation and biogenic timing are outside this preview. No full lifecycle total is implied.</p>
  </section>;
}
