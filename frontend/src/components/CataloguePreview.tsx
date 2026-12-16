// SPDX-License-Identifier: MIT
import type { CatalogueItem } from '../domain/types';
import { categoryColor } from './catalogueColors';
import { formatNumber } from './UI';

type Slot = NonNullable<CatalogueItem['materialSlots']>[number];
const orderedChildren = (item: CatalogueItem, records: CatalogueItem[]) => [...(item.references ?? [])].sort((a, b) => a.position - b.position).flatMap(reference => {
  const found = records.find(record => record.id === reference.id);
  return found ? [found] : [];
});
function layersFor(item: CatalogueItem, records: CatalogueItem[]): CatalogueItem[] {
  if (item.kind === 'layer') return [item];
  if (item.kind === 'component') return orderedChildren(item, records).filter(record => record.kind === 'layer');
  if (item.kind === 'element') return orderedChildren(item, records).flatMap(component => layersFor(component, records));
  return [];
}
const materialFor = (slot: Slot, records: CatalogueItem[]) => records.find(record => record.id === slot.materialId);
function Swatch({ layer, records }: { layer: CatalogueItem; records: CatalogueItem[] }) {
  return <span className="composition-swatch" aria-hidden="true">{layer.materialSlots?.map(slot => <span key={slot.materialId} style={{ flexGrow: slot.areaFraction, backgroundColor: categoryColor(materialFor(slot, records)?.category ?? '').fill }} />)}</span>;
}

/** Read-only schematic of catalogue composition; not scientific geometry or thermal evaluation. */
export function CataloguePreview({ item, records }: { item: CatalogueItem; records: CatalogueItem[] }) {
  if (item.kind === 'construction-set' || item.kind === 'archetype') {
    const set = item.kind === 'construction-set' ? item : orderedChildren(item, records).find(record => record.kind === 'construction-set');
    const roles = (set?.references ?? item.references ?? []).map(reference => reference.role ?? '');
    const wall = roles.some(role => role.startsWith('EXT_WALL') || role === 'External wall');
    const roof = roles.some(role => ['ROOF', 'TOP_FLOOR', 'Roof'].includes(role));
    const floor = roles.some(role => ['GROUND_FLOOR', 'BASEMENT_FLOOR', 'Ground floor'].includes(role));
    const window = roles.some(role => ['WINDOW', 'Window'].includes(role));
    const exploded = item.kind === 'construction-set';
    return <figure className="catalogue-preview"><figcaption>{exploded ? 'Construction set · exploded envelope roles' : 'Archetype · envelope role schematic'}</figcaption><svg viewBox={exploded ? '0 -15 300 185' : '0 0 300 150'} role="img" aria-label={`${item.name}: ${exploded ? 'exploded construction set' : 'archetype'} envelope roles schematic`}>
      <g transform={exploded ? 'translate(0 18)' : undefined}>
      <path d="M75 104l88 27 67-36-88-27Z" fill={floor ? categoryColor('Ground floor').fill : '#e9ece6'} stroke="#65706b" strokeWidth=".8" />
      </g>
      <path d="M75 45l88 27v55l-88-27Z" fill={wall ? categoryColor('External wall').fill : '#e9ece6'} stroke="#65706b" strokeWidth=".8" />
      <path d="M163 72l67-36v59l-67 36Z" fill={wall ? categoryColor('External wall').tint : '#f0f2ed'} stroke="#65706b" strokeWidth=".8" />
      <g transform={exploded ? 'translate(0 -12)' : undefined}>
      <path d="M75 38l88 27 67-36-88-27Z" fill={roof ? categoryColor('Roof').fill : '#e9ece6'} stroke="#65706b" strokeWidth=".8" />
      <path d="M75 38v7l88 27v-7Z M163 65v7l67-36v-7Z" fill="#c1c9c4" stroke="#65706b" strokeWidth=".8" />
      </g>
      {window && <><path d="M90 60l25 8v22l-25-8Z M127 71l23 7v22l-23-7Z" fill="#d6edf0" stroke="#53646d" strokeWidth=".8" /><path d="M178 75l31-16v23l-31 16Z" fill="#b8d6df" stroke="#53646d" strokeWidth=".8" /></>}
    </svg></figure>;
  }
  if (item.kind === 'glazing') return <figure className="catalogue-preview"><figcaption>Glazing material · unframed pane schematic</figcaption><svg viewBox="0 0 300 120" role="img" aria-label={`${item.name}: unframed glazing-material isometric preview`}>
    <path d="M100 18l90 22v64l-90-22Z" fill="#c7dfe5" fillOpacity=".55" stroke="#819da5" strokeWidth="1" />
    <path d="M100 18l3-2 90 22-3 2Z M190 40l3-2v64l-3 2Z" fill="#b5d2dc" stroke="#819da5" strokeWidth=".7" />
    <path d="M112 33l55 14M112 43l34 9" stroke="#fff" strokeWidth="2" opacity=".9" />
  </svg></figure>;
  if (item.kind === 'window') return <figure className="catalogue-preview"><figcaption>Whole-window definition · framed schematic</figcaption><svg viewBox="0 0 300 120" role="img" aria-label={`${item.name}: framed whole-window isometric preview`}>
    <path d="M100 18l90 22v64l-90-22Z" fill="#e9eff0" stroke="#53646d" strokeWidth="1" />
    <path d="M100 18l10-7 90 22-10 7Z" fill="#d8e4e6" stroke="#53646d" strokeWidth="1" />
    <path d="M190 40l10-7v64l-10 7Z" fill="#b5c8cd" stroke="#53646d" strokeWidth="1" />
    <path d="M108 29l74 18v46l-74-18Z" fill="#c7dfe5" fillOpacity=".8" stroke="#819da5" strokeWidth=".7" />
    <path d="M114 38l44 11M114 47l30 8" stroke="#fff" strokeWidth="2" opacity=".8" />
  </svg></figure>;
  if (item.kind === 'material') {
    const color = categoryColor(item.category);
    return <figure className="catalogue-preview"><svg viewBox="0 0 300 100" role="img" aria-label={`${item.name} material swatch`}>
      <path d="M150 8l50 24-50 24-50-24Z" fill={color.tint} stroke={color.ink} strokeWidth=".7" />
      <path d="M100 32l50 24v36l-50-24Z" fill={color.fill} stroke={color.ink} strokeWidth=".7" />
      <path d="M200 32l-50 24v36l50-24Z" fill={color.fill} stroke={color.ink} strokeWidth=".7" />
    </svg></figure>;
  }
  const layers = layersFor(item, records);
  if (!layers.length) return null;
  const thicknesses = layers.map(layer => Number(layer.properties['Thickness (mm)']));
  if (thicknesses.some(value => !Number.isFinite(value) || value <= 0)) return null;
  const total = thicknesses.reduce((sum, value) => sum + value, 0);
  const isLayer = item.kind === 'layer';
  const slots = item.materialSlots ?? [];
  const description = isLayer ? slots.map(slot => `${materialFor(slot, records)?.name ?? slot.materialId} ${formatNumber(slot.areaFraction * 100)}%`).join(', ') : layers.map((layer, index) => `${layer.name}: ${formatNumber(thicknesses[index])} mm`).join(', ');
  let x = 10;
  return <figure className="catalogue-preview">
    <figcaption>{isLayer ? 'Material area' : <><span>Outside</span><span aria-hidden="true">→</span><span>Inside</span></>}</figcaption>
    <svg viewBox="0 0 300 88" role="img" aria-label={`${isLayer ? 'Material area shares' : 'Layer thicknesses, outside to inside'}: ${description}`}>
      {isLayer ? slots.map(slot => {
        const color = categoryColor(materialFor(slot, records)?.category ?? '');
        const width = slot.areaFraction * 260;
        const start = x; x += width;
        return <g key={slot.materialId}><path d={`M${start} 26l18 -16h${width}l-18 16Z`} fill={color.tint} stroke={color.ink} strokeWidth=".7" /><rect x={start} y={26} width={width} height={44} fill={color.fill} stroke={color.ink} strokeWidth=".7" /></g>;
      }) : layers.map((layer, index) => {
        const width = thicknesses[index] / total * 260;
        const start = x; x += width;
        let y = 26;
        return <g key={`${layer.id}-${index}`}>
          {(layer.materialSlots ?? []).map(slot => {
            const color = categoryColor(materialFor(slot, records)?.category ?? '');
            const height = slot.areaFraction * 44;
            const top = y; y += height;
            return <rect key={slot.materialId} x={start} y={top} width={width} height={height} fill={color.fill} stroke={color.ink} strokeWidth=".7" />;
          })}
          <path d={`M${start} 26l18 -16h${width}l-18 16Z`} fill={categoryColor(layer.category).tint} stroke="#677069" strokeWidth=".7" />
          <path d={`M${start} 26v44`} stroke="#526057" strokeWidth=".8" />
        </g>;
      })}
      <path d="M270 26l18 -16v44l-18 16Z" fill="#E1E6E0" stroke="#677069" strokeWidth=".7" />
    </svg>
    <ul className="composition-legend">
      {isLayer ? slots.map(slot => {
        const material = materialFor(slot, records);
        return <li key={slot.materialId}><span className="composition-swatch" aria-hidden="true" style={{ backgroundColor: categoryColor(material?.category ?? '').fill }} /><span>{material?.name ?? slot.materialId}</span><span>{formatNumber(slot.areaFraction * 100)}%</span></li>;
      }) : layers.map((layer, index) => <li key={`${layer.id}-${index}`}><Swatch layer={layer} records={records} /><span>{(layer.materialSlots ?? []).map(slot => materialFor(slot, records)?.name ?? slot.materialId).join(' + ')}</span><span>{formatNumber(thicknesses[index])} mm</span></li>)}
    </ul>
  </figure>;
}
