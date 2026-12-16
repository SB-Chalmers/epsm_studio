// SPDX-License-Identifier: MIT
import { Box, Layers3, Sun, Thermometer } from 'lucide-react';
import type { CarbonProduction, CatalogueItem } from '../domain/types';
import { CataloguePreview } from './CataloguePreview';
import { CatalogueCarbonPanel } from './CatalogueCarbon';
import { CategoryBadge, categoryStyle } from './catalogueColors';
import { formatNumber } from './UI';
import { constructionRoles } from './catalogueEditorFields';
import { ArchetypeSpecsDetails } from './ArchetypeSpecsDetails';
import { CatalogueSourceDetails } from './CatalogueSourceDetails';
import { catalogueSource, isReadOnlySource, pinnedElementU } from './catalogueSource';

const names: Record<string, string> = { conductivity: 'Conductivity (W/m·K)', density: 'Density (kg/m³)', specificHeat: 'Specific heat (J/kg·K)', uValue: 'U-value (W/m²K)', roughness: 'Roughness', thermalAbsorptance: 'Thermal absorptance', solarAbsorptance: 'Solar absorptance', visibleAbsorptance: 'Visible absorptance', solarTransmittance: 'Solar transmittance', solarReflectanceFront: 'Solar reflectance · front', solarReflectanceBack: 'Solar reflectance · back', emissivity: 'Emissivity', dirtCorrection: 'Dirt correction', solarDiffusing: 'Solar diffusing', shgc: 'SHGC', vt: 'Visible transmittance (VT)' };
const opticalKeys = new Set(['thermalAbsorptance', 'solarAbsorptance', 'visibleAbsorptance', 'solarTransmittance', 'solarReflectanceFront', 'solarReflectanceBack', 'emissivity', 'dirtCorrection', 'solarDiffusing']);
const fractional = new Set([...opticalKeys].filter(key => key !== 'solarDiffusing'));
const value = (key: string, item: string | number) => typeof item === 'number' ? /year/i.test(key) ? String(item) : `${formatNumber(fractional.has(key) ? item * 100 : item, 4)}${fractional.has(key) ? '%' : ''}` : item;
const archetypeIdentityKeys = new Set(['Category', 'Era', 'State', 'Construction year (illustrative)']);

export function catalogueParents(item: CatalogueItem, records: CatalogueItem[]) {
  return records.filter(record => record.references?.some(reference => reference.id === item.id) || record.materialSlots?.some(slot => slot.materialId === item.id));
}
function compositionLayers(item: CatalogueItem, records: CatalogueItem[]): CatalogueItem[] {
  if (item.kind === 'layer') return [item];
  if (item.kind !== 'component' && item.kind !== 'element') return [];
  return [...(item.references ?? [])].sort((a, b) => a.position - b.position).flatMap(reference => { const child = records.find(record => record.id === reference.id); return child ? compositionLayers(child, records) : []; });
}

export function CatalogueDetails({ item, records, production, onSelect, full = false }: { item: CatalogueItem; records: CatalogueItem[]; production: CarbonProduction; onSelect: (item: CatalogueItem) => void; full?: boolean }) {
  const allChildren = [...(item.references ?? [])].sort((a, b) => a.position - b.position).flatMap(reference => { const record = records.find(candidate => candidate.id === reference.id); return record ? [{ record, role: reference.role }] : []; });
  const children = item.kind === 'archetype' && allChildren.some(child => child.record.kind === 'construction-set') ? allChildren.filter(child => child.record.kind === 'construction-set') : allChildren;
  const parents = catalogueParents(item, records);
  const childTitle = item.kind === 'component' ? 'Layers' : item.kind === 'element' ? 'Components' : item.kind === 'archetype' ? 'Construction sets' : 'Elements';
  const source = catalogueSource(item), pinnedU = pinnedElementU(item);
  const primary = Object.entries(item.properties).filter(([key]) => !opticalKeys.has(key) && (item.kind !== 'archetype' || archetypeIdentityKeys.has(key)));
  if (source && item.kind === 'element' && !primary.some(([key]) => key === 'uValue')) primary.push(['uValue', pinnedU ?? 'Unavailable']);
  const archetypeMetadata = item.kind === 'archetype' ? Object.entries(item.properties).filter(([key]) => !archetypeIdentityKeys.has(key)) : [];
  const optics = Object.entries(item.properties).filter(([key]) => opticalKeys.has(key));
  const layers = item.kind === 'element' ? compositionLayers(item, records) : [];
  const panel = (title: string, entries: [string, string | number][], optical = false) => entries.length > 0 && <section className="catalogue-property-card"><h3>{optical ? <Sun size={17} /> : item.kind === 'element' || item.kind === 'window' ? <Thermometer size={17} /> : <Box size={17} />}{title}</h3><dl className="property-list">{entries.map(([key, entry]) => <div key={key}><dt>{key === 'uValue' && item.kind === 'element' ? source ? isReadOnlySource(item) ? 'Data nominal U-value (W/m²K)' : 'Source reference U-value (W/m²K)' : 'Declared U-value (W/m²K)' : key === 'Construction year (illustrative)' && source ? 'Reference construction year' : names[key] ?? key}</dt><dd>{key === 'uValue' && item.kind === 'element' && source ? pinnedU === undefined ? 'Unavailable' : value(key, pinnedU) : value(key, entry)}</dd></div>)}{source && !source.readOnly && item.kind === 'element' && !optical && item.properties.uValue !== undefined && item.properties.uValue !== pinnedU && <div><dt>Authored reference U-value (W/m²K)</dt><dd>{value('uValue', item.properties.uValue)}</dd></div>}</dl>{item.kind === 'archetype' && archetypeMetadata.length > 0 && <details className="catalogue-assumptions"><summary>Other catalogue metadata</summary><dl className="property-list">{archetypeMetadata.map(([key, entry]) => <div key={key}><dt>{names[key] ?? key}</dt><dd>{value(key, entry)}</dd></div>)}</dl></details>}{item.kind === 'element' && entries.some(([key]) => key === 'uValue') && <p className="pc-help">{source ? source.nominalUValueBasis ?? 'Nominal performance derived from the pinned Data layer assembly. Ground boundaries and project-specific effective performance require separate treatment.' : 'Declared reference value. Editing the composition does not recalculate thermal performance.'}{source && !source.readOnly && ' Source reference values remain pinned; thermal performance of the edited prototype requires recalculation.'}</p>}</section>;
  return <div className={full ? 'catalogue-full-preview' : 'catalogue-quick-details'}>
    <section className="catalogue-visual"><CataloguePreview item={item} records={records} />{item.description && (item.description.length > 200 ? <details className="catalogue-assumptions"><summary>Assumptions and source notes</summary><p className="pc-help">{item.description}</p></details> : <p className="pc-help">{item.description}</p>)}{item.kind === 'glazing' && <p className="pc-help">Glazing material optics. These do not define a complete pane/gas/frame assembly or a whole-window U-value.</p>}</section>
    {panel(item.kind === 'window' ? 'Whole-window performance' : item.kind === 'element' ? 'Thermal properties' : item.kind === 'material' || item.kind === 'layer' ? 'Physical properties' : 'Definition', primary)}
    {panel('Optical properties', optics, true)}
    <CatalogueCarbonPanel item={item} production={production} />
    {item.materialSlots && <section className="catalogue-property-card"><h3><Box size={17} />Materials</h3><ul className="catalogue-relations">{item.materialSlots.map(slot => { const material = records.find(record => record.id === slot.materialId); return <li key={slot.materialId}>{material ? <button className="table-link material-name" onClick={() => onSelect(material)}><span className="material-category-dot" aria-hidden="true" style={categoryStyle(material.category)} />{material.name}</button> : <strong>{slot.materialId}</strong>}<span>{formatNumber(slot.areaFraction * 100)}% area · {formatNumber(slot.thickness * 1000)} mm</span>{material && <dl className="property-list">{Object.entries(material.properties).filter(([key]) => ['conductivity', 'density', 'specificHeat'].includes(key)).map(([key, entry]) => <div key={key}><dt>{names[key] ?? key}</dt><dd>{entry}</dd></div>)}</dl>}</li>; })}</ul></section>}
    {children.length > 0 && <section className="catalogue-property-card"><h3><Layers3 size={17} />{childTitle}</h3>{['component', 'element'].includes(item.kind) && <p className="pc-help">Outside → inside</p>}<ol className="catalogue-relations">{children.map(({ record, role }) => <li key={`${record.id}-${role ?? ''}`}><button className="table-link" onClick={() => onSelect(record)}>{record.name}</button><CategoryBadge category={record.category} />{role && <span>{constructionRoles.find(([code]) => code === role)?.[1] ?? role}</span>}{record.kind === 'layer' && <span>{record.properties['Thickness (mm)']} mm</span>}</li>)}</ol></section>}
    {item.kind === 'archetype' && <ArchetypeSpecsDetails specs={item.buildingSpecs} />}
    {layers.length > 0 && <section className="catalogue-property-card"><h3><Layers3 size={17} />Layer stack</h3><ol className="layer-stack">{layers.map((layer, index) => <li key={`${layer.id}-${index}`}><span>{layer.materialSlots?.map(slot => records.find(record => record.id === slot.materialId)?.name ?? slot.materialId).join(' + ') ?? layer.name}</span><strong>{formatNumber(Number(layer.properties['Thickness (mm)']))} mm</strong></li>)}</ol></section>}
    {parents.length > 0 && <section className="catalogue-property-card"><h3><Layers3 size={17} />Used in</h3><ul className="catalogue-relations">{parents.map(parent => <li key={parent.id}><button className="table-link" onClick={() => onSelect(parent)}>{parent.name}</button></li>)}</ul></section>}
    <CatalogueSourceDetails item={item} />
  </div>;
}
