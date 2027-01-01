// SPDX-License-Identifier: MIT
/**
 * A construction drawn as a hatched cross-section, layer by layer, to scale.
 *
 * Walls are drawn with the outside on the left; floors and roofs as a stack,
 * upper side on top. A composite layer (studs in insulation, for example) is
 * split by each material's share of the area. Hover or focus a layer to read
 * it; with `onOpenMaterial`, clicking a layer opens its material.
 *
 * The drawing follows the section drawings of EPSM Data's former catalogue
 * explorer, and the hatching matches `epsm_data.plotting.plot_sections`
 * closely enough that both read the same way.
 */
import { useId, useState } from 'react';
import type { SectionLayer } from '../domain/types';

type Hatch = 'dots' | 'diagonal' | 'cross' | 'circles' | 'wood' | 'none';
interface MaterialStyle { fill: string; edge: string; hatch: Hatch; kind: string }

/** Drawing styles by words in the material's name, most specific first. */
const STYLES: [RegExp, MaterialStyle][] = [
  [/\bair\b|cavity|air gap|luftspalt/i, { fill: '#ffffff', edge: '#8a9aa3', hatch: 'none', kind: 'Air gap' }],
  [/mineral wool|stone wool|glass wool|rock wool|mineralull|stenull|glasull|cellulose|wood fibre|loose[- ]fill/i, { fill: '#fff4d4', edge: '#b59a52', hatch: 'diagonal', kind: 'Insulation' }],
  [/\beps\b|\bxps\b|polystyrene|\bpir\b|\bpur\b|polyiso|cellplast|cellular plastic|expanded plastic|extruded plastic|foam/i, { fill: '#e6eefc', edge: '#6f8fc0', hatch: 'circles', kind: 'Rigid foam insulation' }],
  [/insulation|isolering/i, { fill: '#fff4d4', edge: '#b59a52', hatch: 'diagonal', kind: 'Insulation' }],
  [/lightweight concrete|aerated|lättbetong|leca|light clay/i, { fill: '#dcdcd6', edge: '#7c7c74', hatch: 'circles', kind: 'Lightweight concrete' }],
  [/wood[- ]wool/i, { fill: '#e8c88a', edge: '#8b6914', hatch: 'wood', kind: 'Timber' }],
  [/gypsum|plaster|mortar|gips|render\b|stucco|putz/i, { fill: '#f4efe6', edge: '#a09880', hatch: 'none', kind: 'Board or plaster' }],
  [/concrete|betong|screed|cement/i, { fill: '#c4c4c0', edge: '#64645f', hatch: 'dots', kind: 'Concrete' }],
  [/brick|masonry|tegel|clinker|block|stone/i, { fill: '#e2b29a', edge: '#9a5a43', hatch: 'cross', kind: 'Masonry' }],
  [/timber|wood|stud|joist|plywood|osb|board|panel|parquet|trä|spont|chipboard|particle/i, { fill: '#e8c88a', edge: '#8b6914', hatch: 'wood', kind: 'Timber' }],
  [/membrane|foil|felt|bitumen|roofing|paper|vapour|vapor|barrier|plastic (sheet|film|foil)|polyethylene/i, { fill: '#4a4a4a', edge: '#222222', hatch: 'none', kind: 'Membrane' }],
  [/gravel|sand|soil|fill|macadam|grus|makadam/i, { fill: '#e8dfc8', edge: '#8a7b55', hatch: 'dots', kind: 'Fill' }],
  [/steel|metal|alumin|zinc|copper|plåt/i, { fill: '#9fb0bd', edge: '#4c5d6a', hatch: 'none', kind: 'Metal' }],
  [/tile|ceramic|klinker|linoleum|vinyl|carpet|floor finish/i, { fill: '#d8d2c4', edge: '#7a7260', hatch: 'none', kind: 'Floor finish' }],
];
const FALLBACK: MaterialStyle = { fill: '#e2e3df', edge: '#80837c', hatch: 'none', kind: 'Other material' };

export function materialStyle(name: string): MaterialStyle {
  return STYLES.find(([pattern]) => pattern.test(name))?.[1] ?? FALLBACK;
}

/** How a construction is drawn: across (walls) or as a stack, and what is on each side. */
export function sectionLayout(role: string | undefined, sideConvention?: string): { wall: boolean; firstAtStart: boolean; start: string; end: string } {
  const r = role ?? '';
  if (/WALL/.test(r)) {
    if (r.startsWith('INT_')) return { wall: true, firstAtStart: true, start: 'Room', end: 'Room' };
    if (r === 'BASEMENT_WALL') return { wall: true, firstAtStart: true, start: 'Ground', end: 'Basement' };
    return { wall: true, firstAtStart: true, start: 'Outside', end: 'Room' };
  }
  const [top, bottom] = r === 'GROUND_FLOOR' || r === 'BASEMENT_FLOOR' ? ['Room', 'Ground']
    : r === 'TOP_FLOOR' ? ['Attic', 'Room']
    : r === 'ROOF' ? ['Outside', 'Room']
    : ['Above', 'Below'];
  // EPSM Data lists layers from the outside in unless the element says otherwise.
  // For floors on the ground the outside is below; for roofs and top floors it is above.
  const firstAtTop = sideConvention === 'top_to_bottom' ? true
    : sideConvention === 'bottom_to_top' ? false
    : !(r === 'GROUND_FLOOR' || r === 'BASEMENT_FLOOR');
  return { wall: false, firstAtStart: firstAtTop, start: top, end: bottom };
}

/** Each layer's share of the drawing: to scale, but never thinner than `min`, so membranes stay visible. */
export function drawnShares(layers: SectionLayer[], min = 0.025): number[] {
  const total = layers.reduce((sum, layer) => sum + layer.thickness, 0);
  if (!(total > 0)) return layers.map(() => 1 / Math.max(1, layers.length));
  const raw = layers.map(layer => Math.max(layer.thickness / total, min));
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map(share => share / sum);
}

function Pattern({ id, style }: { id: string; style: MaterialStyle }) {
  const { fill, edge, hatch } = style;
  return <pattern id={id} width="12" height="12" patternUnits="userSpaceOnUse">
    <rect width="12" height="12" fill={fill}/>
    {hatch === 'dots' && <><circle cx="3" cy="3" r="0.8" fill={edge}/><circle cx="9" cy="9" r="0.8" fill={edge}/></>}
    {hatch === 'diagonal' && <path d="M-3 9L9-3M3 15L15 3" stroke={edge} strokeWidth="0.7"/>}
    {hatch === 'cross' && <path d="M0 0L12 12M12 0L0 12" stroke={edge} strokeWidth="0.6"/>}
    {hatch === 'circles' && <><circle cx="3.5" cy="3.5" r="1.6" fill="none" stroke={edge} strokeWidth="0.6"/><circle cx="9.5" cy="9.5" r="1.6" fill="none" stroke={edge} strokeWidth="0.6"/></>}
    {hatch === 'wood' && <path d="M0 4H12M0 10H12" stroke={edge} strokeWidth="0.6"/>}
  </pattern>;
}

const mm = (metres: number) => `${(metres * 1000).toLocaleString('en-GB', { maximumFractionDigits: metres * 1000 < 10 ? 1 : 0 })} mm`;

export function describeLayer(layer: SectionLayer, index: number): string {
  const parts = layer.materials.length > 1
    ? layer.materials.map(m => `${m.name} ${Math.round(m.fraction * 100)} %`).join(', ')
    : layer.materials[0]?.name ?? layer.name;
  return `Layer ${index + 1}: ${layer.name}, ${mm(layer.thickness)}${layer.materials.length > 1 ? ` (${parts})` : ''}`;
}

export interface LayerSectionProps {
  layers: SectionLayer[];
  role?: string;
  sideConvention?: string;
  /** A short name for the drawing's text alternative, such as "External wall". */
  label: string;
  /** Smaller drawing without the reading line, for lists of parts. */
  compact?: boolean;
  /** Called with a material's EPSM Data ID when a layer is clicked. */
  onOpenMaterial?: (materialId: string) => void;
}

export function LayerSection({ layers, role, sideConvention, label, compact = false, onOpenMaterial }: LayerSectionProps) {
  const uid = useId().replace(/:/g, '');
  const [active, setActive] = useState<number | null>(null);
  if (!layers.length) return null;
  const { wall, firstAtStart, start, end } = sectionLayout(role, sideConvention);
  const shares = drawnShares(layers);
  const total = layers.reduce((sum, layer) => sum + layer.thickness, 0);
  const W = 300, H = compact ? 96 : 150;
  const pad = compact ? 14 : 18;
  // Drawing box.
  const box = wall ? { x: 0, y: pad, w: W, h: H - pad - (compact ? 4 : 18) } : { x: 54, y: pad, w: W - 54, h: H - 2 * pad };
  const order = firstAtStart ? layers.map((_, i) => i) : layers.map((_, i) => layers.length - 1 - i);
  let cursor = 0;
  const placed = order.map(i => { const at = cursor; cursor += shares[i]; return { i, at, share: shares[i] }; });
  const styles = new Map<string, MaterialStyle>();
  const patternId = (name: string) => { const style = materialStyle(name); const key = style.kind; styles.set(key, style); return `${uid}-${key.replace(/\W/g, '')}`; };

  const shown = active === null ? null : layers[active];
  return <figure className={`layer-section${compact ? ' is-compact' : ''}`}>
    <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`Cross-section of ${label}: ${layers.length} layers, ${mm(total)} in all, drawn with ${start.toLowerCase()} ${wall ? 'on the left' : 'on top'}.`}>
      <defs>{STYLES.map(([, style]) => style).concat(FALLBACK).map(style => <Pattern key={style.kind} id={`${uid}-${style.kind.replace(/\W/g, '')}`} style={style}/>)}</defs>
      {wall
        ? <><text className="section-side" x={0} y={pad - 5}>{start.toUpperCase()}</text><text className="section-side" x={W} y={pad - 5} textAnchor="end">{end.toUpperCase()}</text></>
        : <><text className="section-side" x={0} y={box.y + 8}>{start.toUpperCase()}</text><text className="section-side" x={0} y={box.y + box.h}>{end.toUpperCase()}</text></>}
      {placed.map(({ i, at, share }) => {
        const layer = layers[i];
        const x = wall ? box.x + at * box.w : box.x, y = wall ? box.y : box.y + at * box.h;
        const w = wall ? share * box.w : box.w, h = wall ? box.h : share * box.h;
        const mats = layer.materials.length ? layer.materials : [{ id: '', name: layer.name, fraction: 1 }];
        const divisions = mats.length > 1 ? 4 : 1;
        const pieces: JSX.Element[] = [];
        for (let d = 0; d < divisions; d++) {
          let along = 0;
          for (const [k, m] of mats.entries()) {
            const part = m.fraction / divisions;
            const offset = d / divisions + along / divisions;
            const style = materialStyle(m.name);
            pieces.push(<rect key={`${d}-${k}`} x={wall ? x : x + offset * w} y={wall ? y + offset * h : y} width={wall ? w : part * w} height={wall ? part * h : h} fill={`url(#${patternId(m.name)})`} stroke={style.edge} strokeWidth={0.6}/>);
            along += m.fraction;
          }
        }
        const clickable = Boolean(onOpenMaterial && mats[0]?.id);
        const open = () => { if (onOpenMaterial && mats[0]?.id) onOpenMaterial(mats[0].id); };
        const big = wall ? w >= 14 : h >= 12;
        const reading = compact ? { 'aria-hidden': true as const } : { tabIndex: 0, role: clickable ? 'button' : 'img', 'aria-label': `${describeLayer(layer, i)}${clickable ? '. Open its material' : ''}` };
        return <g key={i} className={`section-layer${active === i ? ' is-active' : ''}`} {...reading}
          onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
          onClick={open} onKeyDown={event => { if (clickable && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); open(); } }}>
          {pieces}
          <rect className="section-outline" x={x} y={y} width={w} height={h} fill="none"/>
          {!compact && big && <text aria-hidden="true" className="section-number" x={x + w / 2} y={y + h / 2} textAnchor="middle" dominantBaseline="central">{i + 1}</text>}
        </g>;
      })}
      {!compact && wall && <text className="section-total" x={W / 2} y={H - 4} textAnchor="middle">{mm(total)}</text>}
    </svg>
    {!compact && <figcaption className="section-reading" aria-live="polite">{shown ? describeLayer(shown, active!) : `${layers.length} layers · ${mm(total)}. Hover or tab to a layer${onOpenMaterial ? ', click to open its material' : ''}.`}</figcaption>}
  </figure>;
}
