// SPDX-License-Identifier: MIT
import { ArrowUpRight, Box, Boxes, Building2, Layers3, PanelsTopLeft, SquareStack } from 'lucide-react';
import type { CarbonProduction, CatalogueItem, CatalogueLevel } from '../domain/types';
import { CatalogueCarbonMetric } from './CatalogueCarbon';
import { EntityActions } from './EntityActions';
import { CataloguePreview } from './CataloguePreview';
import { CategoryBadge, categoryStyle } from './catalogueColors';
import { formatNumber } from './UI';
import { constructionRoles } from './catalogueEditorFields';
import { catalogueSource, humanClassification, isReadOnlySource, pinnedElementU, readOnlySourceReason, sourceEvidence, sourceLabel } from './catalogueSource';

interface Metric { label: string; value: string | number; unit?: string; }
const icons = { material: Box, glazing: SquareStack, window: PanelsTopLeft, layer: Layers3, component: SquareStack, element: Box, 'construction-set': Boxes, archetype: Building2 };

function metrics(item: CatalogueItem, records: CatalogueItem[]): Metric[] {
  if (item.kind === 'glazing') return [
    { label: 'Solar transmittance', value: item.properties.solarTransmittance },
    { label: 'Emissivity', value: item.properties.emissivity },
  ];
  if (item.kind === 'window') return [
    { label: 'Whole-window Uw', value: item.properties.uValue, unit: 'W/m²K' },
    { label: 'SHGC', value: item.properties.shgc },
  ];
  if (item.kind === 'construction-set') return [{ label: 'Envelope roles', value: item.references?.length ?? 0 }, { label: catalogueSource(item)?.classification ? isReadOnlySource(item) ? 'State' : 'Source state' : 'Version', value: catalogueSource(item)?.classification ? humanClassification(catalogueSource(item)?.classification?.state) : item.revision ?? 1 }];
  if (item.kind === 'material') return [
    { label: 'Conductivity', value: item.properties.conductivity, unit: 'W/m·K' },
    { label: 'Density', value: item.properties.density, unit: 'kg/m³' },
  ];
  if (item.kind === 'layer') {
    const material = item.materialSlots?.length === 1 ? records.find(record => record.id === item.materialSlots![0].materialId) : undefined;
    return [
      { label: 'Thickness', value: item.properties['Thickness (mm)'], unit: 'mm' },
      material?.properties.conductivity != null
        ? { label: 'Material conductivity', value: material.properties.conductivity, unit: 'W/m·K' }
        : { label: 'Materials', value: item.materialSlots?.length ?? 0 },
    ];
  }
  if (item.kind === 'component') return [
    { label: 'Layers', value: item.references?.length ?? 0 },
    { label: 'Shearing layer', value: item.properties['Shearing layer'] },
  ];
  if (item.kind === 'element') {
    const source = catalogueSource(item), pinned = pinnedElementU(item);
    return [
      { label: source ? isReadOnlySource(item) ? 'Data nominal U-value' : 'Source reference U-value' : 'Declared U-value', value: source ? pinned ?? 'Unavailable' : item.properties.uValue, unit: 'W/m²K' },
      { label: 'Components', value: item.references?.length ?? 0 },
      ...(source && !source.readOnly && item.properties.uValue !== undefined && item.properties.uValue !== pinned ? [{ label: 'Authored reference U-value', value: item.properties.uValue, unit: 'W/m²K' }] : []),
    ];
  }
  const set = records.find(record => record.id === item.references?.find(reference => records.find(candidate => candidate.id === reference.id)?.kind === 'construction-set')?.id);
  return [{ label: 'State', value: isReadOnlySource(item) && catalogueSource(item)?.classification ? humanClassification(catalogueSource(item)?.classification?.state) : item.properties.State }, { label: 'Envelope roles', value: set?.references?.length ?? item.references?.length ?? 0 }];
}

export function CatalogueCards({ items, records, label, selectedId, production, onSelect, onPreview, onDuplicate, onEdit, onDelete, busy }: { items: CatalogueItem[]; records: CatalogueItem[]; label: string; selectedId?: string; production: CarbonProduction; onSelect: (item: CatalogueItem) => void; onPreview: (item: CatalogueItem) => void; onDuplicate: (item: CatalogueItem) => void; onEdit: (item: CatalogueItem) => void; onDelete: (item: CatalogueItem) => void; busy?: boolean }) {
  return <ul className="catalogue-cards" aria-label={`${label} catalogue`}>
    {items.map(item => {
      const Icon = icons[item.kind as CatalogueLevel] ?? Box;
      const selected = item.id === selectedId;
      const evidence = sourceEvidence(item);
      return <li key={item.id} className="catalogue-card" data-selected={selected} style={categoryStyle(item.category)}>
        <div className="catalogue-card-top"><Icon size={23} strokeWidth={1.4} aria-hidden="true" /><CategoryBadge category={item.category} /></div>
        <h2><button className="catalogue-card-title" data-catalogue-id={item.id} aria-pressed={selected} onClick={() => onSelect(item)}>{item.name}<ArrowUpRight size={15} aria-hidden="true" /></button></h2>
        <CataloguePreview item={item} records={records} />
        {evidence.open.length > 0 && <p className="catalogue-source-caption">Recorded caveats · {evidence.blocking > 0 ? `${evidence.blocking} open blocking` : `${evidence.open.length} open`}{evidence.blocking > 0 && evidence.warning > 0 ? ` · ${evidence.warning} open warnings` : ''}</p>}
        {item.kind === 'archetype' && <p className="pc-help">Building specs · {[item.buildingSpecs?.operating_profile, item.buildingSpecs?.hvac_template, item.buildingSpecs?.envelope_performance].filter(Boolean).length}/3 sections supplied</p>}
        {(item.kind === 'construction-set' || item.kind === 'archetype') && <dl className="catalogue-card-roles">{(item.kind === 'archetype' ? records.find(record => record.id === item.references?.find(reference => records.find(candidate => candidate.id === reference.id)?.kind === 'construction-set')?.id)?.references ?? item.references : item.references)?.slice(0, 4).map(reference => <div key={`${reference.id}-${reference.role}`}><dt>{constructionRoles.find(([code]) => code === reference.role)?.[1] ?? reference.role ?? 'Construction set'}</dt><dd>{records.find(record => record.id === reference.id)?.name ?? reference.id}</dd></div>)}</dl>}
        <dl className="catalogue-card-metrics">{metrics(item, records).map(metric => <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value == null ? '—' : typeof metric.value === 'number' ? formatNumber(metric.value, 3) : metric.value}{metric.unit && <span>{metric.unit}</span>}</dd></div>)}</dl>
        <CatalogueCarbonMetric item={item} production={production} />
        <div className="entity-card-actions"><small>{sourceLabel(item)}</small><EntityActions label={item.name} onPreview={() => onPreview(item)} onDuplicate={() => onDuplicate(item)} onEdit={() => onEdit(item)} onDelete={() => onDelete(item)} disabled={busy} editDisabled={isReadOnlySource(item)} editReason={readOnlySourceReason} deleteDisabled={isReadOnlySource(item)} deleteReason={readOnlySourceReason} /></div>
      </li>;
    })}
  </ul>;
}
